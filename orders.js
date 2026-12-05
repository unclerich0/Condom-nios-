"use strict";

/*
 * Orders: validation against the menu, server-side prices, and storage.
 *
 * TODO: orders.json lives on the app's disk. On Render's free plan that disk
 * is ephemeral: every redeploy or restart wipes it. Move this to a real
 * database (Postgres) or a persistent disk before real service.
 */

const fs = require("fs");
const path = require("path");

const STATUSES = ["novo", "em preparação", "pronto", "entregue", "cancelado"];
const TYPES = ["entrega", "levantamento"];
const LIMITS = { lines: 30, qty: 20, notes: 140, name: 60, address: 200 };
const DEDUPE_MS = 2 * 60 * 1000;

const ORDERS_FILE = process.env.ORDERS_FILE || path.join(__dirname, "orders.json");
let orders = [];
let diskOk = true;

function fold(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ıİ]/g, "i")
    .replace(/[şŞ]/g, "s")
    .replace(/[ğĞ]/g, "g")
    .replace(/[çÇ]/g, "c")
    .replace(/[öÖ]/g, "o")
    .replace(/[üÜ]/g, "u")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function kz(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " Kz";
}

function load() {
  try {
    const parsed = JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8"));
    orders = Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    orders = [];
  }
}

function persist() {
  if (!diskOk) return;
  try {
    const tmp = ORDERS_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(orders, null, 2));
    fs.renameSync(tmp, ORDERS_FILE);
  } catch (err) {
    diskOk = false; // keep working in memory
    console.error("orders: disk write failed, using memory only");
  }
}

function today(tz) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz || "Africa/Luanda",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const m = {};
  p.forEach(function (x) {
    m[x.type] = x.value;
  });
  return m.year + m.month + m.day;
}

function nextId(tz) {
  const day = today(tz);
  let max = 0;
  orders.forEach(function (o) {
    if (String(o.id).indexOf(day + "-") === 0) {
      max = Math.max(max, parseInt(String(o.id).slice(day.length + 1), 10) || 0);
    }
  });
  return day + "-" + String(max + 1).padStart(3, "0");
}

function findMenuItems(cfg, name) {
  const f = fold(name);
  const out = [];
  if (!f) return out;
  (cfg.menu || []).forEach(function (cat) {
    (cat.dishes || []).forEach(function (d) {
      if (fold(d.name) === f) out.push(d);
    });
  });
  return out;
}

function fail(msg) {
  const e = new Error(msg);
  e.userMessage = msg;
  return e;
}

