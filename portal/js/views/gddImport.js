// Importing a design document back from a web page exported from it, after someone edited the file:
// what changed comes back as new versions of the modules it's in. Nothing is saved until whoever imports
// it has seen every change and picked the modules to update, and each module keeps its earlier versions
// in History (the lead can also take a snapshot first).
//
// Exports carry the ids of the document, its modules, their parts, and their rows and items, so those
// match exactly. Files exported before that are matched by titles and order. Each part is compared with
// how the document shows it today, so only what someone actually changed counts as a change.
//
// The file is only read, never shown: its text and links are taken out of it, so nothing in it can run.
import { html, render, useState } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { LIMITS, MODULE_STATUSES, charterFields, makeBlock, isStarted, withProjectFacts } from '../lib/gdd.js';
import { diffText } from '../lib/diff.js';
import { fmtAgo, fmtFull, fromMillis } from '../lib/dates.js';
import { cx, rid, safeUrl, firstName } from '../lib/util.js';
import { canEditProject, nameOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Switch, Empty } from '../ui/components.js';
import { Modal, toast, toastError } from '../ui/overlays.js';
import { RichText, richBlocks } from '../ui/richtext.js';
import { blockEmpty, charterValues, milestoneItems } from './gddBlocks.js';
import { printTree } from './gddPrint.js';

const MAX_BYTES = 80 * 1024 * 1024;
const IMPORTABLE = ['text', 'list', 'table', 'loop'];
const PART = { text: 'Text', list: 'List', table: 'Table', loop: 'Loop', charter: 'Charter', milestones: 'Milestones', gallery: 'Images', palette: 'Palette' };

const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => clean(a) === clean(b);
const keyOf = (t) => clean(t).toLowerCase();
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- Reading the file ----------

/** An exported web page, read: where it came from, and each module in it, in order. Null if it isn't one. */
export function readExport(text) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const root = doc.querySelector('.print-doc');
  if (!root) return null;
  const facts = Object.fromEntries([...doc.querySelectorAll('.p-cover .p-facts > div')]
    .map((x) => [clean(x.querySelector('dt')?.textContent), clean(x.querySelector('dd')?.textContent)]));
  const day = Date.parse(facts.Exported ?? '');
  return {
    gid: root.dataset.gid || null,
    at: Number(root.dataset.at) || null,
    day: Number.isNaN(day) ? null : day,
    exported: facts.Exported || '',
    snap: root.dataset.snap || (facts.Snapshot ? facts.Snapshot.replace(/,[^,]*,[^,]*$/, '') : null),
    title: clean(doc.querySelector('.p-cover h1')?.textContent),
    ids: !!root.querySelector('[data-mid]'),
    modules: [...root.querySelectorAll('article.p-mod')].map(readArticle),
  };
}

function readArticle(el) {
  const head = el.querySelector(':scope > header');
  const summary = el.querySelector(':scope > p.summary');
  return {
    el,
    mid: el.dataset.mid || null,
    v: el.dataset.v != null && el.dataset.v !== '' ? Number(el.dataset.v) : null,
    sub: el.classList.contains('sub'),
    title: clean(head?.querySelector('h2, h3')?.textContent),
    status: clean(head?.querySelector('.p-status')?.textContent),
    summary: summary ? clean(summary.textContent) : '',
    blocks: [...el.querySelectorAll(':scope > div.block')].map((b) => ({
      el: b,
      bid: b.dataset.bid || null,
      kind: kindOf(b),
      label: clean(b.querySelector(':scope > h4.block-label, :scope > .palette-head > h4.block-label')?.textContent),
    })),
  };
}

function kindOf(el) {
  if (el.classList.contains('palette-block')) return 'palette';
  if (el.querySelector(':scope > .gallery')) return 'gallery';
  if (el.querySelector(':scope > .rich')) return 'text';
  if (el.querySelector(':scope > ol.gdd-items')) return 'list';
  if (el.querySelector(':scope > .table-wrap > table, :scope > table')) return 'table';
  if (el.querySelector(':scope > ol.loop-view')) return 'loop';
  if (el.querySelector(':scope > dl.charter')) return 'charter';
  if (el.querySelector(':scope > .milestones')) return 'milestones';
  return el.querySelector(':scope > h4.block-label') && el.children.length === 1 ? 'text' : 'unknown';
}

// ---------- Lining things up ----------

/**
 * Pairs two lists, given each item's key. Items with the same key pair up first (their longest common
 * run); the ones between those pair in order while `fits(i, j)` says they can. Returns [i, j] pairs in
 * order, with null for an item that's only on one side.
 */
export function align(ka, kb, fits = () => true) {
  const n = ka.length, m = kb.length, w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    t[i * w + j] = ka[i] === kb[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  }
  const out = [];
  let i = 0, j = 0;
  const gapA = [], gapB = [];
  const flushGap = () => {
    while (gapA.length && gapB.length && fits(gapA[0], gapB[0])) out.push([gapA.shift(), gapB.shift()]);
    for (const x of gapA.splice(0)) out.push([x, null]);
    for (const y of gapB.splice(0)) out.push([null, y]);
  };
  while (i < n && j < m) {
    if (ka[i] === kb[j]) { flushGap(); out.push([i++, j++]); }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) gapA.push(i++);
    else gapB.push(j++);
  }
  while (i < n) gapA.push(i++);
  while (j < m) gapB.push(j++);
  flushGap();
  return out;
}

/**
 * Pairs a file's items with the document's: by id when the file has them, else in place when there are
 * as many of each, else by key. With ids, what's left on each side (an item added in the file, or one
 * added in the portal since) pairs only when it says the same, so an item added in the file and already
 * imported once isn't new the next time.
 */
