const NS = 'http://www.w3.org/2000/svg'
const MARGIN = { top: 12, right: 16, bottom: 26, left: 56 }

function node(tag, attrs = {}, style = {}) {
  const el = document.createElementNS(NS, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  Object.assign(el.style, style)
  return el
}

function html(tag, className, text) {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

function niceStep(raw, binary) {
  if (binary) {
    const unit = 1024 ** Math.floor(Math.log(raw) / Math.log(1024))
    return 2 ** Math.ceil(Math.log2(raw / unit)) * unit
  }
  const exponent = 10 ** Math.floor(Math.log10(raw))
  const fraction = raw / exponent
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * exponent
}

function scale(max, binary = false) {
  const step = niceStep(max > 0 ? max / 4 : binary ? 1024 : 0.25, binary)
  const top = Math.max(step, Math.ceil(max / step) * step)
  const ticks = []
  for (let tick = 0; tick <= top + step / 2; tick += step) ticks.push(tick)
  return { top, ticks }
}

const DAY = 86_400_000

function timeLabel(span) {
  if (span <= 1.5 * DAY) return (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (span <= 62 * DAY) return (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short' })
}

export function fullTime(t, span) {
  const options = span > 2 * DAY ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' }
  return new Date(t).toLocaleString('en-GB', options)
}

function legend(series) {
  const list = html('div', 'legend')
  for (const { name, color } of series) {
    const item = html('span', 'legend-item')
    const key = html('span', 'key')
    key.style.background = color
    item.append(key, document.createTextNode(name))
    list.append(item)
  }
  return list
}

function tooltip(frame) {
  const tip = html('div', 'tooltip')
  tip.hidden = true
  frame.append(tip)
  return {
    show(title, rows, x, y) {
      tip.replaceChildren(html('div', 'tooltip-title', title))
      for (const row of rows) {
        const line = html('div', 'tooltip-row')
        if (row.color) {
          const key = html('span', 'key')
          key.style.background = row.color
          line.append(key)
        }
        line.append(html('strong', '', row.value), html('span', 'tooltip-name', row.name ?? ''))
        tip.append(line)
      }
      tip.hidden = false
      const right = x + 12
      tip.style.left = `${right + tip.offsetWidth > frame.clientWidth ? Math.max(8, x - tip.offsetWidth - 12) : right}px`
      tip.style.top = `${Math.max(0, y - tip.offsetHeight / 2)}px`
    },
    hide() {
      tip.hidden = true
    },
  }
}

function grid(root, ticks, y, width, format) {
  for (const tick of ticks) {
    root.append(node('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), class: tick === 0 ? 'axis' : 'grid' }))
    const label = node('text', { x: MARGIN.left - 8, y: y(tick), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' })
    label.textContent = format(tick)
    root.append(label)
  }
}

function segments(values) {
  const runs = []
  let run = null
  values.forEach((value, i) => {
    if (value == null) return void (run = null)
    if (!run) runs.push((run = []))
    run.push(i)
  })
  return runs
}

export function lineChart(el, { times, series, format, yMax = 0, binary = false, area = series.length === 1, height = 190 }) {
  const width = Math.max(280, el.clientWidth)
  const plot = { w: width - MARGIN.left - MARGIN.right, h: height - MARGIN.top - MARGIN.bottom }
  const values = series.flatMap((s) => s.values).filter((v) => v != null)
  const { top, ticks } = scale(Math.max(yMax, ...values, 0), binary)
  const first = times[0]
  const span = times.at(-1) - first || 1
  const x = (i) => MARGIN.left + ((times[i] - first) / span) * plot.w
  const y = (v) => MARGIN.top + plot.h - (v / top) * plot.h

  const root = node('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img' })
  grid(root, ticks, y, width, format)

  const label = timeLabel(span)
  const count = Math.max(2, Math.min(6, Math.floor(plot.w / 110)))
  for (let k = 0; k < count; k++) {
    const i = Math.round((k / (count - 1)) * (times.length - 1))
    const text = node('text', { x: x(i), y: height - 6, class: 'tick', 'text-anchor': k === 0 ? 'start' : k === count - 1 ? 'end' : 'middle' })
    text.textContent = label(times[i])
    root.append(text)
  }

  for (const { values: points, color } of series) {
    for (const run of segments(points)) {
      const line = run.map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(points[i]).toFixed(1)}`).join('')
      if (area) {
        root.append(node('path', { d: `${line}L${x(run.at(-1)).toFixed(1)},${y(0)}L${x(run[0]).toFixed(1)},${y(0)}Z`, class: 'area' }, { fill: color }))
      }
      root.append(node('path', { d: run.length > 1 ? line : `${line}h0.1`, class: 'line' }, { stroke: color }))
    }
  }

  const cross = node('line', { y1: MARGIN.top, y2: MARGIN.top + plot.h, class: 'cross', visibility: 'hidden' })
  const dots = series.map(({ color }) => node('circle', { r: 4, class: 'dot', visibility: 'hidden' }, { fill: color }))
  const hit = node('rect', { x: MARGIN.left, y: MARGIN.top, width: plot.w, height: plot.h, class: 'hit', tabindex: 0 })
  root.append(cross, ...dots, hit)

  const frame = html('div', 'chart-frame')
  frame.append(root)
  const tip = tooltip(frame)
  let index = null

  function focus(i) {
    index = Math.max(0, Math.min(times.length - 1, i))
    const px = x(index)
    cross.setAttribute('x1', px)
    cross.setAttribute('x2', px)
    cross.setAttribute('visibility', 'visible')
    series.forEach(({ values: points }, k) => {
      const value = points[index]
      dots[k].setAttribute('visibility', value == null ? 'hidden' : 'visible')
      if (value != null) {
        dots[k].setAttribute('cx', px)
        dots[k].setAttribute('cy', y(value))
      }
    })
    const rows = series.map(({ name, values: points, color }) => ({ name: series.length > 1 ? name : '', value: points[index] == null ? '—' : format(points[index]), color: series.length > 1 ? color : null }))
    tip.show(fullTime(times[index], span), rows, px, MARGIN.top + plot.h / 3)
  }

  function blur() {
    index = null
    cross.setAttribute('visibility', 'hidden')
    dots.forEach((dot) => dot.setAttribute('visibility', 'hidden'))
    tip.hide()
  }

  hit.addEventListener('pointermove', (event) => {
    const box = root.getBoundingClientRect()
    const ratio = (event.clientX - box.left - MARGIN.left) / plot.w
    const t = first + ratio * span
    let nearest = 0
    for (let i = 1; i < times.length; i++) if (Math.abs(times[i] - t) < Math.abs(times[nearest] - t)) nearest = i
    focus(nearest)
  })
  hit.addEventListener('pointerleave', blur)
  hit.addEventListener('blur', blur)
  hit.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    focus((index ?? times.length - 1) + (event.key === 'ArrowRight' ? 1 : -1))
  })

  el.replaceChildren(...(series.length > 1 ? [legend(series)] : []), frame)
}

export function columnChart(el, { labels, values, format, title, color, height = 190 }) {
  const width = Math.max(280, el.clientWidth)
  const plot = { w: width - MARGIN.left - MARGIN.right, h: height - MARGIN.top - MARGIN.bottom }
  const { top, ticks } = scale(Math.max(...values, 0))
  const y = (v) => MARGIN.top + plot.h - (v / top) * plot.h
  const band = plot.w / values.length
  const bar = Math.max(2, Math.min(24, band - 2))

  const root = node('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img' })
  grid(root, ticks, y, width, format)

  const frame = html('div', 'chart-frame')
  frame.append(root)
  const tip = tooltip(frame)
  const every = Math.ceil(values.length / Math.max(2, Math.floor(plot.w / 70)))

  values.forEach((value, i) => {
    const left = MARGIN.left + i * band + (band - bar) / 2
    const base = y(0)
    const peak = y(value)
    const r = Math.min(4, bar / 2, base - peak)
    const shape = value > 0
      ? node('path', { d: `M${left},${base}V${peak + r}Q${left},${peak} ${left + r},${peak}H${left + bar - r}Q${left + bar},${peak} ${left + bar},${peak + r}V${base}Z`, class: 'bar' }, { fill: color })
      : null
    if (shape) root.append(shape)
    if ((values.length - 1 - i) % every === 0) {
      const text = node('text', { x: left + bar / 2, y: height - 6, class: 'tick', 'text-anchor': 'middle' })
      text.textContent = title(labels[i], true)
      root.append(text)
    }
    const hit = node('rect', { x: MARGIN.left + i * band, y: MARGIN.top, width: band, height: plot.h, class: 'hit', tabindex: 0 })
    const show = () => {
      shape?.classList.add('active')
      tip.show(title(labels[i]), [{ value: format(value) }], left + bar / 2, Math.min(peak, base - 20))
    }
    const hide = () => {
      shape?.classList.remove('active')
      tip.hide()
    }
    hit.addEventListener('pointerenter', show)
    hit.addEventListener('focus', show)
    hit.addEventListener('pointerleave', hide)
    hit.addEventListener('blur', hide)
    root.append(hit)
  })

  el.replaceChildren(frame)
}
