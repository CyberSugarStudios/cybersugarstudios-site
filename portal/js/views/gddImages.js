// Images in design documents: galleries, the lightbox (with a colorblind view), and adding images from
// Google Drive or this computer. Each image is stored as a preview with the document, so everyone sees it
// without opening Drive; the full-size image stays in Drive, a click away.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { api, getState } from '../store.js';
import { LIMITS } from '../lib/gdd.js';
import { VISION, MATRICES, visionOf } from '../lib/color.js';
import { makePreview, looksLikeImage, chooseImageFiles, PREVIEW, DEMO_PREVIEW } from '../lib/images.js';
import { rid, cx, safeUrl } from '../lib/util.js';
import { driveConfigured, pickDriveFiles, driveToken, downloadDriveImage } from '../drive.js';
import { designFolderFor } from '../driveProjects.js';
import { Icon } from '../ui/icons.js';
import { Seg, Empty } from '../ui/components.js';
import { Modal, toast } from '../ui/overlays.js';

// ---------- Loading ----------

// Images never change, so each is loaded once per visit and kept.
const cache = new Map();
const key = (gid, iid) => `${gid}/${iid}`;
export function loadImage(gid, iid) {
  const k = key(gid, iid);
  if (!cache.has(k)) {
    const p = api().getImage(gid, iid).catch((e) => { cache.delete(k); throw e; });
    cache.set(k, p);
    p.then((img) => { cache.set(k, Promise.resolve(img)); cached.set(k, img); }).catch(() => {});
  }
  return cache.get(k);
}
const cached = new Map();                  // what's already loaded, to show without waiting
export const cachedImage = (gid, iid) => cached.get(key(gid, iid));
export const rememberImage = (gid, img) => { cached.set(key(gid, img.id), img); cache.set(key(gid, img.id), Promise.resolve(img)); };

/** An image, loaded when it scrolls near the screen (or right away with `eager`). undefined while loading, null if gone. */
function useImage(gid, iid, ref, eager) {
  const [img, setImg] = useState(() => (iid ? cachedImage(gid, iid) : null));
  useEffect(() => {
    if (!iid) { setImg(null); return undefined; }
    const now = cachedImage(gid, iid);
    if (now !== undefined) { setImg(now); return undefined; }
    setImg(undefined);
    let live = true;
    const start = () => loadImage(gid, iid).then((x) => live && setImg(x ?? null)).catch(() => live && setImg(null));
    if (eager || !ref.current || !('IntersectionObserver' in window)) { start(); return () => { live = false; }; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '600px' });
    io.observe(ref.current);
    return () => { live = false; io.disconnect(); };
  }, [gid, iid]);
  return img;
}

