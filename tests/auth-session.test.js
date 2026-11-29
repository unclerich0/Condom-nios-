'use strict';
process.env.DISABLE_PUSH = '1';
const crypto = require('crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { openDb } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp } = require('../src/app');

const dbs = [];
test.after(async () => {
  await Promise.all(dbs.splice(0).map((db) => db.close()));
});

async function setup(secureCookies = false) {
  const db = await openDb(':memory:');
  dbs.push(db);
  await seed(db, { withVisits: false });
  const app = await createApp({ db, secureCookies });
  return { db, app };
}

test('logout apaga o cookie com as mesmas opções e /me passa a 401', async () => {
  const { app } = await setup();
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ username: 'ana.silva', password: 'morador123' });
  assert.equal(login.status, 200);
  assert.match((login.headers['set-cookie'] || []).join('\n'), /cv_session=/);
  assert.equal((await agent.get('/api/auth/me')).status, 200);
  assert.match((await agent.get('/api/auth/me')).headers['cache-control'] || '', /no-store/);

  const out = await agent.post('/api/auth/logout');
  assert.equal(out.status, 200);
  const set = (out.headers['set-cookie'] || []).join('\n');
  assert.match(set, /cv_session=/);
  assert.match(set, /Path=\//i);
  assert.match(set, /SameSite=Lax/i);
  assert.match(set, /Expires=/i);
  assert.equal((await agent.get('/api/auth/me')).status, 401);
  assert.equal((await agent.get('/api/auth/me')).status, 401, 'depois de um «reload» continua fora');
});

test('logout em HTTPS inclui a flag Secure no cookie apagado', async () => {
  const { app } = await setup(true);
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ username: 'ana.silva', password: 'morador123' });
  const out = await agent.post('/api/auth/logout');
  const set = (out.headers['set-cookie'] || []).join('\n');
  assert.match(set, /Secure/i);
  assert.match(set, /Path=\//i);
  assert.match(set, /SameSite=Lax/i);
});

test('um novo login no mesmo cliente substitui a sessão anterior', async () => {
  const { app } = await setup();
  const agent = request.agent(app);
  assert.equal((await agent.post('/api/auth/login').send({ username: 'ana.silva', password: 'morador123' })).status, 200);
  assert.equal((await agent.get('/api/auth/me')).body.username, 'ana.silva');
  const next = await agent.post('/api/auth/login').send({ username: 'joao.santos', password: 'morador123' });
  assert.equal(next.status, 200);
  const me = (await agent.get('/api/auth/me')).body;
  assert.equal(me.username, 'joao.santos');
  assert.equal(me.role, 'morador');
  const sec = await agent.post('/api/auth/login').send({ username: 'seguranca', password: 'seguranca123' });
  assert.equal(sec.status, 200);
  assert.equal((await agent.get('/api/auth/me')).body.username, 'seguranca');
  assert.equal((await agent.get('/api/auth/me')).body.role, 'seguranca');
});
