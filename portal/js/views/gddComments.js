// Comments on a design document module: comment, reply, and resolve. Anyone who can read the document
// can comment. The person who started a thread, or anyone who edits the module, can resolve it.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { LIMITS } from '../lib/gdd.js';
import { fmtAgo } from '../lib/dates.js';
import { cx } from '../lib/util.js';
import { userOf, nameOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar } from '../ui/components.js';
import { toastError, confirmDialog } from '../ui/overlays.js';
import { RichText } from '../ui/richtext.js';

const byTime = (a, b) => (a.at ?? 0) - (b.at ?? 0);

export function Comments({ d, m, focus }) {
  const { gid, comments, acc } = d;
  const ref = useRef();
  const all = Object.values(comments ?? {}).filter((c) => c.moduleId === m.id);
  const roots = all.filter((c) => !c.threadId || !comments[c.threadId]).sort(byTime);
  const replies = (id) => all.filter((c) => c.threadId === id).sort(byTime);
  const open = roots.filter((c) => !c.resolved);
  const resolved = roots.filter((c) => c.resolved);
  useEffect(() => { if (focus) setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }, [focus, m.id]);

  return html`<section class="card comments" id="comments" ref=${ref}>
    <h2>Comments${open.length > 0 && html` <span class="count">${open.length}</span>`}</h2>
    ${open.length ? html`<div class="threads">${open.map((c) => html`<${Thread} key=${c.id} d=${d} m=${m} c=${c} replies=${replies(c.id)} />`)}</div>`
      : html`<p class="muted">${acc.comment ? 'No open comments. Questions, ideas, and feedback go here.' : 'No open comments.'}</p>`}
    ${acc.comment && html`<${Composer} placeholder="Add a comment" button="Comment" onSend=${(text) => api().addComment(gid, { moduleId: m.id, text })} />`}
    ${resolved.length > 0 && html`<details class="resolved"><summary>${resolved.length} resolved</summary>
      <div class="threads">${resolved.map((c) => html`<${Thread} key=${c.id} d=${d} m=${m} c=${c} replies=${replies(c.id)} />`)}</div></details>`}
  </section>`;
}

function Thread({ d, m, c, replies }) {
  const { s, gid, acc } = d;
  const [replying, setReplying] = useState(false);
  const uid = s.me?.uid;
  const canResolve = acc.comment && (c.by === uid || acc.editsModule(m));
  const resolve = () => api().resolveComment(gid, c.id, !c.resolved).catch((e) => toastError(e, 'That didn’t change'));
  return html`<div class=${cx('thread', c.resolved && 'is-resolved')}>
    <${Comment} d=${d} c=${c} hasReplies=${replies.length > 0} />
    ${replies.map((r) => html`<${Comment} key=${r.id} d=${d} c=${r} reply />`)}
    ${c.resolved && html`<p class="hint resolved-by"><${Icon} name="check" size=${13} />Resolved by ${nameOf(s, c.resolvedBy)} ${fmtAgo(c.resolvedAt)}</p>`}
    <div class="row thread-tools">
      ${acc.comment && !c.resolved && !replying && html`<button class="btn sm ghost" onClick=${() => setReplying(true)}><${Icon} name="comment" size=${14} />Reply</button>`}
      ${canResolve && html`<button class="btn sm ghost" onClick=${resolve}><${Icon} name=${c.resolved ? 'history' : 'check'} size=${14} />${c.resolved ? 'Reopen' : 'Resolve'}</button>`}
    </div>
    ${replying && html`<${Composer} autofocus placeholder="Reply" button="Reply" onCancel=${() => setReplying(false)}
      onSend=${async (text) => { await api().addComment(gid, { moduleId: c.moduleId, threadId: c.id, text }); setReplying(false); }} />`}
  </div>`;
}

function Comment({ d, c, reply = false, hasReplies = false }) {
  const { s, gid, acc } = d;
  const who = userOf(s, c.by);
  // People delete their own comments (a thread only once it has no replies); the lead deletes any.
  const canDelete = acc.comment && (acc.lead || (c.by === s.me?.uid && !hasReplies));
  const del = async () => {
    if (!(await confirmDialog({ title: 'Delete this comment?', confirm: 'Delete', danger: true, body: hasReplies ? 'Its replies are deleted too.' : 'This can’t be undone.' }))) return;
    try {
      if (hasReplies) for (const r of Object.values(d.comments).filter((x) => x.threadId === c.id)) await api().deleteComment(gid, r.id);
      await api().deleteComment(gid, c.id);
    } catch (e) { toastError(e, 'The comment wasn’t deleted'); }
  };
  return html`<div class=${cx('comment', reply && 'reply')}>
    <${Avatar} user=${who ?? { uid: c.by, name: '?' }} size=${reply ? 24 : 28} />
    <div class="grow">
      <div class="row" style="gap:6px"><b>${who?.name ?? 'Someone'}</b><small class="muted">${fmtAgo(c.at)}</small>
        <span class="grow" />${canDelete && html`<button class="btn icon ghost sm" onClick=${del} aria-label="Delete comment" title="Delete"><${Icon} name="trash" size=${14} /></button>`}</div>
      <${RichText} text=${c.text} class="comment-text" />
    </div>
  </div>`;
}

function Composer({ placeholder, button, onSend, onCancel, autofocus }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try { await onSend(t); setText(''); } catch (err) { toastError(err, 'The comment wasn’t posted'); } finally { setBusy(false); }
  };
  return html`<form class="composer" onSubmit=${send}>
    <textarea class="input" rows="2" value=${text} maxlength=${LIMITS.comment} placeholder=${placeholder} aria-label=${placeholder} autofocus=${autofocus}
      onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); }} />
    <div class="row" style="justify-content:flex-end">
      ${onCancel && html`<button type="button" class="btn sm ghost" onClick=${onCancel}>Cancel</button>`}
      <button class="btn sm primary" disabled=${busy || !text.trim()}>${busy ? 'Posting…' : button}</button>
    </div>
  </form>`;
}
