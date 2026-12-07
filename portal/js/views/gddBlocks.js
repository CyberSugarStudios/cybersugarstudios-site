// The building blocks of a design document module: how each one reads, and how it's edited.
// Text, lists, tables, loops, images, and palettes can go in any module. The charter and milestones
// blocks show the project's own facts, so they read the same here as on the project page.
// `ctx` carries what blocks need: { gid, project, pillars }, plus `print` when printing and, while
// editing, { moduleId, onUploaded }.
import { html } from '../../vendor/preact-htm.js';
import { LIMITS, charterFields, moduleStatusLabel, isStarted } from '../lib/gdd.js';
import { fmtFull } from '../lib/dates.js';
import { rid, cx } from '../lib/util.js';
import { Icon } from '../ui/icons.js';
import { RichText, TextEditor } from '../ui/richtext.js';
import { GalleryView, GalleryEditor } from './gddImages.js';
import { PaletteView, PaletteEditor } from './gddPalette.js';

export const docHref = (gid, projectId) => (projectId ? `#/projects/${encodeURIComponent(projectId)}/design` : `#/pitches/${encodeURIComponent(gid)}`);

/** Open comment threads on a module. */
export const openThreads = (comments, mid) => Object.values(comments ?? {}).filter((c) => c.moduleId === mid && !c.threadId && !c.resolved).length;

export function StatusTag({ m }) {
  if (!isStarted(m)) return html`<span class="chip low">Not started</span>`;
  const kind = m.status === 'done' ? 'done' : m.status === 'review' ? 'review' : 'todo';
  return html`<span class=${cx('chip', kind)}>${m.status === 'done' && html`<${Icon} name="check" size=${12} />`}${moduleStatusLabel(m.status)}</span>`;
}
export const FrozenTag = ({ m }) => (m.frozen ? html`<span class="chip frozen" title="Frozen: only the lead changes it, with a reason"><${Icon} name="lock" size=${12} />Frozen</span>` : null);

const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999');

/** The charter values a block shows: the project's, or the block's own on a pitch. */
export const charterValues = (b, ctx) => (ctx.project ? Object.fromEntries(charterFields.map(([k]) => [k, ctx.project[k] ?? ''])) : b.values ?? {});
export const milestoneItems = (b, ctx) => (ctx.project ? ctx.project.milestones ?? [] : b.items ?? []);

/** Whether a block has nothing in it yet. */
export function blockEmpty(b, ctx) {
  if (b.kind === 'text') return !b.text?.trim();
  if (b.kind === 'list') return !b.items.some((i) => i.title.trim() || i.text.trim());
  if (b.kind === 'table') return !b.rows.some((r) => Object.values(r.cells ?? {}).some((x) => String(x).trim()));
  if (b.kind === 'loop') return !b.steps.some((x) => x.text.trim());
  if (b.kind === 'charter') return !Object.values(charterValues(b, ctx)).some((x) => String(x ?? '').trim());
  if (b.kind === 'milestones') return !milestoneItems(b, ctx).length;
  if (b.kind === 'gallery') return !b.items.some((i) => i.imageId);
  if (b.kind === 'palette') return !b.colors.length;
  return true;
}

// ---------- Reading ----------

