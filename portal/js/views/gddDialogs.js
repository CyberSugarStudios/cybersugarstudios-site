// Design document dialogs: picking a template, settings for the document and its modules, adding
// modules, a module's history, starting a pitch, and making a pitch into a project.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import {
  GDD_TEMPLATES, GDD_CATEGORIES, MODULES, CUSTOM, moduleDef, categoryLabel, makeModule, nextOrder, templateModules, withProjectFacts,
  moduleText, LIMITS, charterFields,
} from '../lib/gdd.js';
import { diffText, hasChanges } from '../lib/diff.js';
import { makePreview, THUMB } from '../lib/images.js';
import { PROJECT_STATUSES } from '../lib/constants.js';
import { fmtAgo } from '../lib/dates.js';
import { cx, firstName } from '../lib/util.js';
import { userOf, nameOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty, Switch, go } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog, promptDialog } from '../ui/overlays.js';
import { ImageChooser, AddImageButtons, loadImage } from './gddImages.js';

const byName = (a, b) => (a.name ?? '').localeCompare(b.name ?? '');
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);

/** The starting templates, as cards to pick from. */
export function TemplatePicker({ value, onChange }) {
  return html`<div class="field"><span id="tpl-label">Template</span>
    <div class="tpl-grid" role="radiogroup" aria-labelledby="tpl-label">
      ${GDD_TEMPLATES.map((t) => html`<button type="button" key=${t.id} role="radio" aria-checked=${value === t.id}
        class=${cx('tpl', value === t.id && 'on')} onClick=${() => onChange(t.id)}>
        <b>${value === t.id && html`<${Icon} name="check" size=${14} />`}${t.label}</b><span>${t.blurb}</span>
        <small class="muted">${t.modules.length} modules: ${t.modules.slice(0, 5).map((x) => moduleDef(x).title).join(', ')}${t.modules.length > 5 ? ', and more' : ''}</small>
      </button>`)}
    </div></div>`;
}

/** People to choose from as editors: the project's team (or, for a pitch, everyone), minus whoever runs it. */
function editorCandidates(d) {
  const { s, project, gdd } = d;
  const owner = project ? project.lead : gdd.author;
  const pool = project ? (project.members ?? []).map((u) => userOf(s, u)).filter(Boolean) : Object.values(s.users);
  return pool.filter((u) => u.status === 'active' && u.uid !== owner).sort(byName);
}

function PeoplePicks({ people, value, onChange, label }) {
  const toggle = (uid) => onChange(value.includes(uid) ? value.filter((x) => x !== uid) : [...value, uid]);
  if (!people.length) return html`<p class="muted">Nobody else to choose yet.</p>`;
  return html`<div class="people-picks" role="group" aria-label=${label}>
    ${people.map((u) => html`<button type="button" key=${u.uid} class=${cx('chip tag pick person-pick', value.includes(u.uid) && 'on')}
      aria-pressed=${value.includes(u.uid)} onClick=${() => toggle(u.uid)}><${Avatar} user=${u} size=${20} title="" />${u.name}</button>`)}
  </div>`;
}

// ---------- The whole document ----------

