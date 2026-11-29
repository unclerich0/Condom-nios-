'use strict';
process.env.DISABLE_PUSH = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { openDb } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp } = require('../src/app');
const { todayLocal } = require('../src/time');
const { normalizeAoPhone } = require('../src/phone');
const { sendChannelMessage } = require('../src/channel-notify');

const dbs = [];
test.after(async () => {
  await Promise.all(dbs.splice(0).map((db) => db.close()));
});

async function setup() {
  const db = await openDb(':memory:');
  dbs.push(db);
  await seed(db, { withVisits: false });
  const app = await createApp({ db, secureCookies: false });
  return { db, app };
}
async function login(app, username, password) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password });
  assert.equal(res.status, 200, res.body.error);
  return agent;
}

const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQADIQAAAYqf/9k=',
  'base64',
);

test('telefone angolano é normalizado para +244', () => {
  assert.equal(normalizeAoPhone('+244 923 456 101'), '+244923456101');
  assert.equal(normalizeAoPhone('923456101'), '+244923456101');
  assert.equal(normalizeAoPhone('00244923456101'), '+244923456101');
  assert.equal(normalizeAoPhone('0923456101'), '+244923456101');
  assert.equal(normalizeAoPhone('244923456101'), '+244923456101');
  assert.equal(normalizeAoPhone('123'), null);
  assert.equal(normalizeAoPhone(''), null);
});

test('histórico do morador: quem entrou e quando, filtrável por data', async () => {
  const { app, db } = await setup();
  const ana = await login(app, 'ana.silva', 'morador123');
  const sec = await login(app, 'seguranca', 'seguranca123');
  const created = await ana.post('/api/visits').send({ visitor_name: 'Carlos Kiala' });
  assert.equal(created.status, 201);
  await sec.post(`/api/visits/${created.body.id}/arrive`);
  await sec.post(`/api/visits/${created.body.id}/leave`);

  const today = todayLocal();
  const hist = await ana.get(`/api/visits?from=${today}&to=${today}&limit=50`);
  assert.equal(hist.status, 200);
  const row = hist.body.find((v) => v.id === created.body.id);
  assert.ok(row, 'a visita aparece no intervalo de datas');
  assert.equal(row.visitor_name, 'Carlos Kiala');
  assert.ok(row.arrived_at, 'tem hora de entrada');
  assert.ok(row.left_at, 'tem hora de saída');
  assert.equal(row.arrived_by_name, 'Portaria — Turno Dia');
  assert.equal(row.created_by_name, 'Ana Silva');
  assert.equal(row.has_photo, false);

  const empty = await ana.get('/api/visits?from=2000-01-01&to=2000-01-02');
  assert.ok(!empty.body.some((v) => v.id === created.body.id));

  const joao = await login(app, 'joao.santos', 'morador123');
  assert.ok(!(await joao.get('/api/visits')).body.some((v) => v.id === created.body.id));
});

test('preferência de canal na conta: SMS, WhatsApp ou desligado', async () => {
  const { app } = await setup();
  const ana = await login(app, 'ana.silva', 'morador123');
  const me = await ana.get('/api/auth/me');
  assert.equal(me.body.notify_channel, 'off');
  assert.ok(me.body.phone);

  const sms = await ana.patch('/api/auth/preferences').send({ notify_channel: 'sms' });
  assert.equal(sms.status, 200);
  assert.equal(sms.body.notify_channel, 'sms');
  assert.equal((await ana.get('/api/auth/me')).body.notify_channel, 'sms');

  assert.equal((await ana.patch('/api/auth/preferences').send({ notify_channel: 'whatsapp' })).body.notify_channel, 'whatsapp');
  assert.equal((await ana.patch('/api/auth/preferences').send({ notify_channel: 'off' })).body.notify_channel, 'off');
  assert.equal((await ana.patch('/api/auth/preferences').send({ notify_channel: 'pombo' })).status, 400);
});

