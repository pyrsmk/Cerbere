import { config } from './config.js'
import { query } from './db.js'
import { databases, limits, topQueries } from './postgres.js'
import { services } from './services.js'
import { hostInfo } from './system.js'

const RANGES = {
  '1h': { span: '1 hour', bucket: '1 minute', source: 'minute' },
  '24h': { span: '24 hours', bucket: '5 minutes', source: 'minute' },
  '7d': { span: '7 days', bucket: '1 hour', source: 'hour' },
  '30d': { span: '30 days', bucket: '4 hours', source: 'hour' },
  '1y': { span: '365 days', bucket: '1 day', source: 'hour' },
}

const rangeOf = (name) => RANGES[name] ?? RANGES['24h']

async function series(table, range, columns, { host } = {}) {
  const origin = `2000-01-03 00:00 ${config.timeZone}`
  const filter = host ? 'and host = $4' : ''
  const rows = await query(
    `with buckets as (
       select generate_series(date_bin($1::interval, now() - $2::interval, $3::timestamptz), now(), $1::interval) as t
     ), data as (
       select date_bin($1::interval, ts, $3::timestamptz) as t, ${Object.entries(columns).map(([name, sql]) => `${sql} as ${name}`).join(', ')}
         from ${table}_${range.source}
        where ts >= date_bin($1::interval, now() - $2::interval, $3::timestamptz) ${filter}
        group by 1
     )
     select * from buckets left join data using (t) order by t`,
    [range.bucket, range.span, origin, ...(host ? [host] : [])],
  )
  return Object.fromEntries(['t', ...Object.keys(columns)].map((name) => [name, rows.map((row) => (name === 't' ? row.t.getTime() : row[name]))]))
}

async function latest(table) {
  const [row] = await query(`select * from ${table}_minute order by ts desc limit 1`)
  return row ?? null
}

export async function overview() {
  return { host: await hostInfo(), services: await services(), sites: config.sites }
}

export async function system(rangeName) {
  const range = rangeOf(rangeName)
  return {
    now: await latest('system'),
    series: await series('system', range, {
      cpu: 'avg(cpu)',
      iowait: 'avg(iowait)',
      load: 'avg(load)',
      mem_used: 'avg(mem_used)',
      mem_total: 'max(mem_total)',
      swap_used: 'avg(swap_used)',
      disk_used: 'max(disk_used)',
      rx: 'avg(rx)',
      tx: 'avg(tx)',
    }),
    services: await services(),
  }
}

export async function site(host, rangeName) {
  if (!config.sites.includes(host)) return null
  const range = rangeOf(rangeName)
  const perMinute = range.source === 'hour' ? 60 : 1
  const since = `now() - interval '${range.span}'`
  const [[totals], [today], [now], days, pages, referrers, series_] = await Promise.all([
    query(
      `select coalesce(sum(requests), 0) as requests, coalesce(sum(pages), 0) as pages, coalesce(sum(bots), 0) as bots,
              coalesce(sum(s4), 0) as s4, coalesce(sum(s5), 0) as s5, coalesce(sum(bytes), 0) as bytes,
              max(active) as peak, max(p95) as p95
         from web_${range.source} where host = $1 and ts >= ${since}`,
      [host],
    ),
    query(`select visitors from web_day where host = $1 and day = (now() at time zone $2)::date`, [host, config.timeZone]),
    query(`select active from web_minute where host = $1 order by ts desc limit 1`, [host]),
    query(
      `select to_char(d, 'YYYY-MM-DD') as day, coalesce(w.visitors, 0) as visitors
         from generate_series((now() at time zone $2)::date - 29, (now() at time zone $2)::date, interval '1 day') d
         left join web_day w on w.host = $1 and w.day = d::date
        order by d`,
      [host, config.timeZone],
    ),
    query(
      `select key, sum(hits) as hits from top_hour where host = $1 and kind = 'page' and ts >= ${since}
        group by key order by hits desc limit 10`,
      [host],
    ),
    query(
      `select key, sum(hits) as hits from top_hour where host = $1 and kind = 'referrer' and ts >= ${since}
        group by key order by hits desc limit 10`,
      [host],
    ),
    series('web', range, {
      active: 'max(active)',
      ok: `avg(requests - s4 - s5) / ${perMinute}`,
      s4: `avg(s4) / ${perMinute}`,
      s5: `avg(s5) / ${perMinute}`,
      p50: 'avg(p50)',
      p95: 'max(p95)',
    }, { host }),
  ])
  return {
    host,
    totals,
    today: today?.visitors ?? 0,
    active: now?.active ?? null,
    days,
    pages,
    referrers,
    series: series_,
  }
}

export async function postgres(rangeName) {
  const range = rangeOf(rangeName)
  return {
    now: await latest('pg'),
    limits: await limits(),
    series: await series('pg', range, {
      connections: 'avg(connections)',
      active: 'avg(active)',
      tps: 'avg(tps)',
      hit_ratio: 'avg(hit_ratio)',
    }),
    databases: await databases(),
    queries: await topQueries(),
  }
}