function pairUp(file, live, { fid, lid = (x) => x.id, fkey, lkey, fits = () => true }) {
  const at = new Map(live.map((x, j) => [lid(x), j]));
  if (file.some((x) => fid(x) && at.has(fid(x)))) {
    const match = file.map(() => null);
    const used = new Set();
    file.forEach((x, i) => {
      const j = at.get(fid(x));
      if (j == null || used.has(j) || !fits(x, live[j])) return;
      used.add(j);
      match[i] = j;
    });
    const fi = file.map((_, i) => i).filter((i) => match[i] == null);
    const lj = live.map((_, j) => j).filter((j) => !used.has(j));
    for (const [a, b] of align(fi.map((i) => fkey(file[i])), lj.map((j) => lkey(live[j])), () => false)) {
      if (a != null && b != null && fits(file[fi[a]], live[lj[b]])) { match[fi[a]] = lj[b]; used.add(lj[b]); }
    }
    return [...match.map((j, i) => [i, j]), ...live.map((_, j) => (used.has(j) ? null : [null, j])).filter(Boolean)];
  }
  if (file.length === live.length && file.every((x, i) => fits(x, live[i]))) return file.map((_, i) => [i, i]);
  return align(file.map(fkey), live.map(lkey), (i, j) => fits(file[i], live[j]));
}

// ---------- Comparing what the file shows with what the document shows ----------

const BLOCK_TAGS = 'p|div|ul|ol|li|blockquote|h[1-6]|table|thead|tbody|tr|td|th|dl|dt|dd|header|article|section|figure|figcaption';
const SQUEEZE = new RegExp(`\\s*(</?(?:${BLOCK_TAGS})(?: [^>]*)?>|<br>)\\s*`, 'g');
const TAG = { B: 'strong', STRONG: 'strong', I: 'em', EM: 'em' };
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT']);

function canonInner(node) {
  let s = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) s += n.data.replace(/\s+/g, ' ').replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'));
    else if (n.nodeType === 1 && !SKIP.has(n.tagName)) {
      if (n.tagName === 'BR') { s += '<br>'; continue; }
      const name = TAG[n.tagName] ?? n.tagName.toLowerCase();
      const attr = n.tagName === 'A' ? ` href="${n.getAttribute('href') ?? ''}"` : '';
      s += `<${name}${attr}>${canonInner(n)}</${name}>`;
    }
  }
  return s;
}
/** A part as a short string that's the same whenever it reads the same, whatever spacing or attributes it has. */
export function canon(node) {
  const s = node.nodeType === 3 ? node.data.replace(/\s+/g, ' ')
    : node.synthetic ? `<p>${node.nodes.map((x) => canon(x)).join('')}</p>`
    : node.nodeType === 1 ? `<${TAG[node.tagName] ?? node.tagName.toLowerCase()}${node.tagName === 'A' ? ` href="${node.getAttribute('href') ?? ''}"` : ''}>${canonInner(node)}</${TAG[node.tagName] ?? node.tagName.toLowerCase()}>` : '';
  return s.replace(SQUEEZE, '$1').trim();
}

/** How the document shows a text today: one element for each of its blocks. */
function liveRich(text) {
  const host = document.createElement('div');
  render(html`<${RichText} text=${text} />`, host);
  const kids = [...(host.firstElementChild?.children ?? [])].map(canon);
  render(null, host);
  return kids;
}

// ---------- Turning what the file shows back into stored text ----------

const BLOCKISH = new Set(['P', 'DIV', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'PRE', 'HR', 'SECTION', 'ARTICLE', 'FIGURE']);

/** The top-level parts of a text: its paragraphs, lists, headings, and quotes. Loose text becomes a paragraph. */
function topParts(rich) {
  const parts = [];
  let run = [];
  const flush = () => {
    if (run.some((n) => (n.nodeType === 3 ? n.data.trim() : true))) parts.push({ synthetic: true, nodes: run });
    run = [];
  };
  for (const n of rich.childNodes) {
    if (n.nodeType === 1 && SKIP.has(n.tagName)) continue;
    if (n.nodeType === 1 && (n.tagName === 'DIV' || n.tagName === 'SECTION' || n.tagName === 'ARTICLE')) { flush(); parts.push(...topParts(n)); continue; }
    if (n.nodeType === 1 && BLOCKISH.has(n.tagName)) { flush(); if (n.tagName !== 'HR') parts.push(n); continue; }
    if (n.nodeType === 1 || n.nodeType === 3) run.push(n);
  }
  flush();
  return parts;
}

const marked = (inner, mark) => inner.split('\n').map((l) => (l.trim() ? `${mark}${l}${mark}` : l)).join('\n');

/**
 * A node's inline content as marked-up text: **bold**, *italic*, and [links](https://…). <br> is a new
 * line, and so is a paragraph inside it. A list inside it becomes lines of "- item", except in a list
 * item, whose own lists `itemsOf` reads.
 */
function inlineMarks(node, inItem = false) {
  let s = '';
  for (const n of node.nodeType === 1 || node.synthetic ? (node.synthetic ? node.nodes : node.childNodes) : [node]) {
    if (n.nodeType === 3) { s += n.data.replace(/\s+/g, ' '); continue; }
    if (n.nodeType !== 1 || SKIP.has(n.tagName)) continue;
    if (n.tagName === 'BR') { s += '\n'; continue; }
    if (n.tagName === 'UL' || n.tagName === 'OL') {
      if (!inItem) s += `\n${itemsOf(n).map((x, k) => `${n.tagName === 'OL' ? `${k + 1}.` : '-'} ${x}`).join('\n')}\n`;
      continue;
    }
    const inner = inlineMarks(n, inItem || n.tagName === 'LI');
    if (n.tagName === 'STRONG' || n.tagName === 'B') s += marked(inner, '**');
    else if (n.tagName === 'EM' || n.tagName === 'I') s += marked(inner, '*');
    else if (n.tagName === 'A') {
      const url = safeUrl(n.getAttribute('href') ?? '');
      const label = clean(inner);
      s += !url ? inner : !label || label === url || label === n.getAttribute('href') ? url : `[${label}](${url})`;
    } else if (BLOCKISH.has(n.tagName) || n.tagName === 'LI') s += `\n${inner}\n`;
    else s += inner;
  }
  return s;
}
/** A node's lines, trimmed. An empty line stays where there was one (two or more count as one). */
const linesOf = (node) => inlineMarks(node).split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().split('\n');