// Parts, rows, and items carry their ids (data-bid, data-rid, and so on), so an exported web page that
// someone edits can be imported back into the right places.
export function BlockView({ b, ctx }) {
  const label = b.label && html`<h4 class="block-label">${b.label}</h4>`;
  if (blockEmpty(b, ctx)) return null;
  if (b.kind === 'text') return html`<div class="block" data-bid=${b.id}>${label}<${RichText} text=${b.text} /></div>`;
  if (b.kind === 'list') {
    const items = b.items.filter((i) => i.title.trim() || i.text.trim());
    return html`<div class="block" data-bid=${b.id}>${label}<ol class="gdd-items">${items.map((it, i) => html`<li key=${it.id} data-iid=${it.id}>
      <span class="num" aria-hidden="true">${i + 1}</span><div><b>${it.title}</b>${it.text && html`<p>${it.text}</p>`}</div></li>`)}</ol></div>`;
  }
  if (b.kind === 'table') {
    const rows = b.rows.filter((r) => Object.values(r.cells ?? {}).some((x) => String(x).trim()));
    return html`<div class="block" data-bid=${b.id}>${label}<div class="table-wrap"><table class="data gdd-table">
      <thead><tr>${b.columns.map((c) => html`<th key=${c.id} scope="col" data-cid=${c.id}>${c.name}</th>`)}</tr></thead>
      <tbody>${rows.map((r) => html`<tr key=${r.id} data-rid=${r.id}>${b.columns.map((c) => {
        const val = r.cells?.[c.id] ?? '';
        return html`<td key=${c.id}>${val && c.type !== 'text' ? html`<span class=${cx('chip', c.type === 'pillar' ? 'tag' : 'team')}>${val}</span>` : val}</td>`;
      })}</tr>`)}</tbody></table></div></div>`;
  }
  if (b.kind === 'loop') {
    const steps = b.steps.filter((x) => x.text.trim());
    return html`<div class="block" data-bid=${b.id}>${label}<ol class="loop-view" aria-label="A loop: after the last step, it starts again">
      ${steps.map((x, i) => html`<li key=${x.id} data-sid=${x.id}><span class="num">${i + 1}</span>${x.text}</li>`)}
      <li class="again" aria-hidden="true"><${Icon} name="loop" size=${15} />Back to 1</li></ol></div>`;
  }
  if (b.kind === 'charter') {
    const vals = charterValues(b, ctx);
    return html`<div class="block" data-bid=${b.id}>${label}<dl class="charter">${charterFields.filter(([k]) => vals[k]).map(([k, name]) => html`<div key=${k}><dt>${name}</dt><dd>${vals[k]}</dd></div>`)}</dl></div>`;
  }
  if (b.kind === 'milestones') {
    const items = [...milestoneItems(b, ctx)].sort(byDate);
    return html`<div class="block" data-bid=${b.id}>${label}<div class="milestones">${items.map((m) => html`<div class="milestone" key=${m.id} data-iid=${m.id}>
      <span class="dia" /><span class="grow"><b>${m.name}</b></span><span class="muted nowrap">${m.date ? fmtFull(m.date) : 'No date'}</span></div>`)}</div></div>`;
  }
  if (b.kind === 'gallery') return html`<${GalleryView} b=${b} ctx=${ctx} />`;
  if (b.kind === 'palette') return html`<${PaletteView} b=${b} ctx=${ctx} />`;
  return null;
}

// ---------- Editing ----------

const move = (xs, i, d) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

function RowTools({ i, n, onMove, onRemove, what }) {
  return html`<span class="row-tools">
    <button type="button" class="btn icon ghost sm" onClick=${() => onMove(i, -1)} disabled=${i === 0} aria-label=${`Move ${what} up`} title="Move up"><${Icon} name="up" size=${15} /></button>
    <button type="button" class="btn icon ghost sm" onClick=${() => onMove(i, 1)} disabled=${i === n - 1} aria-label=${`Move ${what} down`} title="Move down"><${Icon} name="down" size=${15} /></button>
    <button type="button" class="btn icon ghost sm" onClick=${() => onRemove(i)} aria-label=${`Remove ${what}`} title="Remove"><${Icon} name="x" size=${15} /></button>
  </span>`;
}

/**
 * Edits one block. `locked` blocks (the project's charter or milestones, for people who can't edit the
 * project) show as they read, with a note.
 */