export function DocSettings({ d, onClose }) {
  const { s, gid, gdd, project, acc } = d;
  const [title, setTitle] = useState(gdd.title ?? '');
  const [tagline, setTagline] = useState(gdd.tagline ?? '');
  const [editors, setEditors] = useState(gdd.editors ?? []);
  const [cover, setCover] = useState(gdd.cover ?? null);
  const [busy, setBusy] = useState(false);
  // Cover images uploaded here are deleted again unless they're saved as the cover.
  const fresh = useRef({ ids: [], kept: null });
  useEffect(() => () => {
    for (const id of fresh.current.ids) if (id !== fresh.current.kept) api().deleteImage(gid, id).catch(() => {});
  }, []);
  const canDelete = acc.pitch ? acc.lead : acc.admin;
  const save = async (e) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give it a title.', 'error'); return; }
    setBusy(true);
    const patch = { title: title.trim(), tagline: tagline.trim(), editors };
    if ((cover?.imageId ?? null) !== (gdd.cover?.imageId ?? null)) patch.cover = cover;
    try {
      await api().updateGdd(gid, patch);
      fresh.current.kept = cover?.imageId ?? null;
      toast('Saved.');
      onClose();
    } catch (err) { toastError(err); setBusy(false); }
  };
  const del = async () => {
    const what = acc.pitch ? 'pitch' : 'design document';
    const ok = await confirmDialog({ title: `Delete this ${what}?`, danger: true, confirm: `Delete ${what}`,
      body: `Every module, version, and comment in it is deleted for everyone. This can’t be undone.${acc.pitch ? '' : ' The project itself stays.'}` });
    if (!ok) return;
    setBusy(true);
    try {
      await api().deleteGdd(gid);
      if (project) await api().updateProject(project.id, { hasGdd: false });
      toast(acc.pitch ? 'Pitch deleted.' : 'Design document deleted.');
      go(project ? `#/projects/${encodeURIComponent(project.id)}` : '#/pitches');
    } catch (err) { toastError(err, 'It wasn’t deleted'); setBusy(false); }
  };
  return html`<${Modal} title=${acc.pitch ? 'Pitch settings' : 'Design document settings'} size="mid" onClose=${onClose}>
    <form onSubmit=${save}>
      <div class="modal-body stack">
        <label class="field"><span>Title</span><input class="input" value=${title} maxlength=${LIMITS.title} onInput=${(e) => setTitle(e.target.value)} /></label>
        <label class="field"><span>Tagline</span><input class="input" value=${tagline} maxlength=${LIMITS.tagline} placeholder="The game in a few words"
          onInput=${(e) => setTagline(e.target.value)} /></label>
        <${CoverPick} d=${d} value=${cover} onChange=${setCover} onUploaded=${(id) => fresh.current.ids.push(id)} />
        <div class="field"><span>Edits every module</span>
          <${PeoplePicks} people=${editorCandidates(d)} value=${editors} onChange=${setEditors} label="Edits every module" />
          <small>${acc.pitch ? 'You (the author) edit everything.' : `The lead${project?.lead ? `, ${firstName(nameOf(s, project.lead))},` : ''} edits everything.`} To let someone edit only some modules, use each module’s Settings instead.</small></div>
        ${canDelete && html`<div class="danger-zone"><button type="button" class="btn danger sm" onClick=${del} disabled=${busy}><${Icon} name="trash" size=${14} />
          Delete this ${acc.pitch ? 'pitch' : 'design document'}</button></div>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  </${Modal}>`;
}

/**
 * The cover image: one of the document's images, or a new one. Stored with a small copy, so pitch cards
 * can show it without loading the image.
 */
function CoverPick({ d, value, onChange, onUploaded }) {
  const { gid, project } = d;
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const use = async (img) => {
    setChoosing(false);
    setBusy(true);
    try {
      const full = img.preview ? img : await loadImage(gid, img.id);
      const { preview } = await makePreview(full.preview, THUMB);
      onChange({ imageId: img.id, thumb: preview });
    } catch (err) { toastError(err, 'That image can’t be the cover'); }
    setBusy(false);
  };
  return html`<div class="field"><span>Cover image</span>
    <div class="cover-pick">
      <div class="cover-thumb">${value ? html`<img src=${value.thumb} alt="The cover image" />` : html`<${Icon} name="image" size=${22} />`}</div>
      <div class="stack" style="gap:6px">
        ${busy ? html`<span class="hint uploading"><span class="spinner" />Getting it ready…</span>` : html`<span class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn sm secondary" onClick=${() => setChoosing(true)}><${Icon} name="image" size=${14} />Choose from the document</button>
          <${AddImageButtons} ctx=${{ gid, project, moduleId: null }} multiple=${false} label="Add one" onAdded=${([x]) => { onUploaded(x.id); use({ id: x.id }); }} />
          ${value && html`<button type="button" class="btn sm ghost" onClick=${() => onChange(null)}><${Icon} name="x" size=${14} />Remove</button>`}</span>`}
        <small class="hint">Shown across the top of the document, on its printed cover${project ? '' : ', and on the pitch’s card'}.</small>
      </div>
    </div>
    ${choosing && html`<${ImageChooser} gid=${gid} title="Choose the cover image" onPick=${use} onClose=${() => setChoosing(false)} />`}
  </div>`;
}

export function AddModules({ d, onClose }) {
  const { gid, modules, project } = d;
  const present = new Set(Object.values(modules).map((m) => m.type));
  // Modules a document can have more than one of (like model sheets) are added from their module instead.
  const library = MODULES.filter((x) => !present.has(x.type) && !x.multiple);
  const [picked, setPicked] = useState([]);
  const [custom, setCustom] = useState({ title: '', category: 'other' });
  const [busy, setBusy] = useState(false);
  const toggle = (type) => setPicked((xs) => (xs.includes(type) ? xs.filter((x) => x !== type) : [...xs, type]));
  const count = picked.length + (custom.title.trim() ? 1 : 0);
  const add = async (e) => {
    e.preventDefault();
    if (!count) return;
    const orders = {};
    const at = (category) => { orders[category] = orders[category] ?? nextOrder(modules, { category }) - 10; orders[category] += 10; return orders[category]; };
    const fresh = picked.map((type) => makeModule(type, { order: at(moduleDef(type).category) }));
    if (custom.title.trim()) fresh.push(makeModule('custom', { title: custom.title.trim(), category: custom.category, order: at(custom.category) }));
    setBusy(true);
    try {
      await api().addModules(gid, fresh.map((m) => (project ? withProjectFacts(m, project) : m)));
      toast(`${count} module${count === 1 ? '' : 's'} added.`);
      onClose();
    } catch (err) { toastError(err, 'The modules weren’t added'); setBusy(false); }
  };
  return html`<${Modal} title="Add modules" size="mid" onClose=${onClose}>
    <form onSubmit=${add}>
      <div class="modal-body stack">
        ${GDD_CATEGORIES.map((c) => {
          const here = library.filter((x) => x.category === c.id);
          return here.length > 0 && html`<div key=${c.id}><h3 class="label" style="margin-bottom:6px">${c.label}</h3>
            <div class="lib-grid">${here.map((x) => html`<button type="button" key=${x.type} class=${cx('lib', picked.includes(x.type) && 'on')}
              aria-pressed=${picked.includes(x.type)} onClick=${() => toggle(x.type)}>
              <b>${picked.includes(x.type) && html`<${Icon} name="check" size=${13} />`}${x.title}</b><small>${x.summary}</small></button>`)}</div></div>`;
        })}
        ${!library.length && html`<p class="muted">Every module in the library is already in this document.</p>`}
        <div><h3 class="label" style="margin-bottom:6px">Your own</h3>
          <div class="row">
            <input class="input grow" value=${custom.title} maxlength=${LIMITS.title} placeholder="Custom module title, e.g. Crafting" aria-label="Custom module title"
              onInput=${(e) => setCustom({ ...custom, title: e.target.value })} />
            <select class="input" style="width:auto" value=${custom.category} aria-label="Custom module category" onChange=${(e) => setCustom({ ...custom, category: e.target.value })}>
              ${GDD_CATEGORIES.map((c) => html`<option key=${c.id} value=${c.id}>${c.label}</option>`)}</select>
          </div>
          <small class="hint">${CUSTOM.guide.what}</small></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy || !count}>${busy ? 'Adding…' : count ? `Add ${count} module${count === 1 ? '' : 's'}` : 'Add modules'}</button></div>
    </form>
  </${Modal}>`;
}

// ---------- One module ----------

/** Deletes a module and its sub-modules, after asking. */
export async function deleteModuleFlow(d, m) {
  const kids = Object.values(d.modules).filter((x) => x.parentId === m.id);
  const ok = await confirmDialog({ title: `Delete ${m.title}?`, danger: true, confirm: 'Delete module',
    body: `It’s deleted for everyone, with its versions and comments${kids.length ? `, and its ${kids.length} sub-module${kids.length === 1 ? '' : 's'}` : ''}. This can’t be undone.` });
  if (!ok) return false;
  try {
    await api().deleteModules(d.gid, [m.id, ...kids.map((k) => k.id)]);
    toast(`${m.title} deleted.`);
    go(m.parentId && d.modules[m.parentId] ? `${d.base}/${encodeURIComponent(m.parentId)}` : d.base);
    return true;
  } catch (err) { toastError(err, 'The module wasn’t deleted'); return false; }
}

export function ModuleSettings({ d, m, onClose }) {
  const { gid, modules } = d;
  const kids = Object.values(modules).filter((x) => x.parentId === m.id);
  const [category, setCategory] = useState(m.category);
  const [editors, setEditors] = useState(m.editors ?? []);
  const [applyKids, setApplyKids] = useState(true);
  const [busy, setBusy] = useState(false);
  const siblings = Object.values(modules).filter((x) => (m.parentId ? x.parentId === m.parentId : !x.parentId && x.category === m.category)).sort(byOrder);
  const at = siblings.findIndex((x) => x.id === m.id);
  const sameEditors = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

  const move = async (dir) => {
    const list = [...siblings];
    const j = at + dir;
    if (j < 0 || j >= list.length) return;
    [list[at], list[j]] = [list[j], list[at]];
    const changes = list.map((x, i) => ({ id: x.id, patch: { order: (i + 1) * 10 } })).filter((c) => modules[c.id].order !== c.patch.order);
    try { await api().updateModules(gid, changes); } catch (err) { toastError(err, 'It didn’t move'); }
  };
  const save = async (e) => {
    e.preventDefault();
    const patch = {};
    if (!sameEditors(editors, m.editors ?? [])) patch.editors = editors;
    if (!m.parentId && category !== m.category) Object.assign(patch, { category, order: nextOrder(modules, { category }) });
    const changes = Object.keys(patch).length ? [{ id: m.id, patch }] : [];
    for (const k of kids) {
      const kp = {};
      if (patch.editors && applyKids) kp.editors = editors;
      if (patch.category) kp.category = category;
      if (Object.keys(kp).length) changes.push({ id: k.id, patch: kp });
    }
    if (!changes.length) { onClose(); return; }
    setBusy(true);
    try { await api().updateModules(gid, changes); toast('Saved.'); onClose(); } catch (err) { toastError(err); setBusy(false); }
  };
  return html`<${Modal} title=${`${m.title} settings`} size="mid" onClose=${onClose}>
    <form onSubmit=${save}>
      <div class="modal-body stack">
        <div class="field"><span>Who edits it</span>
          <${PeoplePicks} people=${editorCandidates(d)} value=${editors} onChange=${setEditors} label="Who edits this module" />
          <small>They can change what it says, and add sub-modules to it.${(d.gdd.editors ?? []).length ? ' People who edit every module can too.' : ''}</small></div>
        ${kids.length > 0 && !sameEditors(editors, m.editors ?? []) && html`<${Switch} checked=${applyKids} onChange=${setApplyKids}
          title=${`Same editors for its ${kids.length} sub-module${kids.length === 1 ? '' : 's'}`}>Sub-modules start with their module’s editors. Turn this off to leave theirs as they are.</${Switch}>`}
        ${!m.parentId && html`<label class="field"><span>Section</span>
          <select class="input" value=${category} onChange=${(e) => setCategory(e.target.value)}>
            ${GDD_CATEGORIES.map((c) => html`<option key=${c.id} value=${c.id}>${c.label}</option>`)}</select></label>`}
        ${siblings.length > 1 && html`<div class="field"><span>Order</span><div class="row">
          <button type="button" class="btn sm secondary" onClick=${() => move(-1)} disabled=${at <= 0}><${Icon} name="up" size=${14} />Move up</button>
          <button type="button" class="btn sm secondary" onClick=${() => move(1)} disabled=${at >= siblings.length - 1}><${Icon} name="down" size=${14} />Move down</button>
          <small class="hint">${at + 1} of ${siblings.length} in ${m.parentId ? 'its module' : categoryLabel(m.category)}</small></div></div>`}
        <div class="danger-zone"><button type="button" class="btn danger sm" disabled=${busy}
          onClick=${async () => { if (await deleteModuleFlow(d, m)) onClose(); }}><${Icon} name="trash" size=${14} />Delete module</button></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy}>${busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  </${Modal}>`;
}

/** A module's versions: what changed in each, and restoring an older one. */
export function History({ d, m, onClose }) {
  const { s, gid, acc } = d;
  const [revs, setRevs] = useState(null);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api().listRevisions(gid, m.id)
      .then((r) => { if (live) { setRevs(r); setSel((x) => x ?? r[0]?.version ?? null); } })
      .catch((err) => { toastError(err, 'The history didn’t load'); onClose(); });
    return () => { live = false; };
  }, [m.version]);
  const cur = revs?.find((r) => r.version === sel);
  const before = revs?.find((r) => r.version === sel - 1);
  const segs = cur && before ? diffText(moduleText(before), moduleText(cur)) : null;
  const canRestore = cur && cur.version !== m.version && acc.canChange(m);

  const restore = async () => {
    let note = `Restored version ${cur.version}`;
    if (m.frozen) {
      const why = await promptDialog({ title: `Restore version ${cur.version}?`, label: 'Why?', confirm: 'Restore', body: 'It’s frozen, so changes need a reason.',
        validate: (x) => (x ? '' : 'Say why it’s changing.') });
      if (!why) return;
      note = `${note}: ${why}`.slice(0, LIMITS.note);
    } else if (!(await confirmDialog({ title: `Restore version ${cur.version}?`, confirm: 'Restore',
      body: 'It becomes the newest version. Nothing is lost: the current version stays in the history.' }))) return;
    setBusy(true);
    try {
      await api().saveModule(gid, m.id, { title: cur.title, summary: cur.summary ?? '', status: m.status, blocks: cur.blocks }, { base: m.version, note });
      toast(`Version ${cur.version} restored.`);
      onClose();
    } catch (err) {
      setBusy(false);
      toastError(err?.code === 'stale' ? new Error('Someone saved a newer version a moment ago. Open the history again to see it.') : err, 'It wasn’t restored');
    }
  };

  return html`<${Modal} title=${`History of ${m.title}`} onClose=${onClose}>
    <div class="modal-body">
      ${!revs ? html`<${Empty} title="Loading…" />` : !revs.length ? html`<${Empty} title="No versions yet">Versions are kept each time someone saves.</${Empty}>`
        : html`<div class="history">
          <ol class="versions" aria-label="Versions">${revs.map((r) => html`<li key=${r.id}><button type="button" class=${cx(sel === r.version && 'on')} aria-pressed=${sel === r.version} onClick=${() => setSel(r.version)}>
            <span class="row" style="gap:6px"><b>Version ${r.version}</b>${r.version === m.version && html`<span class="chip team">Current</span>`}</span>
            <small class="muted">${firstName(nameOf(s, r.by))} · ${fmtAgo(r.at)}</small>
            ${r.note && html`<small class="note">${r.note}</small>`}</button></li>`)}</ol>
          <div class="diff-pane">
            ${cur && html`<div class="row" style="justify-content:space-between;margin-bottom:8px">
              <span class="label">${before ? `What changed in version ${cur.version}` : 'The first version'}</span>
              ${canRestore && html`<button class="btn sm secondary" onClick=${restore} disabled=${busy}><${Icon} name="history" size=${14} />${busy ? 'Restoring…' : `Restore version ${cur.version}`}</button>`}</div>
              ${segs && !hasChanges(segs) && html`<p class="hint">Only its status changed${cur.status ? `, to ${cur.status === 'done' ? 'Done' : cur.status === 'review' ? 'Needs review' : 'Draft'}` : ''}.</p>`}
              <div class="diff">${segs ? segs.map((g, i) => (g.type === 'same' ? g.text : g.type === 'add' ? html`<ins key=${i}>${g.text}</ins>` : html`<del key=${i}>${g.text}</del>`)) : moduleText(cur)}</div>
              ${segs && hasChanges(segs) && html`<p class="hint" style="margin-top:8px"><ins>Added</ins> and <del>removed</del> since version ${cur.version - 1}.</p>`}`}
          </div>
        </div>`}
    </div>
  </${Modal}>`;
}

// ---------- Pitches ----------

export function NewPitch({ onClose }) {
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [template, setTemplate] = useState('blank');
  const [busy, setBusy] = useState(false);
  const start = async (e) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give your pitch a title.', 'error'); return; }
    setBusy(true);
    try {
      const id = await api().createGdd({ data: { title: title.trim(), tagline: tagline.trim(), template, projectId: null }, modules: templateModules(template) });
      toast('Pitch started. Begin with the Core Concept.');
      go(`#/pitches/${encodeURIComponent(id)}`);
    } catch (err) { toastError(err, 'The pitch wasn’t started'); setBusy(false); }
  };
  return html`<${Modal} title="New pitch" size="mid" onClose=${onClose}>
    <form onSubmit=${start}>
      <div class="modal-body stack">
        <label class="field"><span>Working title</span><input class="input" value=${title} maxlength=${LIMITS.title} placeholder="e.g. Lantern Post" autofocus
          onInput=${(e) => setTitle(e.target.value)} /></label>
        <label class="field"><span>Tagline</span><input class="input" value=${tagline} maxlength=${LIMITS.tagline} placeholder="e.g. A cozy delivery game about a mail carrier for ghosts"
          onInput=${(e) => setTagline(e.target.value)} /></label>
        <${TemplatePicker} value=${template} onChange=${setTemplate} />
        <p class="hint">The whole studio can read and comment on pitches. You can add editors, and an admin can make it into a project.</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy}>${busy ? 'Starting…' : 'Start the pitch'}</button></div>
    </form>
  </${Modal}>`;
}

