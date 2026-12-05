(function () {
  "use strict";

  var thread = document.getElementById("thread");
  var chipsEl = document.getElementById("chips");
  var form = document.getElementById("composer");
  var input = document.getElementById("input");
  var sendBtn = document.getElementById("send");
  var statusEl = document.getElementById("status");
  var restartBtn = document.getElementById("restart");
  var app = document.querySelector(".app");

  var state = Agent.newState();
  var history = [];
  var busy = false;
  var typingEl = null;
  var q = [];
  var AI_TIMEOUT = 14000;

  function pad(n) { return String(n).padStart(2, "0"); }

  function stamp() {
    var t = Agent.now();
    return pad(t.h) + ":" + pad(t.min);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function linkify(text) {
    return escapeHtml(text).replace(/\n/g, "<br>");
  }

  function scrollBottom(smooth) {
    thread.scrollTo({
      top: thread.scrollHeight,
      behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto"
    });
  }

  function addMeta(el, time) {
    var m = document.createElement("span");
    m.className = "meta";
    m.textContent = time || stamp();
    el.appendChild(m);
  }

  function priceLabel(d) {
    return (d.prices || []).map(function (p) {
      var t = Number(p.kz).toLocaleString("pt-PT").replace(/\u00a0|\s/g, ".") + " Kz";
      return p.v ? p.v + " " + t : t;
    }).join(" · ");
  }

  // A category of the menu as a card; tapping a dish sends its name.
  function renderMenuCard(id, lang) {
    var L = { en: ["With", "Sauce of your choice"], fr: ["Avec", "Sauce au choix"] }[lang] || ["Com", "Molho à escolha"];
    var cat = (window.MENU || []).filter(function (c) { return c.id === id; })[0];
    if (!cat) return;
    var row = document.createElement("div");
    row.className = "row row--in";
    var card = document.createElement("section");
    card.className = "menu-card";
    card.setAttribute("aria-label", cat.title);
    var head = '<header class="menu-card__head"><h3>' + escapeHtml(cat.title) + "</h3>" +
      (cat.intro ? "<p>" + escapeHtml(cat.intro) + "</p>" : "") + "</header>";
    card.innerHTML = head + '<ul class="menu-card__list"></ul>';
    var list = card.querySelector("ul");
    cat.dishes.forEach(function (d, i) {
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "menu-card__dish";
      b.style.animationDelay = Math.min(i * 28, 320) + "ms";
      var extra = d.sauce === "included" ? L[0] + " " + d.sauceName
        : d.sauce === "choose" ? L[1] : (d.desc || "");
      b.innerHTML = '<span class="menu-card__name">' + escapeHtml(d.name) + "</span>" +
        '<span class="menu-card__price">' + escapeHtml(priceLabel(d)) + "</span>" +
        (extra ? '<span class="menu-card__extra">' + escapeHtml(extra) + "</span>" : "");
      b.addEventListener("click", function () { sendUser(d.name); });
      li.appendChild(b);
      list.appendChild(li);
    });
    row.appendChild(card);
    thread.appendChild(row);
    scrollBottom(true);
  }

  function renderMessage(msg, who, time) {
    if (msg.type === "menu") {
      renderMenuCard(msg.category, msg.lang);
      return;
    }
    if (msg.type === "handoff") {
      var box = document.createElement("aside");
      box.className = "handoff";
      box.innerHTML = '<p class="handoff__k">' + escapeHtml(msg.title || "Atendente humano") + "</p>" +
        '<p class="handoff__t">' + escapeHtml(msg.text || "") + "</p>";
      thread.appendChild(box);
      scrollBottom(true);
      return;
    }
    var row = document.createElement("div");
    row.className = "row row--" + (who === "out" ? "out" : "in");
    var bubble = document.createElement("div");
    bubble.className = "bubble";
    var html = "";
    if (msg.text) {
      html += "<p>" + linkify(msg.text) + "</p>";
    }
    if (msg.link) {
      html += '<p><a href="' + escapeHtml(msg.link.href) + '" target="_blank" rel="noopener">' +
        escapeHtml(msg.link.label || msg.link.href) + "</a></p>";
    }
    bubble.innerHTML = html;
    addMeta(bubble, time);
    row.appendChild(bubble);
    thread.appendChild(row);
    scrollBottom(true);
  }

  function setChips(items) {
    chipsEl.innerHTML = "";
    (items || []).forEach(function (label, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.setAttribute("role", "listitem");
      b.textContent = label;
      b.style.animationDelay = (i * 30) + "ms";
      b.addEventListener("click", function () {
        sendUser(label);
      });
      chipsEl.appendChild(b);
    });
  }

  function setStatus(text) {
    statusEl.textContent = text;
    statusEl.dataset.state = text === "online" ? "online" : "busy";
  }

  function setClock() {
    var el = document.getElementById("clock");
    if (!el) return;
    var t = Agent.now();
    el.textContent = pad(t.h) + ":" + pad(t.min);
  }

  function showTyping() {
    hideTyping();
    typingEl = document.createElement("div");
    typingEl.className = "typing";
    typingEl.setAttribute("aria-label", "A escrever");
    typingEl.innerHTML = "<i></i><i></i><i></i>";
    thread.appendChild(typingEl);
    setStatus("escreve…");
    scrollBottom(true);
  }

  function hideTyping() {
    if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
    typingEl = null;
    setStatus("online");
  }

  function delayFor(text) {
    if (window.__SHOT__) return 0;
    var n = (text || "").length;
    return Math.min(1400, Math.max(450, 380 + n * 12));
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function remember(role, text) {
    if (!text) return;
    history.push({ role: role, text: String(text) });
  }

  function fromAI(data) {
    if (!data || !data.reply) throw new Error("empty");
    var messages = [{ type: "text", text: data.reply }];
    if (data.link && data.link.href) messages[0].link = data.link;
    if (data.menuCategory) messages.push({ type: "menu", category: data.menuCategory, lang: data.lang });
    if (data.handoff) {
      messages.push({
        type: "handoff",
        title: "Atendente humano",
        text: "A conversa foi passada a um colega. Responde daqui a pouco."
      });
    }
    return {
      messages: messages,
      chips: (data.chips && data.chips.length) ? data.chips : Agent.defaultChips(),
      state: state
    };
  }

  async function askAI(raw) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, AI_TIMEOUT);
    try {
      var res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history: history.concat([{ role: "user", text: raw }]) }),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error("bad status");
      return fromAI(await res.json());
    } finally {
      clearTimeout(timer);
    }
  }

  /* Fallback agent finished an order: send it to the restaurant dashboard. */
  async function submitOrder(payload) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, AI_TIMEOUT);
    try {
      var res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 422) return Agent.orderFailed(state, data.message || "dados em falta.");
      if (!res.ok || !data.order) throw new Error("bad status");
      return Agent.orderDone(state, data.order);
    } catch (err) {
      return Agent.orderFailed(state);
    } finally {
      clearTimeout(timer);
    }
  }

  async function playReply(raw) {
    busy = true;
    input.disabled = false;
    var result;
    try {
      result = await askAI(raw);
    } catch (err) {
      result = Agent.reply(state, raw);
      state = result.state;
      if (result.submit) {
        showTyping();
        result = await submitOrder(result.submit);
        state = result.state;
      }
    }
    remember("user", raw);
    var msgs = result.messages || [];
    msgs.forEach(function (m) { if (m && m.text && m.type !== "handoff") remember("assistant", m.text); });
    for (var i = 0; i < msgs.length; i++) {
      showTyping();
      await wait(delayFor(msgs[i].text));
      hideTyping();
      renderMessage(msgs[i], "in");
      if (i < msgs.length - 1) await wait(window.__SHOT__ ? 0 : 180);
    }
    setChips(result.chips);
    busy = false;
    if (q.length) {
      var next = q.shift();
      sendUser(next);
    }
  }

  function sendUser(text) {
    var value = String(text || "").trim();
    if (!value) return;
    if (busy) {
      q.push(value);
      return;
    }
    input.value = "";
    sendBtn.disabled = true;
    renderMessage({ type: "text", text: value }, "out");
    setChips([]);
    playReply(value);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    sendUser(input.value);
  });

  input.addEventListener("input", function () {
    sendBtn.disabled = !input.value.trim();
  });

  restartBtn.addEventListener("click", function () {
    q = [];
    hideTyping();
    busy = false;
    startFresh();
  });

  function clearThread() {
    thread.querySelectorAll(".row, .handoff, .typing").forEach(function (n) { n.remove(); });
  }

  function startFresh() {
    clearThread();
    history = [];
    var w = Agent.welcome();
    state = w.state;
    w.messages.forEach(function (m) {
      renderMessage(m, "in");
      if (m && m.text) remember("assistant", m.text);
    });
    setChips(w.chips);
    setStatus("online");
    setClock();
    input.focus({ preventScroll: true });
  }

  /* Keep the composer above the iOS keyboard. */
  function fitKeyboard() {
    if (!window.visualViewport) return;
    var vv = window.visualViewport;
    var gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    app.style.paddingBottom = gap ? gap + "px" : "";
    scrollBottom(false);
  }
  if (window.visualViewport) {
    visualViewport.addEventListener("resize", fitKeyboard);
    visualViewport.addEventListener("scroll", fitKeyboard);
  }

  /* Seeded conversation for the one iPhone screenshot, or first-run welcome. */
  function seedShot() {
    window.__SHOT__ = true;
    clearThread();
    state = Agent.newState();
    var w = Agent.welcome();
    state = w.state;
    w.messages.forEach(function (m) { renderMessage(m, "in"); });
    [
      "Boa noite, ainda estão abertos? E quanto é o Chef Burger?",
      "Quero pedir um, e reservar mesa amanhã às 19h para 4, sou a Ana."
    ].forEach(function (line) {
      renderMessage({ type: "text", text: line }, "out");
      var result = Agent.reply(state, line);
      state = result.state;
      (result.messages || []).forEach(function (m) { renderMessage(m, "in"); });
      setChips(result.chips);
    });
    setStatus("online");
    setClock();
    requestAnimationFrame(function () { scrollBottom(false); });
  }

  setClock();
  setInterval(setClock, 30000);

  if (/[?&]shot=1/.test(location.search)) seedShot();
  else startFresh();
})();
