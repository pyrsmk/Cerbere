import { columnChart, lineChart } from './chart.js'
import { levelOf } from './levels.js'

const RANGES = { '1h': '1h', '24h': '24h', '7d': '7d', '30d': '30d', '1y': '1y' }
const REFRESH = 60_000

const formatter = (digits) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: digits })
const number = (v) => formatter(Math.abs(v) < 10 ? 1 : 0).format(v)
const integer = (v) => formatter(0).format(v)
const percent = (v) => `${formatter(v < 0.1 && v > 0 ? 1 : 0).format(v * 100)}%`
const ms = (v) => (v >= 1000 ? `${formatter(1).format(v / 1000)} s` : `${formatter(v < 1 ? 2 : v < 10 ? 1 : 0).format(v)} ms`)

function bytes(v) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = v > 0 ? Math.min(units.length - 1, Math.floor(Math.log(v) / Math.log(1024))) : 0
  return `${formatter(i >= 2 ? 1 : 0).format(v / 1024 ** i)} ${units[i]}`
}

const rate = (v) => `${bytes(v)}/s`

function duration(seconds) {
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  if (days) return `${days}d ${hours}h`
  if (hours) return `${hours}h ${minutes}min`
  return `${minutes} min`
}

const dayTitle = (day, short) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', short ? { day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' })

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const state = { tab: 'system', range: '1h', overview: null, data: null }
const view = document.querySelector('#view')

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1))
  state.tab = params.get('tab') ?? 'system'
  state.range = RANGES[params.get('range')] ? params.get('range') : '1h'
}

function writeHash() {
  history.replaceState(null, '', `#${new URLSearchParams({ tab: state.tab, range: state.range })}`)
}

async function get(path) {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json()
}

async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json()
}

function tile(label, value, sub, kind) {
  const node = el('div', kind && value != null ? `tile tile-${kind}` : 'tile')
  node.append(el('div', 'tile-label', label), el('div', 'tile-value', value ?? '—'))
  if (sub) node.append(el('div', 'tile-sub', sub))
  return node
}

function card(title, sub, { wide = false } = {}) {
  const node = el('section', wide ? 'card wide' : 'card')
  node.append(el('h2', '', title))
  if (sub) node.append(el('p', 'card-sub', sub))
  const body = el('div', 'chart')
  node.append(body)
  return { node, body }
}

const JOB_LABELS = { inactive: 'idle', activating: 'running', failed: 'failed' }
const SERVICE_LABELS = { active: 'active', failed: 'failed', inactive: 'stopped', activating: 'starting', deactivating: 'stopping' }

function status(state_, job) {
  const kind = state_ === 'failed' ? 'critical' : job || state_ === 'active' ? 'good' : 'warning'
  const icon = { good: '✓', warning: '!', critical: '✕' }[kind]
  const label = (job ? JOB_LABELS : SERVICE_LABELS)[state_] ?? state_
  const node = el('span', `status status-${kind}`)
  node.append(el('span', 'status-icon', icon), document.createTextNode(label))
  return node
}

function table(columns, rows) {
  const node = el('table')
  const head = el('tr')
  for (const column of columns) head.append(el('th', column.num ? 'num' : '', column.label))
  node.append(head)
  for (const row of rows) {
    const line = el('tr')
    for (const column of columns) {
      const cell = el('td', column.num ? 'num' : '')
      const value = column.value(row)
      if (value instanceof Node) cell.append(value)
      else cell.textContent = value
      line.append(cell)
    }
    node.append(line)
  }
  return node
}

function ranked(items, empty) {
  if (!items.length) return el('p', 'empty', empty)
  const max = Math.max(...items.map((item) => item.hits))
  const list = el('ol', 'ranked')
  for (const item of items) {
    const row = el('li')
    const track = el('div', 'track')
    const fill = el('div', 'fill')
    fill.style.width = `${(item.hits / max) * 100}%`
    track.append(fill)
    row.append(el('span', 'name', item.key), el('span', 'count', integer(item.hits)), track)
    list.append(row)
  }
  return list
}

const color = (name) => `var(--${name})`
const over = () => `over ${RANGES[state.range]}`

