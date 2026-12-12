const above = (value, warning, critical) =>
  value == null || Number.isNaN(value) ? null : value >= critical ? 'critical' : value >= warning ? 'warning' : 'good'

const below = (value, warning, critical) =>
  value == null || Number.isNaN(value) ? null : value < critical ? 'critical' : value < warning ? 'warning' : 'good'

export const INDICATORS = {
  cpu: { label: 'CPU', of: (s) => s.cpu, level: (v) => above(v, 0.7, 0.9) },
  memory: { label: 'Memory', of: (s) => s.mem_used / s.mem_total, level: (v) => above(v, 0.75, 0.9) },
  swap: { label: 'Swap', of: (s) => (s.swap_total ? s.swap_used / s.swap_total : 0), level: (v) => above(v, 0.25, 0.5) },
  disk: { label: 'Disk', of: (s) => s.disk_used / s.disk_total, level: (v) => above(v, 0.75, 0.9) },
  load: { label: 'Load per core', of: (s, host) => s.load / host.cpus, level: (v) => above(v, 0.7, 1) },
  connections: { label: 'Postgres connections', of: (p, limits) => p.connections / limits.connections, level: (v) => above(v, 0.5, 0.8) },
  tps: { label: 'Postgres transactions', of: (p) => p.tps, level: (v) => above(v, 100, 500) },
  cache: { label: 'Postgres cache hits', of: (p) => p.hit_ratio, level: (v) => below(v, 0.99, 0.95) },
  size: { label: 'Postgres database size', of: (p, limits) => p.size / limits.cache, level: (v) => above(v, 0.5, 1) },
}

export const valueOf = (name, sample, context) => (sample ? INDICATORS[name].of(sample, context) : null)

export const levelOf = (name, sample, context) => INDICATORS[name].level(valueOf(name, sample, context))
