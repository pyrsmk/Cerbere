import { randomUUID } from 'node:crypto'
import { connect } from 'node:tls'
import { config } from './config.js'

const word = (text) => `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`

export function message({ from, to, subject, text, date = new Date() }) {
  return [
    `From: ${word('Cerbère')} <${from}>`,
    `To: <${to}>`,
    `Subject: ${word(subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text).toString('base64').match(/.{1,76}/g).join('\r\n'),
  ].join('\r\n')
}

export function converse(socket, steps) {
  return new Promise((resolve, reject) => {
    let buffer = ''
    let step = 0
    const fail = (err) => {
      socket.destroy()
      reject(err)
    }
    socket.setTimeout(15_000, () => fail(new Error('SMTP: no reply')))
    socket.on('error', fail)
    socket.on('data', (chunk) => {
      buffer += chunk
      const reply = buffer.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/)
      if (!reply) return
      const [, expected] = steps[step]
      if (Number(reply[1]) !== expected) return fail(new Error(`SMTP ${buffer.trim().split('\r\n').at(-1)}`))
      buffer = ''
      step += 1
      if (step === steps.length) {
        socket.end()
        return resolve()
      }
      socket.write(`${steps[step][0]}\r\n`)
    })
  })
}

export async function mail({ subject, text }) {
  const { user, password, to } = config.mail
  if (!user || !password) return 'disabled'
  await converse(connect({ host: 'smtp.gmail.com', port: 465, servername: 'smtp.gmail.com' }), [
    [null, 220],
    ['EHLO cerbere', 250],
    [`AUTH PLAIN ${Buffer.from(`\0${user}\0${password}`).toString('base64')}`, 235],
    [`MAIL FROM:<${user}>`, 250],
    [`RCPT TO:<${to}>`, 250],
    ['DATA', 354],
    [`${message({ from: user, to, subject, text })}\r\n.`, 250],
    ['QUIT', 221],
  ])
  return 'sent'
}
