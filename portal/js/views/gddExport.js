// Exporting a design document (or a snapshot of one) as a single file to keep: a Word document that opens
// in Word, Google Docs, Pages, and LibreOffice; a PDF or paper copy from the print window; or a web page
// with its images inside. Anyone who can read a document can export it, so people who leave the studio
// keep their pitches.
import { html, render, useState } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { isStarted, templateOf, moduleStatusLabel, charterFields, pillarNames } from '../lib/gdd.js';
import { projectStatusLabel } from '../lib/constants.js';
import { fmtFull, fromMillis, today } from '../lib/dates.js';
import { normalizeHex } from '../lib/color.js';
import { cx, storageGet, storageSet } from '../lib/util.js';
import { DocxWriter, CONTENT_WIDTH } from '../lib/docx.js';
import { userOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Switch } from '../ui/components.js';
import { Modal, toast, toastError } from '../ui/overlays.js';
import { richBlocks, inlineParts } from '../ui/richtext.js';
import { blockEmpty, charterValues, milestoneItems } from './gddBlocks.js';
import { loadImage } from './gddImages.js';
import { paletteIssues, alikeText } from './gddPalette.js';
import { printTree, printImageIds, printDocument, docName, PrintDoc } from './gddPrint.js';

const FORMAT_KEY = 'csPortalExportFormat';
const FORMATS = [
  { id: 'docx', icon: 'file', label: 'Word document', ext: '.docx', blurb: 'Editable. Opens in Word, Google Docs, Pages, and LibreOffice.' },
  { id: 'pdf', icon: 'printer', label: 'PDF or paper', ext: '', blurb: 'Opens the print window. Choose “Save as PDF” as the printer for a PDF.' },
  { id: 'html', icon: 'globe', label: 'Web page', ext: '.html', blurb: 'One file with the images inside, laid out like the printout. Opens in any browser.' },
];

export function ExportDialog({ d, onClose }) {
  const [format, setFormat] = useState(() => {
    const f = storageGet(FORMAT_KEY, 'docx');
    return FORMATS.some((x) => x.id === f) ? f : 'docx';
  });
  const [cover, setCover] = useState(true);
  const [unwritten, setUnwritten] = useState(false);
  const [busy, setBusy] = useState(false);
  const blank = Object.values(d.modules).filter((m) => !isStarted(m)).length;
  const go = async () => {
    setBusy(true);
    storageSet(FORMAT_KEY, format);
    const opts = { cover, unwritten };
    try {
      if (format === 'pdf') await printDocument(d, opts);
      else {
        const blob = format === 'docx' ? await docxBlob(d, opts) : await htmlBlob(d, opts);
        const name = saveFile(blob, fileName(d, format));
        toast(`Downloaded “${name}.”`);
      }
      onClose();
    } catch (e) { toastError(e, 'It didn’t export'); setBusy(false); }
  };
  const f = FORMATS.find((x) => x.id === format);
  return html`<${Modal} title=${d.snap ? `Export “${d.snap.name}”` : 'Export'} size="narrow" onClose=${onClose}>
    <div class="modal-body stack">
      <p class="muted">Download the whole ${d.snap ? 'snapshot' : d.project ? 'design document' : 'pitch'} as one file to keep or share.</p>
      <div class="export-formats" role="radiogroup" aria-label="File type">
        ${FORMATS.map((x) => html`<button type="button" key=${x.id} role="radio" aria-checked=${format === x.id} class=${cx('tpl', 'export-format', format === x.id && 'on')}
          onClick=${() => setFormat(x.id)}><b><${Icon} name=${format === x.id ? 'check' : x.icon} size=${15} />${x.label}${x.ext && html` <small class="muted">${x.ext}</small>`}</b>
          <span class="muted">${x.blurb}</span></button>`)}
      </div>
      <${Switch} checked=${cover} onChange=${setCover} title="Cover and contents">The title, tagline, ${d.snap ? 'snapshot' : d.project ? 'lead' : 'author'}, and a list of every module.</${Switch}>
      ${blank > 0 && html`<${Switch} checked=${unwritten} onChange=${setUnwritten} title="Modules not written yet">${blank} module${blank === 1 ? '' : 's'}, shown by title only.</${Switch}>`}
    </div>
    <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
      <button type="button" class="btn primary" onClick=${go} disabled=${busy}><${Icon} name=${format === 'pdf' ? 'printer' : 'download'} size=${16} />
        ${busy ? 'Getting it ready…' : format === 'pdf' ? 'Print' : `Download ${f.ext}`}</button></div>
  </${Modal}>`;
}

