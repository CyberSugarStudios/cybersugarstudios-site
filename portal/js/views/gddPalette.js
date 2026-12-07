// Color palettes in design documents: swatches with names and hex codes, a "See it as" view for each kind
// of colorblindness, warnings when colors that look different to most people look alike to some, and
// picking colors from an image.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { LIMITS } from '../lib/gdd.js';
import { VISION, visionOf, simulate, lookAlikes, normalizeHex, inkOn, dominantColors, rgbToHex } from '../lib/color.js';
import { readPixels, chooseImageFiles } from '../lib/images.js';
import { rid, cx, andList } from '../lib/util.js';
import { Icon } from '../ui/icons.js';
import { Seg, Empty } from '../ui/components.js';
import { Modal, toast } from '../ui/overlays.js';
import { ImageChooser, loadImage } from './gddImages.js';

const CHECKED = ['protan', 'deutan', 'tritan'];
const named = (c) => c.name?.trim() || c.hex;

/**
 * Look-alike pairs as sentences, grouping colors that run together: "Moss, Ember, and Olive look alike."
 */
export function alikeText(pairs) {
  const groups = [];
  for (const [a, b] of pairs) {
    const ga = groups.find((g) => g.includes(a));
    const gb = groups.find((g) => g.includes(b));
    if (ga && gb && ga !== gb) { ga.push(...gb); groups.splice(groups.indexOf(gb), 1); } else if (ga && !gb) ga.push(b); else if (gb && !ga) gb.push(a); else if (!ga) groups.push([a, b]);
  }
  return groups.map((g) => `${andList(g.map(named))} look alike.`).join(' ');
}

/** What the colorblind check found: [{ vision, pairs }] for each kind with look-alikes. */
export function paletteIssues(colors, visions = CHECKED) {
  return visions.map((id) => ({ vision: visionOf(id), pairs: lookAlikes(colors, id) })).filter((x) => x.pairs.length);
}

function Check({ colors, vision }) {
  if (colors.filter((c) => normalizeHex(c.hex)).length < 2) return null;
  if (vision === 'typical') {
    const issues = paletteIssues(colors);
    if (!issues.length) return html`<p class="cb-check ok"><${Icon} name="check" size=${15} />No look-alikes for red-blind, green-blind, or blue-blind players.</p>`;
    return html`<div class="cb-check warn"><${Icon} name="alert" size=${15} /><div>${issues.map((x) => html`<p key=${x.vision.id}>
      <b>${x.vision.label}</b> (${x.vision.who}): ${alikeText(x.pairs)}</p>`)}
      <small class="muted">If they mean different things, show the difference another way too, like a shape, icon, or pattern.</small></div></div>`;
  }
  const pairs = lookAlikes(colors, vision);
  const v = visionOf(vision);
  return html`<p class=${cx('cb-check', pairs.length ? 'warn' : 'ok')}><${Icon} name=${pairs.length ? 'alert' : 'check'} size=${15} />
    <span>How it looks with ${v.long} (${v.who}). ${pairs.length ? alikeText(pairs) : 'No look-alikes.'}</span></p>`;
}

export function PaletteView({ b, ctx }) {
  const [vision, setVision] = useState('typical');
  const colors = b.colors.filter((c) => normalizeHex(c.hex));
  const shown = (hex) => simulate(hex, vision);
  return html`<div class="block palette-block" data-bid=${b.id}>
    <div class="row palette-head">${b.label && html`<h4 class="block-label">${b.label}</h4>`}<span class="grow" />
      ${!ctx.print && colors.length > 1 && html`<span class="see-as"><small class="muted">See it as</small><${Seg} label="See the palette as" value=${vision} onChange=${setVision}
        options=${VISION.map((x) => ({ id: x.id, label: x.label }))} /></span>`}</div>
    <div class="swatches">${colors.map((c) => html`<div class="swatch" key=${c.id}>
      <span class="chip-color" style=${`background:${shown(c.hex)}`} />
      <div><b>${c.name || 'Unnamed'}</b><code>${c.hex.toUpperCase()}</code>${c.use && html`<small class="muted">${c.use}</small>`}</div>
    </div>`)}</div>
    ${!ctx.print ? html`<${Check} colors=${colors} vision=${vision} />` : html`<${Check} colors=${colors} vision="typical" />`}
  </div>`;
}

