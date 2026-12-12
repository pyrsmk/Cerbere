create table if not exists system_minute (
  ts         timestamptz primary key,
  cpu        real,
  iowait     real,
  load       real not null,
  mem_used   bigint not null,
  mem_total  bigint not null,
  swap_used  bigint not null,
  swap_total bigint not null,
  disk_used  bigint not null,
  disk_total bigint not null,
  rx         real,
  tx         real
);

create table if not exists system_hour (like system_minute including all);

create table if not exists web_minute (
  ts       timestamptz not null,
  host     text not null,
  requests integer not null,
  s2       integer not null,
  s3       integer not null,
  s4       integer not null,
  s5       integer not null,
  bytes    bigint not null,
  pages    integer not null,
  bots     integer not null,
  visitors integer not null,
  active   integer not null,
  p50      real,
  p95      real,
  primary key (host, ts)
);

create table if not exists web_hour (like web_minute including all);

create table if not exists web_day (
  host     text not null,
  day      date not null,
  visitors integer not null,
  primary key (host, day)
);

create table if not exists visits (
  host text not null,
  day  date not null,
  hour timestamptz not null,
  hash text not null,
  primary key (host, hour, hash)
);

create index if not exists visits_day on visits (host, day);

create table if not exists top_hour (
  host text not null,
  kind text not null,
  ts   timestamptz not null,
  key  text not null,
  hits integer not null,
  primary key (host, kind, ts, key)
);

create table if not exists salts (
  day   date primary key,
  value text not null
);

create table if not exists pg_minute (
  ts          timestamptz primary key,
  connections integer not null,
  active      integer not null,
  tps         real,
  hit_ratio   real,
  size        bigint not null
);

create table if not exists pg_hour (like pg_minute including all);

create table if not exists incidents (
  id bigserial primary key,
  key text not null,
  title text not null,
  detail text,
  started_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists incidents_open on incidents (key) where resolved_at is null;

create table if not exists settings (
  key text primary key,
  value text not null
);

create table if not exists push_subscriptions (
  endpoint text primary key,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
