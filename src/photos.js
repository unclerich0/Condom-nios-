'use strict';
const { HttpError } = require('./validate');
const { getSetting, setSetting } = require('./db');
const { nowIso } = require('./time');

const MAX_BYTES = 350 * 1024;

function decodeJpeg(input) {
  if (input == null || input === '') throw new HttpError(400, 'Falta a foto do visitante.');
  if (Buffer.isBuffer(input)) {
    if (input.length < 24 || input[0] !== 0xff || input[1] !== 0xd8) throw new HttpError(400, 'A foto não é um JPEG válido.');
    if (input.length > MAX_BYTES) throw new HttpError(400, 'A foto é demasiado grande (máx. 350 KB).');
    return input;
  }
  const raw = String(input).trim();
  let b64 = raw;
  const data = raw.match(/^data:image\/jpeg;base64,(.+)$/i);
  if (data) b64 = data[1];
  else if (/^data:/i.test(raw)) throw new HttpError(400, 'A foto deve ser uma imagem JPEG.');
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 24 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new HttpError(400, 'A foto não é um JPEG válido.');
  if (buf.length > MAX_BYTES) throw new HttpError(400, 'A foto é demasiado grande (máx. 350 KB).');
  return buf;
}

async function savePhoto(db, visitId, input) {
  const bytes = decodeJpeg(input);
  await db.run('DELETE FROM visit_photos WHERE visit_id = ?', visitId);
  const info = await db.run(
    'INSERT INTO visit_photos(visit_id, mime, bytes) VALUES (?, ?, ?)',
    visitId, 'image/jpeg', bytes,
  );
  return info.lastInsertRowid;
}

async function getPhoto(db, visitId) {
  const row = await db.get('SELECT mime, bytes, created_at FROM visit_photos WHERE visit_id = ?', visitId);
  if (!row) return null;
  const bytes = Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes);
  return { mime: row.mime || 'image/jpeg', bytes, created_at: row.created_at };
}

async function retentionDays(db) {
  const env = Number(process.env.PHOTO_RETENTION_DAYS);
  if (Number.isFinite(env) && env > 0) return Math.floor(env);
  const v = Number(await getSetting(db, 'photo_retention_days'));
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 90;
}

async function pruneExpiredPhotos(db, { audit } = {}) {
  const days = await retentionDays(db);
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const doomed = await db.all('SELECT visit_id FROM visit_photos WHERE created_at < ?', cutoff);
  if (!doomed.length) return 0;
  await db.run('DELETE FROM visit_photos WHERE created_at < ?', cutoff);
  if (audit) await audit(null, 'visit.photo.prune', 'visit_photo', null, { count: doomed.length, days, cutoff });
  return doomed.length;
}

async function setRetentionDays(db, days) {
  const n = Number(days);
  if (!Number.isFinite(n) || n < 1 || n > 3650) throw new HttpError(400, 'A retenção deve ser entre 1 e 3650 dias.');
  await setSetting(db, 'photo_retention_days', String(Math.floor(n)));
  return Math.floor(n);
}

module.exports = { decodeJpeg, savePhoto, getPhoto, pruneExpiredPhotos, retentionDays, setRetentionDays, MAX_BYTES };