// ---------- Files ----------

/** The file name for an export: “Interim - Design document.docx.” Characters files can't have are dropped. */
export function fileName(d, format) {
  const base = docName(d).replace(/\u2013/g, '-').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Design document';
  return `${base}.${format}`;
}

/** Hands the browser a file to save. Returns its name. */
export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  // Some browsers read the link after the click, so it stays a moment.
  setTimeout(() => a.remove(), 1000);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return name;
}

/** A design document read once (not kept live): { gdd, modules, comments }. */
export function readGdd(gid) {
  return new Promise((resolve, reject) => {
    let done = false;
    let stop = null;
    const end = () => setTimeout(() => stop?.(), 0);
    stop = api().watchGdd(gid, (x) => { if (!done) { done = true; resolve(x); end(); } }, (e) => { if (!done) { done = true; reject(e); end(); } });
    if (done) end();
  });
}

/** The pitches (design documents with no project yet), read once, as a list. */
export function readPitches() {
  return new Promise((resolve, reject) => {
    let done = false;
    let stop = null;
    const end = () => setTimeout(() => stop?.(), 0);
    stop = api().watchPitches((x) => { if (!done) { done = true; resolve(Object.values(x ?? {})); end(); } }, (e) => { if (!done) { done = true; reject(e); end(); } });
    if (done) end();
  });
}

/** Downloads a pitch as a Word document, from anywhere: used when someone leaves the studio. */
export async function downloadPitch(s, gid) {
  const data = await readGdd(gid);
  if (!data?.gdd) throw new Error('That pitch wasn’t found.');
  const d = { s, gid, project: null, ...data, pillars: pillarNames(data.modules) };
  return saveFile(await docxBlob(d), fileName(d, 'docx'));
}

// ---------- Web page ----------

const PAGE_CSS = `body{background:#ffffff;margin:0}
.print-root{display:block!important;max-width:820px;margin:0 auto;padding:40px 28px}
@media print{.print-root{max-width:none;padding:0}}`;

/** The print layout as one web page, with the portal's styles and the images inside it. */
export async function htmlBlob(d, { cover = true, unwritten = false } = {}) {
  const tree = printTree(d.modules, unwritten);
  await Promise.all(printImageIds(d, tree, cover).map((id) => loadImage(d.gid, id).catch(() => null)));
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px;visibility:hidden;pointer-events:none';
  document.body.append(host);
  let body;
  try {
    render(html`<${PrintDoc} d=${d} tree=${tree} cover=${cover} made="Exported" />`, host);
    // Pictures show once their effects run.
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    body = host.innerHTML;
  } finally {
    render(null, host);
    host.remove();
  }
  const css = await portalCss();
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const page = `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(docName(d))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;900&display=swap" rel="stylesheet">
<style>
${css.replace(/<\/style/gi, '<\\/style')}
${PAGE_CSS}
</style>
</head>
<body class="printing"><div class="print-root">${body}</div></body>
</html>
`;
  return new Blob([page], { type: 'text/html;charset=utf-8' });
}