/** Admins: a new project, with this pitch as its design document. */
export function MakeProject({ d, onClose }) {
  const { s, gid, gdd, modules } = d;
  const mods = Object.values(modules);
  const charter = mods.find((m) => m.type === 'essentials')?.blocks.find((b) => b.kind === 'charter')?.values ?? {};
  const milestones = (mods.find((m) => m.type === 'timeline')?.blocks.find((b) => b.kind === 'milestones')?.items ?? [])
    .filter((x) => x.name.trim() && x.date).map((x) => ({ id: x.id, name: x.name.trim(), date: x.date }));
  const people = Object.values(s.users).filter((u) => u.status === 'active').sort(byName);
  const [f, setF] = useState(() => ({
    name: gdd.title ?? '', description: gdd.tagline ?? '', status: 'planning', startDate: '', endDate: '',
    lead: s.users[gdd.author]?.status === 'active' ? gdd.author : '',
    members: [...new Set([gdd.author, ...(gdd.editors ?? [])])].filter((u) => s.users[u]?.status === 'active'),
  }));
  const [busy, setBusy] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const setMembers = (members) => set({ members, lead: members.includes(f.lead) ? f.lead : '' });
  const roleless = f.members.map((u) => s.users[u]).filter((u) => u && !(u.teams ?? []).length);
  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) { toast('Give the project a name.', 'error'); return; }
    if (f.startDate && f.endDate && f.endDate < f.startDate) { toast('The end date is before the start date.', 'error'); return; }
    const orders = Object.values(s.projects).map((x) => x.order).filter(Number.isFinite);
    const project = {
      name: f.name.trim(), description: f.description.trim(), status: f.status, startDate: f.startDate || null, endDate: f.endDate || null,
      ...Object.fromEntries(charterFields.map(([k]) => [k, String(charter[k] ?? '').trim()])),
      tags: [], links: [], files: [], milestones, members: f.members, roles: {}, lead: f.lead && f.members.includes(f.lead) ? f.lead : null,
      order: orders.length ? Math.max(...orders) + 1 : 0, driveFolderUrl: '', teamFolders: {},
    };
    setBusy(true);
    try {
      await api().pitchToProject(gid, project);
      toast(`${project.name} is a project now, with this pitch as its design document.`);
      go(`#/projects/${encodeURIComponent(gid)}/design`);
    } catch (err) { toastError(err, 'The project wasn’t made'); setBusy(false); }
  };
  return html`<${Modal} title="Make it a project" size="mid" onClose=${onClose}>
    <form onSubmit=${submit}>
      <div class="modal-body stack">
        <p class="muted">This makes a new project, and this pitch becomes its design document. Only the project’s team will read it from then on.</p>
        <label class="field"><span>Project name</span><input class="input" value=${f.name} maxlength="120" onInput=${(e) => set({ name: e.target.value })} /></label>
        <label class="field"><span>Description</span><textarea class="input" rows="2" value=${f.description} onInput=${(e) => set({ description: e.target.value })} /></label>
        <div class="grid two">
          <label class="field"><span>Status</span><select class="input" value=${f.status} onChange=${(e) => set({ status: e.target.value })}>
            ${PROJECT_STATUSES.filter((x) => x.id === 'planning' || x.id === 'active').map((x) => html`<option key=${x.id} value=${x.id}>${x.label}</option>`)}</select></label>
          <label class="field"><span>Lead</span><select class="input" value=${f.lead} onChange=${(e) => set({ lead: e.target.value })}>
            <option value="">No lead yet</option>
            ${f.members.map((u) => s.users[u]).filter(Boolean).sort(byName).map((u) => html`<option key=${u.uid} value=${u.uid}>${u.name}${u.uid === gdd.author ? ' (wrote the pitch)' : ''}</option>`)}</select></label>
          <label class="field"><span>Start</span><input class="input" type="date" value=${f.startDate} onInput=${(e) => set({ startDate: e.target.value })} /></label>
          <label class="field"><span>End</span><input class="input" type="date" value=${f.endDate} onInput=${(e) => set({ endDate: e.target.value })} /></label>
        </div>
        <div class="field"><span>Team</span><${PeoplePicks} people=${people} value=${f.members} onChange=${setMembers} label="Project team" />
          <small>${roleless.length ? `${roleless.map((u) => u.name).join(', ')} ${roleless.length === 1 ? 'doesn’t' : 'don’t'} have a role yet. ` : ''}People work in their usual roles. Change roles, tags, links, and Drive folders on the project page afterwards.</small></div>
        ${(Object.values(charter).some(Boolean) || milestones.length > 0) && html`<p class="hint">The platform, genre, audience, budget, and milestones in the pitch become the project’s.</p>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy}>${busy ? 'Making it…' : 'Make the project'}</button></div>
    </form>
  </${Modal}>`;
}


