import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import { config } from './config.js'
import { query } from './db.js'

const RECORD_SIZE = 4096
const encode = (value) => Buffer.from(value).toString('base64url')
const derive = (ikm, salt, info, length) => Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from(info), length))

export function encrypt(payload, keys, { salt = randomBytes(16), privateKey } = {}) {
  const ecdh = createECDH('prime256v1')
  if (privateKey) ecdh.setPrivateKey(privateKey)
  else ecdh.generateKeys()
  const userPublic = Buffer.from(keys.p256dh, 'base64url')
  const serverPublic = ecdh.getPublicKey()
  const ikm = derive(
    ecdh.computeSecret(userPublic),
    Buffer.from(keys.auth, 'base64url'),
    Buffer.concat([Buffer.from('WebPush: info\0'), userPublic, serverPublic]),
    32,
  )
  const cipher = createCipheriv('aes-128-gcm', derive(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), derive(ikm, salt, 'Content-Encoding: nonce\0', 12))
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
  const header = Buffer.alloc(21)
  salt.copy(header)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header[20] = serverPublic.length
  return Buffer.concat([header, serverPublic, body])
}

export function token(audience, privateKey, now = Date.now()) {
  const unsigned = `${encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: config.url }))}`
  return `${unsigned}.${encode(sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' }))}`
}

let vapid

async function keys() {
  if (vapid) return vapid
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  await query(`insert into settings (key, value) values ('vapid', $1) on conflict (key) do nothing`, [JSON.stringify(privateKey.export({ format: 'jwk' }))])
  const [{ value }] = await query(`select value from settings where key = 'vapid'`)
  const jwk = JSON.parse(value)
  vapid = {
    privateKey: createPrivateKey({ key: jwk, format: 'jwk' }),
    publicKey: encode(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])),
  }
  return vapid
}

export async function publicKey() {
  return { key: (await keys()).publicKey }
}

export async function subscribe(subscription) {
  const { endpoint, keys: { p256dh, auth } = {} } = subscription ?? {}
  if (!URL.canParse(endpoint) || new URL(endpoint).protocol !== 'https:' || typeof p256dh !== 'string' || typeof auth !== 'string') return null
  await query(
    `insert into push_subscriptions (endpoint, keys) values ($1, $2)
     on conflict (endpoint) do update set keys = excluded.keys`,
    [endpoint, { p256dh, auth }],
  )
  return { ok: true }
}

async function deliver({ endpoint, keys: subscriptionKeys }, payload) {
  const { privateKey, publicKey: key } = await keys()
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${token(new URL(endpoint).origin, privateKey)}, k=${key}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: encrypt(JSON.stringify(payload), subscriptionKeys),
    signal: AbortSignal.timeout(10_000),
  })
  if (res.status === 404 || res.status === 410) await query('delete from push_subscriptions where endpoint = $1', [endpoint])
  else if (!res.ok) throw new Error(`push ${new URL(endpoint).host} ${res.status}: ${await res.text()}`)
}

export async function push(payload) {
  const subscriptions = await query('select endpoint, keys from push_subscriptions')
  const results = await Promise.allSettled(subscriptions.map((subscription) => deliver(subscription, payload)))
  for (const result of results) if (result.status === 'rejected') console.error('[push]', result.reason.message)
  return { sent: results.filter((result) => result.status === 'fulfilled').length, failed: results.filter((result) => result.status === 'rejected').length }
}
