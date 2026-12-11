import { query } from './db.js'

let previous

const STATS = `
  select sum(numbackends) as connections,
         (select count(*) from pg_stat_activity
           where state = 'active' and backend_type = 'client backend' and pid <> pg_backend_pid()) as active,
         sum(xact_commit + xact_rollback) as xacts,
         sum(blks_hit) as hits,
         sum(blks_read) as reads,
         (select sum(pg_database_size(oid)) from pg_database) as size
    from pg_stat_database
   where datname is not null`

export async function samplePostgres() {
  const [stats] = await query(STATS)
  const at = Date.now()
  const sample = { connections: stats.connections, active: stats.active, tps: null, hit_ratio: null, size: stats.size }
  if (previous) {
    const hits = stats.hits - previous.stats.hits
    const reads = stats.reads - previous.stats.reads
    sample.tps = (stats.xacts - previous.stats.xacts) / ((at - previous.at) / 1000)
    sample.hit_ratio = hits + reads > 0 ? hits / (hits + reads) : null
  }
  previous = { at, stats }
  return sample
}

export function databases() {
  return query(`select datname as name, pg_database_size(oid) as size
                  from pg_database where not datistemplate order by size desc`)
}

export async function limits() {
  const [row] = await query(`select current_setting('max_connections')::int as connections,
                                    pg_size_bytes(current_setting('effective_cache_size')) as cache`)
  return row
}

export async function topQueries() {
  const [installed] = await query(`select 1 from pg_extension where extname = 'pg_stat_statements'`)
  if (!installed) return null
  return query(`
    select d.datname as database, s.query, s.calls,
           s.mean_exec_time as mean, s.total_exec_time as total, s.rows
      from pg_stat_statements s
      join pg_database d on d.oid = s.dbid
     where d.datname <> current_database()
     order by s.total_exec_time desc
     limit 10`)
}
