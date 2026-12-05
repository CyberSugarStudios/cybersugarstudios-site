// One module of a design document: reading it, editing it, its guide, its sub-modules, and its comments.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { moduleDef, categoryLabel, isStarted, moduleTree, makeModule, makeBlock, nextOrder, PART_KINDS, MODULE_STATUSES, LIMITS, charterFields } from '../lib/gdd.js';
import { fmtAgo } from '../lib/dates.js';
import { firstName } from '../lib/util.js';
import { userOf, nameOf, canEditProject } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty, Seg, go } from '../ui/components.js';
import { toast, toastError, confirmDialog, promptDialog } from '../ui/overlays.js';
import { imageIdsIn } from '../lib/images.js';
import { BlockView, BlockEditor, blockEmpty, charterValues, milestoneItems, StatusTag, FrozenTag } from './gddBlocks.js';
import { Comments } from './gddComments.js';
import { History, ModuleSettings, deleteModuleFlow } from './gddDialogs.js';

const partName = (b) => ({ text: 'Text', list: 'List', table: 'Table', loop: 'Loop', charter: 'Charter', milestones: 'Milestones', gallery: 'Images', palette: 'Palette' })[b.kind] ?? 'Part';

/** Modules in reading order, sub-modules after their parent. */
const readingOrder = (modules) => moduleTree(modules).flatMap((c) => c.modules.flatMap((m) => [m, ...m.children]));