/** A list's items, with lists inside items brought up to the same level. */
function itemsOf(list) {
  return [...list.children].filter((x) => x.tagName === 'LI').flatMap((li) => {
    const own = clean(inlineMarks(li, true).replace(/\n/g, ' '));
    const inner = [...li.children].filter((x) => x.tagName === 'UL' || x.tagName === 'OL').flatMap(itemsOf);
    return own ? [own, ...inner] : inner;
  });
}

/** One top-level part as stored text. */
export function partText(p) {
  if (p.synthetic) return linesOf(p).join('\n');
  if (p.nodeType === 3) return clean(p.data);
  const t = p.tagName;
  if (t === 'UL') return itemsOf(p).map((x) => `- ${x}`).join('\n');
  if (t === 'OL') return itemsOf(p).map((x, i) => `${i + 1}. ${x}`).join('\n');
  if (/^H[1-6]$/.test(t)) { const x = clean(inlineMarks(p).replace(/\n/g, ' ')); return x ? `${t === 'H5' || t === 'H6' ? '##' : '#'} ${x}` : ''; }
  if (t === 'BLOCKQUOTE') return linesOf(p).map((l) => (l ? `> ${l}` : '>')).join('\n');
  if (t === 'TABLE') return [...p.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => clean(c.textContent)).join(' | ')).filter((x) => x.replace(/[ |]/g, '')).join('\n');
  return linesOf(p).join('\n');
}

/** A whole text (the .rich element) as stored text. */
export function richText(rich) {
  return rich ? topParts(rich).map(partText).filter((x) => x.trim()).join('\n\n') : '';
}

/** What a cell, item, or step holds: its text as written, with the edges trimmed. */
const textOf = (el) => (el?.textContent ?? '').replace(/\r/g, '').replace(/^\s*\n|\n\s*$/g, '').trim();

// ---------- Comparing one module ----------

/**
 * What changes in a module: its new content, a list of changes ({ where, before, after }) to show, and
 * what couldn't come in. `env` is { ctx, canProject }.
 */
export function compareModule(f, m, env) {
  const changes = [];
  const notes = [];
  const title = f.title && !same(f.title, m.title) ? f.title.slice(0, LIMITS.title) : m.title;
  if (title !== m.title) changes.push({ where: 'Title', before: m.title, after: title });
  const summary = !same(f.summary, m.summary) ? f.summary.slice(0, LIMITS.summary) : m.summary ?? '';
  if (summary !== (m.summary ?? '')) changes.push({ where: 'Summary', before: m.summary ?? '', after: summary });
  let status = m.status ?? 'draft';
  const label = f.status.split('·')[0].trim().toLowerCase();
  const st = MODULE_STATUSES.find((x) => x.label.toLowerCase() === label);
  if (isStarted(m) && st && st.id !== status) {
    changes.push({ where: 'Status', before: MODULE_STATUSES.find((x) => x.id === status)?.label ?? 'Draft', after: st.label });
    status = st.id;
  }

  let blocks = structuredClone(m.blocks ?? []);
  let projectPatch = null;
  if (!isStarted(m)) {
    if (f.blocks.length) notes.push(`${m.title} isn’t written in the portal yet, so its parts weren’t imported. Write it there first.`);
  } else {
    const r = compareBlocks(f, m, blocks, env, changes, notes);
    blocks = r.blocks;
    projectPatch = r.projectPatch;
  }
  return { changes, notes, content: { title, summary, status, blocks }, projectPatch };
}

function compareBlocks(f, m, blocks, env, changes, notes) {
  const { ctx } = env;
  const shown = blocks.filter((b) => !blockEmpty(b, ctx));
  const partKey = (x) => `${x.kind}|${keyOf(x.label)}`;
  const pairs = pairUp(f.blocks, shown, { fid: (x) => x.bid, fkey: partKey, lkey: partKey, fits: (x, b) => x.kind === b.kind });
  let projectPatch = null;
  const out = [];
  const removed = new Set();
  // Parts only in the file are added after the part before them; parts only in the document go, unless
  // the file has a part here that couldn't be read.
  const unreadable = f.blocks.some((x) => x.kind === 'unknown');
  const placed = new Map();   // live block id -> blocks added after it
  let last = null;
  for (const [i, j] of pairs) {
    const fb = i == null ? null : f.blocks[i];
    const b = j == null ? null : shown[j];
    if (fb && b) {
      const where = b.label || fb.label || PART[b.kind] || 'Part';
      const r = compareBlock(fb, b, where, env, changes, notes);
      if (r.projectPatch) projectPatch = { ...projectPatch, ...r.projectPatch };
      out.push([b.id, r.block]);
      last = b.id;
    } else if (fb) {
      if (!IMPORTABLE.includes(fb.kind)) {
        if (fb.kind === 'unknown') notes.push(`A part of ${m.title} couldn’t be read, so it was left as it is.`);
        continue;
      }
      const fresh = makeBlock(fb.kind);
      fresh.label = fb.label.slice(0, 80);
      if (fb.kind === 'table') { fresh.columns = []; fresh.rows = []; }
      const where = fb.label || PART[fb.kind];
      const scratch = [];
      const r = compareBlock(fb, fresh, where, env, scratch, notes);
      if (blockEmpty(r.block, ctx)) continue;
      changes.push({ where: `New ${PART[fb.kind].toLowerCase()} part${fb.label ? ` “${fb.label}”` : ''}`, before: '', after: preview(r.block) });
      placed.set(last, [...(placed.get(last) ?? []), r.block]);
    } else if (b && IMPORTABLE.includes(b.kind) && !unreadable) {
      removed.add(b.id);
      changes.push({ where: `Removed part${b.label ? ` “${b.label}”` : ''}`, before: preview(b), after: '' });
    }
  }
  const updated = new Map(out);
  let next = [...(placed.get(null) ?? [])];
  for (const b of blocks) {
    if (removed.has(b.id)) continue;
    next.push(updated.get(b.id) ?? b);
    next.push(...(placed.get(b.id) ?? []));
  }
  if (next.length > 20) {
    notes.push(`${m.title} can have 20 parts at most, so ${count(next.length - 20, 'new part')} from the file didn’t fit.`);
    next = next.slice(0, 20);
  }
  return { blocks: next, projectPatch };
}

