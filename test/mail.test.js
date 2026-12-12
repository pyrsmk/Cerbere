import assert from 'node:assert/strict'
import { connect, createServer } from 'node:net'
import { test } from 'node:test'
import { converse, message } from '../src/mail.js'

function fakeServer(replies) {
  const received = []
  const server = createServer((socket) => {
    socket.write(replies.shift())
    socket.on('data', (chunk) => {
      received.push(chunk.toString())
      if (replies.length) socket.write(replies.shift())
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, received })))
}

test('a session waits for each reply, multi-line ones included', async () => {
  const { server, received } = await fakeServer(['220 ready\r\n', '250-hello\r\n250-AUTH PLAIN\r\n250 SMTPUTF8\r\n', '221 bye\r\n'])
  await converse(connect(server.address().port, '127.0.0.1'), [
    [null, 220],
    ['EHLO cerbere', 250],
    ['QUIT', 221],
  ])
  server.close()
  assert.deepEqual(received, ['EHLO cerbere\r\n', 'QUIT\r\n'])
})

test('an unexpected reply fails the session', async () => {
  const { server } = await fakeServer(['220 ready\r\n', '535 5.7.8 Username and Password not accepted\r\n'])
  await assert.rejects(
    converse(connect(server.address().port, '127.0.0.1'), [
      [null, 220],
      ['AUTH PLAIN x', 235],
    ]),
    /535 5\.7\.8/,
  )
  server.close()
})

test('a message encodes its subject and body in UTF-8', () => {
  const text = message({ from: 'cerbere@example.com', to: 'admin@example.com', subject: 'Alert: café is down', text: 'Back to normal, café included.', date: new Date(0) })
  assert.match(text, /^Subject: =\?UTF-8\?B\?QWxlcnQ6IGNhZsOpIGlzIGRvd24=\?=$/m)
  assert.match(text, /^Date: Thu, 01 Jan 1970 00:00:00 GMT$/m)
  assert.equal(Buffer.from(text.split('\r\n\r\n')[1].replaceAll('\r\n', ''), 'base64').toString(), 'Back to normal, café included.')
})