test('aviso SMS/WhatsApp: sem chaves só escreve no log; com Twilio chama HTTP (mock)', async () => {
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => { logs.push(args.map(String).join(' ')); origLog(...args); };
  try {
    const skipped = await sendChannelMessage({
      channel: 'sms', to: '+244923456101', body: 'A visita chegou', env: {}, fetchImpl: async () => { throw new Error('não devia chamar HTTP'); },
    });
    assert.equal(skipped.sent, false);
    assert.equal(skipped.reason, 'disabled');
    assert.ok(logs.some((l) => /SMS não enviado/.test(l) && /\+244923456101/.test(l)));

    const calls = [];
    const env = {
      TWILIO_ACCOUNT_SID: 'ACtest',
      TWILIO_AUTH_TOKEN: 'token-teste',
      TWILIO_SMS_FROM: '+14155550100',
      TWILIO_WHATSAPP_FROM: 'whatsapp:+14155550100',
    };
    const fetchImpl = async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, status: 201, text: async () => '', json: async () => ({ sid: 'SM1' }) };
    };
    const sent = await sendChannelMessage({ channel: 'sms', to: '923 456 101', body: 'Carlos Kiala chegou', env, fetchImpl });
    assert.equal(sent.sent, true);
    assert.equal(sent.to, '+244923456101');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /api\.twilio\.com\/2010-04-01\/Accounts\/ACtest\/Messages\.json/);
    assert.match(calls[0].opts.body, /To=%2B244923456101/);
    assert.doesNotMatch(JSON.stringify(calls[0]), /token-teste/); // corpo form não inclui o token

    calls.length = 0;
    const wa = await sendChannelMessage({ channel: 'whatsapp', to: '+244923456101', body: 'Está na portaria', env, fetchImpl });
    assert.equal(wa.sent, true);
    assert.equal(wa.via, 'twilio');
    assert.match(calls[0].opts.body, /whatsapp%3A%2B244923456101/);
  } finally {
    console.log = origLog;
  }
});

test('chegada e visitante sem aviso disparam o canal quando o morador o escolhe (HTTP mock)', async () => {
  const { app, db } = await setup();
  const anaId = (await db.get("SELECT id FROM users WHERE username='ana.silva'")).id;
  await db.run("UPDATE users SET notify_channel = 'sms' WHERE id = ?", anaId);

  const prev = {
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_SMS_FROM: process.env.TWILIO_SMS_FROM,
  };
  process.env.TWILIO_ACCOUNT_SID = 'ACtest';
  process.env.TWILIO_AUTH_TOKEN = 'token-teste';
  process.env.TWILIO_SMS_FROM = '+14155550100';
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, body: String(opts.body || '') });
    return { ok: true, status: 201, text: async () => '' };
  };
  try {
    const ana = await login(app, 'ana.silva', 'morador123');
    const sec = await login(app, 'seguranca', 'seguranca123');
    const v = (await ana.post('/api/visits').send({ visitor_name: 'Paulo Mesa' })).body;
    await sec.post(`/api/visits/${v.id}/arrive`);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /twilio\.com/);
    assert.match(calls[0].body, /Paulo\+Mesa/);

    calls.length = 0;
    await sec.post('/api/visits/walkin').send({ resident_id: anaId, visitor_name: 'Entregador' });
    assert.equal(calls.length, 1);
    assert.match(calls[0].body, /portaria|Entregador/);
  } finally {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('foto no check-in: guarda, acesso restrito e retenção', async () => {
  const { app, db } = await setup();
  const ana = await login(app, 'ana.silva', 'morador123');
  const joao = await login(app, 'joao.santos', 'morador123');
  const sec = await login(app, 'seguranca', 'seguranca123');
  const admin = await login(app, 'admin', 'admin123');

  const created = (await ana.post('/api/visits').send({ visitor_name: 'Inês Foto' })).body;
  const arrive = await sec.post(`/api/visits/${created.id}/arrive`).send({ photo: `data:image/jpeg;base64,${JPEG.toString('base64')}` });
  assert.equal(arrive.status, 200, arrive.body.error);
  assert.equal(arrive.body.has_photo, true);
  assert.equal(arrive.body.bytes, undefined);

  const img = await ana.get(`/api/visits/${created.id}/photo`);
  assert.equal(img.status, 200);
  assert.match(img.headers['content-type'], /image\/jpeg/);
  assert.ok(img.body.length > 24);
  assert.equal(img.body[0], 0xff);
  assert.equal(img.body[1], 0xd8);

  assert.equal((await sec.get(`/api/visits/${created.id}/photo`)).status, 200);
  assert.equal((await admin.get(`/api/visits/${created.id}/photo`)).status, 200);
  assert.equal((await joao.get(`/api/visits/${created.id}/photo`)).status, 403);
  assert.equal((await request(app).get(`/api/visits/${created.id}/photo`)).status, 401);

  const audit = (await admin.get('/api/admin/audit')).body;
  assert.ok(audit.some((a) => a.action === 'visit.photo' && a.entity_id === created.id));

  await db.run("UPDATE visit_photos SET created_at = '2000-01-01T00:00:00.000Z' WHERE visit_id = ?", created.id);
  const other = (await ana.post('/api/visits').send({ visitor_name: 'Outra' })).body;
  await sec.post(`/api/visits/${other.id}/arrive`).send({ photo: `data:image/jpeg;base64,${JPEG.toString('base64')}` });
  assert.equal((await ana.get(`/api/visits/${created.id}/photo`)).status, 404);
  assert.equal((await ana.get(`/api/visits/${other.id}/photo`)).status, 200);
  const pruned = (await admin.get('/api/admin/audit')).body;
  assert.ok(pruned.some((a) => a.action === 'visit.photo.prune'));
});