/** A part as plain text, for showing what's added or removed. */
function preview(b) {
  if (b.kind === 'text') return b.text;
  if (b.kind === 'list') return b.items.map((x) => `${x.title}${x.text ? `: ${x.text}` : ''}`).join('\n');
  if (b.kind === 'table') return [b.columns.map((c) => c.name).join(' | '), ...b.rows.map((r) => b.columns.map((c) => r.cells?.[c.id] ?? '').join(' | '))].join('\n');
  if (b.kind === 'loop') return b.steps.map((x) => x.text).join(' → ');
  return '';
}

function compareBlock(fb, b, where, env, changes, notes) {
  let block = b;
  if (fb.kind === b.kind && !['charter', 'milestones'].includes(b.kind) && !same(fb.label, b.label)) {
    changes.push({ where: `Heading of ${where}`, before: b.label, after: fb.label.slice(0, 80) });
    block = { ...block, label: fb.label.slice(0, 80) };
  }
  if (fb.kind !== b.kind) return { block };
  if (b.kind === 'text') return { block: compareText(fb, block, where, changes) };
  if (b.kind === 'table') return { block: compareTable(fb, block, where, env, changes, notes) };
  if (b.kind === 'list') return { block: compareList(fb, block, where, changes, notes) };
  if (b.kind === 'loop') return { block: compareLoop(fb, block, where, changes, notes) };
  if (b.kind === 'charter') return compareCharter(fb, block, env, changes, notes);
  if (b.kind === 'milestones') return compareMilestones(fb, block, env, changes, notes);
  return { block };
}

/** A date as the export shows it (“Dec 6, 2026”), back as stored (2026-12-06). Null if it isn't one. */
function parseDay(text) {
  const t = clean(text);
  const ms = Date.parse(`${t} 00:00 UTC`);
  if (Number.isNaN(ms)) return null;
  const iso = new Date(ms).toISOString().slice(0, 10);
  return fmtFull(iso) === t ? iso : null;
}

function compareMilestones(fb, b, env, changes, notes) {
  const { ctx, canProject } = env;
  const file = [...fb.el.querySelectorAll(':scope > .milestones > .milestone')].map((el) => ({
    iid: el.dataset.iid || null, name: clean(el.querySelector('b, strong')?.textContent), day: clean(el.querySelector('.muted, .nowrap')?.textContent),
  }));
  const live = [...milestoneItems(b, ctx)].sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999'));
  const pairs = pairUp(file, live, { fid: (x) => x.iid, fkey: (x) => keyOf(x.name), lkey: (x) => keyOf(x.name) });
  const found = [];
  const items = [];
  const shown = (x) => (x.date ? fmtFull(x.date) : 'No date');
  for (const [i, j] of pairs) {
    const x = i == null ? null : file[i];
    const m = j == null ? null : live[j];
    if (x && !x.name && !m) continue;
    const date = x ? (same(x.day, m ? shown(m) : '') ? m.date : parseDay(x.day)) : null;
    if (x && date === null) { notes.push(`The date “${x.day}” for the milestone “${x.name}” isn’t one the portal reads, so it wasn’t changed.`); }
    if (x && m) {
      const next = { id: m.id, name: x.name.slice(0, 120) || m.name, date: date ?? m.date };
      if (next.name !== m.name) found.push({ where: 'Milestone name', before: m.name, after: next.name });
      if (next.date !== m.date) found.push({ where: `Milestone date: ${next.name}`, before: shown(m), after: shown(next) });
      items.push(next);
    } else if (x) {
      if (!date) { notes.push(`The new milestone “${x.name}” needs a date, so it wasn’t added.`); continue; }
      const next = { id: rid(6), name: x.name.slice(0, 120), date };
      found.push({ where: 'New milestone', before: '', after: `${next.name}, ${shown(next)}` });
      items.push(next);
    } else found.push({ where: 'Removed milestone', before: `${m.name}, ${shown(m)}`, after: '' });
  }
  if (!found.length) return { block: b };
  if (ctx.project && !canProject) {
    notes.push('The milestones are the project’s own, so only its lead or an admin changes them. Changes to them weren’t imported.');
    return { block: b };
  }
  changes.push(...found);
  const list = items.map((x) => ({ id: x.id, name: x.name, date: x.date }));
  return { block: { ...b, items: list }, projectPatch: ctx.project ? { milestones: list } : null };
}

function compareText(fb, b, where, changes) {
  const rich = fb.el.querySelector(':scope > .rich');
  const parts = rich ? topParts(rich) : [];
  const src = (b.text ?? '').replace(/\r/g, '');
  const lines = src.split('\n');
  const chunks = richBlocks(src);
  const liveKeys = liveRich(src);
  const fileKeys = parts.map(canon);
  if (liveKeys.length === chunks.length && liveKeys.join('\u0001') === fileKeys.join('\u0001')) return b;
  // Parts that read the same keep their text as stored; the rest come from the file.
  const pairs = liveKeys.length === chunks.length ? align(fileKeys, liveKeys) : fileKeys.map((_, i) => [i, null]);
  let text = '';
  let prev = null;
  for (const [i, j] of pairs) {
    if (i == null) continue;
    if (j != null && fileKeys[i] === liveKeys[j]) {
      const c = chunks[j];
      text += prev != null && j === prev + 1 ? `\n${lines.slice(chunks[prev].to, c.to).join('\n')}` : `${text ? '\n\n' : ''}${lines.slice(c.from, c.to).join('\n')}`;
      prev = j;
    } else {
      const t = partText(parts[i]);
      if (!t.trim()) continue;
      text += `${text ? '\n\n' : ''}${t}`;
      prev = null;
    }
  }
  text = text.slice(0, LIMITS.text);
  if (text === src) return b;
  changes.push({ where, before: src, after: text });
  return { ...b, text };
}

const rowEmpty = (r) => !Object.values(r.cells ?? {}).some((x) => String(x).trim());