function renderSystem({ now, series, services }) {
  const host = state.overview.host
  const tiles = el('div', 'tiles')
  tiles.append(
    tile('CPU', now?.cpu == null ? null : percent(now.cpu), `${host.cpus} core${host.cpus > 1 ? 's' : ''}`, levelOf('cpu', now)),
    tile('Memory', now ? bytes(now.mem_used) : null, now ? `of ${bytes(now.mem_total)}` : '', levelOf('memory', now)),
    tile('Swap', now ? bytes(now.swap_used) : null, now ? `of ${bytes(now.swap_total)}` : '', levelOf('swap', now)),
    tile('Disk', now ? bytes(now.disk_used) : null, now ? `of ${bytes(now.disk_total)}` : '', levelOf('disk', now)),
    tile('Load', now ? number(now.load) : null, '1-minute average', levelOf('load', now, host)),
    tile('Uptime', duration(host.uptime), host.os ?? ''),
  )

  const cpu = card('CPU', 'Share of busy time')
  const memory = card('Memory', 'Used memory, excluding cache')
  const network = card('Network', 'Average throughput')
  const load = card('Load', 'Processes waiting for the CPU')
  const units = card('Services', null, { wide: true })
  units.body.append(
    table(
      [
        { label: 'Service', value: (s) => s.name },
        { label: 'State', value: (s) => status(s.state, s.job) },
        { label: 'Since', value: (s) => (s.since && s.state === 'active' ? duration((Date.now() - Date.parse(s.since)) / 1000) : '—') },
        { label: 'Memory', num: true, value: (s) => (s.memory == null ? '—' : bytes(s.memory)) },
        { label: 'Restarts', num: true, value: (s) => (s.restarts == null ? '—' : integer(s.restarts)) },
      ],
      services,
    ),
  )

  const cards = el('div', 'cards')
  cards.append(cpu.node, memory.node, network.node, load.node, units.node)
  view.replaceChildren(tiles, cards)

  lineChart(cpu.body, { times: series.t, series: [{ name: 'CPU', values: series.cpu, color: color('series-1') }], format: percent, yMax: 1 })
  lineChart(memory.body, {
    times: series.t,
    series: [{ name: 'Used', values: series.mem_used, color: color('series-1') }],
    format: bytes,
    binary: true,
    yMax: Math.max(0, ...series.mem_total.filter((v) => v != null)),
  })
  lineChart(network.body, {
    times: series.t,
    series: [
      { name: 'Inbound', values: series.rx, color: color('series-1') },
      { name: 'Outbound', values: series.tx, color: color('series-2') },
    ],
    format: rate,
    binary: true,
  })
  lineChart(load.body, { times: series.t, series: [{ name: 'Load', values: series.load, color: color('series-1') }], format: number })
}

function renderSite({ totals, today, active, days, pages, referrers, series }) {
  const tiles = el('div', 'tiles')
  const share = (part) => (totals.requests ? percent(part / totals.requests) : '—')
  tiles.append(
    tile('Active visitors', active == null ? null : integer(active), 'last 5 minutes'),
    tile('Visitors today', integer(today), 'unique visitors'),
    tile('Page views', integer(totals.pages), over()),
    tile('Requests', integer(totals.requests), `${share(totals.bots)} from bots, ${over()}`),
    tile('Server errors', integer(totals.s5), `${share(totals.s5)} of requests`),
    tile('Response time', totals.p95 == null ? null : ms(totals.p95), `worst 95th percentile, ${over()}`),
  )

  const visitors = card('Active visitors', 'Unique visitors over a rolling 5 minutes: traffic peaks')
  const requests = card('Requests per minute', 'Bots included')
  const timing = card('Response time', 'Median and 95th percentile')
  const daily = card('Visitors per day', 'Last 30 days')
  const top = card('Top pages', `Bots excluded, ${over()}`)
  const sources = card('Referrers', `Arrivals from another site, ${over()}`)

  const cards = el('div', 'cards')
  cards.append(visitors.node, requests.node, timing.node, daily.node, top.node, sources.node)
  view.replaceChildren(tiles, cards)

  lineChart(visitors.body, { times: series.t, series: [{ name: 'Active visitors', values: series.active, color: color('series-1') }], format: integer })
  lineChart(requests.body, {
    times: series.t,
    series: [
      { name: 'Successful', values: series.ok, color: color('series-1') },
      { name: 'Client errors (4xx)', values: series.s4, color: color('series-2') },
      { name: 'Server errors (5xx)', values: series.s5, color: color('critical') },
    ],
    format: number,
  })
  lineChart(timing.body, {
    times: series.t,
    series: [
      { name: 'Median', values: series.p50, color: color('series-1') },
      { name: '95th percentile', values: series.p95, color: color('series-2') },
    ],
    format: ms,
  })
  columnChart(daily.body, {
    labels: days.map((d) => d.day),
    values: days.map((d) => d.visitors),
    format: integer,
    title: dayTitle,
    color: color('series-1'),
  })
  top.body.append(ranked(pages, 'No page views in this period.'))
  sources.body.append(ranked(referrers, 'No arrivals from another site in this period.'))
}

