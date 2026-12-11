import { columnChart, lineChart } from './chart.js'

const RANGES = { '1h': '1 h', '24h': '24 h', '7d': '7 j', '30d': '30 j', '1y': '1 an' }
const REFRESH = 60_000

const formatter = (digits) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits })
const number = (v) => formatter(Math.abs(v) < 10 ? 1 : 0).format(v)
const integer = (v) => formatter(0).format(v)
const percent = (v) => `${formatter(v < 0.1 && v > 0 ? 1 : 0).format(v * 100)} %`
const ms = (v) => (v >= 1000 ? `${formatter(1).format(v / 1000)} s` : `${formatter(v < 1 ? 2 : v < 10 ? 1 : 0).format(v)} ms`)

function bytes(v) {
  const units = ['o', 'Ko', 'Mo', 'Go', 'To']
  const i = v > 0 ? Math.min(units.length - 1, Math.floor(Math.log(v) / Math.log(1024))) : 0
  return `${formatter(i >= 2 ? 1 : 0).format(v / 1024 ** i)} ${units[i]}`
}

const rate = (v) => `${bytes(v)}/s`

function duration(seconds) {
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3_600)
  const minutes = Math.floor((seconds % 3_600) / 60)
  if (days) return `${days} j ${hours} h`
  if (hours) return `${hours} h ${minutes} min`
  return `${minutes} min`
}

const dayTitle = (day, short) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', short ? { day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' })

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

const level = (value, warning, critical) =>
  value == null || Number.isNaN(value) ? null : value >= critical ? 'critical' : value >= warning ? 'warning' : 'good'

const levelBelow = (value, warning, critical) =>
  value == null || Number.isNaN(value) ? null : value < critical ? 'critical' : value < warning ? 'warning' : 'good'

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

