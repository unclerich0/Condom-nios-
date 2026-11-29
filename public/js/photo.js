// Compressão de foto no cliente, miniatura nas listas e visualizador a ecrã inteiro.
import { Spring, project, rubberband, reducedMotion, fmtDateTime, esc, h, icon, haptic } from './ui.js';

export function photoThumb(v, { size = 44 } = {}) {
  if (!v?.has_photo) return '';
  const when = v.arrived_at || v.created_at || '';
  const name = esc(v.visitor_name || 'Visitante');
  return `<img class="visit-photo" src="/api/visits/${v.id}/photo" alt="Foto de ${name}" width="${size}" height="${size}" role="button" tabindex="0" data-photo-name="${name}" data-photo-when="${esc(when)}">`;
}


export async function compressJpeg(blob, { max = 800, quality = 0.82 } = {}) {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    const out = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível comprimir a foto.'))), 'image/jpeg', quality);
    });
    return out;
  } finally {
    bitmap.close?.();
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function destBox(nw, nh) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const padX = 16;
  const padTop = 28;
  const padBot = 120;
  const maxW = Math.max(80, vw - padX * 2);
  const maxH = Math.max(80, vh - padTop - padBot);
  const w0 = nw || maxW;
  const h0 = nh || maxH;
  const s = Math.min(maxW / w0, maxH / h0, 1);
  const width = w0 * s;
  const height = h0 * s;
  return { left: (vw - width) / 2, top: padTop + (maxH - height) / 2, width, height };
}

function lerp(a, b, p) { return a + (b - a) * p; }

