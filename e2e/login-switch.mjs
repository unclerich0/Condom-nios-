// Teste pontual: entrar, sair e trocar entre morador, segurança e administração.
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
const ctx = await browser.newContext({
  locale: 'pt-PT', timezoneId: 'Africa/Luanda',
  viewport: { width: 1280, height: 800 },
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));

async function fillLogin(user, pass) {
  await page.locator('form#login input[name=username]').fill(user);
  await page.locator('form#login input[name=password]').fill(pass);
  await page.locator('form#login button[type=submit]').click();
}
async function logout() {
  await page.click('#btn-account');
  await page.waitForSelector('#ac-out');
  await page.click('#ac-out');
  await page.waitForURL('**/?sair=1');
  await page.waitForSelector('form#login');
}
async function meStatus() {
  return page.evaluate(async () => {
    const r = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
    return r.status;
  });
}

let failed = 0;
try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('form#login');

  await fillLogin('ana.silva', 'morador123');
  await page.waitForURL('**/morador');
  await page.waitForSelector('#who-name');
  assert.match(await page.textContent('#who-name'), /Ana Silva/);
  console.log('✔ morador entra e vê o painel');

  await logout();
  assert.equal(await meStatus(), 401);
  console.log('✔ morador termina sessão');

  await fillLogin('seguranca', 'seguranca123');
  await page.waitForURL('**/seguranca');
  await page.waitForSelector('#pending, #navbar');
  assert.match(await page.locator('#navbar, h1, .large-title, .nb-title').first().textContent().catch(async () => page.title()), /Pendent|Portaria|Seguran/i);
  const pendingVisible = await page.locator('#pending').count();
  assert.ok(pendingVisible, 'o painel da portaria montou (#pending)');
  const body = (await page.locator('body').innerText()).trim();
  assert.ok(body.length > 20, 'o painel da segurança não ficou em branco');
  await page.screenshot({ path: `${OUT}/01-painel-seguranca.png` });
  console.log('✔ segurança entra e vê o painel');

  await logout();
  assert.equal(await meStatus(), 401);
  console.log('✔ segurança termina sessão');

  await fillLogin('admin', 'admin123');
  await page.waitForURL('**/admin');
  await page.waitForSelector('#users, #navbar');
  assert.ok(await page.locator('#users, [data-screen=contas]').count(), 'o painel da administração montou');
  console.log('✔ administração entra e vê o painel');

  await page.goto(BASE + '/');
  await page.waitForSelector('form#login');
  await fillLogin('seguranca', 'seguranca123');
  await page.waitForURL('**/seguranca');
  await page.waitForSelector('#pending');
  assert.ok((await page.locator('body').innerText()).trim().length > 20);
  console.log('✔ com a sessão de admin ainda activa, entrar como segurança substitui e abre o painel');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('\npassos de sessão OK');
} catch (e) {
  failed = 1;
  console.error('✖', e.message);
  await page.screenshot({ path: `${OUT}/falhou.png` }).catch(() => {});
} finally {
  await browser.close();
  server.kill('SIGTERM');
  process.exit(failed);
}
