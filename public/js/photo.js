// Compressão de foto no cliente e miniatura nas listas.
export function photoThumb(v, { size = 44 } = {}) {
  if (!v?.has_photo) return '';
  return `<img class="visit-photo" src="/api/visits/${v.id}/photo" alt="" width="${size}" height="${size}">`;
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