export function openPhotoViewer(thumb) {
  if (!thumb) return;
  if (document.querySelector('.photo-viewer')) return;
  const src = thumb.getAttribute('src');
  if (!src) return;
  const name = thumb.dataset.photoName || thumb.getAttribute('alt') || 'Visitante';
  const whenRaw = thumb.dataset.photoWhen || '';
  const when = fmtDateTime(whenRaw) || '';
  const first = thumb.getBoundingClientRect();

  const root = h(`<div class="photo-viewer" role="dialog" aria-modal="true" aria-label="${esc(name)}">
    <div class="photo-viewer-back" data-pv-back></div>
    <img class="photo-viewer-img" alt="${esc(name)}" draggable="false">
    <div class="photo-viewer-ui">
      <div class="photo-viewer-cap"><div class="ttl">${esc(name)}</div>${when ? `<div class="sub num">${esc(when)}</div>` : ''}</div>
      <button type="button" class="gbtn round glass lens-btn" data-pv-close aria-label="Fechar">${icon.x}</button>
    </div>
  </div>`);
  const back = root.querySelector('[data-pv-back]');
  const img = root.querySelector('.photo-viewer-img');
  const closeBtn = root.querySelector('[data-pv-close]');
  const ui = root.querySelector('.photo-viewer-ui');
  document.body.append(root);
  document.body.classList.add('photo-viewer-open');

  let dest = destBox(first.width, first.height);
  let pinch = 1;
  let dragY = 0;
  let closing = false;
  let opened = false;

  function applyFrame(p, extraY = 0, extraScale = 1) {
    const l = lerp(first.left, dest.left, p);
    const t = lerp(first.top, dest.top, p) + extraY;
    const w = lerp(first.width, dest.width, p);
    const h = lerp(first.height, dest.height, p);
    const r = lerp(10, 12, p);
    img.style.left = `${l}px`;
    img.style.top = `${t}px`;
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    img.style.borderRadius = `${r}px`;
    img.style.transform = extraScale === 1 ? '' : `scale(${extraScale})`;
    img.style.transformOrigin = 'center center';
    const fade = Math.max(0, Math.min(1, p - extraY / 320));
    back.style.opacity = String(fade);
    ui.style.opacity = String(fade * (extraY > 40 ? Math.max(0, 1 - extraY / 220) : 1));
  }

  const spring = new Spring({
    value: 0, damping: 0.86, response: 0.48, precision: 0.002,
    onUpdate: (p) => applyFrame(p, dragY, pinch),
  });

  function layoutFromImage() {
    dest = destBox(img.naturalWidth || dest.width, img.naturalHeight || dest.height);
    applyFrame(spring.value, dragY, pinch);
  }

  img.addEventListener('load', layoutFromImage);
  img.src = src; // mesmo endpoint com acesso controlado; o ecrã inteiro mostra o tamanho real
  if (img.complete && img.naturalWidth) layoutFromImage();

  if (reducedMotion()) {
    applyFrame(1);
    spring.set(1);
    opened = true;
  } else {
    applyFrame(0);
    requestAnimationFrame(() => spring.to(1, { velocity: 0.8, damping: 0.86, response: 0.48 }));
    spring.onRest = () => { opened = true; };
  }

  function finishRemove() {
    spring.stop();
    root.remove();
    document.body.classList.remove('photo-viewer-open');
    document.removeEventListener('keydown', onKey);
  }

  function close() {
    if (closing) return;
    closing = true;
    pinch = 1;
    dragY = 0;
    haptic(8);
    const thumbGone = !thumb.isConnected || thumb.getBoundingClientRect().width < 2;
    if (reducedMotion() || thumbGone) {
      if (reducedMotion()) {
        root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180 }).onfinish = finishRemove;
      } else {
        back.style.transition = 'opacity .22s ease';
        img.style.transition = 'opacity .22s ease';
        back.style.opacity = '0';
        img.style.opacity = '0';
        ui.style.opacity = '0';
        setTimeout(finishRemove, 230);
      }
      return;
    }
    Object.assign(first, thumb.getBoundingClientRect());
    spring.onRest = finishRemove;
    spring.to(0, { damping: 1, response: 0.36, velocity: 0 });
  }

  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
  document.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); });
  back.addEventListener('click', close);

  // Arrastar para baixo para fechar (só com zoom 1).
  const pts = [];
  let dragging = false;
  let startY = 0;
  let moved = false;
  function track(y) {
    const t = performance.now();
    pts.push({ y, t });
    while (pts.length && t - pts[0].t > 100) pts.shift();
  }
  function vel() {
    if (pts.length < 2) return 0;
    const a = pts[0], b = pts[pts.length - 1];
    const dt = (b.t - a.t) / 1000;
    return dt > 0 ? (b.y - a.y) / dt : 0;
  }

  img.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.isPrimary === false) return;
    if (pinch > 1.05) return;
    img.setPointerCapture(e.pointerId);
    dragging = true; moved = false; startY = e.clientY; dragY = 0; pts.length = 0; track(e.clientY);
  });
  img.addEventListener('pointermove', (e) => {
    if (!dragging || pinch > 1.05) return;
    let d = e.clientY - startY;
    if (Math.abs(d) > 4) moved = true;
    if (d < 0) d = rubberband(d, 160);
    dragY = d;
    track(e.clientY);
    applyFrame(spring.value, dragY, pinch);
  });
  function endDrag() {
    if (!dragging) return;
    dragging = false;
    const v = vel();
    const willClose = dragY > 120 || dragY + project(v) > 160;
    if (willClose && opened) {
      closing = true;
      haptic(8);
      const fly = new Spring({
        value: dragY, damping: 1, response: 0.32, precision: 0.8,
        onUpdate: (y) => { dragY = y; applyFrame(Math.max(0, 1 - y / 500), y, pinch); },
        onRest: finishRemove,
      });
      fly.to(Math.max(window.innerHeight, dragY + 420), { velocity: Math.max(v, 400) });
      return;
    }
    const backSpring = new Spring({
      value: dragY, damping: 0.9, response: 0.34, precision: 0.4,
      onUpdate: (y) => { dragY = y; applyFrame(spring.value, dragY, pinch); },
    });
    backSpring.to(0, { velocity: v });
  }
  img.addEventListener('pointerup', endDrag);
  img.addEventListener('pointercancel', endDrag);

  // Pinça e duplo toque (simples).
  let lastTap = 0;
  const touches = new Map();
  let pinch0 = 1, dist0 = 0;
  img.addEventListener('click', (e) => {
    if (moved) { e.preventDefault(); return; }
    const now = performance.now();
    if (now - lastTap < 320) {
      pinch = pinch > 1.2 ? 1 : 2.4;
      applyFrame(spring.value, dragY, pinch);
      lastTap = 0;
    } else lastTap = now;
  });
  img.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) touches.set(t.identifier, t);
    if (e.touches.length === 2) {
      dragging = false;
      const [a, b] = [...e.touches];
      dist0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      pinch0 = pinch;
    }
  }, { passive: true });
  img.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2) return;
    const [a, b] = [...e.touches];
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    pinch = Math.max(1, Math.min(4, pinch0 * (dist / dist0)));
    dragY = 0;
    applyFrame(spring.value, 0, pinch);
  }, { passive: true });
  img.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) touches.delete(t.identifier);
  });

  closeBtn.focus();
}

let installed = false;
export function installPhotoViewer() {
  if (installed) return;
  installed = true;
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('.visit-photo');
    if (!t || t.closest('.photo-viewer')) return;
    e.preventDefault();
    e.stopPropagation();
    openPhotoViewer(t);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target.closest?.('.visit-photo');
    if (!t || t.closest('.photo-viewer')) return;
    e.preventDefault();
    openPhotoViewer(t);
  });
}
installPhotoViewer();