function compareTable(fb, b, where, env, changes, notes) {
  const table = fb.el.querySelector('table');
  const ths = [...table.querySelectorAll(':scope > thead > tr > th, :scope > tr:first-child > th')];
  const fileCols = ths.map((th) => ({ cid: th.dataset.cid || null, name: clean(th.textContent) }));
  const trs = [...table.querySelectorAll(':scope > tbody > tr')].filter((tr) => tr.querySelector('td'));
  const fileRows = trs.map((tr) => ({ rid: tr.dataset.rid || null, cells: [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map(textOf) }));

  // Columns: by id, by place, or by name.
  const colPairs = !fileCols.length ? b.columns.map((_, j) => [j, j])
    : pairUp(fileCols, b.columns, { fid: (x) => x.cid, fkey: (x) => keyOf(x.name), lkey: (c) => keyOf(c.name) });
  const columns = [];
  const fromFile = [];     // for each new column: its index in the file's cells, or null
  for (const [i, j] of colPairs) {
    if (j != null) {
      const c = b.columns[j];
      if (i == null) { changes.push({ where: `${where}: removed column`, before: c.name, after: '' }); continue; }
      const name = fileCols.length ? fileCols[i].name.slice(0, 40) : c.name;
      if (name && !same(name, c.name)) changes.push({ where: `${where}: column renamed`, before: c.name, after: name });
      columns.push(name && !same(name, c.name) ? { ...c, name } : c);
      fromFile.push(i);
    } else if (columns.length < LIMITS.columns) {
      const name = fileCols[i].name.slice(0, 40) || `Column ${columns.length + 1}`;
      changes.push({ where: `${where}: new column`, before: '', after: name });
      columns.push({ id: rid(5), name, type: 'text' });
      fromFile.push(i);
    } else notes.push(`${where} can have ${LIMITS.columns} columns at most, so “${fileCols[i].name}” didn’t fit.`);
  }

  // A cell in a column of choices (or of pillars) takes one of them, as the portal spells it.
  const pick = (c, value, at) => {
    const options = c.type === 'choice' ? c.options ?? [] : c.type === 'pillar' ? env.pillars : null;
    if (!options || !value.trim()) return value;
    const hit = options.find((o) => keyOf(o) === keyOf(value));
    if (hit) return hit;
    notes.push(`${at}: “${clean(value)}” isn’t one of the ${c.type === 'pillar' ? 'design pillars' : `choices for ${c.name || 'that column'}`}, so that cell wasn’t changed.`);
    return null;
  };

  // Rows: by id, by place, or by what they say.
  const shown = b.rows.filter((r) => !rowEmpty(r));
  const hidden = b.rows.filter(rowEmpty);
  const liveText = (r) => b.columns.map((c) => clean(r.cells?.[c.id])).join('\u0001');
  const fileText = (x) => fromFile.map((i) => (i == null ? '' : clean(x.cells[i]))).join('\u0001');
  const rowPairs = pairUp(fileRows, shown, { fid: (x) => x.rid, fkey: fileText, lkey: liveText });
  const rows = [];
  let moved = false;
  let lastJ = -1;
  rowPairs.forEach(([i, j]) => {
    const n = i == null ? null : i + 1;
    if (i != null && j != null) {
      const r = shown[j];
      if (j < lastJ) moved = true;
      lastJ = j;
      const cells = { ...r.cells };
      columns.forEach((c, k) => {
        const fi = fromFile[k];
        if (fi == null || fileRows[i].cells[fi] == null) return;
        const before = r.cells?.[c.id] ?? '';
        const after = pick(c, fileRows[i].cells[fi], `${where}, row ${n}`);
        if (after == null || same(before, after)) return;
        cells[c.id] = after.slice(0, LIMITS.cell);
        changes.push({ where: `${where}: row ${n}, ${c.name || 'column'}`, before, after: cells[c.id] });
      });
      rows.push({ ...r, cells });
    } else if (i != null) {
      const cells = Object.fromEntries(columns.map((c, k) => [c.id, (pick(c, fromFile[k] == null ? '' : fileRows[i].cells[fromFile[k]] ?? '', `${where}, new row ${n}`) ?? '').slice(0, LIMITS.cell)]));
      if (!Object.values(cells).some((x) => x.trim())) return;
      changes.push({ where: `${where}: new row ${n}`, before: '', after: Object.values(cells).join(' | ') });
      rows.push({ id: rid(6), cells });
      moved = true;
    } else {
      changes.push({ where: `${where}: removed row`, before: b.columns.map((c) => shown[j].cells?.[c.id] ?? '').join(' | '), after: '' });
      moved = true;
    }
  });
  // Columns that went take their cells with them.
  const keep = new Set(columns.map((c) => c.id));
  const trim = (r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells ?? {}).filter(([k]) => keep.has(k)).concat(columns.filter((c) => !(c.id in (r.cells ?? {}))).map((c) => [c.id, '']))) });
  let all = moved ? [...rows, ...hidden] : b.rows.map((r) => rows.find((x) => x.id === r.id) ?? r);
  if (all.length > LIMITS.rows) {
    notes.push(`${where} can have ${LIMITS.rows} rows at most, so ${count(all.length - LIMITS.rows, 'row')} didn’t fit.`);
    all = all.slice(0, LIMITS.rows);
  }
  const next = { ...b, columns, rows: all.map(trim) };
  return JSON.stringify(next) === JSON.stringify(b) ? b : next;
}