async function portalCss() {
  const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find((l) => /portal\.css/.test(l.href));
  if (link) {
    try {
      const r = await fetch(link.href);
      if (r.ok) return await r.text();
    } catch { /* read the loaded rules instead */ }
  }
  return [...document.styleSheets].filter((x) => /portal\.css/.test(x.href ?? '')).flatMap((x) => {
    try { return [...x.cssRules].map((r) => r.cssText); } catch { return []; }
  }).join('\n');
}

// ---------- Word ----------

const split = (total, n) => Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999');
const SHADE = 'F4ECF0';
const MUTED = '6B6B6B';

/** An image as a JPEG on white (Word, Docs, and Pages all show JPEGs), with its size in pixels. */
async function toJpeg(src, w0, h0) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = img.naturalWidth || w0 || 800;
  const h = img.naturalHeight || h0 || 600;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  const blob = await new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('An image couldn’t be converted.'))), 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** The document as a Word file (a Blob). Same options as printing. */
export async function docxBlob(d, { cover = true, unwritten = false } = {}) {
  const { s, gid, gdd, project, snap } = d;
  const tree = printTree(d.modules, unwritten);
  const title = snap?.title || gdd.title || project?.name || 'Untitled';
  const tagline = snap ? snap.tagline : gdd.tagline;
  const kind = project ? 'Game design document' : 'Game pitch';
  const lead = project ? (project.lead ? userOf(s, project.lead) : null) : userOf(s, gdd.author);
  const w = new DocxWriter({ title, subject: kind, creator: lead?.name ?? '', footer: snap ? `${title} · ${snap.name}` : title });
  const ctx = { gid, project: snap ? null : project, pillars: d.pillars };

  // Images, converted and added in reading order, so the same document always makes the same file.
  const ids = printImageIds(d, tree, cover);
  const loaded = await Promise.all(ids.map(async (id) => {
    try {
      const img = await loadImage(gid, id);
      return img?.preview ? { ...(await toJpeg(img.preview, img.w, img.h)), name: img.name } : null;
    } catch (e) { console.warn('Image left out of the export', id, e); return null; }
  }));
  const pics = new Map();
  ids.forEach((id, i) => { const x = loaded[i]; if (x) pics.set(id, { ...w.addImage({ bytes: x.bytes, w: x.w, h: x.h }), alt: x.name }); });

  const mods = tree.flatMap((c) => c.modules.flatMap((m) => [m, ...m.children]));
  const marks = new Map(mods.map((m, i) => [m.id, `module_${i + 1}`]));

  if (cover) {
    const art = gdd.cover?.imageId && pics.get(gdd.cover.imageId);
    if (art) w.image(art, { maxH: 5400, descr: 'Cover image' });
    w.para(kind, { style: 'Kicker', before: art ? 240 : 2400 });
    w.heading(0, title);
    if (tagline) w.para(tagline, { style: 'Subtitle' });
    const facts = [
      lead && [project ? 'Lead' : 'Pitched by', lead.name],
      project && ['Status', projectStatusLabel(project.status)],
      ['Template', templateOf(gdd.template).label],
      snap ? ['Snapshot', `${snap.name}, ${fmtFull(fromMillis(snap.at))}`] : ['Exported', fmtFull(today())],
    ].filter(Boolean);
    w.table({
      widths: [2200, CONTENT_WIDTH - 2200],
      lines: 'none',
      rows: facts.map(([k, v]) => ({ cells: [
        { paras: [w.paraXml([{ text: k, b: true, caps: true, color: MUTED, size: 16 }], { style: 'TableText' })] },
        { paras: [w.paraXml([{ text: v, b: true }], { style: 'TableText' })] },
      ] })),
    });
    if (snap?.note) w.para(snap.note, { style: 'Quote' });

    w.para('Contents', { style: 'ContentsTitle', pageBreakBefore: true });
    for (const c of tree) {
      w.para(c.label, { style: 'Kicker', keepNext: true, before: 200 });
      for (const m of c.modules) {
        w.para([{ text: m.title || 'Untitled module', anchor: marks.get(m.id) }], { indent: 240, after: 40, keepNext: m.children.length > 0 });
        for (const k of m.children) w.para([{ text: k.title || 'Untitled module', anchor: marks.get(k.id), color: MUTED }], { indent: 600, after: 40 });
      }
    }
  }
  if (!tree.length) w.para('Nothing’s been written in this document yet.', { style: 'Muted', pageBreakBefore: cover });
  tree.forEach((c, i) => {
    w.heading(1, c.label, { pageBreakBefore: cover || i > 0 });
    for (const m of c.modules) writeModule(w, m, ctx, pics, marks, 2);
  });
  return w.toBlob();
}