// ---------- Editing ----------

const moveIn = (xs, i, d) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

function HexInput({ value, onChange, label }) {
  const [text, setText] = useState(value.toUpperCase());
  useEffect(() => { if (normalizeHex(text) !== value) setText(value.toUpperCase()); }, [value]);
  const bad = !normalizeHex(text);
  return html`<input class=${cx('input hex', bad && 'bad')} value=${text} maxlength="7" spellcheck="false" aria-label=${label} aria-invalid=${bad}
    onInput=${(e) => { setText(e.target.value); const h = normalizeHex(e.target.value); if (h) onChange(h); }}
    onBlur=${() => setText(value.toUpperCase())} />`;
}

export function PaletteEditor({ b, set, ctx }) {
  const [picking, setPicking] = useState(false);
  const colors = b.colors;
  const setColors = (next) => set({ colors: next.slice(0, LIMITS.colors) });
  const upd = (i, patch) => setColors(colors.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const full = colors.length >= LIMITS.colors;
  return html`<div class="block-edit">
    ${colors.map((c, i) => html`<div class="color-edit" key=${c.id}>
      <input type="color" class="color-input" value=${c.hex} aria-label=${`Color ${i + 1}`} onInput=${(e) => upd(i, { hex: e.target.value })} />
      <${HexInput} value=${c.hex} label=${`Color ${i + 1} hex code`} onChange=${(hex) => upd(i, { hex })} />
      <input class="input" value=${c.name} maxlength=${LIMITS.colorName} placeholder="Name, e.g. Lamp amber" aria-label=${`Color ${i + 1} name`} onInput=${(e) => upd(i, { name: e.target.value })} />
      <input class="input grow" value=${c.use} maxlength=${LIMITS.colorUse} placeholder="What it’s for (optional)" aria-label=${`Color ${i + 1} use`} onInput=${(e) => upd(i, { use: e.target.value })} />
      <span class="row-tools">
        <button type="button" class="btn icon ghost sm" onClick=${() => setColors(moveIn(colors, i, -1))} disabled=${i === 0} aria-label="Move color up" title="Move up"><${Icon} name="up" size=${15} /></button>
        <button type="button" class="btn icon ghost sm" onClick=${() => setColors(moveIn(colors, i, 1))} disabled=${i === colors.length - 1} aria-label="Move color down" title="Move down"><${Icon} name="down" size=${15} /></button>
        <button type="button" class="btn icon ghost sm" onClick=${() => setColors(colors.filter((_, k) => k !== i))} aria-label=${`Remove ${c.name || 'color'}`} title="Remove"><${Icon} name="x" size=${15} /></button>
      </span>
    </div>`)}
    <div class="row">
      <button type="button" class="btn sm secondary" disabled=${full} onClick=${() => setColors([...colors, { id: rid(6), hex: colors.length ? colors[colors.length - 1].hex : '#e91c7b', name: '', use: '' }])}>
        <${Icon} name="plus" size=${14} />Add color</button>
      <button type="button" class="btn sm ghost" disabled=${full} onClick=${() => setPicking(true)}><${Icon} name="pipette" size=${14} />Pick colors from an image</button>
      ${full && html`<small class="hint">That’s the most for one palette: ${LIMITS.colors}.</small>`}
    </div>
    <${Check} colors=${colors} vision="typical" />
    ${picking && html`<${ColorsFromImage} gid=${ctx.gid} room=${LIMITS.colors - colors.length} onClose=${() => setPicking(false)}
      onAdd=${(hexes) => { setColors([...colors, ...hexes.map((hex) => ({ id: rid(6), hex, name: '', use: '' }))]); setPicking(false); }} />`}
  </div>`;
}

/**
 * Picks colors from an image: one already in the document, or one from this computer (which isn't saved).
 * Suggests its main colors; clicking the image adds the exact color under the pointer.
 */
function ColorsFromImage({ gid, room, onAdd, onClose }) {
  const [src, setSrc] = useState(null);         // a data or object URL
  if (!src) {
    const local = async () => {
      const [f] = await chooseImageFiles({ multiple: false });
      if (f) setSrc(URL.createObjectURL(f));
    };
    return html`<${ImageChooser} gid=${gid} title="Pick colors from an image" onClose=${onClose}
      onPick=${async (img) => {
        const full = await loadImage(gid, img.id).catch(() => null);
        if (full) setSrc(full.preview); else { toast('That image didn’t load. Try another.', 'error'); }
      }}
      extra=${html`<div class="row"><button type="button" class="btn sm secondary" onClick=${local}><${Icon} name="upload" size=${14} />Use an image from this computer</button>
        <small class="hint">It isn’t uploaded; the portal only reads its colors. Or choose one of the document’s images:</small></div>`} />`;
  }
  return html`<${ColorPickerView} src=${src} room=${room} onAdd=${onAdd} onClose=${() => { if (src.startsWith('blob:')) URL.revokeObjectURL(src); onClose(); }} />`;
}

function ColorPickerView({ src, room, onAdd, onClose }) {
  const host = useRef();
  const [picked, setPicked] = useState([]);
  const [suggested, setSuggested] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    readPixels(src, 520).then((px) => {
      if (!live) return;
      px.canvas.className = 'pick-canvas';
      px.canvas.setAttribute('aria-label', 'Click to pick a color');
      host.current?.replaceChildren(px.canvas);
      px.canvas.onclick = (e) => {
        const r = px.canvas.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) / r.width) * px.w);
        const y = Math.floor(((e.clientY - r.top) / r.height) * px.h);
        const i = (Math.min(px.h - 1, Math.max(0, y)) * px.w + Math.min(px.w - 1, Math.max(0, x))) * 4;
        const hex = rgbToHex([px.data[i], px.data[i + 1], px.data[i + 2]]);
        setPicked((xs) => (xs.includes(hex) ? xs : [...xs, hex]));
      };
      setSuggested(dominantColors(px.data, 6));
    }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [src]);
  const toggle = (hex) => setPicked((xs) => (xs.includes(hex) ? xs.filter((x) => x !== hex) : [...xs, hex]));
  const over = picked.length > room;
  return html`<${Modal} title="Pick colors from an image" size="mid" onClose=${onClose}>
    <div class="modal-body stack">
      ${error ? html`<${Empty} title="Couldn’t read the image">${error}</${Empty}>` : html`
        ${!suggested && html`<${Empty} title="Reading the image…" />`}
        <div class="pick-host" ref=${host} />
        <p class="hint"><${Icon} name="pipette" size=${13} /> Click the image to pick the exact color there, or choose from its main colors:</p>
        ${suggested && html`<div class="pick-row" role="group" aria-label="Main colors">${suggested.map((hex) => html`<button type="button" key=${hex}
          class=${cx('pick-swatch', picked.includes(hex) && 'on')} aria-pressed=${picked.includes(hex)} onClick=${() => toggle(hex)} title=${hex.toUpperCase()}
          style=${`background:${hex};color:${inkOn(hex)}`}>${picked.includes(hex) && html`<${Icon} name="check" size=${14} />`}</button>`)}</div>`}
        ${picked.length > 0 && html`<div><span class="label">Adding</span><div class="pick-row">${picked.map((hex) => html`<button type="button" key=${hex} class="pick-swatch on small"
          style=${`background:${hex};color:${inkOn(hex)}`} onClick=${() => toggle(hex)} aria-label=${`Remove ${hex}`} title=${`${hex.toUpperCase()}: click to remove`}><${Icon} name="x" size=${12} /></button>`)}</div></div>`}`}
    </div>
    <div class="modal-foot">${over && html`<small class="hint grow">The palette has room for ${room} more.</small>`}
      <button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
      <button type="button" class="btn primary" disabled=${!picked.length || over} onClick=${() => onAdd(picked)}>${picked.length ? `Add ${picked.length} color${picked.length === 1 ? '' : 's'}` : 'Add colors'}</button></div>
  </${Modal}>`;
}