function compareList(fb, b, where, changes, notes) {
  const lis = [...fb.el.querySelectorAll(':scope > ol.gdd-items > li')];
  const file = lis.map((li) => {
    const box = li.querySelector(':scope > div') ?? li;
    return { iid: li.dataset.iid || null, title: clean(box.querySelector(':scope > b, :scope > strong')?.textContent), text: textOf(box.querySelector(':scope > p')) };
  });
  const shown = b.items.filter((x) => x.title.trim() || x.text.trim());
  const hidden = b.items.filter((x) => !(x.title.trim() || x.text.trim()));
  const pairs = pairUp(file, shown, { fid: (x) => x.iid, fkey: (x) => keyOf(x.title), lkey: (x) => keyOf(x.title) });
  const what = (b.item || 'Item').toLowerCase();
  const items = [];
  let moved = false;
  let lastJ = -1;
  for (const [i, j] of pairs) {
    if (i != null && j != null) {
      const it = shown[j];
      if (j < lastJ) moved = true;
      lastJ = j;
      const next = { ...it };
      if (!same(file[i].title, it.title)) { next.title = file[i].title.slice(0, LIMITS.itemTitle); changes.push({ where: `${where}: ${what} ${i + 1} name`, before: it.title, after: next.title }); }
      if (!same(file[i].text, it.text)) { next.text = file[i].text.slice(0, LIMITS.itemText); changes.push({ where: `${where}: ${what} ${i + 1}`, before: it.text, after: next.text }); }
      items.push(next);
    } else if (i != null) {
      if (!file[i].title && !file[i].text) continue;
      const next = { id: rid(6), title: file[i].title.slice(0, LIMITS.itemTitle), text: file[i].text.slice(0, LIMITS.itemText) };
      changes.push({ where: `${where}: new ${what}`, before: '', after: `${next.title}${next.text ? `: ${next.text}` : ''}` });
      items.push(next);
      moved = true;
    } else {
      changes.push({ where: `${where}: removed ${what}`, before: `${shown[j].title}${shown[j].text ? `: ${shown[j].text}` : ''}`, after: '' });
      moved = true;
    }
  }
  const max = b.max || LIMITS.items;
  let all = moved ? [...items, ...hidden] : b.items.map((x) => items.find((y) => y.id === x.id) ?? x);
  if (all.length > max) {
    notes.push(`${where} can have ${max} ${what}s at most, so ${count(all.length - max, what)} didn’t fit.`);
    all = all.slice(0, max);
  }
  const next = { ...b, items: all };
  return JSON.stringify(next) === JSON.stringify(b) ? b : next;
}

function compareLoop(fb, b, where, changes, notes) {
  const lis = [...fb.el.querySelectorAll(':scope > ol.loop-view > li:not(.again)')];
  const file = lis.map((li) => {
    const c = li.cloneNode(true);
    c.querySelectorAll('.num').forEach((x) => x.remove());
    return { sid: li.dataset.sid || null, text: clean(c.textContent) };
  }).filter((x) => x.text);
  const shown = b.steps.filter((x) => x.text.trim());
  const pairs = pairUp(file, shown, { fid: (x) => x.sid, fkey: (x) => keyOf(x.text), lkey: (x) => keyOf(x.text) });
  const steps = [];
  for (const [i, j] of pairs) {
    if (i != null && j != null) {
      const x = shown[j];
      if (same(file[i].text, x.text)) steps.push(x);
      else { const text = file[i].text.slice(0, LIMITS.itemTitle); changes.push({ where: `${where}: step ${i + 1}`, before: x.text, after: text }); steps.push({ ...x, text }); }
    } else if (i != null) {
      const text = file[i].text.slice(0, LIMITS.itemTitle);
      changes.push({ where: `${where}: new step ${i + 1}`, before: '', after: text });
      steps.push({ id: rid(6), text });
    } else changes.push({ where: `${where}: removed step`, before: shown[j].text, after: '' });
  }
  let all = steps;
  if (all.length > LIMITS.steps) {
    notes.push(`${where} can have ${LIMITS.steps} steps at most, so ${count(all.length - LIMITS.steps, 'step')} didn’t fit.`);
    all = all.slice(0, LIMITS.steps);
  }
  const unchanged = all.length === shown.length && all.every((x, k) => x === shown[k]);
  return unchanged ? b : { ...b, steps: all };
}

function compareCharter(fb, b, env, changes, notes) {
  const { ctx, canProject } = env;
  const byName = new Map(charterFields.map(([k, name]) => [keyOf(name), k]));
  const file = {};
  for (const row of fb.el.querySelectorAll(':scope > dl.charter > div')) {
    const k = byName.get(keyOf(row.querySelector('dt')?.textContent));
    if (k) file[k] = textOf(row.querySelector('dd'));
  }
  const now = charterValues(b, ctx);
  const changed = charterFields.filter(([k]) => !same(file[k] ?? '', now[k] ?? ''));
  if (!changed.length) return { block: b };
  if (ctx.project && !canProject) {
    notes.push('The charter is the project’s own, so only its lead or an admin changes it. Changes to it weren’t imported.');
    return { block: b };
  }
  const values = { ...now };
  for (const [k, name] of changed) {
    values[k] = (file[k] ?? '').slice(0, 200);
    changes.push({ where: `Charter: ${name}`, before: now[k] ?? '', after: values[k] });
  }
  const projectPatch = ctx.project ? Object.fromEntries(changed.map(([k]) => [k, values[k].trim()])) : null;
  return { block: { ...b, values }, projectPatch };
}

// ---------- The whole document ----------

/** Modules in the order the export shows them: each one, then its sub-modules. */
const readingOrder = (modules) => printTree(modules, true).flatMap((c) => c.modules.flatMap((m) => [m, ...m.children]));

/** Pairs the file's modules with the document's: by id, then by title in order, then by place. */
export function matchModules(fileMods, live) {
  const pairs = new Map();
  const used = new Set();
  fileMods.forEach((f, i) => {
    const m = f.mid && live.find((x) => x.id === f.mid);
    if (m && !used.has(m.id)) { pairs.set(i, m); used.add(m.id); }
  });
  let after = -1;
  fileMods.forEach((f, i) => {
    if (pairs.has(i)) { after = live.indexOf(pairs.get(i)); return; }
    if (f.mid && fileMods.some((x) => x.mid)) return;     // an id that's gone: it was deleted
    const cands = live.map((m, k) => [m, k]).filter(([m]) => !used.has(m.id) && keyOf(m.title) === keyOf(f.title));
    const pick = cands.find(([, k]) => k > after) ?? cands[0];
    if (pick) { pairs.set(i, pick[0]); used.add(pick[0].id); after = pick[1]; }
  });
  // A renamed module: one left over between two that matched, in the file and in the document alike.
  const matched = [...pairs.keys()].sort((a, b) => a - b);
  const bounds = [-1, ...matched, fileMods.length];
  for (let k = 0; k < bounds.length - 1; k++) {
    const fa = bounds[k], fz = bounds[k + 1];
    const gap = []; for (let i = fa + 1; i < fz; i++) if (!pairs.has(i) && !fileMods[i].mid) gap.push(i);
    if (!gap.length) continue;
    const la = fa < 0 ? -1 : live.indexOf(pairs.get(fa));
    const lz = fz >= fileMods.length ? live.length : live.indexOf(pairs.get(fz));
    const free = live.slice(la + 1, Math.max(la + 1, lz)).filter((m) => !used.has(m.id));
    if (free.length !== gap.length) continue;
    gap.forEach((i, x) => {
      if (fileMods[i].sub === !!free[x].parentId) { pairs.set(i, free[x]); used.add(free[x].id); }
    });
  }
  return pairs;
}