function writeModule(w, m, ctx, pics, marks, level) {
  const started = isStarted(m);
  w.heading(level, m.title || 'Untitled module', { bookmark: marks.get(m.id) });
  w.para(started ? `${moduleStatusLabel(m.status)}${m.frozen ? ' · Frozen' : ''}` : 'Not written yet', { style: 'Status', keepNext: true });
  if (m.summary) w.para(m.summary, { style: 'Summary' });
  if (started) for (const b of m.blocks ?? []) if (!blockEmpty(b, ctx)) writeBlock(w, b, ctx, pics);
  for (const k of m.children ?? []) writeModule(w, k, ctx, pics, marks, 3);
}

const lineRuns = (lines) => lines.flatMap((l, i) => (i ? [{ br: true }, ...inlineParts(l)] : inlineParts(l)));

function writeRich(w, text) {
  for (const b of richBlocks(text)) {
    if (b.type === 'p') w.para(lineRuns(b.lines));
    else if (b.type === 'quote') w.para(lineRuns(b.lines), { style: 'Quote' });
    else if (b.type === 'h') w.heading(b.level === 1 ? 5 : 6, inlineParts(b.text));
    else w.list(b.items.map(inlineParts), { ordered: b.type === 'ol' });
  }
}

const cellPara = (w, text, opts = {}) => w.paraXml(text ? [{ text: String(text), b: opts.b }] : '', { style: 'TableText', align: opts.align });

function writeBlock(w, b, ctx, pics) {
  if (b.label) w.heading(4, b.label);
  if (b.kind === 'text') return writeRich(w, b.text);
  if (b.kind === 'list') {
    const items = b.items.filter((i) => i.title.trim() || i.text.trim());
    return w.list(items.map((it) => [
      it.title.trim() && { text: it.title, b: true },
      it.title.trim() && it.text.trim() && { br: true },
      it.text.trim() && { text: it.text },
    ]), { ordered: true });
  }
  if (b.kind === 'table') {
    const rows = b.rows.filter((r) => Object.values(r.cells ?? {}).some((x) => String(x).trim()));
    return w.table({
      widths: split(CONTENT_WIDTH, b.columns.length),
      rows: [{ header: true, cells: b.columns.map((c) => ({ paras: [cellPara(w, c.name, { b: true })] })) },
        ...rows.map((r) => ({ cells: b.columns.map((c) => ({ paras: [cellPara(w, r.cells?.[c.id] ?? '')] })) }))],
    });
  }
  if (b.kind === 'loop') {
    w.list(b.steps.filter((x) => x.text.trim()).map((x) => x.text), { ordered: true });
    return w.para([{ text: 'Then back to step 1.', i: true }], { style: 'Muted' });
  }
  if (b.kind === 'charter') {
    const vals = charterValues(b, ctx);
    return w.table({
      widths: [2400, CONTENT_WIDTH - 2400],
      rows: charterFields.filter(([k]) => String(vals[k] ?? '').trim()).map(([k, name]) => ({ cells: [
        { fill: SHADE, paras: [cellPara(w, name, { b: true })] }, { paras: [cellPara(w, vals[k])] }] })),
    });
  }
  if (b.kind === 'milestones') {
    const items = [...milestoneItems(b, ctx)].sort(byDate);
    return w.table({
      widths: [CONTENT_WIDTH - 2600, 2600],
      rows: [{ header: true, cells: [{ paras: [cellPara(w, 'Milestone', { b: true })] }, { paras: [cellPara(w, 'Date', { b: true })] }] },
        ...items.map((m) => ({ cells: [{ paras: [cellPara(w, m.name)] }, { paras: [cellPara(w, m.date ? fmtFull(m.date) : 'No date')] }] }))],
    });
  }
  if (b.kind === 'gallery') return writeGallery(w, b, pics);
  if (b.kind === 'palette') return writePalette(w, b);
  return null;
}

