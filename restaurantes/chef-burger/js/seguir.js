/* Chef Burger — seguir nas redes. Link normal (https) que funciona sem JS; aqui só se melhora o toque no telemóvel
   e se mostra, uma vez, um convite discreto. Redes: fonte/social.json. */
(function () {
  "use strict";
  var ua = navigator.userAgent || "";
  var android = /Android/i.test(ua);
  var $ = function (s) { return document.querySelector(s); };

  // Android: o intent abre a app e, se não houver, cai no site (browser_fallback_url). iPhone: o link https abre a app por link universal.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-follow]");
    if (!a) return;
    try { localStorage.setItem(key(), "seguiu"); } catch (x) {}
    hideToast(true);
    if (android && a.dataset.intent && !e.metaKey && !e.ctrlKey) { e.preventDefault(); location.href = a.dataset.intent; }
  });

  var toast = $("[data-follow-toast]");
  function key() { return (toast && toast.dataset.key) || "chefburger-seguir-v1"; }
  function stored() { try { return localStorage.getItem(key()); } catch (x) { return "x"; } }
  if (!toast || stored()) return;

  var shown = false, timer = 0, hideT = 0;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)");
  function sheetOpen() { var s = $("[data-sheet]"); return !!(s && !s.hidden); }
  function busy() {
    var el = document.activeElement;
    var bar = $(".follow"), r = bar && bar.getBoundingClientRect();
    if (r && r.bottom > 0 && r.top < innerHeight) return true; // a faixa já está à vista: não repetir o convite
    return document.hidden || sheetOpen() || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  }
  function show() {
    if (shown) return;
    if (busy()) { timer = setTimeout(show, 2500); return; } // nunca por cima do pedido nem enquanto escreve
    shown = true;
    toast.hidden = false;
    void toast.offsetWidth;
    toast.classList.add("is-in");
    hideT = setTimeout(function () { hideToast(true); }, Number(toast.dataset.autohide) || 14000);
    // se o pedido abrir enquanto o aviso está à vista, sai sem ficar marcado como visto
    var iv = setInterval(function () { if (!shown) return clearInterval(iv); if (sheetOpen()) { clearInterval(iv); hideToast(false); } }, 400);
  }
  function hideToast(remember) {
    clearTimeout(timer); clearTimeout(hideT);
    if (remember) { try { if (!stored()) localStorage.setItem(key(), "visto"); } catch (x) {} }
    if (!shown) { toast.hidden = true; return; }
    shown = false;
    toast.classList.remove("is-in");
    setTimeout(function () { if (!shown) toast.hidden = true; }, reduce.matches ? 1 : 360);
  }
  var x = $("[data-follow-close]");
  if (x) x.addEventListener("click", function () { hideToast(true); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && shown) hideToast(true); });

  var delay = Number(toast.dataset.delay) || 7000;
  function arm() { timer = setTimeout(show, delay); }
  if (document.readyState === "complete") arm(); else window.addEventListener("load", arm);
})();
