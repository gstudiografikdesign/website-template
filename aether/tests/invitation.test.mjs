import test from 'node:test';
import assert from 'node:assert/strict';
import { check, handle, limited } from '../server/invitation.mjs';

const good = { name: 'Ada Example', email: 'ada@example.com', country: 'Germany', message: '', consent: true, finish: 'Midnight Blue', wheel: 'Satin Black', website: '' };
const env = { ALLOWED_ORIGIN: 'https://aether.example', INVITATION_WEBHOOK_URL: 'https://hook.example/x' };
let n = 0;
const send = (body, { e = env, headers = {}, method = 'POST', ip = `ip${n++}`, fetcher = async () => new Response('', { status: 200 }) } = {}) =>
  handle(new Request('https://api.example/', { method, headers: { origin: 'https://aether.example', 'content-type': 'application/json', ...headers }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }), e, { ip, fetcher });

test('accepts and forwards only known fields', async () => {
  let sent;
  const r = await send({ ...good, admin: true }, { fetcher: async (_, o) => { sent = JSON.parse(o.body); return new Response(''); } });
  assert.equal(r.status, 202);
  assert.equal(sent.admin, undefined); assert.equal(sent.consent, undefined); assert.equal(sent.email, good.email);
});
test('rejects invalid input on the server', () => {
  for (const [k, v] of [['name', ''], ['name', 'a\nBcc: x'], ['email', 'nope'], ['email', 'a b@c.de'], ['country', ''], ['message', 'x'.repeat(601)], ['consent', 'true'], ['finish', '<b>'], ['wheel', null]]) assert.equal(check({ ...good, [k]: v }).errors[k] !== undefined, true, `${k}=${v}`);
  for (const b of [null, [], 'x', 4]) assert.equal(check(b).ok, false);
});
test('guards origin, method, type, size and syntax', async () => {
  assert.equal((await send(good, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await send(good, { e: { INVITATION_WEBHOOK_URL: 'https://x' } })).status, 403);
  assert.equal((await send(null, { method: 'GET' })).status, 405);
  assert.equal((await send(good, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await send('x'.repeat(9000))).status, 413);
  assert.equal((await send('{')).status, 400);
  assert.equal((await send({ ...good, email: '' })).status, 422);
});
test('honeypot is swallowed without forwarding', async () => {
  let hit = false;
  assert.equal((await send({ ...good, website: 'http://spam' }, { fetcher: async () => { hit = true; return new Response(''); } })).status, 202);
  assert.equal(hit, false);
});
test('reports missing configuration and upstream failure', async () => {
  assert.equal((await send(good, { e: { ALLOWED_ORIGIN: env.ALLOWED_ORIGIN } })).status, 503);
  assert.equal((await send(good, { fetcher: async () => new Response('', { status: 500 }) })).status, 502);
  assert.equal((await send(good, { fetcher: async () => { throw new Error('down'); } })).status, 502);
});
test('limits repeated requests', () => {
  const t = 1e9; for (let i = 0; i < 5; i++) assert.equal(limited('a', t), false);
  assert.equal(limited('a', t), true); assert.equal(limited('a', t + 700_000), false);
});
