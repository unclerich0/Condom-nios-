'use strict';
const { normalizeAoPhone } = require('./phone');

function config(env = process.env) {
  const sid = String(env.TWILIO_ACCOUNT_SID || '').trim();
  const token = String(env.TWILIO_AUTH_TOKEN || '').trim();
  const smsFrom = String(env.TWILIO_SMS_FROM || '').trim();
  const waFrom = String(env.TWILIO_WHATSAPP_FROM || '').trim();
  const waToken = String(env.WHATSAPP_TOKEN || '').trim();
  const waPhoneId = String(env.WHATSAPP_PHONE_ID || '').trim();
  const twilio = !!(sid && token);
  return {
    twilioSid: sid,
    twilioToken: token,
    smsFrom,
    waFrom,
    waToken,
    waPhoneId,
    sms: twilio && !!smsFrom,
    whatsappTwilio: twilio && !!waFrom,
    whatsappMeta: !!(waToken && waPhoneId),
  };
}

async function postForm(url, fields, headers, fetchImpl) {
  const body = new URLSearchParams(fields).toString();
  const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Falha ao enviar aviso (${res.status}): ${text.slice(0, 180)}`);
  }
  return res;
}

async function sendSms(cfg, to, body, fetchImpl) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${cfg.twilioSid}/Messages.json`;
  const auth = Buffer.from(`${cfg.twilioSid}:${cfg.twilioToken}`).toString('base64');
  await postForm(url, { To: to, From: cfg.smsFrom, Body: body }, { Authorization: `Basic ${auth}` }, fetchImpl);
}

async function sendWhatsAppTwilio(cfg, to, body, fetchImpl) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${cfg.twilioSid}/Messages.json`;
  const auth = Buffer.from(`${cfg.twilioSid}:${cfg.twilioToken}`).toString('base64');
  const from = cfg.waFrom.startsWith('whatsapp:') ? cfg.waFrom : `whatsapp:${cfg.waFrom}`;
  await postForm(url, { To: `whatsapp:${to}`, From: from, Body: body }, { Authorization: `Basic ${auth}` }, fetchImpl);
}

async function sendWhatsAppMeta(cfg, to, body, fetchImpl) {
  const url = `https://graph.facebook.com/v21.0/${cfg.waPhoneId}/messages`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.waToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: to.replace(/^\+/, ''),
      type: 'text',
      text: { body },
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Falha ao enviar WhatsApp (${res.status}): ${text.slice(0, 180)}`);
  }
}

/**
 * Envia SMS ou WhatsApp ao morador. Sem credenciais, apenas regista no log — nunca finge o envio.
 * `fetchImpl` é injectável para os testes.
 */
async function sendChannelMessage({ channel, to, body, env = process.env, fetchImpl = globalThis.fetch }) {
  const ch = String(channel || 'off').toLowerCase();
  if (ch === 'off' || !ch) return { sent: false, reason: 'off' };
  const phone = normalizeAoPhone(to);
  if (!phone) {
    console.log('[aviso] telefone inválido, mensagem não enviada');
    return { sent: false, reason: 'invalid_phone' };
  }
  const text = String(body || '').trim();
  if (!text) return { sent: false, reason: 'empty' };
  const cfg = config(env);

  if (ch === 'sms') {
    if (!cfg.sms) {
      console.log(`[aviso] SMS não enviado (credenciais em falta) para ${phone}: ${text}`);
      return { sent: false, reason: 'disabled' };
    }
    await sendSms(cfg, phone, text, fetchImpl);
    return { sent: true, channel: 'sms', to: phone };
  }

  if (ch === 'whatsapp') {
    if (cfg.whatsappTwilio) {
      await sendWhatsAppTwilio(cfg, phone, text, fetchImpl);
      return { sent: true, channel: 'whatsapp', via: 'twilio', to: phone };
    }
    if (cfg.whatsappMeta) {
      await sendWhatsAppMeta(cfg, phone, text, fetchImpl);
      return { sent: true, channel: 'whatsapp', via: 'meta', to: phone };
    }
    console.log(`[aviso] WhatsApp não enviado (credenciais em falta) para ${phone}: ${text}`);
    return { sent: false, reason: 'disabled' };
  }

  return { sent: false, reason: 'unknown_channel' };
}

module.exports = { config, sendChannelMessage };