/**
 * Everything an import would change in the open document `d`. Returns { error } when the file can't be
 * imported, or { file, results, skipped, notes }: a result for each module with changes.
 */
export function planImport(d, text) {
  const file = readExport(text);
  if (!file) return { error: 'This isn’t a web page exported from the portal. Export the design document as a Web page (.html), edit that file, and import it.' };
  if (file.gid && file.gid !== d.gid) return { error: `This file was exported from a different design document${file.title ? ` (“${file.title}”)` : ''}. Import it there instead.` };
  const live = readingOrder(d.modules);
  const pairs = matchModules(file.modules, live);
  if (!pairs.size) return { error: 'Nothing in this file matches this document’s modules. Check that it was exported from this document.' };
  const { s, v, gid, project, acc } = d;
  // Pillars a table can pick: the document's, and any the file renames them to.
  const pm = [...pairs].find(([, m]) => m.type === 'pillars');
  const filePillars = pm ? [...file.modules[pm[0]].el.querySelectorAll(':scope > div.block > ol.gdd-items > li b')].map((x) => clean(x.textContent)).filter(Boolean) : [];
  const env = { ctx: { gid, project, pillars: d.pillars, print: true }, pillars: [...new Set([...(d.pillars ?? []), ...filePillars])], canProject: !!project && canEditProject(s, v, project) };
  const results = [];
  const skipped = [];
  const notes = [];
  file.modules.forEach((f, i) => {
    const m = pairs.get(i);
    if (!m) { skipped.push(`“${f.title || 'A module'}” isn’t in the document any more (it may have been deleted or renamed), so it wasn’t imported.`); return; }
    const r = compareModule(f, m, env);
    notes.push(...r.notes);
    if (!r.changes.length) return;
    // Saved in the portal since the file was exported: the file's version is older.
    const since = f.v != null ? (m.version ?? 0) > f.v : file.day != null && (m.updatedAt ?? 0) > file.day + 86400000;
    const blocked = !acc.canChange(m) ? (m.frozen ? 'It’s frozen, so only the lead changes it.' : 'You don’t edit this module.') : '';
    results.push({ ...r, f, m, since, blocked });
  });
  const ok = results.filter((r) => !r.blocked);
  for (const r of results.filter((x) => x.blocked)) skipped.push(`${r.m.title}: ${r.blocked} ${count(r.changes.length, 'change')} in the file weren’t imported.`);
  return { file, results: ok, skipped, notes: [...new Set(notes)], matched: pairs.size };
}

// ---------- The dialog ----------

/** Lines that changed, with … where unchanged ones were left out. */
function DiffLines({ before, after }) {
  const lines = [[]];
  for (const g of diffText(before, after)) {
    g.text.split('\n').forEach((t, k) => {
      if (k) lines.push([]);
      if (t) lines[lines.length - 1].push({ type: g.type, text: t });
    });
  }
  const shown = [];
  let gap = false;
  lines.forEach((l) => {
    if (l.some((x) => x.type !== 'same')) {
      if (gap && shown.length) shown.push(null);
      shown.push(l);
      gap = false;
    } else if (l.length) gap = true;
  });
  return html`<div class="diff imp-diff">${shown.map((l, i) => (l ? html`<div key=${i}>${l.map((x, k) => (x.type === 'same' ? x.text
    : x.type === 'add' ? html`<ins key=${k}>${x.text}</ins>` : html`<del key=${k}>${x.text}</del>`))}</div>` : html`<div key=${i} class="faint">…</div>`))}</div>`;
}

const MOST = 40;

