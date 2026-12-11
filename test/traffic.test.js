import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.SITES = 'umatier.animi.st'
const { flush, record, useSalt } = await import('../src/traffic.js')

const browser = 'Mozilla/5.0 (Macintosh) Safari/605.1.15'
const hit = (entry) => record({ h: 'umatier.animi.st', s: 200, t: 0.01, b: 100, m: 'GET', u: '/', r: '', a: browser, ip: '1.1.1.1', ...entry })

test('a minute counts requests, pages, bots and visitors per site', () => {
  useSalt('salt')
  hit({})
  hit({ u: '/assets/app.js' })
  hit({ u: '/l/best?ref=x', ip: '2.2.2.2', r: 'https://www.reddit.com/r/umamusume/' })
  hit({ u: '/api/lists', s: 500, t: 0.4 })
  hit({ a: 'Googlebot/2.1', u: '/u/statik', s: 404 })
  hit({ h: 'other.example' })

  const [site] = flush()
  assert.equal(site.host, 'umatier.animi.st')
  assert.equal(site.requests, 5)
  assert.equal(site.s2, 3)
  assert.equal(site.s4, 1)
  assert.equal(site.s5, 1)
  assert.equal(site.bots, 1)
  assert.equal(site.pages, 2)
  assert.equal(site.visitors, 2)
  assert.equal(site.active, 2)
  assert.equal(site.p95, 400)
  assert.deepEqual([...site.top.page], [['/', 1], ['/l/best', 1]])
  assert.deepEqual([...site.top.referrer], [['reddit.com', 1]])
})

test('active visitors span the last five minutes', () => {
  hit({ ip: '3.3.3.3' })
  const [site] = flush()
  assert.equal(site.visitors, 1)
  assert.equal(site.active, 3)
  for (let i = 0; i < 5; i++) flush()
  assert.equal(flush()[0].active, 0)
})
