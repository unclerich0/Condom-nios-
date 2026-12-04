(function (global) {
  "use strict";

  var ORDER_URL = "https://chef-burger-kilamba.onrender.com/ementa.html";
  var PHONE_BIG = "+244 925 918 468";
  var TZ = "Africa/Luanda";
  var MAX_PEOPLE = 12;

  var WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  var WEEKDAYS_PT = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  var MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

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

  function tokens(s) {
    return fold(s).split(" ").filter(function (t) { return t.length; });
  }

  function dist(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var v = [];
    for (var j = 0; j <= b.length; j++) v[j] = j;
    for (var i = 0; i < a.length; i++) {
      var prev = i;
      v[0] = i + 1;
      for (var k = 0; k < b.length; k++) {
        var next = a[i] === b[k] ? prev : Math.min(prev, v[k], v[k + 1]) + 1;
        prev = v[k + 1];
        v[k + 1] = next;
      }
    }
    return v[b.length];
  }

  function fuzzyEq(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.charAt(0) === "h" && a.slice(1) === b && a.length >= 4) return true;
    if (b.charAt(0) === "h" && b.slice(1) === a && b.length >= 4) return true;
    var d = dist(a, b);
    var m = Math.max(a.length, b.length);
    var n = Math.min(a.length, b.length);
    if (m - n > 2) return false;
    if (m <= 3) return false;
    if (a.charAt(0) !== b.charAt(0)) return false;
    if (m <= 7) return d <= 1;
    return d <= 2;
  }

  function hasWord(toks, word) {
    var w = fold(word);
    for (var i = 0; i < toks.length; i++) {
      if (toks[i] === w) return true;
      if (w.charAt(0) === "h" && toks[i] === w.slice(1) && w.length >= 4) return true;
      if (toks[i].charAt(0) === "h" && w === toks[i].slice(1) && w.length >= 4) return true;
      if (w.length > 5 && fuzzyEq(toks[i], w)) return true;
    }
    return false;
  }

  function hasAny(toks, words) {
    for (var i = 0; i < words.length; i++) {
      if (hasWord(toks, words[i])) return true;
    }
    return false;
  }

  function includesFold(hay, needle) {
    var h = fold(hay);
    var n = fold(needle);
    if (!n) return false;
    if (n.length >= 5 && h.indexOf(n) !== -1) return true;
    var ht = tokens(hay);
    var nt = tokens(needle);
    if (!nt.length) return false;
    var hits = 0;
    for (var i = 0; i < nt.length; i++) {
      var ok = false;
      for (var j = 0; j < ht.length; j++) {
        if (fuzzyEq(ht[j], nt[i]) || (nt[i].length >= 4 && ht[j].indexOf(nt[i]) !== -1)) {
          ok = true;
          break;
        }
      }
      if (ok) hits++;
    }
    return hits === nt.length;
  }

  function kz(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " Kz";
  }

  function priceText(dish) {
    var ps = dish.prices || [];
    if (!ps.length) return "";
    if (ps.length === 1) {
      return (ps[0].v ? ps[0].v + " · " : "") + kz(ps[0].kz);
    }
    return ps.map(function (p) {
      return (p.v ? p.v + " " : "") + kz(p.kz);
    }).join(" / ");
  }

  function now() {
    var parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    var wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[map.weekday] || 0;
    return {
      y: +map.year,
      m: +map.month,
      d: +map.day,
      h: +map.hour,
      min: +map.minute,
      wd: wd,
      minutes: (+map.hour) * 60 + (+map.minute)
    };
  }

  function closeMin(wd) {
    return (wd === 0 || wd >= 5) ? 23 * 60 + 30 : 22 * 60 + 30;
  }

  function openStatus() {
    var t = now();
    var open = 8 * 60;
    var close = closeMin(t.wd);
    var isOpen = t.minutes >= open && t.minutes < close;
    var hh = function (mins) {
      var h = Math.floor(mins / 60);
      var m = mins % 60;
      return String(h).padStart(2, "0") + "h" + String(m).padStart(2, "0");
    };
    return {
      isOpen: isOpen,
      closeLabel: hh(close),
      openLabel: "08h00",
      weekday: WEEKDAYS_PT[t.wd],
      t: t
    };
  }

  function hoursReply() {
    var st = openStatus();
    var first = st.isOpen
      ? "Sim, ainda estamos abertos hoje até às " + st.closeLabel + "."
      : (st.t.minutes < 8 * 60
        ? "Ainda não abrimos. Hoje, " + st.weekday + ", abrimos às 08h00 e fechamos às " + st.closeLabel + "."
        : "Já fechámos por hoje. Abrimos amanhã às 08h00.");
    return first + " Segunda a quinta, 08h00–22h30; sexta a domingo, 08h00–23h30. O matabicho é até às 14h00.";
  }

  function deliveryReply() {
    return "Entregamos e também pode vir buscar ao Quarteirão W17, na Centralidade do Kilamba. Diga a zona e a morada no pedido; a equipa confirma se chega aí e quanto custa o envio.";
  }

  function placeReply() {
    return "Estamos no Quarteirão W17, Centralidade do Kilamba, em Luanda. Aberto todos os dias desde as 08h00.";
  }

  function orderReply() {
    return {
      text: "Os pedidos fazem-se no nosso site — eu não os fecho aqui no chat. Toque no link, escolha os pratos e a equipa confirma.",
      link: { href: ORDER_URL, label: "Abrir a ementa para pedir" }
    };
  }

  var CAT_ALIASES = {
    hamburgueres: ["hamburguer", "hamburgueres", "hamburger", "burger", "burguer", "burgers", "xamburguer"],
    pizzas: ["pizza", "pizzas", "piza", "pizzaria"],
    grelhados: ["grelhado", "grelhados", "grelhada", "churrasco", "kofte", "kofta", "espeta"],
    faita: ["faita", "fajita", "fajitas", "faitas"],
    esparguete: ["esparguete", "espargueti", "spaghetti", "massa", "macarrao"],
    meze: ["meze", "entrada", "entradas", "humus", "hummus"],
    matabicho: ["matabicho", "pequeno almoco", "pequeno almoço", "breakfast", "omelete", "torrada", "sopa"],
    sobremesas: ["sobremesa", "sobremesas", "doce", "doces", "cheesecake", "sobremesa"],
    "bebidas-quentes": ["cafe", "cha", "cay", "sumo natural", "galão", "galao", "expresso", "limonada turca"],
    "bebidas-frias": ["bebida", "bebidas", "refrigerante", "coca", "fanta", "sprite", "agua", "milkshake", "batido"]
  };

  function findCategory(text) {
    var f = fold(text);
    var menu = global.MENU || [];
    var i, c, aliases;
    for (i = 0; i < menu.length; i++) {
      c = menu[i];
      if (includesFold(f, c.title) || includesFold(f, c.id.replace(/-/g, " "))) return c;
      aliases = CAT_ALIASES[c.id] || [];
      for (var j = 0; j < aliases.length; j++) {
        if (includesFold(f, aliases[j])) return c;
      }
    }
    return null;
  }

  function scoreDish(text, dish) {
    var ft = tokens(text);
    var dn = tokens(dish.name);
    if (!dn.length || !ft.length) return 0;
    var hits = 0;
    var i, j;
    for (i = 0; i < dn.length; i++) {
      var stop = dn[i] === "de" || dn[i] === "com" || dn[i] === "e" || dn[i] === "da" || dn[i] === "do";
      if (stop) continue;
      for (j = 0; j < ft.length; j++) {
        if (fuzzyEq(ft[j], dn[i]) || (dn[i].length >= 4 && (ft[j].indexOf(dn[i]) !== -1 || dn[i].indexOf(ft[j]) !== -1 && ft[j].length >= 4))) {
          hits++;
          break;
        }
      }
    }
    var content = dn.filter(function (w) {
      return w !== "de" && w !== "com" && w !== "e" && w !== "da" && w !== "do";
    });
    if (!content.length) return 0;
    var ratio = hits / content.length;
    var nameFold = fold(dish.name);
    var textToks = ft;
    var exactName = nameFold.length >= 5
      ? fold(text).indexOf(nameFold) !== -1
      : textToks.indexOf(nameFold) !== -1;
    if (exactName) return 1;
    if (hits === 0) return 0;
    if (content.length === 1 && hits === 1) return 0.9;
    return ratio;
  }

  function findDishes(text, limit) {
    var menu = global.MENU || [];
    var scored = [];
    menu.forEach(function (c) {
      c.dishes.forEach(function (d) {
        var s = scoreDish(text, d);
        if (s >= 0.6) scored.push({ dish: d, cat: c, score: s });
      });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, limit || 3);
  }

  function dishLine(d) {
    var line = d.name + " — " + priceText(d);
    if (d.desc) line += "\n" + d.desc + ".";
    return line;
  }

  function listCategory(cat) {
    var intro = cat.intro ? cat.intro + "\n\n" : "";
    var lines = cat.dishes.map(function (d) {
      return "• " + d.name + " — " + priceText(d);
    });
    var note = "";
    if (cat.id === "pizzas") {
      note = "\n\nA carta dá dois preços por pizza; a equipa confirma o tamanho.";
    }
    return intro + lines.join("\n") + note;
  }

  function categoriesOverview() {
    var menu = global.MENU || [];
    var lines = menu.map(function (c) {
      var min = Infinity;
      c.dishes.forEach(function (d) {
        d.prices.forEach(function (p) { if (p.kz < min) min = p.kz; });
      });
      return "• " + c.title + " — desde " + kz(min);
    });
    return "A carta tem " + menu.reduce(function (n, c) { return n + c.dishes.length; }, 0) +
      " pratos, todos halal. Toque numa parte ou escreva o que apetece:\n\n" + lines.join("\n");
  }

  var INTENT_RULES = [
    { id: "hello", words: ["ola", "oi", "olá", "bom", "boa", "eai", "hey", "hello", "tudo"], phrases: ["bom dia", "boa tarde", "boa noite", "tudo bem", "como estas", "como esta"] },
    { id: "thanks", words: ["obrigado", "obrigada", "obg", "valeu", "agradeço", "agradecido", "grato"], phrases: ["muito obrigado", "muito obrigada"] },
    { id: "bye", words: ["tchau", "adeus", "xau", "bye", "ate"], phrases: ["ate ja", "ate logo", "fica bem"] },
    { id: "hours", words: ["horario", "aberto", "abertos", "abre", "fecham", "fecha", "fechado", "funcionam", "funcionando"], phrases: ["que horas", "ta aberto", "esta aberto", "ainda aberto", "ainda estao", "ja fecharam", "ja fechou", "hora de fecho"] },
    { id: "delivery", words: ["entrega", "entregam", "entregar", "delivery", "envio", "estafeta", "motoqueiro"], phrases: ["levam a casa", "levam em casa", "levam no", "mandam a casa", "taxa de entrega", "fazem entrega", "para levar", "para levantar", "take away", "takeaway"] },
    { id: "place", words: ["onde", "morada", "localizacao", "local", "mapa", "kilamba", "quarteirao", "w17", "endereco"], phrases: ["como chegar", "fica onde", "voces ficam"] },
    { id: "reserve", words: ["reservar", "reserva", "reservas", "mesa", "marcar", "agendar"], phrases: ["quero mesa", "marcar mesa", "reservar mesa", "tem mesa", "tem vaga"] },
    { id: "order", words: ["pedir", "pedido", "pedidos", "encomendar", "encomenda", "comprar"], phrases: ["fazer pedido", "quero pedir", "quero um", "quero uma", "vou querer", "manda um", "podes mandar", "pode mandar", "para pedir"] },
    { id: "menu", words: ["ementa", "cardapio", "menu", "carta", "pratos", "comer", "comem"], phrases: ["o que tem", "o que teem", "o que voces tem", "mandem a ementa", "mostra a ementa", "ver a ementa"] },
    { id: "price", words: ["preco", "precos", "custa", "custam", "quanto", "valor", "valores"], phrases: ["quanto e", "quanto custa", "quanto fica", "qual o preco"] },
    { id: "allergen", words: ["alergia", "alergico", "alergica", "alergenio", "alergenios", "gluten", "amendoim", "lactose", "intolerancia", "intolerante"], phrases: ["sou alergico", "sou alergica", "tem gluten", "tem lactose", "tem amendoim", "tem nozes"] },
    { id: "complaint", words: ["reclamacao", "reclamar", "gerente", "pessimo", "horrivel", "estrago", "estragado", "devolver", "reembolso"], phrases: ["veio fria", "veio frio", "comida fria", "muito atraso", "nao gostei", "esta frio", "quero o gerente", "falar com o gerente"] },
    { id: "human", words: ["atendente", "humano", "operador"], phrases: ["falar com alguem", "falar com uma pessoa", "passar a uma pessoa", "passar a pessoa", "atendente humano", "falar com o gerente"] },
    { id: "halal", words: ["halal", "hallal", "haram", "porco"], phrases: ["e halal", "comida halal"] }
  ];

  function detectIntents(text) {
    var f = fold(text);
    var toks = tokens(text);
    var found = [];
    INTENT_RULES.forEach(function (rule) {
      var hit = false;
      if (rule.phrases) {
        for (var i = 0; i < rule.phrases.length; i++) {
          if (f.indexOf(fold(rule.phrases[i])) !== -1) { hit = true; break; }
        }
      }
      if (!hit && rule.words && hasAny(toks, rule.words)) hit = true;
      if (hit) found.push(rule.id);
    });
    // "boa noite" should not fire hours just because of nothing; hours needs open/close words — already handled
    // greeting noise: "bom dia" includes bom — hello ok
    if (found.indexOf("hello") !== -1 && toks.length > 6) {
      // keep hello only if it really starts as a greeting
      var start = f.slice(0, 20);
      if (!/^(ola|oi|bom dia|boa tarde|boa noite|tudo bem|hey|hello)\b/.test(start)) {
        found = found.filter(function (id) { return id !== "hello"; });
      }
    }
    return found;
  }

  function extractPeople(text) {
    var f = fold(text);
    var m = f.match(/(\d{1,2})\s*(pessoas|pessoa|pax|lugs|lugares)/);
    if (m) return +m[1];
    m = f.match(/(?:somos|para|vamos|seremos|vindo|ficamos|somos uns?)\s*(\d{1,2})/);
    if (m) return +m[1];
    if (/\b(casal|nos dois|so dois|apenas dois|so 2)\b/.test(f)) return 2;
    if (/\b(eu sozinho|so eu|apenas eu|uma pessoa)\b/.test(f)) return 1;
    return null;
  }

  function extractTime(text) {
    var f = fold(text);
    var m = f.match(/\b(\d{1,2})\s*h(?:oras)?\s*(\d{2})?\b/);
    if (!m) m = f.match(/\b(\d{1,2})[:\.](\d{2})\b/);
    var h, min = 0;
    if (m) {
      h = +m[1];
      min = m[2] ? +m[2] : 0;
    } else if (/\bmeio dia\b/.test(f) || /\b12 horas\b/.test(f)) {
      h = 12; min = 0;
    } else {
      m = f.match(/\b(\d{1,2})\s+da\s+(manha|tarde|noite|madrugada)\b/);
      if (!m) return null;
      h = +m[1];
      if (m[2] === "tarde" && h < 12) h += 12;
      if (m[2] === "noite" && h < 12) h += 12;
      if (m[2] === "madrugada" && h === 12) h = 0;
    }
    if (h === 24) h = 0;
    if (h > 23 || min > 59) return null;
    return String(h).padStart(2, "0") + "h" + String(min).padStart(2, "0");
  }

  function parseDateParts(y, m, d) {
    return { y: y, m: m, d: d };
  }

  function addDays(t, n) {
    var dt = new Date(Date.UTC(t.y, t.m - 1, t.d + n));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function weekdayOf(p) {
    return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  }

  function extractDate(text) {
    var f = fold(text);
    var t = now();
    var today = { y: t.y, m: t.m, d: t.d };
    if (/\bhoje\b/.test(f)) return today;
    if (/\bamanha\b/.test(f)) return addDays(today, 1);
    if (/\bdepois de amanha\b/.test(f)) return addDays(today, 2);
    var i, name, idx;
    for (i = 0; i < WEEKDAYS.length; i++) {
      name = WEEKDAYS[i];
      if (new RegExp("\\b" + name + "( feira)?\\b").test(f)) {
        var delta = (i - t.wd + 7) % 7;
        if (delta === 0 && !/\bhoje\b/.test(f)) delta = 7; // "sábado" ahead if not today-named as hoje
        // If they say the weekday and it's today, prefer today when also "hoje" else next week only if already past closing? Keep same-day if still ahead.
        if (delta === 0) return today;
        if (i === t.wd) {
          // phrase is today's weekday without hoje — treat as today
          return today;
        }
        return addDays(today, delta === 0 ? 7 : delta);
      }
    }
    var m = f.match(/\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/);
    if (m) {
      var d = +m[1], mo = +m[2], y = m[3] ? +m[3] : t.y;
      if (y < 100) y += 2000;
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return parseDateParts(y, mo, d);
    }
    m = f.match(/\b(?:dia\s+)?(\d{1,2})\s+de\s+([a-z]+)\b/);
    if (m) {
      idx = MONTHS.indexOf(fold(m[2]).replace("marco", "marco"));
      // março folds to marco
      if (idx === -1 && fold(m[2]) === "marco") idx = 2;
      if (idx >= 0) {
        var year = t.y;
        if (idx + 1 < t.m || (idx + 1 === t.m && +m[1] < t.d)) year++;
        return parseDateParts(year, idx + 1, +m[1]);
      }
    }
    return null;
  }

  function formatDate(p) {
    var wd = weekdayOf(p);
    return WEEKDAYS_PT[wd] + ", " + String(p.d).padStart(2, "0") + "/" + String(p.m).padStart(2, "0");
  }

  function timeOk(date, timeLabel) {
    if (!date || !timeLabel) return { ok: true };
    var parts = timeLabel.match(/(\d{2})h(\d{2})/);
    if (!parts) return { ok: true };
    var minutes = +parts[1] * 60 + +parts[2];
    var wd = weekdayOf(date);
    if (minutes < 8 * 60) return { ok: false, reason: "Só abrimos às 08h00." };
    if (minutes >= closeMin(wd)) return { ok: false, reason: "Nesse dia fechamos às " + String(Math.floor(closeMin(wd) / 60)).padStart(2, "0") + "h" + String(closeMin(wd) % 60).padStart(2, "0") + "." };
    return { ok: true };
  }

  function extractName(text) {
    var raw = String(text || "").trim();
    var m = raw.match(/(?:chamo-?me|meu nome e|meu nome é|sou a|sou o|sou|nome[:\s]+)\s*([A-Za-zÀ-ÿ'\- ]{2,40})/i);
    if (m && !notAName(m[1])) return cleanName(m[1]);
    return null;
  }

  // Intent/command phrases, questions and "don't know" answers are never a name.
  var NOT_NAME = /\b(quero|queria|gostaria|preciso|pode|podes|posso|reserv\w*|marc\w*|mesa|agend\w*|ementa|menu|horario|entreg\w*|pedido|pedir|pessoa\w*|hoje|amanha|sim|nao|ok|ola|oi|bom|boa|tudo|bem|obrigad\w*|cancel\w*|alter\w*|confirm\w*|sei|talvez|qualquer|depois|duvida|ajuda|quanto|onde|quando|como|qual|que)\b/;
  function notAName(s) {
    var raw = String(s || "").trim();
    if (!raw || /\?/.test(raw)) return true;
    return NOT_NAME.test(fold(raw));
  }

  function maybeBareName(text, awaitingName) {
    if (!awaitingName) return null;
    var raw = String(text || "").trim();
    if (!/^[A-Za-zÀ-ÿ'\-]+(?:\s+[A-Za-zÀ-ÿ'\-]+){0,3}$/.test(raw) || raw.length > 40) return null;
    var f = fold(raw);
    if (notAName(raw)) return null;
    return extractName(raw) || cleanName(raw);
  }

  function cleanName(s) {
    return s.replace(/[.!?]+$/g, "").replace(/\s+/g, " ").trim().split(" ").map(function (w) {
      if (!w) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(" ");
  }

  function reservationSummary(r) {
    var bits = [];
    if (r.nome) bits.push(r.nome);
    if (r.date) bits.push(formatDate(r.date));
    if (r.time) bits.push("às " + r.time);
    if (r.pessoas) bits.push(r.pessoas === 1 ? "1 pessoa" : r.pessoas + " pessoas");
    return bits.join(", ");
  }

  function missingReservation(r) {
    if (!r.nome) return "nome";
    if (!r.date) return "date";
    if (!r.time) return "time";
    if (!r.pessoas) return "pessoas";
    return null;
  }

  function askMissing(field) {
    if (field === "nome") return "A reserva fica em que nome?";
    if (field === "date") return "Para que dia? Pode dizer hoje, amanhã, ou o dia da semana.";
    if (field === "time") return "A que horas? Por exemplo, 19h00.";
    if (field === "pessoas") return "Para quantas pessoas? Até 12 por reserva.";
    return "";
  }

  function helpMissing(field, n) {
    var st = openStatus();
    var tail = n > 1 ? " Se preferir, diga \"cancelar\" e marcamos noutra altura." : "";
    if (field === "nome") return (n > 1 ? "Basta o primeiro nome, por exemplo: Ana." : "Sem problema. Só preciso de um nome para a reserva, pode ser só o primeiro.") + tail;
    if (field === "date") return (n > 1 ? "Pode escolher hoje ou amanhã nos botões abaixo." : "Tudo bem. Hoje estamos abertos até às " + st.closeLabel + ", e amanhã abrimos às 08h00. Prefere hoje ou amanhã?") + tail;
    if (field === "time") return (n > 1 ? "Escolha uma das horas abaixo, ou diga outra." : "Sem stress. As horas mais pedidas são 13h00 ao almoço e 20h00 ao jantar. Qual lhe dá mais jeito?") + tail;
    if (field === "pessoas") return (n > 1 ? "Diga só o número, por exemplo 2 ou 4." : "Mais ou menos quantos vão ser? Podemos ajustar depois, até 12 pessoas.") + tail;
    return askMissing(field);
  }

  function defaultChips() {
    return ["Ementa", "Horário", "Entrega", "Reservar mesa", "Fazer pedido"];
  }

  function categoryChips() {
    return (global.MENU || []).map(function (c) { return c.title; });
  }

  function reservationChips(field) {
    if (field === "date") return ["Hoje", "Amanhã", "Sábado", "Domingo", "Cancelar"];
    if (field === "time") return ["12h00", "13h00", "19h00", "20h00", "21h00", "Cancelar"];
    if (field === "pessoas") return ["2 pessoas", "4 pessoas", "6 pessoas", "Cancelar"];
    if (field === "nome") return ["Cancelar"];
    return defaultChips();
  }

  function newState() {
    return {
      reservation: { active: false, nome: null, date: null, time: null, pessoas: null },
      lastCategory: null,
      lastDish: null,
      handedOff: false,
      lastIntents: [],
      lastAsk: null,
      askCount: 0
    };
  }

  function fillReservation(r, text) {
    var d = extractDate(text);
    var t = extractTime(text);
    var p = extractPeople(text);
    if (!p && r.nome && r.date && r.time && !r.pessoas) {
      var bare = String(text || "").trim().match(/^(\d{1,2})$/);
      if (bare && +bare[1] > 0) p = +bare[1];
    }
    var awaitingName = !r.nome;
    var n = extractName(text) || maybeBareName(text, awaitingName);
    if (d) r.date = d;
    if (t) r.time = t;
    if (p) r.pessoas = p;
    if (n && !notAName(n)) r.nome = n;
    if (r.time && r.date) {
      var chk = timeOk(r.date, r.time);
      if (!chk.ok) {
        r.time = null;
        return chk.reason + " Escolha outra hora.";
      }
    }
    if (r.pessoas && r.pessoas > MAX_PEOPLE) {
      r.pessoas = null;
      return "Por aqui a reserva é até 12 pessoas. Para um grupo maior, ligue para o " + PHONE_BIG + ".";
    }
    if (r.pessoas && r.pessoas < 1) {
      r.pessoas = null;
    }
    return null;
  }

  function confirmReservation(r) {
    r.active = false;
    return "Ficou registada a reserva: " + reservationSummary(r) + ". A mesa só fica marcada quando a equipa confirmar. Se precisar de alterar alguma coisa, diga.";
  }

  function wantsCancel(text) {
    var f = fold(text);
    return /\b(cancelar|cancela|deixar|deixa estar|ja nao quero|nao quero mais|esquece|esqueca)\b/.test(f);
  }

  function wantsAffirm(text) {
    var f = fold(text);
    return /^(sim|yes|ok|okay|esta bem|ta bem|pode ser|isso|correcto|correto|confirmo|confirmado)( confirmar| por favor)?$/.test(f);
  }

  function wantsNeg(text) {
    var f = fold(text);
    return /^(nao|não|nop|nada|melhor nao)$/.test(f);
  }

  function wantsChange(text) {
    var f = fold(text);
    return /^(alterar|mudar|corrigir|quero alterar|nao e isso|nao esta certo)$/.test(f);
  }

  function looksLikeOrderOfDish(text, dishHit) {
    if (!dishHit) return false;
    var f = fold(text);
    if (/\breserv/.test(f) || /\bmesa\b/.test(f)) return false;
    return /\b(quero pedir|queria pedir|pedir|encomendar|vou querer|para levar|manda|mandem|traz)\b/.test(f)
      || (/\b(quero|queria)\b/.test(f) && /\b(um|uma|esse|essa|dois|duas)\b/.test(f));
  }

  function reply(state, raw) {
    var text = String(raw || "").trim();
    if (!text) return { messages: [], chips: defaultChips(), state: state };

    var intents = detectIntents(text);
    var toks = tokens(text);
    var cat = findCategory(text);
    var dishes = findDishes(text, 3);
    var topDish = dishes[0] && dishes[0].score >= 0.7 ? dishes[0] : null;

    if (topDish) {
      state.lastDish = topDish.dish;
      state.lastCategory = topDish.cat;
    } else if (cat) {
      state.lastCategory = cat;
    }

    var messages = [];
    var chips = defaultChips();
    var r = state.reservation;

    function add(msg) {
      if (!msg) return;
      if (typeof msg === "string") messages.push({ type: "text", text: msg });
      else messages.push(msg);
    }

    // Handoff always wins for safety
    if (intents.indexOf("allergen") !== -1 || intents.indexOf("complaint") !== -1 || intents.indexOf("human") !== -1) {
      state.handedOff = true;
      r.active = false;
      var why;
      if (intents.indexOf("allergen") !== -1) {
        why = "Não confirmo alergénios daqui, para não correr riscos com ingredientes. Vou passar a conversa a um atendente, que confirma tudo consigo.";
      } else if (intents.indexOf("complaint") !== -1) {
        why = "Lamento o que se passou. Vou passar a conversa a um atendente para tratar disto consigo.";
      } else {
        why = "Claro. Vou passar a conversa a um atendente, que lhe responde daqui a pouco.";
      }
      add(why);
      add({ type: "handoff", title: "Atendente humano", text: "A conversa foi passada a um colega. Responde daqui a pouco." });
      state.lastIntents = intents;
      return { messages: messages, chips: ["Ementa", "Horário", "Fazer pedido"], state: state };
    }

    // Reservation flow memory
    if (r.active && wantsCancel(text)) {
      state.reservation = { active: false, nome: null, date: null, time: null, pessoas: null };
      add("Certo, cancelei esta reserva. Se quiser marcar outra, é só dizer.");
      state.lastIntents = intents;
      return { messages: messages, chips: defaultChips(), state: state };
    }

    if (r.active && wantsChange(text)) {
      add("Sem problema. Que quer alterar: o nome, o dia, a hora ou o número de pessoas?");
      chips = ["Nome", "Dia", "Hora", "Pessoas", "Cancelar"];
      state.lastIntents = intents;
      return { messages: messages, chips: chips, state: state };
    }

    if (r.active) {
      var only = fold(text);
      var cleared = null;
      if (only === "nome") { r.nome = null; cleared = "nome"; }
      else if (only === "dia" || only === "data") { r.date = null; cleared = "date"; }
      else if (only === "hora") { r.time = null; cleared = "time"; }
      else if (only === "pessoas" || only === "pessoa") { r.pessoas = null; cleared = "pessoas"; }
      if (cleared) {
        add(askMissing(cleared));
        state.lastIntents = intents;
        return { messages: messages, chips: reservationChips(cleared), state: state };
      }
    }

    var reserveIntent = intents.indexOf("reserve") !== -1;
    var maybeFilling = r.active && (extractDate(text) || extractTime(text) || extractPeople(text) || extractName(text) || maybeBareName(text, !r.nome) || wantsAffirm(text));

    if (reserveIntent || maybeFilling || (r.active && !intents.length)) {
      r.active = true;
      if (wantsAffirm(text) && !missingReservation(r)) {
        add(confirmReservation(r));
        chips = defaultChips();
      } else {
        var warn = fillReservation(r, text);
        if (warn) add(warn);
        var miss = missingReservation(r);
        if (!miss) {
          add("Posso registar assim: " + reservationSummary(r) + ". Confirma?");
          chips = ["Sim, confirmar", "Alterar", "Cancelar"];
        } else {
          var lead = reservationSummary(r);
          var same = state.lastAsk === miss;
          state.lastAsk = miss;
          if (same && !warn) {
            state.askCount = (state.askCount || 0) + 1;
            add(helpMissing(miss, state.askCount));
          } else {
            state.askCount = 0;
            add((lead ? "Já tenho " + lead + ". " : "") + askMissing(miss));
          }
          chips = reservationChips(miss);
        }
      }
      // If they also asked something else in the same message, answer after / before
    }

    // Other intents, possibly in the same message
    var skipHelloOnly = messages.length > 0;
    var answeredMenu = false;

    if (intents.indexOf("hours") !== -1) add(hoursReply());
    if (intents.indexOf("delivery") !== -1) add(deliveryReply());
    if (intents.indexOf("place") !== -1 && intents.indexOf("delivery") === -1) add(placeReply());
    if (intents.indexOf("halal") !== -1) add("Sim, a carta é 100% halal.");

    if (topDish && (intents.indexOf("price") !== -1 || intents.indexOf("menu") !== -1 || looksLikeOrderOfDish(text, topDish) || topDish.score >= 0.85)) {
      add(dishLine(topDish.dish) + (topDish.cat.id === "pizzas" ? " A equipa confirma o tamanho." : ""));
      answeredMenu = true;
      chips = ["Fazer pedido", "Ver " + topDish.cat.title, "Reservar mesa"];
    } else if (cat && (intents.indexOf("menu") !== -1 || intents.indexOf("price") !== -1 || (!intents.length && !r.active) || hasAny(toks, CAT_ALIASES[cat.id] || []))) {
      add(listCategory(cat));
      answeredMenu = true;
      chips = ["Fazer pedido", "Ver ementa", "Reservar mesa"];
    } else if (intents.indexOf("menu") !== -1 || (intents.indexOf("price") !== -1 && intents.indexOf("delivery") === -1)) {
      if (state.lastCategory && intents.indexOf("price") !== -1 && !topDish && intents.indexOf("menu") === -1) {
        add(listCategory(state.lastCategory));
        answeredMenu = true;
      } else if (intents.indexOf("price") !== -1 && !topDish && !cat && intents.indexOf("menu") === -1) {
        add("De que prato ou parte da carta quer o preço? Posso mandar os hambúrgueres, as pizzas, os grelhados…");
        answeredMenu = true;
        chips = categoryChips();
      } else {
        add(categoriesOverview());
        answeredMenu = true;
        chips = categoryChips();
      }
    }

    var orderish = intents.indexOf("order") !== -1 || looksLikeOrderOfDish(text, topDish);
    if (orderish) {
      var o = orderReply();
      add({ type: "text", text: o.text, link: o.link });
      chips = ["Ementa", "Horário", "Reservar mesa"];
    }

    if (intents.indexOf("thanks") !== -1) {
      add("De nada. Se precisar de mais alguma coisa, estou aqui.");
    }
    if (intents.indexOf("bye") !== -1) {
      add("Até já. Bom apetite, quando vier.");
    }

    // Pure greeting
    if (!messages.length && intents.indexOf("hello") !== -1) {
      var st = openStatus();
      add("Olá. Sou o assistente do Seu Restaurante, no Kilamba. " +
        (st.isOpen ? "Estamos abertos até às " + st.closeLabel + " hoje. " : "") +
        "Posso ajudar com a ementa, os preços, o horário, a entrega e as reservas. Para pedir, envio-lhe o link do site.");
      chips = defaultChips();
    }

    // Context: short follow-up "e o big burger?" already handled via dish
    // "isso" after category — ignore

    // If reservation was being filled and we also answered other things, don't drop reservation chips if still missing
    if (r.active) {
      var miss2 = missingReservation(r);
      if (miss2 && messages.length) chips = reservationChips(miss2);
      else if (!miss2 && messages.some(function (m) { return /Confirma\?/.test(m.text || ""); })) {
        chips = ["Sim, confirmar", "Alterar", "Cancelar"];
      }
    }

    if (!messages.length) {
      // Try last dish follow-up words like "e esse?", "quanto custa?"
      if (state.lastDish && /\b(esse|essa|deste|desta|daquele|e o preco|e quanto)\b/.test(fold(text))) {
        add(dishLine(state.lastDish));
      } else if (cat) {
        add(listCategory(cat));
        chips = ["Fazer pedido", "Ver ementa"];
      } else if (topDish) {
        add(dishLine(topDish.dish));
      } else {
        state.handedOff = true;
        add("Não tenho a certeza sobre isso. Vou passar a um atendente, que lhe responde daqui a pouco.");
        add({ type: "handoff", title: "Atendente humano", text: "A conversa foi passada a um colega. Responde daqui a pouco." });
        chips = ["Ementa", "Horário", "Fazer pedido"];
      }
    }

    // Avoid duplicate consecutive identical texts
    var uniq = [];
    var seen = {};
    messages.forEach(function (m) {
      var key = (m.type || "") + "|" + (m.text || "") + "|" + (m.link && m.link.href || "");
      if (seen[key]) return;
      seen[key] = 1;
      uniq.push(m);
    });

    state.lastIntents = intents;
    return { messages: uniq, chips: chips, state: state };
  }

  function welcome() {
    var st = openStatus();
    var text = "Olá, bem-vindo ao Seu Restaurante, no Quarteirão W17 do Kilamba. " +
      (st.isOpen ? "Estamos abertos até às " + st.closeLabel + ". " : "Hoje o horário vai até às " + st.closeLabel + ". ") +
      "Posso ajudar com a ementa, os preços, o horário, a entrega e as reservas. Para pedir, envio o link do site."
    return {
      messages: [{ type: "text", text: text }],
      chips: defaultChips(),
      state: newState()
    };
  }

  global.Agent = {
    newState: newState,
    reply: reply,
    welcome: welcome,
    defaultChips: defaultChips,
    categoryChips: categoryChips,
    ORDER_URL: ORDER_URL,
    kz: kz,
    now: now,
    openStatus: openStatus,
    formatDate: formatDate
  };
})(window);
