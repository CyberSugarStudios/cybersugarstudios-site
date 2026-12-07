// Simple text formatting for design documents: bold, italic, headings, lists, quotes, and links.
// Text is stored as plain text with a few marks (**bold**, *italic*, ## Heading, - item, 1. item,
// > quote, [label](link)), and shown formatted. Nothing in it can run as code.
import { html, useRef, useState } from '../../vendor/preact-htm.js';
import { safeUrl, cx } from '../lib/util.js';
import { Icon } from './icons.js';

const INLINE = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

/** A line's inline marks, as parts: { text }, { text, b }, { text, i }, or { text, link }. */
export function inlineParts(s) {
  const out = [];
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (m[1] != null) out.push({ text: m[1], b: true });
    else if (m[2] != null || m[3] != null) out.push({ text: m[2] ?? m[3], i: true });
    else if (m[4] != null) {
      const url = safeUrl(m[5]);
      out.push(url ? { text: m[4], link: url } : { text: m[0] });
    } else {
      const url = safeUrl(m[6]);
      out.push(url ? { text: m[6], link: url } : { text: m[6] });
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/**
 * The stored text as blocks: { type: 'p' | 'quote', lines }, { type: 'h', level: 1 | 2, text }, and
 * { type: 'ul' | 'ol', items }. Lines and items are still marked up; inlineParts reads them. Each block
 * also says which of the text's lines it came from: `from` up to (not including) `to`.
 */
export function richBlocks(text) {
  const blocks = [];
  if (!text?.trim()) return blocks;
  let para = null;
  let list = null;
  let quote = null;
  const flushPara = () => { if (para) { blocks.push(para); para = null; } };
  const flushList = () => { if (list) { blocks.push(list); list = null; } };
  const flushQuote = () => { if (quote) { blocks.push(quote); quote = null; } };
  const flush = () => { flushPara(); flushList(); flushQuote(); };
  text.replace(/\r/g, '').split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flush(); return; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); blocks.push({ type: 'h', level: m[1].length === 1 ? 1 : 2, text: m[2], from: i, to: i + 1 }); return; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      flushPara(); flushQuote();
      if (list?.type !== 'ul') { flushList(); list = { type: 'ul', items: [], from: i }; }
      list.items.push(m[1]); list.to = i + 1; return;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara(); flushQuote();
      if (list?.type !== 'ol') { flushList(); list = { type: 'ol', items: [], from: i }; }
      list.items.push(m[1]); list.to = i + 1; return;
    }
    if ((m = line.match(/^>\s?(.*)$/))) {
      flushPara(); flushList();
      quote ??= { type: 'quote', lines: [], from: i };
      quote.lines.push(m[1]); quote.to = i + 1; return;
    }
    flushList(); flushQuote();
    para ??= { type: 'p', lines: [], from: i };
    para.lines.push(line); para.to = i + 1;
  });
  flush();
  return blocks;
}

const inline = (s) => inlineParts(s).map((x) => (x.b ? html`<strong>${x.text}</strong>` : x.i ? html`<em>${x.text}</em>`
  : x.link ? html`<a href=${x.link} target="_blank" rel="noopener">${x.text}</a>` : x.text));
const joined = (lines) => lines.flatMap((l, i) => (i ? [html`<br />`, ...inline(l)] : inline(l)));

/** Formatted text from the stored marks. */
export function RichText({ text, class: klass }) {
  if (!text?.trim()) return null;
  const blocks = richBlocks(text).map((b) => {
    if (b.type === 'p') return html`<p>${joined(b.lines)}</p>`;
    if (b.type === 'quote') return html`<blockquote>${joined(b.lines)}</blockquote>`;
    if (b.type === 'h') return b.level === 1 ? html`<h4>${inline(b.text)}</h4>` : html`<h5>${inline(b.text)}</h5>`;
    const items = b.items.map((t) => html`<li>${inline(t)}</li>`);
    return b.type === 'ol' ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`;
  });
  return html`<div class=${cx('rich', klass)}>${blocks}</div>`;
}

// Toolbar actions: wrap the selection, or mark the selected lines.
const ACTIONS = [
  { id: 'bold', label: 'Bold', text: 'B', wrap: ['**', '**'], placeholder: 'bold text' },
  { id: 'italic', label: 'Italic', text: 'I', wrap: ['*', '*'], placeholder: 'italic text' },
  { id: 'heading', label: 'Heading', text: 'H', line: '## ' },
  { id: 'bullets', label: 'Bulleted list', icon: 'list', line: '- ' },
  { id: 'numbers', label: 'Numbered list', text: '1.', line: 'n' },
  { id: 'quote', label: 'Quote', text: '“', line: '> ' },
  { id: 'link', label: 'Link', icon: 'link', wrap: ['[', '](https://)'], placeholder: 'link text' },
];

/** A text box with a small formatting toolbar and a preview. */
export function TextEditor({ value, onChange, placeholder, rows = 6, label, max = 20000 }) {
  const ref = useRef();
  const [preview, setPreview] = useState(false);
  const apply = (a) => {
    const el = ref.current;
    if (!el) return;
    const v = el.value;
    let s = el.selectionStart, e = el.selectionEnd;
    let next, selS, selE;
    if (a.wrap) {
      const inner = v.slice(s, e) || a.placeholder;
      next = v.slice(0, s) + a.wrap[0] + inner + a.wrap[1] + v.slice(e);
      selS = s + a.wrap[0].length; selE = selS + inner.length;
    } else {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      const le = v.indexOf('\n', e) === -1 ? v.length : v.indexOf('\n', e);
      const chosen = v.slice(ls, le).split('\n');
      const marked = chosen.map((l, i) => (a.line === 'n' ? `${i + 1}. ` : a.line) + l.replace(/^(#{1,3}\s+|[-*•]\s+|\d+[.)]\s+|>\s?)/, ''));
      const joined = marked.join('\n');
      next = v.slice(0, ls) + joined + v.slice(le);
      selS = ls; selE = ls + joined.length;
    }
    onChange(next.slice(0, max));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(selS, selE); });
  };
  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'b' || k === 'i') { e.preventDefault(); apply(ACTIONS.find((a) => a.id === (k === 'b' ? 'bold' : 'italic'))); }
  };
  return html`<div class="text-editor">
    <div class="te-bar" role="toolbar" aria-label=${label ? `Formatting for ${label}` : 'Formatting'}>
      ${!preview && ACTIONS.map((a) => html`<button type="button" key=${a.id} class=${cx('te-btn', a.id)} title=${a.label} aria-label=${a.label}
        onMouseDown=${(e) => e.preventDefault()} onClick=${() => apply(a)}>${a.icon ? html`<${Icon} name=${a.icon} size=${15} />` : a.text}</button>`)}
      <span class="grow" />
      <button type="button" class=${cx('te-btn te-mode', preview && 'on')} aria-pressed=${preview} onClick=${() => setPreview(!preview)}>
        <${Icon} name=${preview ? 'edit' : 'eye'} size=${15} />${preview ? 'Write' : 'Preview'}</button>
    </div>
    ${preview
      ? html`<div class="te-preview">${value?.trim() ? html`<${RichText} text=${value} />` : html`<p class="muted">Nothing to preview yet.</p>`}</div>`
      : html`<textarea ref=${ref} class="input" rows=${rows} value=${value} placeholder=${placeholder} aria-label=${label} maxlength=${max}
          onInput=${(e) => onChange(e.target.value)} onKeyDown=${onKey} />`}
  </div>`;
}
