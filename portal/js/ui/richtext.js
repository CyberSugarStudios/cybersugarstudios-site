// Simple text formatting for design documents: bold, italic, headings, lists, quotes, and links.
// Text is stored as plain text with a few marks (**bold**, *italic*, ## Heading, - item, 1. item,
// > quote, [label](link)), and shown formatted. Nothing in it can run as code.
import { html, useRef, useState } from '../../vendor/preact-htm.js';
import { safeUrl, cx } from '../lib/util.js';
import { Icon } from './icons.js';

const INLINE = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|_([^_\n]+)_|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

function inline(s) {
  const out = [];
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] != null) out.push(html`<strong>${m[1]}</strong>`);
    else if (m[2] != null || m[3] != null) out.push(html`<em>${m[2] ?? m[3]}</em>`);
    else if (m[4] != null) {
      const url = safeUrl(m[5]);
      out.push(url ? html`<a href=${url} target="_blank" rel="noopener">${m[4]}</a>` : m[0]);
    } else {
      const url = safeUrl(m[6]);
      out.push(url ? html`<a href=${url} target="_blank" rel="noopener">${m[6]}</a>` : m[6]);
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Formatted text from the stored marks. */
export function RichText({ text, class: klass }) {
  if (!text?.trim()) return null;
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks = [];
  let para = [];
  let listItems = null;          // { ordered, items }
  let quote = null;
  const flushPara = () => { if (para.length) { blocks.push(html`<p>${para.flatMap((l, i) => (i ? [html`<br />`, ...inline(l)] : inline(l)))}</p>`); para = []; } };
  const flushList = () => {
    if (!listItems) return;
    const items = listItems.items.map((t) => html`<li>${inline(t)}</li>`);
    blocks.push(listItems.ordered ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`);
    listItems = null;
  };
  const flushQuote = () => { if (quote) { blocks.push(html`<blockquote>${quote.flatMap((l, i) => (i ? [html`<br />`, ...inline(l)] : inline(l)))}</blockquote>`); quote = null; } };
  const flush = () => { flushPara(); flushList(); flushQuote(); };

  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flush(); continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { flush(); blocks.push(m[1].length === 1 ? html`<h4>${inline(m[2])}</h4>` : html`<h5>${inline(m[2])}</h5>`); continue; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      flushPara(); flushQuote();
      if (!listItems || listItems.ordered) { flushList(); listItems = { ordered: false, items: [] }; }
      listItems.items.push(m[1]); continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      flushPara(); flushQuote();
      if (!listItems || !listItems.ordered) { flushList(); listItems = { ordered: true, items: [] }; }
      listItems.items.push(m[1]); continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); flushList(); (quote ??= []).push(m[1]); continue; }
    flushList(); flushQuote();
    para.push(line);
  }
  flush();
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
