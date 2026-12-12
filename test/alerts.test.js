import assert from 'node:assert/strict'
import { test } from 'node:test'
import { serviceChecks, track } from '../src/alerts.js'

const check = (failing) => ({ key: 'level:cpu', failing, delay: 3 })

test('an incident opens after its delay of failing minutes, and a good minute resets the count', () => {
  const state = new Map()
  const open = new Set()
  const run = (failing) => track([check(failing)], open, state)
  assert.equal(run(true).opened.length, 0)
  assert.equal(run(true).opened.length, 0)
  assert.equal(run(false).opened.length, 0)
  assert.equal(run(true).opened.length, 0)
  assert.equal(run(true).opened.length, 0)
  assert.equal(run(true).opened.length, 1)
})

test('an open incident resolves after its delay of good minutes', () => {
  const state = new Map()
  const open = new Set(['level:cpu'])
  const run = (failing) => track([check(failing)], open, state)
  assert.equal(run(false).resolved.length, 0)
  assert.equal(run(true).resolved.length, 0)
  assert.equal(run(false).resolved.length, 0)
  assert.equal(run(false).resolved.length, 0)
  assert.deepEqual(run(false).resolved.map((c) => c.key), ['level:cpu'])
})

test('a service fails when stopped or restarting in a loop', () => {
  const history = new Map()
  const unit = (state, restarts) => ({ name: 'umatier', state, detail: 'running', restarts })
  assert.equal(serviceChecks([unit('failed', 0)], history)[0].failing, true)
  assert.equal(serviceChecks([unit('active', 1)], history)[0].failing, false)
  assert.equal(serviceChecks([unit('active', 2)], history)[0].failing, false)
  const [looping] = serviceChecks([unit('active', 3)], history)
  assert.equal(looping.failing, true)
  assert.equal(looping.title, 'umatier keeps restarting')
})
