import { randomBytes } from 'node:crypto'
import { watch } from './alerts.js'
import { config } from './config.js'
import { query } from './db.js'
import { samplePostgres } from './postgres.js'
import { sampleSystem } from './system.js'
import { flush, useSalt } from './traffic.js'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const SYSTEM = { cpu: 'avg', iowait: 'avg', load: 'avg', mem_used: 'avg', mem_total: 'max', swap_used: 'avg', swap_total: 'max', disk_used: 'max', disk_total: 'max', rx: 'avg', tx: 'avg' }
const POSTGRES = { connections: 'avg', active: 'avg', tps: 'avg', hit_ratio: 'avg', size: 'max' }
const WEB = { requests: 'sum', s2: 'sum', s3: 'sum', s4: 'sum', s5: 'sum', bytes: 'sum', pages: 'sum', bots: 'sum', active: 'max', p50: 'avg', p95: 'max' }

const dayOf = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone }).format(date)

async function insert(table, row) {
  const columns = Object.keys(row)
  await query(
    `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) on conflict do nothing`,
    Object.values(row),
  )
}

function rollup(source, target, aggregates, keys = []) {
  const columns = Object.keys(aggregates)
  const groups = keys.map((_, i) => i + 2)
  return query(
    `insert into ${target} (ts, ${[...keys, ...columns].join(', ')})
     select date_trunc('hour', ts), ${[...keys, ...columns.map((column) => `${aggregates[column]}(${column})`)].join(', ')}
       from ${source} where ts >= $1 group by ${[1, ...groups].join(', ')}
     on conflict (${[...keys, 'ts'].join(', ')}) do update set ${columns.map((column) => `${column} = excluded.${column}`).join(', ')}`,
    [new Date(Math.floor(Date.now() / HOUR) * HOUR - HOUR)],
  )
}

async function refreshSalt() {
  const day = dayOf(new Date())
  await query('insert into salts (day, value) values ($1, $2) on conflict do nothing', [day, randomBytes(16).toString('hex')])
  const [{ value }] = await query('select value from salts where day = $1', [day])
  useSalt(value)
}

async function recordSites(ts, sites) {
  const hour = new Date(Math.floor(ts / HOUR) * HOUR)
  const day = dayOf(ts)
  for (const { hashes, top, ...site } of sites) {
    await insert('web_minute', { ts, ...site })
    if (hashes.length) {
      await query('insert into visits (host, day, hour, hash) select $1, $2, $3, unnest($4::text[]) on conflict do nothing', [site.host, day, hour, hashes])
    }
    for (const [kind, hits] of Object.entries(top)) {
      if (!hits.size) continue
      await query(
        `insert into top_hour (host, kind, ts, key, hits)
         select $1, $2, $3, key, hits from unnest($4::text[], $5::int[]) as t(key, hits)
         on conflict (host, kind, ts, key) do update set hits = top_hour.hits + excluded.hits`,
        [site.host, kind, hour, [...hits.keys()], [...hits.values()]],
      )
    }
  }
}

async function rollupAll() {
  await rollup('system_minute', 'system_hour', SYSTEM)
  await rollup('pg_minute', 'pg_hour', POSTGRES)
  await rollup('web_minute', 'web_hour', { ...WEB, visitors: 'sum' }, ['host'])
  await query(
    `update web_hour h set visitors = v.visitors
       from (select host, hour, count(*) as visitors from visits where hour >= $1 group by host, hour) v
      where h.host = v.host and h.ts = v.hour`,
    [new Date(Math.floor(Date.now() / HOUR) * HOUR - HOUR)],
  )
  await query(
    `insert into web_day (host, day, visitors)
     select host, day, count(distinct hash) from visits where day >= $1::date - 1 group by host, day
     on conflict (host, day) do update set visitors = excluded.visitors`,
    [dayOf(new Date())],
  )
}

async function prune() {
  await query(`delete from system_minute where ts < now() - interval '8 days'`)
  await query(`delete from pg_minute where ts < now() - interval '8 days'`)
  await query(`delete from web_minute where ts < now() - interval '8 days'`)
  await query(`delete from visits where day < current_date - 2`)
  await query(`delete from salts where day < current_date - 2`)
  await query(`delete from top_hour where ts < now() - interval '90 days'`)
  await query(`delete from incidents where resolved_at < now() - interval '1 year'`)
}

async function tick(ts) {
  const [system, postgres] = await Promise.all([sampleSystem(), samplePostgres()])
  const sites = flush()
  await insert('system_minute', { ts, ...system })
  await insert('pg_minute', { ts, ...postgres })
  await recordSites(ts, sites)
  await watch({ system, postgres })
  await rollupAll()
  if (ts.getUTCMinutes() === 0) await prune()
  await refreshSalt()
}

function schedule() {
  const next = Math.ceil((Date.now() + 1) / MINUTE) * MINUTE
  setTimeout(async () => {
    try {
      await tick(new Date(next - MINUTE))
    } catch (err) {
      console.error('[collector]', err)
    }
    schedule()
  }, next - Date.now())
}

export async function start() {
  await refreshSalt()
  await Promise.all([sampleSystem(), samplePostgres()])
  schedule()
}