export function BlockEditor({ b, onChange, ctx, locked }) {
  const set = (patch) => onChange({ ...b, ...patch });
  if (locked) {
    return html`<div class="block-edit locked">
      ${blockEmpty(b, ctx) ? html`<p class="muted">Nothing here yet.</p>` : html`<${BlockView} b=${{ ...b, label: '' }} ctx=${ctx} />`}
      <p class="hint"><${Icon} name="lock" size=${13} /> These are the project’s ${b.kind === 'charter' ? 'charter details' : 'milestones'}, so only its lead or an admin changes them.</p>
    </div>`;
  }

  if (b.kind === 'text') {
    return html`<${TextEditor} value=${b.text} onChange=${(text) => set({ text })} placeholder=${b.hint || 'Write here…'} label=${b.label || 'Text'} max=${LIMITS.text} rows=${b.text.length > 400 ? 12 : 6} />`;
  }

  if (b.kind === 'list') {
    const max = b.max || LIMITS.items;
    const item = (b.item || 'item').toLowerCase();
    const setItems = (items) => set({ items });
    const upd = (i, patch) => setItems(b.items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    return html`<div class="block-edit">
      ${b.items.map((it, i) => html`<div class="list-edit" key=${it.id}>
        <span class="num" aria-hidden="true">${i + 1}</span>
        <div class="grow stack tight">
          <input class="input" value=${it.title} maxlength=${LIMITS.itemTitle} placeholder=${b.titleHint || `${b.item || 'Item'} name`}
            aria-label=${`${b.item || 'Item'} ${i + 1} name`} onInput=${(e) => upd(i, { title: e.target.value })} />
          <textarea class="input" rows="2" value=${it.text} maxlength=${LIMITS.itemText} placeholder=${b.textHint || 'A short description'}
            aria-label=${`${b.item || 'Item'} ${i + 1} description`} onInput=${(e) => upd(i, { text: e.target.value })} />
        </div>
        <${RowTools} i=${i} n=${b.items.length} what=${item} onMove=${(j, d) => setItems(move(b.items, j, d))} onRemove=${(j) => setItems(b.items.filter((_, k) => k !== j))} />
      </div>`)}
      <div class="row">
        <button type="button" class="btn sm secondary" disabled=${b.items.length >= max} onClick=${() => setItems([...b.items, { id: rid(6), title: '', text: '' }])}>
          <${Icon} name="plus" size=${14} />Add ${item}</button>
        ${b.max > 0 && html`<small class="hint">${b.items.length >= max ? `That’s the most: ${max}.` : `Up to ${max}. Fewer is better.`}</small>`}
      </div>
    </div>`;
  }

  if (b.kind === 'table') return html`<${TableEditor} b=${b} set=${set} ctx=${ctx} />`;
  if (b.kind === 'gallery') return html`<${GalleryEditor} b=${b} set=${set} ctx=${ctx} />`;
  if (b.kind === 'palette') return html`<${PaletteEditor} b=${b} set=${set} ctx=${ctx} />`;

  if (b.kind === 'loop') {
    const setSteps = (steps) => set({ steps });
    return html`<div class="block-edit">
      <p class="hint">Each step leads to the next, and the last one leads back to the first.</p>
      ${b.steps.map((x, i) => html`<div class="list-edit" key=${x.id}>
        <span class="num" aria-hidden="true">${i + 1}</span>
        <input class="input grow" value=${x.text} maxlength=${LIMITS.itemTitle} placeholder=${i === 0 ? 'e.g. Explore a room' : 'What happens next'}
          aria-label=${`Step ${i + 1}`} onInput=${(e) => setSteps(b.steps.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))} />
        <${RowTools} i=${i} n=${b.steps.length} what="step" onMove=${(j, d) => setSteps(move(b.steps, j, d))} onRemove=${(j) => setSteps(b.steps.filter((_, k) => k !== j))} />
      </div>`)}
      <button type="button" class="btn sm secondary" style="justify-self:start" disabled=${b.steps.length >= LIMITS.steps}
        onClick=${() => setSteps([...b.steps, { id: rid(6), text: '' }])}><${Icon} name="plus" size=${14} />Add step</button>
    </div>`;
  }

  if (b.kind === 'charter') {
    const vals = b.values ?? {};
    return html`<div class="block-edit">
      <div class="grid two">${charterFields.map(([k, name]) => html`<label class="field" key=${k}><span>${name}</span>
        <input class="input" value=${vals[k] ?? ''} maxlength="200" onInput=${(e) => set({ values: { ...vals, [k]: e.target.value } })} /></label>`)}</div>
      ${ctx.project && html`<p class="hint">These are the project’s charter too. Saving changes them on the project page.</p>`}
    </div>`;
  }

  if (b.kind === 'milestones') {
    const setItems = (items) => set({ items });
    return html`<div class="block-edit">
      ${b.items.map((m, i) => html`<div class="list-edit" key=${m.id}>
        <input class="input grow" value=${m.name} maxlength="120" placeholder="e.g. Vertical slice" aria-label=${`Milestone ${i + 1}`}
          onInput=${(e) => setItems(b.items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
        <input class="input" type="date" value=${m.date} aria-label=${`Milestone ${i + 1} date`} style="width:auto"
          onInput=${(e) => setItems(b.items.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} />
        <button type="button" class="btn icon ghost sm" onClick=${() => setItems(b.items.filter((_, k) => k !== i))} aria-label=${`Remove milestone ${i + 1}`}><${Icon} name="x" size=${15} /></button>
      </div>`)}
      <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${() => setItems([...b.items, { id: rid(6), name: '', date: '' }])}>
        <${Icon} name="plus" size=${14} />Add milestone</button>
      ${ctx.project && html`<p class="hint">These are the project’s milestones too. Saving changes them on the project page. Milestones need a name and a date.</p>`}
    </div>`;
  }
  return null;
}

function TableEditor({ b, set, ctx }) {
  const setRows = (rows) => set({ rows });
  const setCell = (ri, cid, val) => setRows(b.rows.map((r, j) => (j === ri ? { ...r, cells: { ...r.cells, [cid]: val } } : r)));
  const renameCol = (ci, name) => set({ columns: b.columns.map((c, j) => (j === ci ? { ...c, name } : c)) });
  const removeCol = (ci) => {
    const cid = b.columns[ci].id;
    set({
      columns: b.columns.filter((_, j) => j !== ci),
      rows: b.rows.map((r) => { const cells = { ...r.cells }; delete cells[cid]; return { ...r, cells }; }),
    });
  };
  const addCol = () => {
    const id = rid(5);
    set({ columns: [...b.columns, { id, name: `Column ${b.columns.length + 1}`, type: 'text' }], rows: b.rows.map((r) => ({ ...r, cells: { ...r.cells, [id]: '' } })) });
  };
  const addRow = () => setRows([...b.rows, { id: rid(6), cells: Object.fromEntries(b.columns.map((c) => [c.id, ''])) }]);
  const cell = (r, ri, c) => {
    const val = r.cells?.[c.id] ?? '';
    const label = `${c.name || 'Column'}, row ${ri + 1}`;
    if (c.type === 'choice' || c.type === 'pillar') {
      const opts = c.type === 'pillar' ? ctx.pillars : c.options ?? [];
      const all = val && !opts.includes(val) ? [...opts, val] : opts;
      return html`<select class="input" value=${val} aria-label=${label} onChange=${(e) => setCell(ri, c.id, e.target.value)}>
        <option value="">${c.type === 'pillar' && !opts.length ? 'Add pillars first' : '—'}</option>
        ${all.map((o) => html`<option key=${o} value=${o}>${o}</option>`)}</select>`;
    }
    const rows = Math.min(6, Math.max(1, val.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 24)), 0)));
    return html`<textarea class="input cell" rows=${rows} value=${val} maxlength=${LIMITS.cell} aria-label=${label}
      onInput=${(e) => setCell(ri, c.id, e.target.value)} />`;
  };
  return html`<div class="block-edit">
    <div class="table-wrap"><table class="data gdd-table editing">
      <thead><tr>${b.columns.map((c, ci) => html`<th key=${c.id} scope="col">
        <span class="row" style="gap:2px;flex-wrap:nowrap">
          <input class="input head" value=${c.name} maxlength="40" aria-label=${`Column ${ci + 1} name`} onInput=${(e) => renameCol(ci, e.target.value)} />
          ${b.columns.length > 1 && html`<button type="button" class="btn icon ghost sm" onClick=${() => removeCol(ci)} aria-label=${`Remove the ${c.name || 'column'} column`} title="Remove column"><${Icon} name="x" size=${14} /></button>`}
        </span>${c.type === 'pillar' && html`<small class="hint">Picks a design pillar</small>`}</th>`)}<th aria-label="Row tools" /></tr></thead>
      <tbody>${b.rows.map((r, ri) => html`<tr key=${r.id}>${b.columns.map((c) => html`<td key=${c.id}>${cell(r, ri, c)}</td>`)}
        <td class="tools"><${RowTools} i=${ri} n=${b.rows.length} what="row" onMove=${(j, d) => setRows(move(b.rows, j, d))} onRemove=${(j) => setRows(b.rows.filter((_, k) => k !== j))} /></td></tr>`)}</tbody>
    </table></div>
    <div class="row">
      <button type="button" class="btn sm secondary" onClick=${addRow} disabled=${b.rows.length >= LIMITS.rows}><${Icon} name="plus" size=${14} />Add row</button>
      <button type="button" class="btn sm ghost" onClick=${addCol} disabled=${b.columns.length >= LIMITS.columns}><${Icon} name="plus" size=${14} />Add column</button>
    </div>
  </div>`;
}
