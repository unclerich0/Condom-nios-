// Teste pontual: terminar sessão e trocar de utilizador.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = Number(process.env.E2E_PORT || 3124);
const BASE = `http://localhost:${PORT}`;
const OUT = '/workspace/condo-shots/login-sessao';
fs.mkdirSync(OUT, { recursive: true });
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cv-login-')), 'e2e.db');

const e2eEnv = { ...process.env, PORT: String(PORT), DB_FILE: dbFile, DISABLE_PUSH: '1', SEED: '1' };
delete e2eEnv.DATABASE_URL;
delete e2eEnv.DATABASE_SCHEMA;
delete e2eEnv.SEED_DEMO;
delete e2eEnv.ADMIN_PASSWORD;
const server = spawn(process.execPath, ['src/server.js'], { env: e2eEnv, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
await new Promise((res, rej) => { server.stdout.on('data', (d) => { if (String(d).includes('a correr')) res(); }); setTimeout(() => rej(new Error('servidor não arrancou')), 20000); });

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ locale: 'pt-PT', timezoneId: 'Africa/Luanda' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));

async function fillLogin(user, pass) {
  await page.locator('form#login input[name=username]').fill(user);
  await page.locator('form#login input[name=password]').fill(pass);
  await page.locator('form#login button[type=submit]').click();
}

let failed = 0;
try {
  await page.goto(BASE + '/');
  await page.waitForSelector('form#login');
  await fillLogin('ana.silva', 'morador123');
  await page.waitForURL('**/morador');
  await page.waitForSelector('#who-name');
  assert.match(await page.textContent('#who-name'), /Ana Silva/);

  await page.click('#btn-account');
  await page.waitForSelector('#ac-out');
  await page.click('#ac-out');
  await page.waitForURL('**/?sair=1');
  await page.waitForSelector('form#login');
  await page.reload({ waitUntil: 'networkidle' });
  assert.match(page.url(), /localhost/);
  assert.ok(new URL(page.url()).pathname === '/', 'depois de sair e recarregar fica no ecrã de entrada');
  await page.waitForSelector('form#login');
  const meAfter = await page.evaluate(async () => {
    const r = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
    return r.status;
  });
  assert.equal(meAfter, 401);
  await page.screenshot({ path: `${OUT}/01-depois-de-sair.png` });
  console.log('✔ login A, terminar sessão, recarregar → fica no ecrã de entrada');

  await fillLogin('joao.santos', 'morador123');
  await page.waitForURL('**/morador');
  await page.waitForSelector('#who-name');
  assert.match(await page.textContent('#who-name'), /João Santos/);
  console.log('✔ login B → vê os dados de B');

  await page.goto(BASE + '/');
  await page.waitForSelector('form#login');
  await fillLogin('ana.silva', 'morador123');
  await page.waitForURL('**/morador');
  await page.waitForSelector('#who-name');
  assert.match(await page.textContent('#who-name'), /Ana Silva/);
  assert.doesNotMatch(await page.textContent('#who-name'), /João Santos/);
  await page.screenshot({ path: `${OUT}/02-troca-de-conta.png` });
  console.log('✔ login A com a sessão de B ainda activa → passa a A');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('\n3/3 passos de sessão OK');
} catch (e) {
  failed = 1;
  console.error('✖', e.message);
} finally {
  await browser.close();
  server.kill('SIGTERM');
  process.exit(failed);
}
