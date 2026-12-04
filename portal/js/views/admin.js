// Admin: approve new people, set teams and admin access, turn access off, and set which teams' tasks
// require a Drive file before they can close. (Projects are managed on the Projects page; "view as" is
// in the header.)
import { html, useState } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { TEAMS, TEAM_IDS } from '../lib/constants.js';
import { fmtAgo } from '../lib/dates.js';
import { cx } from '../lib/util.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty, Switch } from '../ui/components.js';
import { toast, toastError, confirmDialog } from '../ui/overlays.js';

export function AdminView({ s, v, route }) {
  const tab = route.parts[1] === 'rules' ? 'rules' : 'people';
  const pending = Object.values(s.users).filter((u) => u.status === 'pending').sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  return html`<div class="page">
    <div class="page-head"><div><h1>Admin</h1><p>People, access, and task rules. Projects are edited on the <a href="#/projects">Projects</a> page.</p></div></div>
    <nav class="tabs" aria-label="Admin sections">
      <a href="#/admin" class=${tab === 'people' ? 'on' : ''}><${Icon} name="users" size=${16} />People${pending.length > 0 && html` <span class="pill-count">${pending.length} waiting</span>`}</a>
      <a href="#/admin/rules" class=${tab === 'rules' ? 'on' : ''}><${Icon} name="sliders" size=${16} />Task rules</a>
    </nav>
    ${tab === 'people' ? html`<${People} s=${s} v=${v} pending=${pending} />` : html`<${Rules} s=${s} />`}
  </div>`;
}

function TeamPicks({ value, onChange, disabled }) {
  return html`<div class="team-picks">${TEAMS.map((t) => {
    const on = value.includes(t.id);
    return html`<label key=${t.id} class=${on ? 'on' : ''}><input type="checkbox" checked=${on} disabled=${disabled}
      onChange=${() => onChange(on ? value.filter((x) => x !== t.id) : TEAM_IDS.filter((x) => x === t.id || value.includes(x)))} />${t.id}</label>`;
  })}</div>`;
}

function Approve({ u }) {
  const [teams, setTeams] = useState([]);
  const [busy, setBusy] = useState(false);
  const approve = async () => {
    if (!teams.length) { toast(`Pick at least one team for ${u.name}.`, 'error'); return; }
    setBusy(true);
    try { await api().adminUpdateUser(u.uid, { status: 'active', teams }); toast(`${u.name} can now use the portal.`); } catch (e) { toastError(e); setBusy(false); }
  };
  const decline = async () => {
    const ok = await confirmDialog({ title: `Decline ${u.name}?`, body: 'They won’t be able to use the portal. You can turn their access on later from the people list.', confirm: 'Decline', danger: true });
    if (!ok) return;
    try { await api().adminUpdateUser(u.uid, { status: 'disabled' }); toast(`${u.name} declined.`); } catch (e) { toastError(e); }
  };
  return html`<div class="card" style="display:grid;gap:12px">
    <div class="person"><${Avatar} user=${u} size=${40} /><div><b>${u.name}</b><small>${u.email} · asked ${fmtAgo(u.createdAt)}</small></div></div>
    <div class="field"><span>Teams</span><${TeamPicks} value=${teams} onChange=${setTeams} /></div>
    <div class="row"><button class="btn primary" onClick=${approve} disabled=${busy}><${Icon} name="check" size=${16} />Approve</button>
      <button class="btn ghost" onClick=${decline}>Decline</button></div>
  </div>`;
}

function People({ s, v, pending }) {
  const [q, setQ] = useState('');
  const people = Object.values(s.users).filter((u) => u.status !== 'pending')
    .filter((u) => !q || `${u.name} ${u.email} ${(u.teams ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1) || a.name.localeCompare(b.name));
  const upd = async (u, patch, msg) => { try { await api().adminUpdateUser(u.uid, patch); if (msg) toast(msg); } catch (e) { toastError(e); } };
  const remove = async (u) => {
    const ok = await confirmDialog({ title: `Remove ${u.name}?`, danger: true, confirm: 'Remove',
      body: 'This deletes their portal account and takes them off every project. Tasks keep their name in history. If they sign in again they’ll be a new request. To keep their history visible, turn off their access instead.' });
    if (!ok) return;
    try { await api().adminRemoveUser(u.uid); toast(`${u.name} removed.`); } catch (e) { toastError(e); }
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
        <thead><tr><th>Person</th><th>Teams</th><th>Admin</th><th>Access</th><th></th></tr></thead>
        <tbody>${people.map((u) => {
          const self = u.uid === s.me.uid;
          return html`<tr key=${u.uid} style=${u.status === 'disabled' ? 'opacity:.6' : ''}>
            <td><div class="person"><${Avatar} user=${u} size=${32} /><div><b>${u.name}${self ? ' (you)' : ''}</b><small>${u.email}</small></div></div></td>
            <td><${TeamPicks} value=${u.teams ?? []} onChange=${(teams) => upd(u, { teams })} /></td>
            <td><label class="switch" style="padding:0" title=${self ? 'You can’t remove your own admin access' : ''}>
              <input type="checkbox" role="switch" checked=${!!u.isAdmin} disabled=${self} aria-label=${`Admin access for ${u.name}`}
                onChange=${(e) => upd(u, { isAdmin: e.target.checked }, e.target.checked ? `${u.name} is now an admin.` : `${u.name} is no longer an admin.`)} /></label></td>
            <td><select class="input" style="width:auto" value=${u.status} disabled=${self} aria-label=${`Access for ${u.name}`}
              onChange=${(e) => upd(u, { status: e.target.value }, e.target.value === 'active' ? `${u.name}’s access is on.` : `${u.name}’s access is off.`)}>
              <option value="active">On</option><option value="disabled">Off</option></select></td>
            <td class="num">${!self && html`<button class="btn icon ghost" onClick=${() => remove(u)} aria-label=${`Remove ${u.name}`} title="Remove"><${Icon} name="trash" size=${16} /></button>`}</td>
          </tr>`;
        })}</tbody></table></div>` : html`<${Empty} title="Nobody matches" />`}
      <p class="hint" style="margin-top:10px">Team changes apply right away: people see their new teams’ tasks on the projects they’ve joined.</p>
    </section>
  </div>`;
}

function Rules({ s }) {
  const req = s.config.requiresFileTeams ?? [];
  const set = async (team, on) => {
    const next = TEAM_IDS.filter((t) => (t === team ? on : req.includes(t)));
    try { await api().updateConfig({ requiresFileTeams: next }); toast('Saved.'); } catch (e) { toastError(e); }
  };
  return html`<section class="card" style="max-width:760px">
    <h2>Require a Drive upload before closing</h2>
    <p class="muted" style="margin-bottom:8px">New tasks for these teams start with “Requires a file to close” turned on: someone has to upload at least one file to the project’s Drive folder before the task can be marked done. Anyone editing a task can still change it for that task.</p>
    ${TEAMS.map((t) => html`<${Switch} key=${t.id} checked=${req.includes(t.id)} onChange=${(on) => set(t.id, on)} title=${t.id}>
      ${`New ${t.id} tasks need ${t.deliverable} uploaded before they close.`}</${Switch}>`)}
  </section>`;
}