// raw: {customer:{name,phone}, type, address, items:[{name, variant, qty, sauce, notes, unitPrice?}]}
// Prices always come from the menu; a client unitPrice is only used to tell
// apart two dishes that share a name.
function validateOrder(raw, cfg) {
  if (!raw || typeof raw !== "object") throw fail("Pedido vazio.");
  const items = Array.isArray(raw.items) ? raw.items : [];
  if (!items.length) throw fail("O pedido não tem itens.");
  if (items.length > LIMITS.lines) throw fail("Pedido grande demais.");

  let total = 0;
  const clean = items.map(function (it) {
    it = it || {};
    const name = String(it.name || it.item || "").trim();
    const cands = findMenuItems(cfg, name);
    if (!cands.length) throw fail('Não temos "' + name.slice(0, 60) + '" na ementa.');
    let dish = cands[0];
    if (cands.length > 1 && it.unitPrice != null) {
      const hit = cands.filter(function (d) {
        return d.prices.some(function (p) {
          return p.kz === Number(it.unitPrice);
        });
      })[0];
      if (hit) dish = hit;
    }
    const qty = Math.floor(Number(it.qty));
    if (!(qty >= 1) || qty > LIMITS.qty) throw fail("Quantidade inválida para " + dish.name + ".");

    let price;
    let variant = "";
    const prices = dish.prices || [];
    if (prices.length === 1) {
      price = prices[0];
      variant = price.v || "";
    } else {
      const v = fold(it.variant);
      price = prices.filter(function (p) {
        return p.v && fold(p.v) === v;
      })[0];
      if (!price) {
        throw fail(
          "Falta o tamanho de " + dish.name + " (" + prices.map(function (p) { return p.v; }).join(" ou ") + ")."
        );
      }
      variant = price.v;
    }

    let sauce = "";
    let sauceType = "none";
    if (dish.sauce === "choose") {
      sauceType = "choose";
      const s = fold(it.sauce);
      const opt = (dish.sauceOptions || []).filter(function (o) {
        return fold(o) === s;
      })[0];
      if (!s) throw fail("Falta escolher o molho de " + dish.name + " (" + dish.sauceOptions.join(", ") + ").");
      if (!opt) throw fail('O molho "' + String(it.sauce).slice(0, 40) + '" não existe para ' + dish.name + " (" + dish.sauceOptions.join(", ") + ").");
      sauce = opt;
    } else if (dish.sauce === "included") {
      sauceType = "included";
      sauce = dish.sauceName;
    }

    total += price.kz * qty;
    const row = {
      qty: qty,
      name: dish.name,
      unitPrice: price.kz,
      sauce: sauce,
      sauceType: sauceType,
      notes: String(it.notes || "").replace(/\s+/g, " ").trim().slice(0, LIMITS.notes),
    };
    if (variant) row.variant = variant;
    return row;
  });

  const c = raw.customer || {};
  const cname = String(c.name || "").replace(/\s+/g, " ").trim();
  if (cname.length < 2 || cname.length > LIMITS.name) throw fail("Falta o nome do cliente.");
  // On WhatsApp the number comes with the message, so the phone is optional
  // here: the server fills it from the sender when it has one.
  let phone = String(c.phone || "").trim();
  const digits = phone.replace(/\D/g, "");
  if (!/^[+\d\s()-]{7,20}$/.test(phone) || digits.length < 7 || digits.length > 15) phone = "";
  const type = fold(raw.type) === "entrega" ? "entrega" : fold(raw.type) === "levantamento" ? "levantamento" : null;
  if (!type) throw fail("Diga se é entrega ou levantamento.");
  let address = "";
  if (type === "entrega") {
    address = String(raw.address || "").replace(/\s+/g, " ").trim().slice(0, LIMITS.address);
    if (address.length < 4) throw fail("Falta a morada da entrega.");
  }

  return {
    restaurant: cfg.id,
    customer: { name: cname, phone: phone },
    type: type,
    address: address,
    items: clean,
    total: total,
    currency: "Kz",
  };
}

function signature(o) {
  return JSON.stringify([
    o.restaurant,
    o.customer.phone.replace(/\D/g, "") || o.customer.name.toLowerCase(),
    o.type,
    o.items.map(function (i) {
      return [i.name, i.variant || "", i.qty, i.sauce];
    }),
  ]);
}

// Creates the order, or returns the same one when an identical order from the
// same phone was created in the last two minutes (double-tap, model repeat).
function createOrder(valid, cfg) {
  const sig = signature(valid);
  const now = Date.now();
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i];
    if (now - Date.parse(o.createdAt) > DEDUPE_MS) break;
    if (o.status !== "cancelado" && signature(o) === sig) return { order: o, duplicate: true };
  }
  const order = Object.assign(
    { id: nextId(cfg && cfg.timezone), createdAt: new Date().toISOString() },
    valid,
    { status: "novo" }
  );
  orders.push(order);
  persist();
  return { order: order, duplicate: false };
}

function listOrders(restaurantId) {
  return orders
    .filter(function (o) {
      return !restaurantId || o.restaurant === restaurantId;
    })
    .slice()
    .reverse();
}

function setStatus(id, status) {
  if (STATUSES.indexOf(status) === -1) return { error: "bad_status" };
  const o = orders.filter(function (x) {
    return x.id === id;
  })[0];
  if (!o) return { error: "not_found" };
  o.status = status;
  o.updatedAt = new Date().toISOString();
  persist();
  return { order: o };
}