export function ModulePage({ d, m }) {
  const { s, gid, gdd, modules, acc, base, project, query } = d;
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState(null);         // 'history' | 'settings'
  const def = moduleDef(m.type);
  const parent = m.parentId ? modules[m.parentId] : null;
  const kids = Object.values(modules).filter((x) => x.parentId === m.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const order = readingOrder(modules);
  const at = order.findIndex((x) => x.id === m.id);
  const prev = order[at - 1];
  const next = order[at + 1];
  const href = (x) => `${base}/${encodeURIComponent(x.id)}`;
  const ctx = { gid, project, pillars: d.pillars };
  const shown = (m.blocks ?? []).filter((b) => !blockEmpty(b, ctx));
  const canChange = acc.canChange(m);
  const editors = (m.editors ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const docEditors = (gdd.editors ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const leadUser = acc.pitch ? userOf(s, gdd.author) : project?.lead ? userOf(s, project.lead) : null;

  useEffect(() => { if (!query?.c) window.scrollTo(0, 0); }, [m.id]);

  const toggleFreeze = async () => {
    if (!m.frozen) {
      const ok = await confirmDialog({ title: `Freeze ${m.title}?`, confirm: 'Freeze it',
        body: 'Nobody else can change it until it’s unfrozen. You can still change it, but each change needs a reason, kept in its history. Comments stay open.' });
      if (!ok) return;
    }
    try { await api().updateModules(gid, [{ id: m.id, patch: { frozen: !m.frozen } }]); toast(m.frozen ? `${m.title} is unfrozen.` : `${m.title} is frozen.`); } catch (e) { toastError(e, 'That didn’t change'); }
  };
  // Some modules suggest a kind of sub-module, like a model sheet for each character.
  const special = def.subModule;
  const addSub = async (type = 'custom') => {
    const sheet = type !== 'custom';
    const title = await promptDialog({ title: sheet ? `Add a ${special.label}` : `Add a sub-module to ${m.title}`, label: sheet ? 'Who or what is it for?' : 'Title',
      placeholder: sheet ? special.hint : 'e.g. The attic', confirm: 'Add',
      body: sheet ? `It goes in ${m.title}, with the same editors, and starts with the parts a ${special.label} needs.` : 'Sub-modules hold the detail for one part of this module. They start with the same editors.',
      validate: (x) => (!x ? 'Give it a title.' : x.length > LIMITS.title ? 'That title is too long.' : '') });
    if (!title) return;
    try {
      const [id] = await api().addModules(gid, [makeModule(type, { title, parentId: m.id, category: m.category, editors: m.editors ?? [], order: nextOrder(modules, { parentId: m.id }) })]);
      go(`${base}/${encodeURIComponent(id)}`);
    } catch (e) { toastError(e, 'The sub-module wasn’t added'); }
  };
  // Editors of a module can remove its sub-modules; the lead can remove anything (in Settings).
  const canDeleteSub = !acc.lead && parent && !m.frozen && acc.canChange(parent);

  return html`<div class="page gdd">
    <p class="crumbs"><a href=${base} class="back"><${Icon} name="left" size=${16} />${gdd.title || project?.name || 'Design document'}</a>
      ${parent && html`<span class="faint">/</span><a href=${href(parent)}>${parent.title}</a>`}</p>
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px"><h1>${m.title}</h1><${StatusTag} m=${m} /><${FrozenTag} m=${m} /></div>
        ${m.summary && html`<p class="tagline">${m.summary}</p>`}
        <p class="meta">${categoryLabel(m.category)}${parent ? ` · Part of ${parent.title}` : ''} · ${isStarted(m)
          ? `Version ${m.version}, saved ${fmtAgo(m.updatedAt)}${m.updatedBy ? ` by ${firstName(nameOf(s, m.updatedBy))}` : ''}` : 'Not written yet'}</p>
      </div>
      ${!editing && html`<div class="actions">
        ${canChange && html`<button class="btn primary" onClick=${() => setEditing(true)}><${Icon} name="edit" size=${16} />${isStarted(m) ? 'Edit' : 'Write it'}</button>`}
        <button class="btn secondary" onClick=${() => setDialog('history')} disabled=${!isStarted(m)}><${Icon} name="history" size=${16} />History</button>
        ${acc.lead && html`<button class="btn secondary" onClick=${toggleFreeze}><${Icon} name=${m.frozen ? 'unlock' : 'lock'} size=${16} />${m.frozen ? 'Unfreeze' : 'Freeze'}</button>
          <button class="btn secondary" onClick=${() => setDialog('settings')}><${Icon} name="sliders" size=${16} />Settings</button>`}
        ${canDeleteSub && html`<button class="btn ghost" onClick=${() => deleteModuleFlow(d, m)}><${Icon} name="trash" size=${16} />Delete</button>`}
      </div>`}
    </div>
    ${m.frozen && html`<div class="callout frozen-note"><${Icon} name="lock" size=${16} /><span>${acc.lead
      ? 'Frozen. Others can’t change it. You still can, but each change needs a reason, kept in its history.'
      : `Frozen by ${acc.pitch ? 'the author' : 'the lead'}${leadUser ? ` (${firstName(leadUser.name)})` : ''}. If something needs to change, leave a comment.`}</span></div>`}
    <div class="mod-layout">
      <div class="stack">
        <${Guide} def=${def} open=${editing || !isStarted(m)} narrow />
        <section class="card mod-body">
          ${editing ? html`<${ModuleEditor} d=${d} m=${m} onDone=${() => setEditing(false)} />`
            : !isStarted(m) || !shown.length
              ? html`<${Empty} title="Not written yet">${canChange ? html`<span>Use the guide to get started.</span>
                  <button class="btn primary sm" style="margin-top:10px" onClick=${() => setEditing(true)}><${Icon} name="edit" size=${14} />Write it</button>`
                : `${acc.editsModule(m) ? 'It’s frozen.' : 'Its editors haven’t written it yet.'}`}</${Empty}>`
              : shown.map((b) => html`<${BlockView} key=${b.id} b=${b} ctx=${ctx} />`)}
        </section>
        ${!m.parentId && (kids.length > 0 || (canChange && !m.frozen)) && html`<section class="card"><h2>Sub-modules${kids.length > 0 && html` <span class="count">${kids.length}</span>`}</h2>
          ${kids.length ? html`<div class="mini">${kids.map((k) => html`<a key=${k.id} class="mini-row" href=${href(k)}>
            <span class="t"><b>${k.title}</b><small>${k.summary || (isStarted(k) ? '' : 'Not written yet')}</small></span><${StatusTag} m=${k} /></a>`)}</div>`
            : html`<p class="muted">${special ? `Add a ${special.label} for each one, or split this module into other parts.` : 'Split a big module into parts, like one per level or character.'}</p>`}
          ${canChange && !m.frozen && html`<div class="row" style="margin-top:10px">
            ${special && html`<button class="btn sm secondary" onClick=${() => addSub(special.type)}><${Icon} name="image" size=${14} />Add a ${special.label}</button>`}
            <button class=${special ? 'btn sm ghost' : 'btn sm secondary'} onClick=${() => addSub()}><${Icon} name="plus" size=${14} />Add sub-module</button></div>`}
        </section>`}
        <${Comments} d=${d} m=${m} focus=${!!query?.c} />
      </div>
      <aside class="stack">
        <${Guide} def=${def} open=${editing || !isStarted(m)} />
        <section class="card"><h2>Who edits this</h2>
          <div class="people-list">
            ${leadUser && html`<div class="person lead"><${Avatar} user=${leadUser} size=${28} primary /><div class="grow"><b>${leadUser.name}</b>
              <small class="muted">${acc.pitch ? 'Author' : 'Lead'}: edits everything</small></div></div>`}
            ${editors.map((u) => html`<div class="person" key=${u.uid}><${Avatar} user=${u} size=${28} /><div class="grow"><b>${u.name}</b><small class="muted">${u.title || 'Editor'}</small></div></div>`)}
          </div>
          ${docEditors.length > 0 && html`<p class="hint" style="margin-top:8px">Plus everyone who edits the whole document: ${docEditors.map((u) => firstName(u.name)).join(', ')}.</p>`}
          ${!editors.length && !docEditors.length && html`<p class="hint" style="margin-top:8px">${acc.lead ? 'Only you, so far. Choose editors in Settings.' : 'Nobody else yet.'}</p>`}
        </section>
      </aside>
    </div>
    <nav class="mod-nav" aria-label="Other modules">
      ${prev ? html`<a href=${href(prev)} class="btn ghost"><${Icon} name="left" size=${16} /><span><small>Previous</small>${prev.title}</span></a>` : html`<span />`}
      ${next ? html`<a href=${href(next)} class="btn ghost next"><span><small>Next</small>${next.title}</span><${Icon} name="right" size=${16} /></a>` : html`<span />`}
    </nav>
    ${dialog === 'history' && html`<${History} d=${d} m=${m} onClose=${() => setDialog(null)} />`}
    ${dialog === 'settings' && html`<${ModuleSettings} d=${d} m=${m} onClose=${() => setDialog(null)} />`}
  </div>`;
}

/** The module's guide: what it's for, what to ask, an example, and when it's good enough. */
function Guide({ def, open, narrow = false }) {
  const g = def.guide;
  if (!g) return null;
  // Shown beside the module on wide screens, and above it on phones.
  return html`<details class=${`card guide ${narrow ? 'only-narrow' : 'only-wide'}`} open=${open}>
    <summary><${Icon} name="bulb" size=${16} />How to write this</summary>
    <p>${g.what}</p>
    ${g.ask?.length > 0 && html`<h3 class="label">Questions to answer</h3><ul>${g.ask.map((q) => html`<li key=${q}>${q}</li>`)}</ul>`}
    ${g.example && html`<h3 class="label">Example</h3><blockquote>${g.example}</blockquote>`}
    ${g.done?.length > 0 && html`<h3 class="label">It’s ready when</h3><ul class="ready">${g.done.map((q) => html`<li key=${q}><${Icon} name="check" size=${14} />${q}</li>`)}</ul>`}
  </details>`;
}

// ---------- Editing ----------

function ModuleEditor({ d, m, onDone }) {
  const { s, v, gid, project, acc } = d;
  // Images uploaded during this edit. If the edit is cancelled, or they're taken out before saving, they go.
  const fresh = useRef(new Set());
  const ctx = { gid, moduleId: m.id, project, pillars: d.pillars, onUploaded: (id) => fresh.current.add(id) };
  const dropFresh = (keep = []) => {
    for (const id of fresh.current) if (!keep.includes(id)) api().deleteImage(gid, id).catch(() => {});
    fresh.current.clear();
  };
  // Leaving without saving (like following a link) also drops what was uploaded for this edit.
  useEffect(() => () => dropFresh(), []);
  const canProject = !!project && canEditProject(s, v, project);
  // Project facts start from the project, so the editor shows what the project page shows.
  const [start] = useState(() => {
    const blocks = structuredClone(m.blocks ?? []).map((b) => (!project ? b
      : b.kind === 'charter' ? { ...b, values: charterValues(b, ctx) }
      : b.kind === 'milestones' ? { ...b, items: milestoneItems(b, ctx).map((x) => ({ ...x })) } : b));
    const draft = { title: m.title, summary: m.summary ?? '', status: m.status ?? 'draft', blocks };
    return { draft, json: JSON.stringify(draft), version: m.version };
  });
  const [draft, setDraft] = useState(start.draft);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== start.json;
  const stale = m.version !== start.version;
  const frozen = m.frozen;
  const set = (patch) => setDraft((x) => ({ ...x, ...patch }));
  const setBlock = (i, b) => setDraft((x) => ({ ...x, blocks: x.blocks.map((y, j) => (j === i ? b : y)) }));
  const moveBlock = (i, dir) => setDraft((x) => {
    const j = i + dir;
    if (j < 0 || j >= x.blocks.length) return x;
    const blocks = [...x.blocks];
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    return { ...x, blocks };
  });
  const removeBlock = async (i) => {
    const b = draft.blocks[i];
    if (!blockEmpty(b, ctx) && !(await confirmDialog({ title: 'Remove this part?', confirm: 'Remove', danger: true, body: 'What’s in it goes too. Older versions keep it, in History.' }))) return;
    setDraft((x) => ({ ...x, blocks: x.blocks.filter((_, j) => j !== i) }));
  };
  const addBlock = (kind) => setDraft((x) => ({ ...x, blocks: [...x.blocks, makeBlock(kind)] }));
  const lockedBlock = (b) => !!project && !canProject && (b.kind === 'charter' || b.kind === 'milestones');

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const cancel = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard your changes?', confirm: 'Discard', danger: true, body: 'What you changed since you started editing won’t be saved.' }))) return;
    dropFresh();
    onDone();
  };

  const save = async (e) => {
    e.preventDefault();
    const title = draft.title.trim();
    if (!title) { toast('Give the module a title.', 'error'); return; }
    if (!dirty) { dropFresh(); onDone(); return; }
    if (frozen && !note.trim()) { toast('It’s frozen, so say why it’s changing.', 'error'); return; }
    const ms = draft.blocks.find((b) => b.kind === 'milestones');
    if (ms && ms.items.some((x) => (x.name.trim() && !x.date) || (!x.name.trim() && x.date))) { toast('Each milestone needs a name and a date.', 'error'); return; }
    const blocks = draft.blocks.map((b) => (b.kind === 'milestones'
      ? { ...b, items: b.items.filter((x) => x.name.trim() && x.date).map((x) => ({ id: x.id, name: x.name.trim(), date: x.date })) } : b));
    // Charter and milestones on a project's document are the project's own: saving changes the project too.
    let projectPatch = null;
    if (canProject) {
      const patch = {};
      const ch = blocks.find((b) => b.kind === 'charter');
      if (ch) for (const [k] of charterFields) { const val = String(ch.values?.[k] ?? '').trim(); if (val !== (project[k] ?? '')) patch[k] = val; }
      const mb = blocks.find((b) => b.kind === 'milestones');
      if (mb && JSON.stringify(mb.items) !== JSON.stringify((project.milestones ?? []).map((x) => ({ id: x.id, name: x.name, date: x.date })))) patch.milestones = mb.items;
      if (Object.keys(patch).length) projectPatch = patch;
    }
    setBusy(true);
    try {
      await api().saveModule(gid, m.id, { title, summary: draft.summary.trim(), status: draft.status, blocks },
        { base: start.version, note: note.slice(0, LIMITS.note), projectId: project?.id ?? null, projectPatch });
      dropFresh(imageIdsIn(blocks));
      toast(`${title} saved.`);
      onDone();
    } catch (err) {
      setBusy(false);
      if (err?.code === 'stale') toast('Someone saved this module while you were editing, so yours wasn’t saved. Your changes are still here: copy what you need, then cancel to see theirs.', 'error');
      else toastError(err, 'The module wasn’t saved');
    }
  };

  return html`<form class="mod-editor stack" onSubmit=${save}>
    ${stale && html`<div class="callout"><${Icon} name="alert" size=${16} /><span>${firstName(nameOf(s, m.updatedBy))} saved a newer version while you were editing. Saving now won’t work: copy anything you need, then cancel to see their version.</span></div>`}
    <label class="field"><span>Title</span><input class="input" value=${draft.title} maxlength=${LIMITS.title} onInput=${(e) => set({ title: e.target.value })} /></label>
    <label class="field"><span>One-line summary</span><input class="input" value=${draft.summary} maxlength=${LIMITS.summary}
      placeholder=${moduleDef(m.type).summary} onInput=${(e) => set({ summary: e.target.value })} />
      <small>Shown under the title, and in the overview.</small></label>
    ${draft.blocks.map((b, i) => html`<div class="part" key=${b.id}>
      <div class="part-head">
        ${b.kind === 'charter' || b.kind === 'milestones' ? html`<span class="label">${partName(b)}</span>`
          : html`<input class="input part-label" value=${b.label} maxlength="80" placeholder=${`${partName(b)} (add a heading if you like)`} aria-label=${`Heading for part ${i + 1}`}
            onInput=${(e) => setBlock(i, { ...b, label: e.target.value })} />`}
        <span class="row-tools">
          <button type="button" class="btn icon ghost sm" onClick=${() => moveBlock(i, -1)} disabled=${i === 0} aria-label="Move this part up" title="Move up"><${Icon} name="up" size=${15} /></button>
          <button type="button" class="btn icon ghost sm" onClick=${() => moveBlock(i, 1)} disabled=${i === draft.blocks.length - 1} aria-label="Move this part down" title="Move down"><${Icon} name="down" size=${15} /></button>
          ${!lockedBlock(b) && html`<button type="button" class="btn icon ghost sm" onClick=${() => removeBlock(i)} aria-label="Remove this part" title="Remove part"><${Icon} name="trash" size=${15} /></button>`}
        </span>
      </div>
      <${BlockEditor} b=${b} ctx=${ctx} locked=${lockedBlock(b)} onChange=${(nb) => setBlock(i, nb)} />
    </div>`)}
    <div class="add-part"><span class="label">Add a part</span>
      <div class="row">${PART_KINDS.map((k) => html`<button type="button" key=${k.kind} class="btn sm secondary" title=${k.hint} disabled=${draft.blocks.length >= 20}
        onClick=${() => addBlock(k.kind)}><${Icon} name=${k.icon} size=${14} />${k.label}</button>`)}</div></div>
    <div class="field"><span id="mod-status">Status</span>
      <${Seg} label="Status" value=${draft.status} onChange=${(x) => set({ status: x })} options=${MODULE_STATUSES.map((x) => ({ id: x.id, label: x.label }))} />
      <small>“Needs review” asks the lead${acc.pitch ? ' (the author)' : ''} and the team to look it over.</small></div>
    <label class="field"><span>${frozen ? 'Why is it changing? (it’s frozen)' : 'What changed? (optional)'}</span>
      <input class="input" value=${note} maxlength=${LIMITS.note} required=${frozen} placeholder=${frozen ? 'e.g. Playtests showed the puzzle was too hard' : 'e.g. Added the attic puzzles'}
        onInput=${(e) => setNote(e.target.value)} /><small>Kept with this version in History.</small></label>
    <div class="row" style="justify-content:flex-end">
      <button type="button" class="btn ghost" onClick=${cancel} disabled=${busy}>Cancel</button>
      <button class="btn primary" disabled=${busy || stale}>${busy ? 'Saving…' : dirty ? 'Save' : 'Done'}</button>
    </div>
  </form>`;
}

