const list = (value) => (value ?? '').split(',').map((item) => item.trim()).filter(Boolean)

export const config = {
  port: Number(process.env.PORT ?? 3100),
  syslogPort: Number(process.env.SYSLOG_PORT ?? 5140),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres:///cerbere?host=/var/run/postgresql',
  services: list(process.env.SERVICES ?? 'nginx,postgresql'),
  sites: list(process.env.SITES),
  timeZone: process.env.TIME_ZONE ?? 'Europe/Paris',
}
