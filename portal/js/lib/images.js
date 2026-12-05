// Images in design documents. The full-size image stays in Google Drive (or on the uploader's computer);
// the portal keeps a smaller preview with the document, so everyone sees it right away without opening
// Drive, even people who can't open the Drive folder.

/** Preview sizes: in the document, as a cover thumbnail, and in the demo (which keeps everything in this browser). */
export const PREVIEW = { maxSide: 1280, maxChars: 700000 };
export const THUMB = { maxSide: 560, maxChars: 70000 };
export const DEMO_PREVIEW = { maxSide: 720, maxChars: 160000 };

const TYPES = /^image\//;
export const looksLikeImage = (file) => TYPES.test(file?.type ?? file?.mimeType ?? '') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(file?.name ?? '');

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file isn’t an image the browser can open. Use PNG, JPEG, WebP, or GIF.'));
    img.src = src;
  });
}

/**
 * Makes a preview of an image (a Blob, File, or data URL): scaled down to fit `maxSide`, as WebP (or JPEG
 * where the browser can't make WebP), and small enough to store (`maxChars`). Returns { preview, w, h }.
 */
export async function makePreview(source, { maxSide = PREVIEW.maxSide, maxChars = PREVIEW.maxChars } = {}) {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await loadImage(url);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error('That image is empty.');
    let side = maxSide;
    let quality = 0.86;
    for (let tries = 0; tries < 8; tries++) {
      const scale = Math.min(1, side / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * scale));
      const h = Math.max(1, Math.round(h0 * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, w, h);
      let data = canvas.toDataURL('image/webp', quality);
      // Browsers that can't make WebP hand back a PNG; JPEG is much smaller (on white, since it has no transparency).
      if (!data.startsWith('data:image/webp')) {
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, h);
        data = canvas.toDataURL('image/jpeg', quality);
      }
      if (data.length <= maxChars) return { preview: data, w, h };
      side = Math.round(side * 0.8);
      quality = Math.max(0.6, quality - 0.06);
    }
    throw new Error('That image is too detailed to preview. Try a smaller version.');
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}

/** The RGBA pixels of an image, scaled to fit `side` (for picking colors). Returns { data, w, h, canvas }. */
export async function readPixels(src, side = 480) {
  const img = await loadImage(src);
  const scale = Math.min(1, side / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || side) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || side) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  try {
    return { data: g.getImageData(0, 0, w, h).data, w, h, canvas };
  } catch {
    throw new Error('The browser won’t let the portal read that image’s colors.');
  }
}

/** Every image a module's blocks show. */
export const imageIdsIn = (blocks) => (blocks ?? []).flatMap((b) => (b.kind === 'gallery' ? b.items.map((i) => i.imageId).filter(Boolean) : []));

/** Lets someone choose image files from their computer. Resolves [File], or [] if they cancel. */
export function chooseImageFiles({ multiple = true } = {}) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple });
    input.onchange = () => resolve([...input.files]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}