const TEXT = {
  pt: {
    sauce: "molho ", included: "com ",
    intro: "O seu pedido ficou assim, ", marker: "O seu pedido ficou assim",
    delivery: "Entrega em ", pickup: "Vem levantar ao restaurante.", contact: "Contacto: ",
    total: "Total: ", noFee: " (sem o envio, que a equipa confirma)",
    ask: "Está tudo certo? Posso registar o pedido?",
    done: "Pedido registado! O número é ", team: ". A equipa já o recebeu e ",
    doneDelivery: "confirma consigo a entrega e o envio.",
    donePickup: "avisa quando estiver pronto para levantar no Quarteirão W17.",
  },
  en: {
    sauce: "sauce: ", included: "with ",
    intro: "This is your order, ", marker: "This is your order",
    delivery: "Delivery to ", pickup: "You will pick it up at the restaurant.", contact: "Contact: ",
    total: "Total: ", noFee: " (delivery fee not included, the team will confirm it)",
    ask: "Is everything right? Shall I place the order?",
    done: "Order placed! Your number is ", team: ". The team has it and ",
    doneDelivery: "will confirm the delivery and fee with you.",
    donePickup: "will let you know when it is ready for pickup at Quarteirão W17.",
  },
  fr: {
    sauce: "sauce ", included: "avec ",
    intro: "Voici votre commande, ", marker: "Voici votre commande",
    delivery: "Livraison à ", pickup: "Vous venez la chercher au restaurant.", contact: "Contact : ",
    total: "Total : ", noFee: " (hors frais de livraison, confirmés par l'équipe)",
    ask: "Tout est bon ? Je valide la commande ?",
    done: "Commande enregistrée ! Votre numéro est ", team: ". L'équipe l'a reçue et ",
    doneDelivery: "vous confirmera la livraison et les frais.",
    donePickup: "vous préviendra quand elle sera prête au Quarteirão W17.",
  },
};
function T(lang) {
  return TEXT[lang] || TEXT.pt;
}

function describeItem(i, t) {
  const bits = [];
  if (i.variant) bits.push(i.variant);
  if (i.sauceType === "choose") bits.push(t.sauce + i.sauce);
  else if (i.sauceType === "included") bits.push(t.included + i.sauce);
  if (i.notes) bits.push(i.notes);
  return i.qty + "x " + i.name + (bits.length ? " (" + bits.join(", ") + ")" : "") + " — " + kz(i.unitPrice * i.qty);
}

// Reads like a WhatsApp message: items, total, where it goes, then a plain question.
function summaryText(v, lang) {
  const t = T(lang);
  const items = v.items.map(function (i) {
    return describeItem(i, t);
  });
  const where = v.type === "entrega" ? t.delivery + v.address + "." : t.pickup;
  return [
    t.intro + v.customer.name + ":",
    "",
    items.join("\n"),
    "",
    t.total + kz(v.total) + (v.type === "entrega" ? t.noFee : "") + ".",
    where + (v.customer.phone ? " " + t.contact + v.customer.phone + "." : ""),
    t.ask,
  ].join("\n");
}

// True when a previous bot message is the server-written order summary, in any language.
function isSummary(text) {
  const f = fold(text || "");
  return Object.keys(TEXT).some(function (k) {
    return f.indexOf(fold(TEXT[k].marker)) === 0;
  });
}

function confirmedText(o, lang) {
  const t = T(lang);
  return t.done + o.id + t.team.replace(/^\. /, ". " + t.total + kz(o.total) + ". ") +
    (o.type === "entrega" ? t.doneDelivery : t.donePickup);
}

load();

module.exports = {
  isSummary: isSummary,
  STATUSES: STATUSES,
  TYPES: TYPES,
  validateOrder: validateOrder,
  createOrder: createOrder,
  listOrders: listOrders,
  setStatus: setStatus,
  summaryText: summaryText,
  confirmedText: confirmedText,
  fold: fold,
};