export function ImportDialog({ d, onClose }) {
  const { s, gid, gdd, project, acc, modules } = d;
  const [plan, setPlan] = useState(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [snapshot, setSnapshot] = useState(true);
  const [note, setNote] = useState('');

  const choose = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    if (f.size > MAX_BYTES) { setError('That file is too big to be an export of this document.'); return; }
    setBusy(true);
    try {
      const p = planImport(d, await f.text());
      if (p.error) { setError(p.error); setBusy(false); return; }
      setFileName(f.name);
      setPlan(p);
      setPicked(new Set(p.results.filter((r) => !r.since).map((r) => r.m.id)));
    } catch (err) { console.error(err); setError('That file couldn’t be read.'); }
    setBusy(false);
  };

  const chosen = plan ? plan.results.filter((r) => picked.has(r.m.id)) : [];
  const frozen = chosen.some((r) => r.m.frozen);
  const toggle = (id) => setPicked((x) => { const y = new Set(x); if (y.has(id)) y.delete(id); else y.add(id); return y; });

  const save = async () => {
    if (!chosen.length) return;
    if (frozen && !note.trim()) { toast('A frozen module is in the import, so say why it’s changing.', 'error'); return; }
    setBusy(true);
    const why = (note.trim() || `Imported from “${fileName}”`).slice(0, LIMITS.note);
    if (acc.lead && snapshot) {
      try {
        const copy = Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, project ? withProjectFacts(m, project) : m]));
        const name = `Before importing ${fileName.replace(/\.html?$/i, '')}`.slice(0, LIMITS.snapshotName);
        await api().takeSnapshot(gid, { name, note: '', title: gdd.title ?? '', tagline: gdd.tagline ?? '', modules: copy });
      } catch (err) { toastError(err, 'The snapshot wasn’t taken, so nothing was imported'); setBusy(false); return; }
    }
    let saved = 0;
    const failed = [];
    for (const r of chosen) {
      try {
        await api().saveModule(gid, r.m.id, r.content, { base: r.m.version ?? 0, note: why, projectId: project?.id ?? null, projectPatch: r.projectPatch });
        saved++;
      } catch (err) { console.error(err); failed.push(r.m.title); }
    }
    setBusy(false);
    if (failed.length) toast(`${saved ? `${count(saved, 'module')} updated. ` : ''}${failed.join(', ')} ${failed.length === 1 ? 'wasn’t' : 'weren’t'} saved: someone may have saved ${failed.length === 1 ? 'it' : 'them'} a moment ago. Import the file again to see what’s left.`, 'error');
    else toast(`${count(saved, 'module')} updated from “${fileName}.”`);
    onClose();
  };

  if (!plan) {
    return html`<${Modal} title="Import a web page" size="narrow" onClose=${onClose}>
      <div class="modal-body stack">
        <p class="muted">Bring back changes made to a web page (.html) exported from this ${acc.pitch ? 'pitch' : 'design document'}. You’ll see every change before anything is saved, and each module keeps its earlier versions in History.</p>
        <label class=${cx('btn primary file-pick', busy && 'disabled')}><${Icon} name="upload" size=${16} />${busy ? 'Reading it…' : 'Choose a file'}
          <input type="file" accept=".html,.htm,text/html" class="sr-only" onChange=${choose} disabled=${busy} /></label>
        ${error && html`<div class="callout warn" role="alert"><${Icon} name="alert" size=${16} /><span>${error}</span></div>`}
        <p class="hint">Text, lists, tables, loops, milestones, the charter, headings, summaries, and statuses come back. Images and palettes stay as they are in the portal.</p>
      </div>
    </${Modal}>`;
  }

  const total = plan.results.reduce((n, r) => n + r.changes.length, 0);
  const exported = plan.file.at ? fmtFull(fromMillis(plan.file.at)) : plan.file.exported;
  const docTitle = gdd.title || project?.name || '';
  return html`<${Modal} title="Import a web page" size="mid" onClose=${onClose}>
    <div class="modal-body stack">
      <p><b>${fileName}</b>${exported && html`<span class="muted"> · Exported ${exported}</span>`}${plan.file.snap && html`<span class="muted"> · From the snapshot “${plan.file.snap}”</span>`}</p>
      ${!plan.file.ids && html`<div class="callout"><${Icon} name="alert" size=${16} /><span>This file was exported before exports marked where everything goes, so its modules and parts were matched by their titles and order. Check the changes before saving.</span></div>`}
      ${plan.file.title && docTitle && keyOf(plan.file.title) !== keyOf(docTitle) && !plan.file.snap && html`<div class="callout"><${Icon} name="alert" size=${16} /><span>This file’s title is “${plan.file.title},” not “${docTitle}.” Check it’s the right file.</span></div>`}
      ${plan.file.snap && html`<div class="callout"><${Icon} name="camera" size=${16} /><span>Importing a snapshot’s file brings back what the snapshot says, along with any edits in it.</span></div>`}
      ${!plan.results.length ? html`<${Empty} title="Nothing to import">Every module in this file says the same as the document${plan.skipped.length ? ', apart from what’s listed below' : ''}.</${Empty}>`
        : html`<p class="muted">${count(total, 'change')} in ${count(plan.results.length, 'module')}. Untick any module to leave it as it is.</p>
        <div class="imp-list">${plan.results.map((r) => {
          const on = picked.has(r.m.id);
          return html`<section key=${r.m.id} class=${cx('imp-mod', on && 'on')}>
            <label class="imp-head"><input type="checkbox" checked=${on} onChange=${() => toggle(r.m.id)} />
              <b>${r.m.title}</b><span class="muted">${count(r.changes.length, 'change')}</span>
              ${r.m.frozen && html`<span class="chip frozen"><${Icon} name="lock" size=${12} />Frozen</span>`}
              ${r.since && html`<span class="chip need">Changed since</span>`}</label>
            ${r.since && html`<p class="hint imp-warn"><${Icon} name="alert" size=${13} /> Saved in the portal ${fmtAgo(r.m.updatedAt)}${r.m.updatedBy ? ` by ${firstName(nameOf(s, r.m.updatedBy))}` : ''}, after this file was exported. Importing replaces what changed there in the parts below.</p>`}
            ${on && html`<ul class="imp-changes">${r.changes.slice(0, MOST).map((c, k) => html`<li key=${k}><small class="muted">${c.where}</small><${DiffLines} before=${c.before} after=${c.after} /></li>`)}
              ${r.changes.length > MOST && html`<li class="muted">And ${count(r.changes.length - MOST, 'more change')}.</li>`}</ul>`}
          </section>`;
        })}</div>`}
      ${(plan.skipped.length > 0 || plan.notes.length > 0) && html`<details class="imp-skipped"><summary>${count(plan.skipped.length + plan.notes.length, 'thing')} not imported</summary>
        <ul>${[...plan.skipped, ...plan.notes].map((x, i) => html`<li key=${i}>${x}</li>`)}</ul></details>`}
      ${plan.results.length > 0 && html`
        ${acc.lead && html`<${Switch} checked=${snapshot} onChange=${setSnapshot} title="Take a snapshot first">So the whole document can be read as it was before the import.</${Switch}>`}
        <label class="field"><span>${frozen ? 'Why is it changing? (a frozen module is in the import)' : 'What changed? (optional)'}</span>
          <input class="input" value=${note} maxlength=${LIMITS.note} placeholder=${`e.g. Fixed typos. Leave it blank for “Imported from ${fileName}”`}
            onInput=${(e) => setNote(e.target.value)} /><small>Kept with each module’s new version, in History.</small></label>`}
    </div>
    <div class="modal-foot">
      <button type="button" class="btn ghost" onClick=${() => { setPlan(null); setError(''); }} disabled=${busy}>Choose another file</button>
      <span class="grow" />
      <button type="button" class="btn ghost" onClick=${onClose} disabled=${busy}>Cancel</button>
      ${plan.results.length > 0 && html`<button type="button" class="btn primary" onClick=${save} disabled=${busy || !chosen.length}>
        <${Icon} name="upload" size=${16} />${busy ? 'Saving…' : `Save ${count(chosen.length, 'module')}`}</button>`}
    </div>
  </${Modal}>`;
}