function status(state_) {
  const kind = state_ === 'active' ? 'good' : state_ === 'failed' ? 'critical' : 'warning'
  const icon = { good: '✓', warning: '!', critical: '✕' }[kind]
  const label = { active: 'actif', failed: 'en échec', inactive: 'arrêté', activating: 'démarrage', deactivating: 'arrêt' }[state_] ?? state_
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
const over = () => `sur ${RANGES[state.range]}`

function renderSystem({ now, series, services }) {
  const host = state.overview.host
  const tiles = el('div', 'tiles')
  tiles.append(
    tile('Processeur', now?.cpu == null ? null : percent(now.cpu), `${host.cpus} cœur${host.cpus > 1 ? 's' : ''}`, level(now?.cpu, 0.7, 0.9)),
    tile('Mémoire', now ? bytes(now.mem_used) : null, now ? `sur ${bytes(now.mem_total)}` : '', now && level(now.mem_used / now.mem_total, 0.75, 0.9)),
    tile('Swap', now ? bytes(now.swap_used) : null, now ? `sur ${bytes(now.swap_total)}` : '', now && level(now.swap_total ? now.swap_used / now.swap_total : 0, 0.25, 0.5)),
    tile('Disque', now ? bytes(now.disk_used) : null, now ? `sur ${bytes(now.disk_total)}` : '', now && level(now.disk_used / now.disk_total, 0.75, 0.9)),
    tile('Charge', now ? number(now.load) : null, 'moyenne sur 1 minute', now && level(now.load / host.cpus, 0.7, 1)),
    tile('En ligne depuis', duration(host.uptime), host.os ?? ''),
  )

  const cpu = card('Processeur', 'Part du temps occupé')
  const memory = card('Mémoire', 'Mémoire utilisée, hors cache')
  const network = card('Réseau', 'Débit moyen')
  const load = card('Charge', 'Processus en attente du processeur')
  const units = card('Services', null, { wide: true })
  units.body.append(
    table(
      [
        { label: 'Service', value: (s) => s.name },
        { label: 'État', value: (s) => status(s.state) },
        { label: 'Depuis', value: (s) => (s.since && s.state === 'active' ? duration((Date.now() - Date.parse(s.since)) / 1000) : '—') },
        { label: 'Mémoire', num: true, value: (s) => (s.memory == null ? '—' : bytes(s.memory)) },
        { label: 'Redémarrages', num: true, value: (s) => (s.restarts == null ? '—' : integer(s.restarts)) },
      ],
      services,
    ),
  )

  const cards = el('div', 'cards')
  cards.append(cpu.node, memory.node, network.node, load.node, units.node)
  view.replaceChildren(tiles, cards)

  lineChart(cpu.body, { times: series.t, series: [{ name: 'Processeur', values: series.cpu, color: color('series-1') }], format: percent, yMax: 1 })
  lineChart(memory.body, {
    times: series.t,
    series: [{ name: 'Utilisée', values: series.mem_used, color: color('series-1') }],
    format: bytes,
    binary: true,
    yMax: Math.max(0, ...series.mem_total.filter((v) => v != null)),
  })
  lineChart(network.body, {
    times: series.t,
    series: [
      { name: 'Entrant', values: series.rx, color: color('series-1') },
      { name: 'Sortant', values: series.tx, color: color('series-2') },
    ],
    format: rate,
    binary: true,
  })
  lineChart(load.body, { times: series.t, series: [{ name: 'Charge', values: series.load, color: color('series-1') }], format: number })
}

function renderSite({ totals, today, active, days, pages, referrers, series }) {
  const tiles = el('div', 'tiles')
  const share = (part) => (totals.requests ? percent(part / totals.requests) : '—')
  tiles.append(
    tile('Visiteurs actifs', active == null ? null : integer(active), '5 dernières minutes'),
    tile("Visiteurs aujourd'hui", integer(today), 'visiteurs distincts'),
    tile('Pages chargées', integer(totals.pages), over()),
    tile('Requêtes', integer(totals.requests), `${share(totals.bots)} de robots, ${over()}`),
    tile('Erreurs serveur', integer(totals.s5), `${share(totals.s5)} des requêtes`),
    tile('Temps de réponse', totals.p95 == null ? null : ms(totals.p95), `pire 95e centile, ${over()}`),
  )

  const visitors = card('Visiteurs actifs', 'Visiteurs distincts sur 5 minutes glissantes : les pics d’affluence')
  const requests = card('Requêtes par minute', 'Robots compris')
  const timing = card('Temps de réponse', 'Médiane et 95e centile')
  const daily = card('Visiteurs par jour', '30 derniers jours')
  const top = card('Pages les plus chargées', `Hors robots, ${over()}`)
  const sources = card('Sites référents', `Arrivées depuis un autre site, ${over()}`)

  const cards = el('div', 'cards')
  cards.append(visitors.node, requests.node, timing.node, daily.node, top.node, sources.node)
  view.replaceChildren(tiles, cards)

  lineChart(visitors.body, { times: series.t, series: [{ name: 'Visiteurs actifs', values: series.active, color: color('series-1') }], format: integer })
  lineChart(requests.body, {
    times: series.t,
    series: [
      { name: 'Réussies', values: series.ok, color: color('series-1') },
      { name: 'Erreurs client (4xx)', values: series.s4, color: color('series-2') },
      { name: 'Erreurs serveur (5xx)', values: series.s5, color: color('critical') },
    ],
    format: number,
  })
  lineChart(timing.body, {
    times: series.t,
    series: [
      { name: 'Médiane', values: series.p50, color: color('series-1') },
      { name: '95e centile', values: series.p95, color: color('series-2') },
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
  top.body.append(ranked(pages, 'Aucune page chargée sur la période.'))
  sources.body.append(ranked(referrers, 'Aucune arrivée depuis un autre site sur la période.'))
}

function renderPostgres({ now, limits, series, databases, queries }) {
  const tiles = el('div', 'tiles')
  tiles.append(
    tile('Connexions', now ? integer(now.connections) : null, now ? `${integer(now.active)} en cours d'exécution, sur ${integer(limits.connections)}` : '', now && level(now.connections / limits.connections, 0.5, 0.8)),
    tile('Transactions', now?.tps == null ? null : `${number(now.tps)} /s`, 'dernière minute', level(now?.tps, 100, 500)),
    tile('Lectures en cache', now?.hit_ratio == null ? null : percent(now.hit_ratio), 'dernière minute', levelBelow(now?.hit_ratio, 0.99, 0.95)),
    tile('Taille totale', now ? bytes(now.size) : null, `${databases.length} base${databases.length > 1 ? 's' : ''}, cache de ${bytes(limits.cache)}`, now && level(now.size / limits.cache, 0.5, 1)),
  )

  const connections = card('Connexions', 'Ouvertes et en cours d’exécution')
  const tps = card('Transactions par seconde')
  const cache = card('Lectures en cache', 'Part des blocs lus en mémoire plutôt que sur disque')
  const sizes = card('Bases')
  sizes.body.append(table([{ label: 'Base', value: (d) => d.name }, { label: 'Taille', num: true, value: (d) => bytes(d.size) }], databases))
  const slow = card('Requêtes les plus coûteuses', 'Temps cumulé depuis la dernière remise à zéro des statistiques', { wide: true })
  if (queries) {
    slow.body.append(
      table(
        [
          { label: 'Requête', value: (q) => el('code', '', q.query) },
          { label: 'Base', value: (q) => q.database },
          { label: 'Appels', num: true, value: (q) => integer(q.calls) },
          { label: 'Moyenne', num: true, value: (q) => ms(q.mean) },
          { label: 'Total', num: true, value: (q) => ms(q.total) },
        ],
        queries,
      ),
    )
  } else {
    slow.body.append(el('p', 'empty', 'L’extension pg_stat_statements n’est pas installée.'))
  }

  const cards = el('div', 'cards')
  cards.append(connections.node, tps.node, cache.node, sizes.node, slow.node)
  view.replaceChildren(tiles, cards)

  lineChart(connections.body, {
    times: series.t,
    series: [
      { name: 'Ouvertes', values: series.connections, color: color('series-1') },
      { name: "En cours d'exécution", values: series.active, color: color('series-2') },
    ],
    format: number,
  })
  lineChart(tps.body, { times: series.t, series: [{ name: 'Transactions', values: series.tps, color: color('series-1') }], format: number })
  lineChart(cache.body, { times: series.t, series: [{ name: 'Lectures en cache', values: series.hit_ratio, color: color('series-1') }], format: percent, yMax: 1 })
}

function tabs() {
  return [{ id: 'system', label: 'Système' }, { id: 'postgres', label: 'Postgres' }, ...state.overview.sites.map((host) => ({ id: host, label: host }))]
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
  document.querySelector('#host').textContent = [host.name, host.os, `noyau ${host.kernel}`].filter(Boolean).join(' · ')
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
    document.querySelector('#updated').textContent = `Mis à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
  } catch (err) {
    document.querySelector('#updated').textContent = `Échec de la mise à jour : ${err.message}`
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

readHash()
load()
setInterval(load, REFRESH)
