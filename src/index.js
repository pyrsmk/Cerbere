import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { test } from './alerts.js'
import { overview, postgres, site, system } from './api.js'
import { start } from './collector.js'
import { config } from './config.js'
import { migrate } from './db.js'
import { publicKey, subscribe } from './push.js'
import { listen } from './traffic.js'

const PUBLIC = new URL('../public/', import.meta.url)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
const FILES = new Set(['index.html', 'app.js', 'chart.js', 'levels.js', 'sw.js', 'style.css', 'favicon.svg'])
const MAX_BODY = 16_384

const ROUTES = {
  '/api/overview': () => overview(),
  '/api/system': (params) => system(params.get('range')),
  '/api/site': (params) => site(params.get('host'), params.get('range')),
  '/api/postgres': (params) => postgres(params.get('range')),
  '/api/push/key': () => publicKey(),
}

const ACTIONS = {
  '/api/push/subscribe': (body) => subscribe(body),
  '/api/alerts/test': () => test(),
}

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' })
  res.end(body)
}

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) return null
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || '{}')
  } catch {
    return null
  }
}

async function act(req, res, action) {
  if (!action) return send(res, 404, 'application/json', '{"error":"not found"}')
  if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, 'application/json', '{"error":"json expected"}')
  const body = await readJson(req)
  const data = body && (await action(body))
  data ? send(res, 200, 'application/json', JSON.stringify(data)) : send(res, 400, 'application/json', '{"error":"invalid body"}')
}

async function serve(req, res) {
  const url = new URL(req.url, 'http://localhost')
  if (req.method === 'POST') return act(req, res, ACTIONS[url.pathname])
  const route = ROUTES[url.pathname]
  if (route) {
    const data = await route(url.searchParams)
    return data ? send(res, 200, 'application/json', JSON.stringify(data)) : send(res, 404, 'application/json', '{"error":"not found"}')
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (!FILES.has(file)) return send(res, 404, 'text/plain', 'Not found')
  send(res, 200, TYPES[extname(file)], await readFile(new URL(file, PUBLIC)))
}

if (!config.url) throw new Error('PUBLIC_URL is missing from the configuration')

await migrate()
listen()
await start()

createServer((req, res) =>
  serve(req, res).catch((err) => {
    console.error(`[${req.url}]`, err)
    send(res, 500, 'application/json', JSON.stringify({ error: err.message }))
  }),
).listen(config.port, '127.0.0.1', () => console.log(`Cerbère on http://127.0.0.1:${config.port}`))
