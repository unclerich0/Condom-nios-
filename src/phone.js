'use strict';

/** Normaliza um telefone angolano para E.164 (+2449xxxxxxxx). Devolve null se inválido. */
function normalizeAoPhone(raw) {
  if (raw == null) return null;
  let d = String(raw).trim();
  if (!d) return null;
  d = d.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.startsWith('244')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  if (/^9\d{8}$/.test(d)) return `+244${d}`;
  return null;
}

module.exports = { normalizeAoPhone };