/** One stored image. `fit` is 'cover' (cropped to fill) or 'contain' (the whole image). */
export function Picture({ gid, id, alt = '', fit = 'cover', eager = false, filter }) {
  const ref = useRef();
  const img = useImage(gid, id, ref, eager);
  if (img === null) return html`<span class="pic-missing" ref=${ref}><${Icon} name="image" size=${20} /><small>Image removed</small></span>`;
  if (!img) return html`<span class="pic-loading" ref=${ref} aria-label="Loading image" />`;
  return html`<img ref=${ref} src=${img.preview} alt=${alt} width=${img.w} height=${img.h} class=${cx('pic-img', fit)} decoding="async"
    style=${filter && filter !== 'typical' ? `filter:url(#cvd-${filter})` : undefined} />`;
}

// ---------- Colorblind view for images ----------

/** SVG filters that show an image the way people with each kind of colorblindness see it. */
export function VisionFilters() {
  const values = (m) => `${m[0].join(' ')} 0 0 ${m[1].join(' ')} 0 0 ${m[2].join(' ')} 0 0 0 0 0 1 0`;
  return html`<svg class="cvd-defs" width="0" height="0" aria-hidden="true" focusable="false">
    ${Object.entries(MATRICES).map(([id, m]) => html`<filter key=${id} id=${`cvd-${id}`} color-interpolation-filters="linearRGB">
      <feColorMatrix type="matrix" values=${values(m)} /></filter>`)}
  </svg>`;
}

// ---------- Reading ----------

export function GalleryView({ b, ctx }) {
  const [open, setOpen] = useState(null);
  const items = b.items.filter((i) => i.imageId);
  const sheet = b.layout === 'sheet';
  // One image on its own is shown whole, not cropped to a tile.
  const whole = sheet || items.length === 1;
  return html`<div class="block" data-bid=${b.id}>
    ${b.label && html`<h4 class="block-label">${b.label}</h4>`}
    <div class=${cx('gallery', sheet ? 'sheet' : items.length === 1 ? 'single' : 'grid')} style=${sheet ? `--cols:${Math.min(items.length, 6)}` : undefined}>
      ${items.map((it, i) => html`<figure key=${it.id}>
        ${ctx.print ? html`<${Picture} gid=${ctx.gid} id=${it.imageId} alt=${it.caption} fit="contain" eager />`
          : html`<button type="button" class="pic" onClick=${() => setOpen(i)} aria-label=${`Open ${it.caption || 'image'} larger`}>
            <${Picture} gid=${ctx.gid} id=${it.imageId} alt=${it.caption} fit=${whole ? 'contain' : 'cover'} /></button>`}
        ${it.caption && html`<figcaption>${it.caption}</figcaption>`}
      </figure>`)}
    </div>
    ${open != null && html`<${Lightbox} gid=${ctx.gid} items=${items} at=${open} onClose=${() => setOpen(null)} />`}
  </div>`;
}

export function Lightbox({ gid, items, at, onClose }) {
  const [i, setI] = useState(at);
  const [vision, setVision] = useState('typical');
  const it = items[i];
  const img = cachedImage(gid, it.imageId);
  const step = (d) => setI((x) => (x + d + items.length) % items.length);
  useEffect(() => {
    const onKey = (e) => { if (items.length > 1 && e.key === 'ArrowRight') step(1); if (items.length > 1 && e.key === 'ArrowLeft') step(-1); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [items.length]);
  const link = safeUrl(img?.url ?? '');
  const v = visionOf(vision);
  return html`<${Modal} title=${it.caption || img?.name || 'Image'} size="lightbox" onClose=${onClose}>
    <${VisionFilters} />
    <div class="modal-body lightbox-body">
      <div class="lightbox-pic"><${Picture} key=${it.imageId} gid=${gid} id=${it.imageId} alt=${it.caption} fit="contain" eager filter=${vision} /></div>
      <div class="lightbox-tools">
        <div class="field"><span>See it as</span><${Seg} label="See it as" value=${vision} onChange=${setVision} options=${VISION.map((x) => ({ id: x.id, label: x.label }))} />
          ${vision !== 'typical' && html`<small>How it looks with ${v.long} (${v.who}). Simulated, at full strength.</small>`}</div>
        <div class="row lightbox-nav">
          ${items.length > 1 && html`<button type="button" class="btn sm secondary" onClick=${() => step(-1)} aria-label="Previous image"><${Icon} name="left" size=${15} /></button>
            <small class="muted">${i + 1} of ${items.length}</small>
            <button type="button" class="btn sm secondary" onClick=${() => step(1)} aria-label="Next image"><${Icon} name="right" size=${15} /></button>`}
          <span class="grow" />
          ${link ? html`<a class="btn sm secondary" href=${link} target="_blank" rel="noopener"><${Icon} name="drive" size=${15} />Full size in Drive</a>`
            : img && html`<small class="muted">${img.w} × ${img.h} preview</small>`}
        </div>
      </div>
    </div>
  </${Modal}>`;
}

// ---------- Adding images ----------

const niceName = (name = '') => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, LIMITS.caption);

/**
 * Where images come from here: Drive (with the folder they upload to), or only this computer.
 * `project` is null for a pitch.
 */
export function imageSources(project) {
  const s = getState();
  if (s.mode === 'demo' || !driveConfigured()) return { drive: false };
  const folder = project ? designFolderFor(project, s) : null;
  return {
    drive: true,
    folder,
    // The project's Design Document folder, or (for a folder pasted by hand) the project's own folder.
    where: !folder ? (project ? 'your Google Drive (the project’s design document folder isn’t shared with you yet)' : 'your Google Drive')
      : folder === project.designFolderUrl ? `${project.name} › Design Document` : `${project.name}’s Drive folder`,
  };
}

/**
 * Starts adding images, from inside a click: Google's picker (`from: 'drive'`) or a file chooser
 * (`from: 'computer'`). Stores a preview of each and resolves the added images, [{ id, name, caption }].
 * `onProgress(done, total)` reports progress while previews are made.
 */
export function addImages({ gid, moduleId, project, from, multiple = true, onProgress }) {
  const s = getState();
  const src = imageSources(project);
  const drive = from === 'drive' && src.drive;
  // The picker and file chooser must open right away, still inside the click.
  const picking = drive
    ? pickDriveFiles({ folderUrl: src.folder ?? '', email: s.me?.email, title: `Add images${src.folder ? ` to ${src.where}` : ''}`, images: true })
    : chooseImageFiles({ multiple });
  return picking.then(async (picked) => {
    const files = (multiple ? picked : picked.slice(0, 1));
    const images = files.filter((f) => looksLikeImage(f) || (drive && !f.mimeType));
    const skipped = files.filter((f) => !images.includes(f)).map((f) => f.name);
    const added = [];
    const failed = [];
    const tok = drive && images.length ? await driveToken(s.me?.email) : null;
    for (const [n, f] of images.entries()) {
      onProgress?.(n, images.length);
      try {
        const got = drive ? await downloadDriveImage(tok, f.id) : { blob: f, name: f.name, url: '' };
        const { preview, w, h } = await makePreview(got.blob, s.mode === 'demo' ? DEMO_PREVIEW : PREVIEW);
        const name = (got.name || f.name || 'image').slice(0, 200);
        const url = drive ? safeUrl(got.url || f.url || '').slice(0, 500) : '';
        const data = { moduleId: moduleId ?? null, name, preview, w, h, driveId: drive ? String(f.id).slice(0, 200) : '', url };
        const id = await api().addImage(gid, data);
        rememberImage(gid, { id, ...data, by: s.me?.uid, at: Date.now() });
        added.push({ id, name, caption: niceName(name) });
      } catch (e) {
        failed.push(`${f.name || 'An image'}: ${e.message}`);
      }
    }
    onProgress?.(images.length, images.length);
    if (skipped.length) toast(`${skipped.join(', ')} ${skipped.length === 1 ? 'isn’t an image' : 'aren’t images'}, so ${skipped.length === 1 ? 'it was' : 'they were'} skipped.`, 'error');
    if (failed.length) toast(failed.length === 1 ? failed[0] : `${failed.length} images weren’t added. ${failed[0]}`, 'error');
    return added;
  });
}

/** Buttons for adding images: Drive and this computer (or only this computer, without Drive). */
export function AddImageButtons({ ctx, onAdded, multiple = true, label = 'Add images', small = true, disabled }) {
  const [busy, setBusy] = useState(null);
  const src = imageSources(ctx.project);
  const start = (from) => {
    const run = addImages({ gid: ctx.gid, moduleId: ctx.moduleId ?? null, project: ctx.project, from, multiple, onProgress: (n, t) => setBusy({ n, t }) });
    run.then((added) => { if (added.length) onAdded(added); }).catch((e) => { if (!/closed/i.test(e.message)) toast(e.message, 'error'); }).finally(() => setBusy(null));
  };
  if (busy) return html`<span class="hint uploading"><span class="spinner" />${busy.t ? `Making previews… ${Math.min(busy.n + 1, busy.t)} of ${busy.t}` : 'Waiting for your images…'}</span>`;
  const sz = small ? 'sm' : '';
  return html`<span class="row" style="gap:6px">
    ${src.drive && html`<button type="button" class=${cx('btn secondary', sz)} disabled=${disabled} onClick=${() => start('drive')} title=${`Upload to, or pick from, ${src.where}`}>
      <${Icon} name="drive" size=${14} />${label} from Drive</button>`}
    <button type="button" class=${cx('btn', src.drive ? 'ghost' : 'secondary', sz)} disabled=${disabled} onClick=${() => start('computer')}
      title=${src.drive ? 'Only a preview is kept, not the full-size file' : undefined}><${Icon} name="upload" size=${14} />${src.drive ? 'From this computer' : label}</button>
  </span>`;
}

// ---------- Editing a gallery ----------

const moveIn = (xs, i, d) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

export function GalleryEditor({ b, set, ctx }) {
  const items = b.items;
  const setItems = (next) => set({ items: next });
  const upd = (i, patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const full = items.length >= LIMITS.images;
  const added = (list) => {
    list.forEach((x) => ctx.onUploaded?.(x.id));
    setItems([...items, ...list.map((x) => ({ id: rid(6), imageId: x.id, caption: x.caption }))].slice(0, LIMITS.images));
  };
  const src = imageSources(ctx.project);
  return html`<div class="block-edit">
    <div class=${cx('gallery-edit', b.layout === 'sheet' && 'sheet')}>
      ${items.map((it, i) => html`<div class="gallery-item" key=${it.id}>
        <div class="slot">${it.imageId ? html`<${Picture} gid=${ctx.gid} id=${it.imageId} alt=${it.caption} fit="contain" eager />`
          : html`<div class="empty-slot"><${Icon} name="image" size=${22} /><${AddImageButtons} ctx=${ctx} multiple=${false} label="Add"
            onAdded=${([x]) => { ctx.onUploaded?.(x.id); upd(i, { imageId: x.id, caption: it.caption || x.caption }); }} /></div>`}</div>
        <input class="input" value=${it.caption} maxlength=${LIMITS.caption} placeholder=${b.layout === 'sheet' ? 'View, e.g. Front' : 'Caption'}
          aria-label=${`Caption for image ${i + 1}`} onInput=${(e) => upd(i, { caption: e.target.value })} />
        <span class="row-tools">
          <button type="button" class="btn icon ghost sm" onClick=${() => setItems(moveIn(items, i, -1))} disabled=${i === 0} aria-label="Move image earlier" title="Move earlier"><${Icon} name="left" size=${15} /></button>
          <button type="button" class="btn icon ghost sm" onClick=${() => setItems(moveIn(items, i, 1))} disabled=${i === items.length - 1} aria-label="Move image later" title="Move later"><${Icon} name="right" size=${15} /></button>
          ${it.imageId && b.layout === 'sheet' && html`<button type="button" class="btn icon ghost sm" onClick=${() => upd(i, { imageId: null })} aria-label="Take the image out of this view" title="Empty this view"><${Icon} name="x" size=${15} /></button>`}
          <button type="button" class="btn icon ghost sm" onClick=${() => setItems(items.filter((_, k) => k !== i))} aria-label=${`Remove ${it.caption || 'image'}`} title="Remove"><${Icon} name="trash" size=${15} /></button>
        </span>
      </div>`)}
    </div>
    <div class="row">
      <${AddImageButtons} ctx=${ctx} onAdded=${added} disabled=${full} />
      ${b.layout === 'sheet' && html`<button type="button" class="btn sm ghost" disabled=${full} onClick=${() => setItems([...items, { id: rid(6), imageId: null, caption: '' }])}>
        <${Icon} name="plus" size=${14} />Add a view</button>`}
    </div>
    <small class="hint">${full ? `That’s the most for one part: ${LIMITS.images}.`
      : src.drive ? `Full-size images go to ${src.where}. Everyone sees a preview here, even without opening Drive.`
        : 'The portal keeps a preview of each image, up to 1280 pixels across.'}</small>
  </div>`;
}

// ---------- Choosing an image already in the document ----------

/** Lets someone pick one of the document's images. Resolves through onPick(image). */
export function ImageChooser({ gid, title = 'Choose an image', onPick, onClose, extra }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    let live = true;
    api().listImages(gid).then((xs) => { if (!live) return; xs.forEach((x) => rememberImage(gid, x)); setList(xs); })
      .catch((e) => { toast(e.message, 'error'); onClose(); });
    return () => { live = false; };
  }, [gid]);
  return html`<${Modal} title=${title} size="mid" onClose=${onClose}>
    <div class="modal-body stack">
      ${extra}
      ${!list ? html`<${Empty} title="Loading images…" />` : !list.length ? html`<${Empty} title="No images in this document yet">Add some to a module first, like Art Direction.</${Empty}>`
        : html`<div class="chooser">${list.map((x) => html`<button type="button" key=${x.id} class="pic" onClick=${() => onPick(x)} title=${x.name}>
          <${Picture} gid=${gid} id=${x.id} alt=${x.name} eager /></button>`)}</div>`}
    </div>
  </${Modal}>`;
}