function writeGallery(w, b, pics) {
  const items = b.items.filter((i) => i.imageId);
  const sheet = b.layout === 'sheet';
  const pic = (it, maxW, maxH) => {
    const img = pics.get(it.imageId);
    if (!img) return w.paraXml([{ text: 'Image not available', i: true }], { style: 'Muted', align: 'center' });
    const [cx, cy] = DocxWriter.fit(img, maxW, maxH);
    return w.paraXml([{ xml: w.imageRun(img, cx, cy, it.caption || img.alt || '') }], { align: 'center', after: 40, keepNext: !!it.caption });
  };
  const caption = (it) => (it.caption ? [w.paraXml(it.caption, { style: 'Caption', align: 'center' })] : []);
  // One image on its own is shown large.
  if (items.length === 1) {
    w.add(pic(items[0], Math.round(CONTENT_WIDTH * 0.85), 8640));
    caption(items[0]).forEach((x) => w.add(x));
    return w;
  }
  // Otherwise a grid of three across, or a model sheet side by side (up to four across).
  const cols = sheet ? Math.min(items.length, 4) : 3;
  const widths = split(CONTENT_WIDTH, cols);
  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    const row = items.slice(i, i + cols);
    rows.push({ cells: widths.map((cw, j) => (row[j] ? { align: sheet ? 'bottom' : 'top', paras: [pic(row[j], cw - 240, sheet ? 5040 : 2880), ...caption(row[j])] } : { paras: [] })) });
  }
  return w.table({ widths, rows, lines: 'none' });
}

function writePalette(w, b) {
  const colors = b.colors.filter((c) => normalizeHex(c.hex));
  const uses = colors.some((c) => c.use?.trim());
  const widths = uses ? [900, 2700, 1300, CONTENT_WIDTH - 4900] : [900, CONTENT_WIDTH - 2200, 1300];
  const head = ['', 'Color', 'Hex', ...(uses ? ['What it’s for'] : [])];
  w.table({
    widths,
    rows: [{ header: true, cells: head.map((t) => ({ paras: [cellPara(w, t, { b: true })] })) },
      ...colors.map((c) => {
        const hex = normalizeHex(c.hex).replace('#', '').toUpperCase();
        return { cells: [
          { fill: hex, paras: [w.paraXml('', { style: 'TableText' })] },
          { paras: [cellPara(w, c.name || 'Unnamed', { b: true })] },
          { paras: [cellPara(w, `#${hex}`)] },
          ...(uses ? [{ paras: [cellPara(w, c.use ?? '')] }] : []),
        ] };
      })],
  });
  if (colors.length < 2) return w;
  const issues = paletteIssues(colors);
  if (!issues.length) return w.para([{ text: 'Colorblind check: ', b: true }, { text: 'no look-alikes for red-blind, green-blind, or blue-blind players.' }], { style: 'Muted' });
  issues.forEach((x) => w.para([{ text: `${x.vision.label} (${x.vision.who}): `, b: true }, { text: alikeText(x.pairs) }], { style: 'Muted', after: 40 }));
  return w.para('If they mean different things, show the difference another way too, like a shape, icon, or pattern.', { style: 'Muted' });
}
