(function () {
  "use strict";

  var gate = document.getElementById("gate");
  var board = document.getElementById("board");
  var form = document.getElementById("pinForm");
  var pinInput = document.getElementById("pin");
  var pinErr = document.getElementById("pinErr");
  var listEl = document.getElementById("list");
  var subEl = document.getElementById("sub");
  var logoutBtn = document.getElementById("logout");
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll(".filter"));

  var STATUSES = ["novo", "em preparação", "pronto", "entregue", "cancelado"];
  var KEY = "painel-pin";
  var pin = "";
  var orders = [];
  var filter = "active";
  var timer = null;
  var busy = false;

  function kz(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " Kz"; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function when(iso) {
    try {
      return new Intl.DateTimeFormat("pt-PT", {
        timeZone: "Africa/Luanda", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }).format(new Date(iso));
    } catch (e) { return iso; }
  }

  function api(method, path, body) {
    return fetch(path, {
      method: method,
      headers: { "x-pin": pin, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    });
  }

  function itemNode(i) {
    var li = el("li", "item");
    li.appendChild(el("span", "item__qty", i.qty + "×"));
    li.appendChild(el("span", "item__name", i.name + (i.variant ? " (" + i.variant + ")" : "")));
    li.appendChild(el("span", "item__price", kz(i.unitPrice * i.qty)));
    if (i.sauceType === "choose") li.appendChild(el("span", "item__meta", "Molho: " + i.sauce));
    else if (i.sauceType === "included") li.appendChild(el("span", "item__meta", "Já vem com " + i.sauce));
    if (i.notes) li.appendChild(el("span", "item__note", "Nota: " + i.notes));
    return li;
  }

  function orderNode(o) {
    var art = el("article", "order");
    art.dataset.status = o.status;
    art.dataset.id = o.id;

    var head = el("div", "order__head");
    var left = el("div");
    left.appendChild(el("span", "order__id", "#" + o.id));
    left.appendChild(document.createTextNode(" "));
    left.appendChild(el("span", "order__time", when(o.createdAt)));
    head.appendChild(left);
    head.appendChild(el("span", "badge", o.status));
    art.appendChild(head);

    var who = el("p", "order__who");
    who.appendChild(el("span", "order__type", o.type === "entrega" ? "Entrega" : "Levantamento"));
    who.appendChild(document.createTextNode(o.customer.name + " · "));
    if (o.customer.phone) {
      var tel = el("a", null, o.customer.phone);
      tel.href = "tel:" + String(o.customer.phone).replace(/[^\d+]/g, "");
      who.appendChild(tel);
    } else {
      who.appendChild(document.createTextNode("pelo WhatsApp"));
    }
    art.appendChild(who);
    if (o.type === "entrega" && o.address) art.appendChild(el("p", "order__addr", "Morada: " + o.address));

    var ul = el("ul", "items");
    o.items.forEach(function (i) { ul.appendChild(itemNode(i)); });
    art.appendChild(ul);

    var total = el("div", "order__total");
    total.appendChild(el("span", null, "Total"));
    total.appendChild(el("span", null, kz(o.total)));
    art.appendChild(total);

    var sts = el("div", "statuses");
    STATUSES.forEach(function (s) {
      var b = el("button", "st glass-btn", s.charAt(0).toUpperCase() + s.slice(1));
      b.type = "button";
      b.dataset.s = s;
      b.setAttribute("aria-pressed", s === o.status ? "true" : "false");
      b.disabled = s === o.status;
      b.addEventListener("click", function () { changeStatus(o.id, s); });
      sts.appendChild(b);
    });
    art.appendChild(sts);
    return art;
  }

  function visible() {
    return orders.filter(function (o) {
      return filter === "all" || (o.status !== "entregue" && o.status !== "cancelado");
    });
  }

  function updateSub() {
    var open = orders.filter(function (o) { return o.status !== "entregue" && o.status !== "cancelado"; }).length;
    subEl.textContent = open + (open === 1 ? " pedido em curso" : " pedidos em curso") + " · atualiza a cada 5 s";
  }

  function render() {
    var list = visible();
    updateSub();
    listEl.textContent = "";
    if (!list.length) {
      listEl.appendChild(el("p", "empty", filter === "all" ? "Ainda não há pedidos." : "Nenhum pedido em curso."));
      return;
    }
    list.forEach(function (o) { listEl.appendChild(orderNode(o)); });
  }

  // Redraw only when something changed, so the cards don't replay their entrance every 5 s.
  var lastSig = "";
  function refresh(first) {
    if (busy) return Promise.resolve();
    return api("GET", "/api/orders").then(function (res) {
      if (res.status === 401) { signOut("PIN incorreto."); return; }
      if (res.status === 429) { subEl.textContent = "Muitas tentativas. Espere um minuto."; return; }
      if (!res.ok) throw new Error("bad");
      return res.json().then(function (data) {
        orders = data.orders || [];
        var sig = JSON.stringify(orders) + filter;
        if (sig !== lastSig || first) { lastSig = sig; render(); }
        else updateSub();
      });
    }).catch(function () {
      subEl.textContent = "Sem ligação ao servidor. A tentar de novo…";
    });
  }

  function changeStatus(id, status) {
    busy = true;
    api("PATCH", "/api/orders/" + encodeURIComponent(id), { status: status })
      .then(function (res) {
        if (res.status === 401) { signOut("PIN incorreto."); return; }
        if (!res.ok) throw new Error("bad");
        return res.json().then(function (data) {
          orders = orders.map(function (o) { return o.id === id ? data.order : o; });
          lastSig = JSON.stringify(orders) + filter;
          render();
        });
      })
      .catch(function () { subEl.textContent = "Não foi possível mudar o estado."; })
      .then(function () { busy = false; });
  }

  function start() {
    gate.hidden = true;
    board.hidden = false;
    refresh(true);
    clearInterval(timer);
    timer = setInterval(function () { refresh(false); }, 5000);
  }

  function signOut(msg) {
    clearInterval(timer);
    sessionStorage.removeItem(KEY);
    pin = "";
    orders = [];
    lastSig = "";
    board.hidden = true;
    gate.hidden = false;
    pinInput.value = "";
    pinErr.hidden = !msg;
    pinErr.textContent = msg || "";
    pinInput.focus();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    pin = pinInput.value.trim();
    if (!pin) return;
    api("GET", "/api/orders").then(function (res) {
      if (res.status === 401) { signOut("PIN incorreto."); return; }
      if (res.status === 429) { signOut("Muitas tentativas. Espere um minuto."); return; }
      if (!res.ok) throw new Error("bad");
      sessionStorage.setItem(KEY, pin);
      start();
    }).catch(function () {
      pinErr.hidden = false;
      pinErr.textContent = "Sem ligação ao servidor.";
    });
  });

  logoutBtn.addEventListener("click", function () { signOut(""); });

  filterBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      filter = b.dataset.f;
      filterBtns.forEach(function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
      lastSig = "";
      render();
    });
  });

  var saved = sessionStorage.getItem(KEY);
  if (saved) { pin = saved; start(); } else { pinInput.focus(); }
})();
