// Admin: approve new people, set their usual roles (teams) and admin access, turn access off, set which
// teams' tasks require a Drive file before they can close, and manage project tags. (Projects, and each
// person's roles on one project, are managed on the Projects page; "view as" is in the header.) When
// someone who wrote pitches leaves, admins can download those pitches to hand them over.
import { html, useState } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { TEAMS, TEAM_IDS } from '../lib/constants.js';
import { fmtAgo } from '../lib/dates.js';
import { cx, firstName } from '../lib/util.js';
import { projectTags } from './projects.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty, Switch } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog } from '../ui/overlays.js';
import { readPitches, downloadPitch } from './gddExport.js';

export function AdminView({ s, v, route }) {
  const tab = ['rules', 'tags'].includes(route.parts[1]) ? route.parts[1] : 'people';
  const pending = Object.values(s.users).filter((u) => u.status === 'pending').sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  return html`<div class="page">
    <div class="page-head"><div><h1>Admin</h1><p>People, access, task rules, and project tags. Projects are edited on the <a href="#/projects">Projects</a> page.</p></div></div>
    <nav class="tabs" aria-label="Admin sections">
      <a href="#/admin" class=${tab === 'people' ? 'on' : ''}><${Icon} name="users" size=${16} />People${pending.length > 0 && html` <span class="pill-count">${pending.length} waiting</span>`}</a>
      <a href="#/admin/rules" class=${tab === 'rules' ? 'on' : ''}><${Icon} name="sliders" size=${16} />Task rules</a>
      <a href="#/admin/tags" class=${tab === 'tags' ? 'on' : ''}><${Icon} name="tag" size=${16} />Project tags</a>
    </nav>
    ${tab === 'people' ? html`<${People} s=${s} v=${v} pending=${pending} />` : tab === 'rules' ? html`<${Rules} s=${s} />` : html`<${Tags} s=${s} />`}
  </div>`;
}

function TeamPicks({ value, onChange, disabled }) {
  return html`<div class="team-picks">${TEAMS.map((t) => {
    const on = value.includes(t.id);
    return html`<label key=${t.id} class=${on ? 'on' : ''}><input type="checkbox" checked=${on} disabled=${disabled}
      onChange=${() => onChange(on ? value.filter((x) => x !== t.id) : TEAM_IDS.filter((x) => x === t.id || value.includes(x)))} />${t.id}</label>`;
  })}</div>`;
}

// A person's title, like "Character Artist" or "Foley Artist". Shown next to their name around the portal.
const TITLE_MAX = 60;
const cleanTitle = (t) => t.trim().replace(/\s+/g, ' ').slice(0, TITLE_MAX);

function TitleField({ u, onSave }) {
  return html`<input class="input title-input" key=${u.title ?? ''} defaultValue=${u.title ?? ''} maxlength=${TITLE_MAX}
    placeholder="Add a title" aria-label=${`Title for ${u.name}`}
    onBlur=${(e) => { const t = cleanTitle(e.target.value); if (t !== (u.title ?? '')) onSave(t); }}
    onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} />`;
}