function renderPostgres({ now, limits, series, databases, queries }) {
  const tiles = el('div', 'tiles')
  tiles.append(
    tile('Connections', now ? integer(now.connections) : null, now ? `${integer(now.active)} running, of ${integer(limits.connections)}` : '', levelOf('connections', now, limits)),
    tile('Transactions', now?.tps == null ? null : `${number(now.tps)}/s`, 'last minute', levelOf('tps', now)),
    tile('Cache hits', now?.hit_ratio == null ? null : percent(now.hit_ratio), 'last minute', levelOf('cache', now)),
    tile('Total size', now ? bytes(now.size) : null, `${databases.length} database${databases.length > 1 ? 's' : ''}, ${bytes(limits.cache)} cache`, levelOf('size', now, limits)),
  )

  const connections = card('Connections', 'Open and running')
  const tps = card('Transactions per second')
  const cache = card('Cache hits', 'Share of blocks read from memory rather than disk')
  const sizes = card('Databases')
  sizes.body.append(table([{ label: 'Database', value: (d) => d.name }, { label: 'Size', num: true, value: (d) => bytes(d.size) }], databases))
  const slow = card('Most expensive queries', 'Total time since statistics were last reset', { wide: true })
  if (queries) {
    slow.body.append(
      table(
        [
          { label: 'Query', value: (q) => el('code', '', q.query) },
          { label: 'Database', value: (q) => q.database },
          { label: 'Calls', num: true, value: (q) => integer(q.calls) },
          { label: 'Mean', num: true, value: (q) => ms(q.mean) },
          { label: 'Total', num: true, value: (q) => ms(q.total) },
        ],
        queries,
      ),
    )
  } else {
    slow.body.append(el('p', 'empty', 'The pg_stat_statements extension is not installed.'))
  }

  const cards = el('div', 'cards')
  cards.append(connections.node, tps.node, cache.node, sizes.node, slow.node)
  view.replaceChildren(tiles, cards)

  lineChart(connections.body, {
    times: series.t,
    series: [
      { name: 'Open', values: series.connections, color: color('series-1') },
      { name: 'Running', values: series.active, color: color('series-2') },
    ],
    format: number,
  })
  lineChart(tps.body, { times: series.t, series: [{ name: 'Transactions', values: series.tps, color: color('series-1') }], format: number })
  lineChart(cache.body, { times: series.t, series: [{ name: 'Cache hits', values: series.hit_ratio, color: color('series-1') }], format: percent, yMax: 1 })
}

function tabs() {
  return [{ id: 'system', label: 'System' }, { id: 'postgres', label: 'Postgres' }, ...state.overview.sites.map((host) => ({ id: host, label: host }))]
}

function renderBar() {
  const tabList = document.querySelector('#tabs')
  tabList.replaceChildren(
    ...tabs().map(({ id, label }) => {
      const button = el('button', '', label)
      button.setAttribute('role', 'tab')
      button.setAttribute('aria-selected', String(id === state.tab))
      button.addEventListener('click', () => select({ tab: id }))
      return button
    }),
  )
  document.querySelector('#ranges').replaceChildren(
    ...Object.entries(RANGES).map(([id, label]) => {
      const button = el('button', '', label)
      button.setAttribute('aria-pressed', String(id === state.range))
      button.addEventListener('click', () => select({ range: id }))
      return button
    }),
  )
  const { host } = state.overview
  document.querySelector('#host').textContent = [host.name, host.os, `kernel ${host.kernel}`].filter(Boolean).join(' · ')
}

function render() {
  if (!state.data) return
  if (state.tab === 'system') renderSystem(state.data)
  else if (state.tab === 'postgres') renderPostgres(state.data)
  else renderSite(state.data)
}

function dataPath() {
  const range = encodeURIComponent(state.range)
  if (state.tab === 'system') return `/api/system?range=${range}`
  if (state.tab === 'postgres') return `/api/postgres?range=${range}`
  return `/api/site?host=${encodeURIComponent(state.tab)}&range=${range}`
}

let pending = 0

async function load() {
  const ticket = ++pending
  view.classList.add('loading')
  try {
    const [overview, data] = await Promise.all([get('/api/overview'), get(dataPath())])
    if (ticket !== pending) return
    state.overview = overview
    state.data = data
    renderBar()
    render()
    document.querySelector('#updated').textContent = `Updated at ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
  } catch (err) {
    document.querySelector('#updated').textContent = `Update failed: ${err.message}`
  } finally {
    if (ticket === pending) view.classList.remove('loading')
  }
}

function select(change) {
  const tabChanged = change.tab && change.tab !== state.tab
  Object.assign(state, change)
  if (tabChanged) state.data = null
  writeHash()
  if (state.overview) renderBar()
  load()
}

let resizing
window.addEventListener('resize', () => {
  clearTimeout(resizing)
  resizing = setTimeout(render, 150)
})

window.addEventListener('hashchange', () => {
  readHash()
  load()
})

function testReport({ mail, push }) {
  const mailText = { sent: 'email sent', disabled: 'email not configured', failed: 'email failed' }[mail]
  const pushText = push.failed ? 'notification failed' : `${push.sent} notification${push.sent === 1 ? '' : 's'} sent`
  return `Test: ${pushText}, ${mailText}`
}

async function setupAlerts() {
  const button = document.querySelector('#alerts')
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
  const registration = await navigator.serviceWorker.register('/sw.js')
  const label = async () => {
    button.textContent = (await registration.pushManager.getSubscription()) ? 'Test alerts' : 'Enable alerts'
  }
  button.addEventListener('click', async () => {
    button.disabled = true
    try {
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        const { key } = await get('/api/push/key')
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      }
      await post('/api/push/subscribe', subscription)
      button.textContent = testReport(await post('/api/alerts/test', {}))
    } catch (err) {
      button.textContent = Notification.permission === 'denied' ? 'Notifications blocked by the browser' : `Failed: ${err.message}`
    }
    setTimeout(async () => {
      button.disabled = false
      await label()
    }, 4000)
  })
  await label()
  button.hidden = false
}

readHash()
load()
setInterval(load, REFRESH)
setupAlerts()
