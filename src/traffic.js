import { createHash } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { config } from './config.js'

const BOTS = /bot|crawl|spider|slurp|curl|wget|python|httpclient|http-client|go-http|okhttp|java\/|libwww|node-fetch|axios|headless|lighthouse|monitor|preview|facebookexternalhit|scan/i
const ACTIVE_MINUTES = 5

let salt = ''
let current = new Map()
const recent = new Map()

const emptyMinute = () => ({
  requests: 0,
  s2: 0,
  s3: 0,
  s4: 0,
  s5: 0,
  bytes: 0,
  pages: 0,
  bots: 0,
  times: [],
  visitors: new Set(),
  top: { page: new Map(), referrer: new Map() },
})

const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1)

const isPage = ({ m, s, u }) =>
  m === 'GET' && ((s >= 200 && s < 300) || s === 304) && !u.startsWith('/api/') && !u.split('/').pop().includes('.')

function externalHost(referrer, host) {
  try {
    const { hostname } = new URL(referrer)
    return hostname && hostname !== host ? hostname.replace(/^www\./, '') : null
  } catch {
    return null
  }
}

export function record(line) {
  if (!config.sites.includes(line.h)) return
  const entry = { ...line, u: line.u.split('?')[0] }
  if (!current.has(entry.h)) current.set(entry.h, emptyMinute())
  const minute = current.get(entry.h)
  minute.requests++
  minute.bytes += entry.b
  minute.times.push(entry.t * 1000)
  const family = Math.floor(entry.s / 100)
  if (family >= 2 && family <= 5) minute[`s${family}`]++
  if (!entry.a || BOTS.test(entry.a)) return void minute.bots++
  minute.visitors.add(createHash('sha256').update(`${salt}|${entry.ip}|${entry.a}`).digest('base64url').slice(0, 16))
  if (!isPage(entry)) return
  minute.pages++
  count(minute.top.page, entry.u)
  const referrer = externalHost(entry.r, entry.h)
  if (referrer) count(minute.top.referrer, referrer)
}

export function useSalt(value) {
  salt = value
}

function percentile(sorted, ratio) {
  if (!sorted.length) return null
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))]
}

export function flush() {
  const finished = current
  current = new Map()
  return config.sites.map((host) => {
    const minute = finished.get(host) ?? emptyMinute()
    const window = [...(recent.get(host) ?? []), minute.visitors].slice(-ACTIVE_MINUTES)
    recent.set(host, window)
    const times = minute.times.sort((a, b) => a - b)
    return {
      host,
      requests: minute.requests,
      s2: minute.s2,
      s3: minute.s3,
      s4: minute.s4,
      s5: minute.s5,
      bytes: minute.bytes,
      pages: minute.pages,
      bots: minute.bots,
      visitors: minute.visitors.size,
      active: new Set(window.flatMap((set) => [...set])).size,
      p50: percentile(times, 0.5),
      p95: percentile(times, 0.95),
      hashes: [...minute.visitors],
      top: minute.top,
    }
  })
}

export function listen() {
  const socket = createSocket('udp4')
  socket.on('message', (message) => {
    const text = message.toString('utf8')
    try {
      record(JSON.parse(text.slice(text.indexOf('{'))))
    } catch (err) {
      console.warn('[traffic] unreadable entry:', err.message)
    }
  })
  socket.bind(config.syslogPort, '127.0.0.1')
}
