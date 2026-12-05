// Toasts and promise-based dialogs (confirm, prompt, time logging), rendered once by the app shell.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { cx, safeUrl } from '../lib/util.js';

let toasts = [];
let dialogs = [];
const subs = new Set();
const emit = () => subs.forEach((f) => f());

export function toast(text, kind = 'info') {
  const id = Math.random();
  toasts = [...toasts, { id, text, kind }];
  emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, kind === 'error' ? 6000 : 3200);
}

export const toastError = (err, what = 'That didn’t save') => {
  console.error(err);
  const msg = String(err?.code ?? '').includes('permission') ? 'You don’t have permission to do that.' : (err?.message ?? String(err));
  toast(`${what}. ${msg}`, 'error');
};

function open(kind, props) {
  return new Promise((resolve) => {
    const id = Math.random();
    dialogs = [...dialogs, { id, kind, props, resolve: (v) => { dialogs = dialogs.filter((d) => d.id !== id); emit(); resolve(v); } }];
    emit();
  });
}

/** Resolves true or false. */
export const confirmDialog = (props) => open('confirm', props);
/** Resolves the entered text, or null when cancelled. */
export const promptDialog = (props) => open('prompt', props);
/** Resolves { minutes, note } to log, false to skip logging, or null to cancel the close. */
export const timeDialog = (props) => open('time', props);

export function Modal({ title, onClose, children, foot, size = '', labelledBy, focusFirst = true }) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    // Existing records open without grabbing a field, so phones don't pop the keyboard.
    const first = focusFirst ? el?.querySelector('[autofocus], input, select, textarea, button:not(.x)') : el;
    first?.focus({ preventScroll: !focusFirst });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } };
    // Escape still closes the top dialog when focus has left it (say, after a button it was on got disabled).
    const onStray = (e) => {
      if (e.key !== 'Escape' || el?.contains(e.target)) return;
      const open = document.querySelectorAll('.overlay > .modal');
      if (open[open.length - 1] === el) onClose?.();
    };
    el?.addEventListener('keydown', onKey);
    document.addEventListener('keydown', onStray);
    document.body.style.overflow = 'hidden';
    return () => { el?.removeEventListener('keydown', onKey); document.removeEventListener('keydown', onStray); document.body.style.overflow = ''; prev?.focus?.(); };
  }, []);
  return html`<div class="overlay" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
    <div class=${cx('modal', size)} role="dialog" aria-modal="true" tabindex="-1" aria-label=${labelledBy ? undefined : title} aria-labelledby=${labelledBy} ref=${ref}>
      ${title != null && html`<div class="modal-head"><h2>${title}</h2>
        <button class="btn icon ghost x" onClick=${onClose} aria-label="Close"><${Icon} name="x" /></button></div>`}
      ${children}
      ${foot && html`<div class="modal-foot">${foot}</div>`}
    </div>
  </div>`;
}

function ConfirmDialog({ props, resolve }) {
  return html`<${Modal} title=${props.title} size="narrow" onClose=${() => resolve(false)}
    foot=${html`<button class="btn ghost" onClick=${() => resolve(false)}>${props.cancel ?? 'Cancel'}</button>
      <button class=${cx('btn', props.danger ? 'danger' : 'primary')} onClick=${() => resolve(true)} autofocus>${props.confirm ?? 'OK'}</button>`}>
    <div class="modal-body">${props.body}</div>
  </${Modal}>`;
}

function PromptDialog({ props, resolve }) {
  const [v, setV] = useState(props.value ?? '');
  const [err, setErr] = useState('');
  const submit = (e) => {
    e?.preventDefault();
    const val = v.trim();
    const problem = props.validate?.(val);
    if (problem) { setErr(problem); return; }
    resolve(val);
  };
  return html`<${Modal} title=${props.title} size="narrow" onClose=${() => resolve(null)}>
    <form onSubmit=${submit}>
      <div class="modal-body stack">
        ${props.body && html`<p class="muted">${props.body}</p>`}
        <label class="field"><span>${props.label}</span>
          <input class="input" value=${v} onInput=${(e) => { setV(e.target.value); setErr(''); }} placeholder=${props.placeholder ?? ''} autofocus /></label>
        ${err && html`<p class="overdue">${err}</p>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${() => resolve(null)}>Cancel</button>
        <button class="btn primary">${props.confirm ?? 'Save'}</button></div>
    </form>
  </${Modal}>`;
}

function TimeDialog({ props, resolve }) {
  const [h, setH] = useState('');
  const [m, setM] = useState('');
  const [note, setNote] = useState('');
  const minutes = (parseFloat(h) || 0) * 60 + (parseFloat(m) || 0);
  const submit = (e) => { e.preventDefault(); resolve(minutes > 0 ? { minutes: Math.round(minutes), note: note.trim() } : false); };
  return html`<${Modal} title="Log your time?" size="narrow" onClose=${() => resolve(null)}>
    <form onSubmit=${submit}>
      <div class="modal-body stack">
        <p>How long did <b>${props.what}</b> take? This is optional.</p>
        <div class="row">
          <label class="field grow"><span>Hours</span><input class="input" type="number" min="0" step="0.25" inputmode="decimal" value=${h} onInput=${(e) => setH(e.target.value)} autofocus /></label>
          <label class="field grow"><span>Minutes</span><input class="input" type="number" min="0" max="59" step="5" inputmode="numeric" value=${m} onInput=${(e) => setM(e.target.value)} /></label>
        </div>
        <label class="field"><span>Note (optional)</span><input class="input" value=${note} onInput=${(e) => setNote(e.target.value)} placeholder="What you worked on" /></label>
        <p class="hint">You can turn this question off in Settings.</p>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" onClick=${() => resolve(false)}>Skip</button>
        <button class="btn primary" disabled=${minutes <= 0}>Log ${minutes > 0 ? `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h ` : ''}${Math.round(minutes % 60) ? `${Math.round(minutes % 60)}m` : ''}`.trim() : 'time'}</button>
      </div>
    </form>
  </${Modal}>`;
}

export function Overlays() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => subs.delete(f); }, []);
  return html`
    ${dialogs.map((d) => {
      const C = { confirm: ConfirmDialog, prompt: PromptDialog, time: TimeDialog }[d.kind];
      return html`<${C} key=${d.id} props=${d.props} resolve=${d.resolve} />`;
    })}
    <div class="toasts" role="status" aria-live="polite">
      ${toasts.map((t) => html`<div key=${t.id} class=${cx('toast', t.kind === 'error' && 'error')}>${t.text}</div>`)}
    </div>`;
}

export const validLink = (v) => (safeUrl(v) ? '' : 'Paste a full link that starts with https://');