function Approve({ u }) {
  const [teams, setTeams] = useState([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const approve = async () => {
    if (!teams.length) { toast(`Pick at least one team for ${u.name}.`, 'error'); return; }
    setBusy(true);
    try { await api().adminUpdateUser(u.uid, { status: 'active', teams, title: cleanTitle(title) }); toast(`${u.name} can now use the portal.`); } catch (e) { toastError(e); setBusy(false); }
  };
  const decline = async () => {
    const ok = await confirmDialog({ title: `Decline ${u.name}?`, body: 'They won’t be able to use the portal. You can turn their access on later from the people list.', confirm: 'Decline', danger: true });
    if (!ok) return;
    try { await api().adminUpdateUser(u.uid, { status: 'disabled' }); toast(`${u.name} declined.`); } catch (e) { toastError(e); }
  };
  return html`<div class="card" style="display:grid;gap:12px">
    <div class="person"><${Avatar} user=${u} size=${40} /><div><b>${u.name}</b><small>${u.email} · asked ${fmtAgo(u.createdAt)}</small></div></div>
    <div class="field"><span>Teams</span><${TeamPicks} value=${teams} onChange=${setTeams} /></div>
    <label class="field" style="max-width:360px"><span>Title (optional)</span>
      <input class="input" maxlength=${TITLE_MAX} placeholder="e.g. Character Artist" value=${title} onInput=${(e) => setTitle(e.target.value)} /></label>
    <div class="row"><button class="btn primary" onClick=${approve} disabled=${busy}><${Icon} name="check" size=${16} />Approve</button>
      <button class="btn ghost" onClick=${decline}>Decline</button></div>
  </div>`;
}

const REMOVE_TEXT = 'This deletes their portal account and takes them off every project. Tasks keep their name in history. If they sign in again they’ll be a new request. To keep their history visible, turn off their access instead.';

/** The pitches someone wrote that aren't projects yet. */
async function pitchesBy(u) {
  try { return (await readPitches()).filter((g) => g.author === u.uid).sort((a, b) => (a.title ?? '').localeCompare(b.title ?? '')); } catch (e) { console.error(e); return []; }
}

function People({ s, v, pending }) {
  const [q, setQ] = useState('');
  const [leaving, setLeaving] = useState(null);     // { u, kind: 'remove' | 'off', pitches }
  const people = Object.values(s.users).filter((u) => u.status !== 'pending')
    .filter((u) => !q || `${u.name} ${u.email} ${u.title ?? ''} ${(u.teams ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1) || a.name.localeCompare(b.name));
  const upd = async (u, patch, msg) => { try { await api().adminUpdateUser(u.uid, patch); if (msg) toast(msg); } catch (e) { toastError(e); } };
  const doRemove = async (u) => { try { await api().adminRemoveUser(u.uid); toast(`${u.name} removed.`); } catch (e) { toastError(e); } };
  const turnOff = (u) => upd(u, { status: 'disabled' }, `${u.name}’s access is off.`);
  // Before someone who wrote pitches leaves, offer their pitches as files to hand over.
  const remove = async (u) => {
    const pitches = await pitchesBy(u);
    if (pitches.length) { setLeaving({ u, kind: 'remove', pitches }); return; }
    if (await confirmDialog({ title: `Remove ${u.name}?`, danger: true, confirm: 'Remove', body: REMOVE_TEXT })) await doRemove(u);
  };
  const setAccess = async (u, el) => {
    if (el.value === 'active') { upd(u, { status: 'active' }, `${u.name}’s access is on.`); return; }
    el.value = u.status;                            // stays on until it's confirmed
    const pitches = await pitchesBy(u);
    if (pitches.length) setLeaving({ u, kind: 'off', pitches }); else turnOff(u);
  };
  return html`<div class="stack">
    ${pending.length > 0 && html`<section><h2 style="font-size:1.1rem;margin-bottom:10px">Waiting for approval</h2>
      <div class="grid two">${pending.map((u) => html`<${Approve} key=${u.uid} u=${u} />`)}</div></section>`}
    <section class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <h2 style="margin:0">People <span class="count muted">${people.length}</span></h2>
        <div class="toolbar" style="margin:0"><div class="search"><${Icon} name="search" size=${16} /><input class="input" type="search" placeholder="Find someone" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Find someone" /></div></div>
      </div>
      ${people.length ? html`<div class="table-wrap"><table class="data">
        <thead><tr><th>Person</th><th>Title</th><th>Teams</th><th>Admin</th><th>Access</th><th></th></tr></thead>
        <tbody>${people.map((u) => {
          const self = u.uid === s.me.uid;
          return html`<tr key=${u.uid} style=${u.status === 'disabled' ? 'opacity:.6' : ''}>
            <td><div class="person"><${Avatar} user=${u} size=${32} /><div><b>${u.name}${self ? ' (you)' : ''}</b><small>${u.email}</small></div></div></td>
            <td><${TitleField} u=${u} onSave=${(title) => upd(u, { title }, title ? `${u.name}’s title is now ${title}.` : `${u.name}’s title was removed.`)} /></td>
            <td><${TeamPicks} value=${u.teams ?? []} onChange=${(teams) => upd(u, { teams })} /></td>
            <td><label class="switch" style="padding:0" title=${self ? 'You can’t remove your own admin access' : ''}>
              <input type="checkbox" role="switch" checked=${!!u.isAdmin} disabled=${self} aria-label=${`Admin access for ${u.name}`}
                onChange=${(e) => upd(u, { isAdmin: e.target.checked }, e.target.checked ? `${u.name} is now an admin.` : `${u.name} is no longer an admin.`)} /></label></td>
            <td><select class="input" style="width:auto" value=${u.status} disabled=${self} aria-label=${`Access for ${u.name}`}
              onChange=${(e) => setAccess(u, e.target)}>
              <option value="active">On</option><option value="disabled">Off</option></select></td>
            <td class="num">${!self && html`<button class="btn icon ghost" onClick=${() => remove(u)} aria-label=${`Remove ${u.name}`} title="Remove"><${Icon} name="trash" size=${16} /></button>`}</td>
          </tr>`;
        })}</tbody></table></div>` : html`<${Empty} title="Nobody matches" />`}
      <p class="hint" style="margin-top:10px">Titles, like Character Artist or Foley Artist, show next to people’s names around the portal. Teams are each person’s usual roles. Changes apply right away on every project where nobody set their roles differently. To give someone different roles on one project, use Edit on that project’s page.</p>
    </section>
    ${leaving && html`<${Leaving} s=${s} ...${leaving} onClose=${() => setLeaving(null)}
      onConfirm=${() => (leaving.kind === 'remove' ? doRemove(leaving.u) : turnOff(leaving.u))} />`}
  </div>`;
}

/**
 * Turning off or removing someone who wrote pitches. Pitches belong to whoever wrote them, so this lists
 * theirs with downloads (Word documents) to send them before they go.
 */
function Leaving({ s, u, kind, pitches, onConfirm, onClose }) {
  const [got, setGot] = useState({});               // pitch id → 'busy' | 'done'
  const [busy, setBusy] = useState(false);
  const name = firstName(u.name);
  const n = pitches.length;
  const get = async (g) => {
    setGot((x) => ({ ...x, [g.id]: 'busy' }));
    try { await downloadPitch(s, g.id); setGot((x) => ({ ...x, [g.id]: 'done' })); } catch (e) { toastError(e, 'It didn’t download'); setGot((x) => ({ ...x, [g.id]: null })); }
  };
  const getAll = async () => { for (const g of pitches) if (got[g.id] !== 'done') await get(g); };
  const go = async () => { setBusy(true); await onConfirm(); onClose(); };
  return html`<${Modal} title=${kind === 'remove' ? `Remove ${u.name}?` : `Turn off ${u.name}’s access?`} size="narrow" onClose=${onClose}>
    <div class="modal-body stack">
      <p>${name} wrote ${n === 1 ? 'a pitch' : `${n} pitches`}. Pitches belong to whoever wrote them, so download ${n === 1 ? 'it' : 'them'} to send to ${name}${kind === 'off' ? ' before their access goes' : ''}. ${n === 1 ? 'It downloads' : 'Each downloads'} as a Word document with ${n === 1 ? 'its' : 'their'} images.</p>
      <div class="leaving-list">${pitches.map((g) => html`<div class="leaving-row" key=${g.id}>
        <${Icon} name="bulb" size=${16} /><span class="grow"><b>${g.title || 'Untitled pitch'}</b>${g.tagline && html`<small class="muted">${g.tagline}</small>`}</span>
        <button type="button" class="btn sm secondary" onClick=${() => get(g)} disabled=${got[g.id] === 'busy'} aria-label=${`Download ${g.title || 'the pitch'}`}>
          <${Icon} name=${got[g.id] === 'done' ? 'check' : 'download'} size=${14} />${got[g.id] === 'busy' ? 'Getting it ready…' : got[g.id] === 'done' ? 'Downloaded' : 'Download'}</button>
      </div>`)}</div>
      ${n > 1 && html`<button type="button" class="btn sm ghost" style="justify-self:start" onClick=${getAll} disabled=${Object.values(got).includes('busy')}>
        <${Icon} name="download" size=${14} />Download all ${n}</button>`}
      <p class="muted">${kind === 'remove' ? `${REMOVE_TEXT} Their pitches stay in the portal until someone deletes them.`
        : `${name} won’t be able to sign in. Their pitches stay in the portal, and you can turn access back on any time.`}</p>
    </div>
    <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
      <button type="button" class="btn danger" onClick=${go} disabled=${busy}>${kind === 'remove' ? 'Remove' : 'Turn off access'}</button></div>
  </${Modal}>`;
}

function Rules({ s }) {
  const req = s.config.requiresFileTeams ?? [];
  const set = async (team, on) => {
    const next = TEAM_IDS.filter((t) => (t === team ? on : req.includes(t)));
    try { await api().updateConfig({ requiresFileTeams: next }); toast('Saved.'); } catch (e) { toastError(e); }
  };
  return html`<section class="card" style="max-width:760px">
    <h2>Require a Drive upload before closing</h2>
    <p class="muted" style="margin-bottom:8px">New tasks for these teams start with “Requires a file to close” turned on: someone has to upload at least one file to the project’s Drive folder before the task can be marked done. Admins can still turn it on or off for a single task, or require a file for single checklist items.</p>
    ${TEAMS.map((t) => html`<${Switch} key=${t.id} checked=${req.includes(t.id)} onChange=${(on) => set(t.id, on)} title=${t.id}>
      ${`New ${t.id} tasks need ${t.deliverable} uploaded before they close.`}</${Switch}>`)}
  </section>`;
}

// The tags admins can put on projects. Renaming or deleting one changes every project that has it.
function Tags({ s }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const tags = projectTags(s);
  const using = (t) => Object.values(s.projects).filter((p) => (p.tags ?? []).includes(t));
  const run = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast(msg); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const add = (e) => {
    e.preventDefault();
    const t = name.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!t) return;
    if (tags.some((x) => x.toLowerCase() === t.toLowerCase())) { toast(`There’s already a “${t}” tag.`, 'error'); return; }
    run(() => api().updateConfig({ projectTags: [...tags, t] }), `Tag “${t}” added.`).then(() => setName(''));
  };
  const rename = (t, next) => {
    next = next.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!next || next === t) return;
    if (tags.some((x) => x !== t && x.toLowerCase() === next.toLowerCase())) { toast(`There’s already a “${next}” tag.`, 'error'); return; }
    run(async () => {
      await api().updateConfig({ projectTags: tags.map((x) => (x === t ? next : x)) });
      for (const p of using(t)) await api().updateProject(p.id, { tags: p.tags.map((x) => (x === t ? next : x)) });
    }, `Renamed to “${next}.”`);
  };
  const remove = async (t) => {
    const n = using(t).length;
    const ok = await confirmDialog({ title: `Delete the “${t}” tag?`, danger: true, confirm: 'Delete tag',
      body: n ? `It comes off ${n} project${n === 1 ? '' : 's'}. The projects themselves aren’t changed otherwise.` : 'No projects use it.' });
    if (!ok) return;
    run(async () => {
      await api().updateConfig({ projectTags: tags.filter((x) => x !== t) });
      for (const p of using(t)) await api().updateProject(p.id, { tags: p.tags.filter((x) => x !== t) });
    }, `Tag “${t}” deleted.`);
  };
  return html`<section class="card" style="max-width:760px">
    <h2>Project tags</h2>
    <p class="muted" style="margin-bottom:12px">Tags sort projects by kind. Everyone can filter the Projects page by them. Admins pick a project’s tags with Edit, and can add new ones there too.</p>
    ${tags.length ? html`<div class="tag-admin">${tags.map((t) => {
      const n = using(t).length;
      return html`<div class="row" key=${t}>
        <${Icon} name="tag" size=${16} />
        <input class="input" defaultValue=${t} maxlength="30" aria-label=${`Rename the ${t} tag`} disabled=${busy}
          onBlur=${(e) => rename(t, e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = t; e.target.blur(); } }} />
        <small class="muted nowrap">${n} project${n === 1 ? '' : 's'}</small>
        <button class="btn icon ghost" onClick=${() => remove(t)} disabled=${busy} aria-label=${`Delete the ${t} tag`} title="Delete"><${Icon} name="trash" size=${16} /></button>
      </div>`;
    })}</div>` : html`<p class="muted">No tags yet.</p>`}
    <form class="row" style="margin-top:14px;gap:8px" onSubmit=${add}>
      <input class="input" style="flex:1" placeholder="New tag (e.g. Board game)" maxlength="30" value=${name} onInput=${(e) => setName(e.target.value)} aria-label="New tag name" />
      <button class="btn secondary" disabled=${busy || !name.trim()}><${Icon} name="plus" size=${16} />Add tag</button>
    </form>
  </section>`;
}
