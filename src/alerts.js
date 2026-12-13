import { cpus } from 'node:os'
import { checkServerIdentity, connect } from 'node:tls'
import { INDICATORS, levelOf, valueOf } from '../public/levels.js'
import { config } from './config.js'
import { query } from './db.js'
import { mail } from './mail.js'
import { limits } from './postgres.js'
import { push } from './push.js'
import { services } from './services.js'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const SYSTEM = ['cpu', 'memory', 'swap', 'disk', 'load']
const POSTGRES = ['connections', 'cache']

const streaks = new Map()
const restarts = new Map()
let certificates = { at: 0, checks: [] }

const formatted = (name, value) => (name === 'load' ? value.toFixed(2) : `${(value * 100).toFixed(1)}%`)

function duration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes}min`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `${hours}h ${minutes % 60}min` : `${Math.floor(hours / 24)}d ${hours % 24}h`
}

export function track(checks, open, state = streaks) {
  const opened = []
  const resolved = []
  for (const check of checks) {
    const isOpen = open.has(check.key)
    const streak = check.failing === isOpen ? 0 : (state.get(check.key) ?? 0) + 1
    state.set(check.key, streak)
    if (streak < check.delay) continue
    state.set(check.key, 0)
    ;(isOpen ? resolved : opened).push(check)
  }
  return { opened, resolved }
}

export function serviceChecks(units, history = restarts) {
  return units.map((unit) => {
    const counts = [...(history.get(unit.name) ?? []), unit.restarts ?? 0].slice(-6)
    history.set(unit.name, counts)
    if (unit.job) {
      return {
        key: `service:${unit.name}`,
        failing: unit.state === 'failed',
        delay: 1,
        tab: 'system',
        title: `${unit.name} failed`,
        detail: `Its last run ended with: ${unit.result}.`,
      }
    }
    const down = unit.state !== 'active'
    const looping = counts.at(-1) - counts[0] >= 3
    return {
      key: `service:${unit.name}`,
      failing: down || looping,
      delay: 2,
      tab: 'system',
      title: down ? `${unit.name} is down` : `${unit.name} keeps restarting`,
      detail: `State: ${unit.state} (${unit.detail}), ${unit.restarts ?? 0} restarts since it was started.`,
    }
  })
}

function indicatorChecks(names, sample, context, tab) {
  return names.map((name) => {
    const value = valueOf(name, sample, context)
    return {
      key: `level:${name}`,
      failing: levelOf(name, sample, context) === 'critical',
      delay: 5,
      tab,
      title: `${INDICATORS[name].label} in the red`,
      detail: value == null ? '' : `${INDICATORS[name].label}: ${formatted(name, value)} for 5 minutes.`,
    }
  })
}

async function errorChecks() {
  const rows = await query(`select host, sum(requests) as requests, sum(s5) as errors from web_minute where ts > now() - interval '5 minutes' group by host`)
  return config.sites.map((host) => {
    const { requests = 0, errors = 0 } = rows.find((row) => row.host === host) ?? {}
    return {
      key: `errors:${host}`,
      failing: errors >= 5 && errors / requests > 0.05,
      delay: 1,
      tab: host,
      title: `${host} is returning server errors`,
      detail: `${errors} server errors out of ${requests} requests in 5 minutes.`,
    }
  })
}

function certificate(host) {
  const check = { key: `certificate:${host}`, delay: 1, tab: 'system' }
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port: 443, servername: host, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerCertificate()
      socket.end()
      const days = Math.floor((Date.parse(cert.valid_to) - Date.now()) / DAY)
      if (checkServerIdentity(host, cert)) {
        return resolve({ ...check, failing: true, title: `${host} has no HTTPS certificate`, detail: `Nginx serves no valid certificate for ${host}.` })
      }
      resolve({ ...check, failing: days < 14, title: `The HTTPS certificate of ${host} expires soon`, detail: `It expires in ${days} days: automatic renewal has failed.` })
    })
    socket.setTimeout(5_000, () => socket.destroy(new Error('no reply')))
    socket.on('error', (err) => resolve({ ...check, failing: true, title: `${host} does not answer over HTTPS`, detail: err.message }))
  })
}

async function certificateChecks() {
  if (Date.now() - certificates.at >= HOUR) {
    const hosts = [...new Set([...config.sites, new URL(config.url).hostname])]
    certificates = { at: Date.now(), checks: await Promise.all(hosts.map(certificate)) }
  }
  return certificates.checks
}

export async function notify({ title, body, tab }) {
  const url = `${config.url}/#${new URLSearchParams({ tab, range: '1h' })}`
  const [mailResult, pushResult] = await Promise.allSettled([mail({ subject: title, text: `${body}\n\n${url}` }), push({ title, body, url })])
  if (mailResult.status === 'rejected') console.error('[mail]', mailResult.reason.message)
  if (pushResult.status === 'rejected') console.error('[push]', pushResult.reason.message)
  return {
    mail: mailResult.status === 'fulfilled' ? mailResult.value : 'failed',
    push: pushResult.status === 'fulfilled' ? pushResult.value : { sent: 0, failed: 1 },
  }
}

export function test() {
  return notify({ title: 'Cerbère alert test', body: 'Alerts reach you here.', tab: 'system' })
}

export async function watch({ system, postgres }) {
  try {
    const checks = [
      ...serviceChecks(await services()),
      ...indicatorChecks(SYSTEM, system, { cpus: cpus().length }, 'system'),
      ...indicatorChecks(POSTGRES, postgres, await limits(), 'postgres'),
      ...(await errorChecks()),
      ...(await certificateChecks()),
    ]
    const open = new Map((await query('select key, title, started_at from incidents where resolved_at is null')).map((incident) => [incident.key, incident]))
    const { opened, resolved } = track(checks, open)
    for (const check of opened) {
      await query('insert into incidents (key, title, detail) values ($1, $2, $3) on conflict do nothing', [check.key, check.title, check.detail])
      await notify({ title: `Alert: ${check.title}`, body: check.detail, tab: check.tab })
    }
    for (const check of resolved) {
      const incident = open.get(check.key)
      await query('update incidents set resolved_at = now() where key = $1 and resolved_at is null', [check.key])
      await notify({ title: `Resolved: ${incident.title}`, body: `Back to normal after ${duration(Date.now() - incident.started_at)}.`, tab: check.tab })
    }
  } catch (err) {
    console.error('[alerts]', err)
  }
}
