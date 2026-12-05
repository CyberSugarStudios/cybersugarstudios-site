// Named snapshots: copies of the whole design document at a moment worth keeping, like "Pitch v1" or
// "Start of production." Whoever runs the document takes and deletes them; everyone who reads it can
// open them, read-only, and see what changed since.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { LIMITS, moduleTree, pillarNames, withProjectFacts } from '../lib/gdd.js';
import { fmtAgo, fmtFull, fromMillis } from '../lib/dates.js';
import { firstName } from '../lib/util.js';
import { nameOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Empty } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog } from '../ui/overlays.js';
import { Reader } from './gddReader.js';
import { ExportDialog } from './gddExport.js';

const snapHref = (base, sid) => `${base}?snap=${encodeURIComponent(sid)}`;

export function Snapshots({ d, onClose }) {
  const { s, gid, gdd, modules, project, acc, base } = d;
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api().listSnapshots(gid).then(setList).catch((e) => { toastError(e, 'The snapshots didn’t load'); onClose(); });
  useEffect(() => { load(); }, [gid]);

  const take = async (e) => {
    e.preventDefault();
    if (!name.trim()) { toast('Give the snapshot a name.', 'error'); return; }
    setBusy(true);
    try {
      // A project's charter and milestones are kept as they are today.
      const copy = Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, project ? withProjectFacts(m, project) : m]));
      await api().takeSnapshot(gid, { name: name.trim(), note: note.trim(), title: gdd.title ?? '', tagline: gdd.tagline ?? '', modules: copy });
      toast(`Snapshot “${name.trim()}” saved.`);
      setName(''); setNote('');
      await load();
    } catch (err) { toastError(err, 'The snapshot wasn’t saved'); }
    setBusy(false);
  };
  const del = async (x) => {
    if (!(await confirmDialog({ title: `Delete “${x.name}”?`, confirm: 'Delete snapshot', danger: true, body: 'The document itself doesn’t change. This can’t be undone.' }))) return;
    try { await api().deleteSnapshot(gid, x.id); toast('Snapshot deleted.'); await load(); } catch (err) { toastError(err, 'It wasn’t deleted'); }
  };

  return html`<${Modal} title="Snapshots" size="mid" onClose=${onClose}>
    <div class="modal-body stack">
      <p class="muted">A snapshot keeps a copy of the whole document as it is now, like “Pitch v1” or “Start of production.” Open one to read the document as it was then.</p>
      ${acc.lead && html`<form class="card snap-take stack" onSubmit=${take}>
        <div class="grid two">
          <label class="field"><span>Name</span><input class="input" value=${name} maxlength=${LIMITS.snapshotName} placeholder="e.g. Start of production"
            onInput=${(e) => setName(e.target.value)} /></label>
          <label class="field"><span>Note (optional)</span><input class="input" value=${note} maxlength=${LIMITS.note} placeholder="Why this moment matters"
            onInput=${(e) => setNote(e.target.value)} /></label>
        </div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" disabled=${busy || !name.trim()}>
          <${Icon} name="camera" size=${16} />${busy ? 'Saving…' : 'Take a snapshot'}</button></div>
      </form>`}
      ${!list ? html`<${Empty} title="Loading…" />` : !list.length
        ? html`<${Empty} title="No snapshots yet">${acc.lead ? 'Take one at a milestone, so you can always look back.' : `${acc.pitch ? 'The author' : 'The lead'} hasn’t taken any yet.`}</${Empty}>`
        : html`<div class="snap-list">${list.map((x) => html`<div class="snap-row" key=${x.id}>
          <div class="grow"><a href=${snapHref(base, x.id)} onClick=${onClose}><b>${x.name}</b></a>
            ${x.note && html`<p class="muted">${x.note}</p>`}
            <small class="muted">${firstName(nameOf(s, x.by))} · ${fmtFull(fromMillis(x.at))} (${fmtAgo(x.at)}) · ${x.count} module${x.count === 1 ? '' : 's'}</small></div>
          <a class="btn sm secondary" href=${snapHref(base, x.id)} onClick=${onClose}>Open</a>
          ${acc.lead && html`<button type="button" class="btn icon ghost sm" onClick=${() => del(x)} aria-label=${`Delete ${x.name}`} title="Delete"><${Icon} name="trash" size=${15} /></button>`}
        </div>`)}</div>`}
    </div>
  </${Modal}>`;
}

/** A snapshot, read-only: the document as it was, marked where it has changed since. */
export function SnapshotView({ d, sid }) {
  const { s, gid, base, modules } = d;
  const [got, setGot] = useState(undefined);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    let live = true;
    setGot(undefined);
    api().getSnapshot(gid, sid).then((x) => live && setGot(x)).catch((e) => { console.error(e); if (live) setGot(null); });
    return () => { live = false; };
  }, [gid, sid]);
  if (got === undefined) return html`<div class="card"><${Empty} title="Loading the snapshot…" /></div>`;
  if (!got) return html`<div class="card"><${Empty} title="Snapshot not found">It may have been deleted. <a href=${base}>Back to the document</a></${Empty}></div>`;
  const { snap } = got;
  const changed = Object.entries(got.modules).filter(([id, m]) => !modules[id] || (modules[id].version ?? 0) !== (m.version ?? 0)).length;
  const added = Object.keys(modules).filter((id) => !got.modules[id]).length;
  const sd = { ...d, snap, modules: got.modules, current: modules, comments: {}, pillars: pillarNames(got.modules) };
  return html`
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px"><h1>${snap.title || d.gdd.title}</h1><span class="chip tag"><${Icon} name="camera" size=${12} />Snapshot</span></div>
        <p class="tagline">${snap.name}</p>
        <p class="meta">Taken ${fmtFull(fromMillis(snap.at))} by ${nameOf(s, snap.by)}${snap.note ? ` · ${snap.note}` : ''}</p>
      </div>
      <div class="actions">
        <button class="btn secondary" onClick=${() => setExporting(true)}><${Icon} name="download" size=${16} />Export</button>
        <a class="btn primary" href=${base}><${Icon} name="book" size=${16} />Today’s version</a>
      </div>
    </div>
    <div class="callout snap-note"><${Icon} name="camera" size=${16} /><span>You’re reading the document as it was on ${fmtFull(fromMillis(snap.at))}.
      ${changed || added ? ` Since then, ${[changed && `${changed} module${changed === 1 ? ' has' : 's have'} changed or gone`, added && `${added} ${added === 1 ? 'has' : 'have'} been added`].filter(Boolean).join(', and ')}.` : ' Nothing has changed since.'}</span></div>
    <${Reader} d=${sd} tree=${moduleTree(got.modules)} />
    ${exporting && html`<${ExportDialog} d=${sd} onClose=${() => setExporting(false)} />`}`;
}
