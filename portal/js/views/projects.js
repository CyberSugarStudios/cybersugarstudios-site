// Projects: every project with its description, timeline, and files. Anyone can join a project's team;
// admins create, edit, and delete projects.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { PROJECT_STATUSES, TEAMS, TEAM_IDS, projectStatusLabel, isOpen, teamInfo } from '../lib/constants.js';
import { today, fmtFull, diffDays } from '../lib/dates.js';
import { rid, safeUrl, driveId, cx } from '../lib/util.js';
import { allProjectsSorted, visibleTasks, userOf, nameOf, isMember, isLive } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Progress, Empty, Seg, Switch, go } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog } from '../ui/overlays.js';
import { ProjectsTimeline } from './gantt.js';
import { preloadDrive } from '../drive.js';
import {
  autoDriveAvailable, connectDrive, setUpProjectDrive, updateProjectDrive, accessChanges, isPortalFolder, waitingForAccess, describeFailures, folderOwnerName,
} from '../driveProjects.js';

const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

export function ProjectsView({ s, v, route }) {
  const [filter, setFilter] = useState('live');
  const [editing, setEditing] = useState(null);       // project, or {} for a new one
  if (route.parts[1]) {
    const p = s.projects[route.parts[1]];
    return html`${p ? html`<${ProjectDetail} s=${s} v=${v} p=${p} onEdit=${() => setEditing(p)} />`
      : html`<div class="page"><div class="card"><${Empty} title="Project not found"><a href="#/projects">All projects</a></${Empty}></div></div>`}
      ${editing && html`<${ProjectEditor} s=${s} p=${editing} onClose=${() => setEditing(null)} />`}`;
  }
  const all = allProjectsSorted(s);
  const shown = all.filter((p) => (filter === 'live' ? isLive(p) : filter === 'done' ? !isLive(p) : true));
  const admin = v.isAdmin && !v.viewingAs;
  const progressOf = (p) => {
    const ts = visibleTasks(s, v).filter((t) => t.projectId === p.id);
    return ts.length ? ts.filter((t) => t.status === 'done').length / ts.length : 0;
  };
  return html`<div class="page">
    <div class="page-head">
      <div><h1>Projects</h1><p>What the studio is working on. Join a project’s team to see your role’s tasks for it.</p></div>
      <div class="actions">
        <${Seg} label="Show projects" value=${filter} onChange=${setFilter} options=${[{ id: 'live', label: 'Active' }, { id: 'done', label: 'Finished' }, { id: 'all', label: 'All' }]} />
        ${admin && html`<button class="btn primary" onClick=${() => setEditing({})}><${Icon} name="plus" />New project</button>`}
      </div>
    </div>
    ${shown.length ? html`
      <div class="proj-grid">${shown.map((p) => html`<${ProjectCard} key=${p.id} s=${s} v=${v} p=${p} progress=${progressOf(p)} />`)}</div>
      <h2 style="margin:28px 0 12px;font-size:1.2rem">Timeline</h2>
      <${ProjectsTimeline} s=${s} projects=${shown} progressOf=${progressOf} />`
      : html`<div class="card"><${Empty} title=${filter === 'live' ? 'No active projects' : 'No projects here'}>${admin ? 'Create one with “New project.”' : ''}</${Empty}></div>`}
    ${editing && html`<${ProjectEditor} s=${s} p=${editing} onClose=${() => setEditing(null)} />`}
  </div>`;
}

function JoinButton({ s, v, p, size = '' }) {
  const [busy, setBusy] = useState(false);
  if (v.viewingAs) return null;
  const member = (p.members ?? []).includes(v.uid);
  if (!member && !isLive(p)) return null;
  const act = async () => {
    if (member) {
      const ok = await confirmDialog({ title: `Leave ${p.name}?`, body: 'You’ll stop seeing its tasks. Tasks assigned to you stay assigned. You can join again any time.', confirm: 'Leave project' });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await (member ? api().leaveProject(p.id) : api().joinProject(p.id));
      toast(member ? `You left ${p.name}.` : `You joined ${p.name}. Its ${v.teams.join(' and ')} tasks are now in Tasks.`);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return html`<button class=${cx('btn', size, member ? 'ghost' : 'primary')} onClick=${act} disabled=${busy}>
    ${member ? 'Leave project' : html`<${Icon} name="plus" size=${16} />Join the team`}</button>`;
}

function ProjectCard({ s, v, p, progress }) {
  const known = (p.members ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const member = isMember(v, p) && !v.allProjects;
  return html`<article class="proj">
    <div class="row" style="justify-content:space-between"><span class=${`pstatus ${p.status}`}>${projectStatusLabel(p.status)}</span>
      ${member && html`<span class="chip team"><${Icon} name="check" size=${12} />You’re on it</span>`}</div>
    <h3><a href=${`#/projects/${encodeURIComponent(p.id)}`}>${p.name}</a></h3>
    ${p.description && html`<p class="desc">${p.description}</p>`}
    ${(p.startDate || p.endDate) && html`<div class="when"><${Icon} name="calendar" size=${15} />${p.startDate ? fmtFull(p.startDate) : '?'} to ${p.endDate ? fmtFull(p.endDate) : '?'}</div>`}
    ${(isMember(v, p)) && html`<div><${Progress} value=${Math.round(progress * 100)} total=${100} label="Your role’s tasks done" /><small class="muted">${Math.round(progress * 100)}% of ${v.isAdmin ? 'all' : 'your role’s'} tasks done</small></div>`}
    <div class="foot">
      <span class="row" style="gap:8px">
        <span class="avatars">${known.slice(0, 6).map((u) => html`<${Avatar} key=${u.uid} user=${u} size=${26} />`)}</span>
        <small class="muted">${(p.members ?? []).length} ${(p.members ?? []).length === 1 ? 'person' : 'people'}</small>
      </span>
      <span class="row" style="gap:6px">
        <a class="btn sm ghost" href=${`#/projects/${encodeURIComponent(p.id)}`}>Details</a>
        <${JoinButton} s=${s} v=${v} p=${p} size="sm" />
      </span>
    </div>
  </article>`;
}

function ProjectDetail({ s, v, p, onEdit }) {
  const now = today();
  const admin = v.isAdmin && !v.viewingAs;
  const tasks = visibleTasks(s, v).filter((t) => t.projectId === p.id);
  const members = (p.members ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const unknown = (p.members ?? []).length - members.length;
  const ms = [...(p.milestones ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const folders = TEAMS.map((t) => ({ team: t.id, url: (p.teamFolders ?? {})[t.id] })).filter((f) => f.url);
  const left = p.endDate ? diffDays(p.endDate, now) : null;
  const del = async () => {
    const n = Object.values(s.tasks).filter((t) => t.projectId === p.id).length;
    const ok = await confirmDialog({ title: `Delete ${p.name}?`, danger: true, confirm: 'Delete project',
      body: `This deletes the project and its ${n} task${n === 1 ? '' : 's'} for everyone. Files in Drive aren’t touched. To keep the history, set the project to Archived instead.` });
    if (!ok) return;
    try { await api().deleteProject(p.id); toast(`${p.name} deleted.`); go('#/projects'); } catch (e) { toastError(e, 'The project wasn’t deleted'); }
  };
  return html`<div class="page">
    <p style="margin-bottom:10px"><a href="#/projects" class="row" style="gap:4px;display:inline-flex"><${Icon} name="left" size=${16} />All projects</a></p>
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px"><h1>${p.name}</h1><span class=${`pstatus ${p.status}`}>${projectStatusLabel(p.status)}</span></div>
        <p>${p.startDate ? fmtFull(p.startDate) : 'No start date'} to ${p.endDate ? fmtFull(p.endDate) : 'no end date'}${left != null && isLive(p) ? ` · ${left >= 0 ? `${left} days left` : `${-left} days past the end date`}` : ''}</p>
      </div>
      <div class="actions">
        ${isMember(v, p) && html`<a class="btn secondary" href=${`#/tasks/${encodeURIComponent(p.id)}`}><${Icon} name="tasks" size=${16} />Tasks</a>
          <a class="btn secondary" href=${`#/tasks/${encodeURIComponent(p.id)}/gantt`}><${Icon} name="gantt" size=${16} />Gantt</a>`}
        <${JoinButton} s=${s} v=${v} p=${p} />
        ${admin && html`<button class="btn secondary" onClick=${onEdit}><${Icon} name="edit" size=${16} />Edit</button>
          <button class="btn danger" onClick=${del}><${Icon} name="trash" size=${16} />Delete</button>`}
      </div>
    </div>
    <div class="grid dash">
      <div class="stack">
        <section class="card"><h2>About</h2>${p.description ? html`<p style="white-space:pre-wrap">${p.description}</p>` : html`<p class="muted">No description yet.</p>`}</section>
        <section class="card"><h2>Timeline</h2>
          ${ms.length ? html`<div class="milestones">${ms.map((m) => html`<div class="milestone" key=${m.id}>
            <span class="dia" style=${m.date < now ? 'background:var(--line-strong)' : ''} /><span class="grow"><b>${m.name}</b></span>
            <span class=${cx('nowrap', m.date < now ? 'faint' : 'muted')}>${fmtFull(m.date)}${m.date >= now ? ` · ${inDays(diffDays(m.date, now))}` : ''}</span></div>`)}</div>`
            : html`<p class="muted">No milestones yet.</p>`}
          ${isMember(v, p) && tasks.length > 0 && html`<div style="margin-top:16px"><${TeamProgress} tasks=${tasks} /></div>`}
        </section>
      </div>
      <div class="stack">
        <section class="card"><h2>Project files</h2>
          <div class="linklist">
            ${p.driveFolderUrl && html`<a href=${p.driveFolderUrl} target="_blank" rel="noopener"><${Icon} name="drive" />Project Drive folder</a>`}
            ${(p.files ?? []).map((f) => html`<a key=${f.id} href=${f.url} target="_blank" rel="noopener"><${Icon} name="link" />${f.name}</a>`)}
            ${!p.driveFolderUrl && !(p.files ?? []).length && html`<p class="muted">No files linked yet.${admin && !autoDriveAvailable() ? ' Add them with Edit.' : ''}</p>`}
          </div>
          <${DriveStatus} s=${s} v=${v} p=${p} admin=${admin} />
          ${folders.length > 0 && html`<h3 class="label" style="margin:16px 0 8px">Team folders</h3>
            <div class="linklist">${folders.map((f) => html`<a key=${f.team} href=${f.url} target="_blank" rel="noopener"><${Icon} name=${teamInfo(f.team).icon} />${f.team}</a>`)}</div>`}
        </section>
        <section class="card"><h2>Team <span class="count">${(p.members ?? []).length}</span></h2>
          ${members.length ? html`<div class="stack" style="gap:12px">${TEAMS.map((t) => {
            const list = members.filter((u) => (u.teams ?? []).includes(t.id));
            return list.length ? html`<div class="member-group" key=${t.id}><h4><${Icon} name=${t.icon} size=${14} />${t.id}</h4>
              ${list.map((u) => html`<div class="row" key=${u.uid} style="gap:8px"><${Avatar} user=${u} size=${24} />${u.name}</div>`)}</div>` : null;
          })}</div>` : html`<p class="muted">Nobody has joined yet.</p>`}
          ${unknown > 0 && html`<p class="hint" style="margin-top:10px">Plus ${unknown} ${unknown === 1 ? 'person' : 'people'} from other teams.</p>`}
        </section>
      </div>
    </div>
  </div>`;
}

// The project folder's state: a button to make it, who manages its sharing, or a note that access is on its way.
function DriveStatus({ s, v, p, admin }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (admin) preloadDrive(); }, [admin]);
  if (!autoDriveAvailable() || v.viewingAs) return null;
  if (!p.driveFolderUrl) {
    if (!admin) return null;
    const make = async () => {
      const tokP = connectDrive();
      setBusy(true);
      try {
        const failed = await setUpProjectDrive(p, tokP);
        toast(`Drive folders created for ${p.name}.`);
        if (failed.length) toast(describeFailures(failed), 'error');
      } catch (e) { toastError(e, 'The Drive folders weren’t created'); } finally { setBusy(false); }
    };
    return html`<div style="margin-top:12px"><button class="btn secondary" onClick=${make} disabled=${busy}>
      <${Icon} name="drive" size=${16} />${busy ? 'Creating folders…' : 'Create Drive folders'}</button>
      <p class="hint" style="margin-top:6px">Makes a folder for this project in your Google Drive, with a subfolder for each team, and shares it with the project’s members.</p></div>`;
  }
  if (!isPortalFolder(p)) return null;
  const owner = p.driveOwner === v.uid;
  if (waitingForAccess(p, v.uid) && isMember(v, p) && !v.allProjects) {
    return html`<p class="hint" style="margin-top:10px">${folderOwnerName(s, p)} hasn’t shared this folder with you yet. They’ll see a reminder in the portal.</p>`;
  }
  if (!admin) return null;
  const { add, remove } = accessChanges(p, s);
  const behind = add.length + remove.length;
  return html`<p class="hint" style="margin-top:10px">${owner
    ? `In your Google Drive, shared with the project’s members and admins.${behind ? ` ${behind} ${behind === 1 ? 'change' : 'changes'} to sharing waiting.` : ''}`
    : `In ${nameOf(s, p.driveOwner)}’s Google Drive. Sharing updates when they use the portal.`}</p>`;
}

function TeamProgress({ tasks }) {
  const rows = TEAMS.map((t) => {
    const ts = tasks.filter((x) => x.team === t.id);
    return { team: t.id, done: ts.filter((x) => x.status === 'done').length, open: ts.filter(isOpen).length, total: ts.length };
  }).filter((r) => r.total);
  return html`<h3 class="label" style="margin-bottom:8px">Progress by team</h3><div class="workload">
    ${rows.map((r) => html`<div class="w" key=${r.team} style="grid-template-columns:150px minmax(0,1fr) 70px">
      <span>${r.team}</span><${Progress} value=${r.done} total=${r.total} label=${`${r.team}: ${r.done} of ${r.total} done`} />
      <span class="muted" style="text-align:right">${r.done}/${r.total}</span></div>`)}</div>`;
}

function ProjectEditor({ s, p, onClose }) {
  const isNew = !p.id;
  const auto = autoDriveAvailable();
  const portalFolder = isPortalFolder(p);
  const [d, setD] = useState(() => ({
    name: p.name ?? '', description: p.description ?? '', status: p.status ?? 'planning', startDate: p.startDate ?? '', endDate: p.endDate ?? '',
    driveFolderUrl: p.driveFolderUrl ?? '', teamFolders: { ...(p.teamFolders ?? {}) },
    milestones: (p.milestones ?? []).map((m) => ({ ...m })), files: (p.files ?? []).map((f) => ({ ...f })), members: [...(p.members ?? [])],
  }));
  // New projects get portal-made Drive folders unless this is turned off. Pasted links are the fallback.
  const [makeFolder, setMakeFolder] = useState(isNew && auto);
  const [manualLinks, setManualLinks] = useState(!portalFolder && !(isNew && auto));
  const [busy, setBusy] = useState('');
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const people = Object.values(s.users).filter((u) => u.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
  useEffect(() => { if (auto) preloadDrive(); }, []);

  const save = (e) => {
    e.preventDefault();
    if (!d.name.trim()) { toast('Give the project a name.', 'error'); return; }
    if (d.startDate && d.endDate && d.endDate < d.startDate) { toast('The end date is before the start date.', 'error'); return; }
    const links = manualLinks ? [d.driveFolderUrl, ...Object.values(d.teamFolders)] : [];
    const badLink = [...links, ...d.files.map((f) => f.url)].find((u) => u && !safeUrl(u));
    if (badLink) { toast(`“${badLink}” isn’t a full link. Links start with https://`, 'error'); return; }
    const data = {
      name: d.name.trim(), description: d.description.trim(), status: d.status, startDate: d.startDate || null, endDate: d.endDate || null,
      milestones: d.milestones.filter((m) => m.name.trim() && m.date).map((m) => ({ id: m.id, name: m.name.trim(), date: m.date })),
      files: d.files.filter((f) => f.url.trim()).map((f) => ({ id: f.id, name: f.name.trim() || 'File', url: f.url.trim() })),
      members: d.members,
    };
    if (manualLinks) {
      Object.assign(data, {
        driveFolderUrl: d.driveFolderUrl.trim(),
        teamFolders: Object.fromEntries(Object.entries(d.teamFolders).map(([k, u]) => [k, u.trim()]).filter(([, u]) => u)),
      });
      // Switching a portal-made folder to pasted links: stop managing the old folder.
      if (portalFolder) Object.assign(data, { driveFolderId: null, teamFolderIds: null, driveOwner: null, driveShares: null });
    }
    // Drive changes this save needs. Google's sign-in window must open in this click, before any await.
    const mine = auto && portalFolder && !manualLinks && p.driveOwner === s.me.uid;
    const sharing = mine && (() => { const c = accessChanges({ ...p, members: data.members }, s); return c.add.length + c.remove.length > 0; })();
    const driveWork = isNew ? makeFolder : mine && (data.name !== p.name || sharing);
    const tokP = driveWork ? connectDrive() : null;
    finish(data, tokP);
  };

  const finish = async (data, tokP) => {
    setBusy('Saving…');
    let id = p.id;
    try {
      if (isNew) id = await api().createProject(data);
      else await api().updateProject(p.id, data);
    } catch (err) { toastError(err, 'The project wasn’t saved'); setBusy(''); return; }
    let failed = [];
    let driveOk = !!tokP;
    if (tokP) {
      setBusy(isNew ? 'Creating Drive folders…' : 'Updating Drive…');
      try {
        failed = isNew ? await setUpProjectDrive({ id, ...data }, tokP) : await updateProjectDrive(p, data, tokP);
      } catch (err) {
        driveOk = false;
        toast(isNew
          ? `${data.name} was created, but its Drive folders weren’t. ${err.message} Try again with “Create Drive folders” on the project page.`
          : `The project was saved, but its Drive folder wasn’t updated. ${err.message}`, 'error');
      }
    }
    if (!tokP || driveOk) toast(isNew ? `${data.name} created${driveOk ? ', with its Drive folders' : ''}.` : 'Project saved.');
    if (failed.length) toast(describeFailures(failed), 'error');
    onClose();
    if (isNew) go(`#/projects/${encodeURIComponent(id)}`);
  };

  const listEdit = (key, blank) => ({
    add: () => set({ [key]: [...d[key], { id: rid(8), ...blank }] }),
    update: (id, patch) => set({ [key]: d[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) }),
    remove: (id) => set({ [key]: d[key].filter((x) => x.id !== id) }),
  });
  const ms = listEdit('milestones', { name: '', date: '' });
  const files = listEdit('files', { name: '', url: '' });

  const pasteLinks = html`
    <label class="field"><span>Project Drive folder</span>
      <input class="input" placeholder="https://drive.google.com/drive/folders/…" value=${d.driveFolderUrl} onInput=${(e) => set({ driveFolderUrl: e.target.value })} />
      <small>${d.driveFolderUrl && !driveId(d.driveFolderUrl) ? 'That doesn’t look like a Drive folder link.' : 'Each team’s uploads go to its own subfolder below, or here if a team has none.'}</small></label>
    <details open=${Object.keys(p.teamFolders ?? {}).length > 0}><summary class="label" style="cursor:pointer;margin-bottom:8px">Team subfolders</summary>
      <div class="grid two">${TEAM_IDS.map((t) => html`<label class="field" key=${t}><span>${t}</span>
        <input class="input" placeholder="Drive folder link" value=${d.teamFolders[t] ?? ''} onInput=${(e) => set({ teamFolders: { ...d.teamFolders, [t]: e.target.value } })} /></label>`)}</div>
    </details>`;

  let driveFields;
  if (isNew && auto) {
    driveFields = html`<div class="field"><span>Drive</span>
      <${Switch} checked=${makeFolder} onChange=${(on) => { setMakeFolder(on); setManualLinks(!on); }} title="Create a Drive folder for this project">
        Makes a folder in your Google Drive with a subfolder for each team, links them here, and shares them with the project’s members. People who join later get access too.</${Switch}></div>
      ${!makeFolder && pasteLinks}`;
  } else if (portalFolder && !manualLinks) {
    driveFields = html`<div class="field"><span>Drive</span>
      <div class="callout ok"><${Icon} name="drive" size=${16} /><span>${`The portal made this project’s folders in ${p.driveOwner === s.me.uid ? 'your' : `${nameOf(s, p.driveOwner)}’s`} Google Drive and shares them with its members. `}
        <a href=${p.driveFolderUrl} target="_blank" rel="noopener">Open the folder</a></span></div>
      <small><button type="button" class="btn sm ghost" style="padding-left:0" onClick=${() => setManualLinks(true)}>Use pasted folder links instead</button></small></div>`;
  } else {
    driveFields = pasteLinks;
  }

  return html`<${Modal} title=${isNew ? 'New project' : `Edit ${p.name}`} size="mid" onClose=${onClose}>
    <form onSubmit=${save}>
      <div class="modal-body stack">
        <label class="field"><span>Name</span><input class="input" value=${d.name} onInput=${(e) => set({ name: e.target.value })} required autofocus /></label>
        <label class="field"><span>Description</span><textarea class="input" rows="3" value=${d.description} onInput=${(e) => set({ description: e.target.value })} /></label>
        <div class="grid three">
          <label class="field"><span>Status</span><select class="input" value=${d.status} onChange=${(e) => set({ status: e.target.value })}>
            ${PROJECT_STATUSES.map((st) => html`<option value=${st.id}>${st.label}</option>`)}</select></label>
          <label class="field"><span>Start</span><input class="input" type="date" value=${d.startDate} onChange=${(e) => set({ startDate: e.target.value })} /></label>
          <label class="field"><span>End</span><input class="input" type="date" value=${d.endDate} onChange=${(e) => set({ endDate: e.target.value })} /></label>
        </div>
        <div class="field"><span>Milestones</span><div class="edit-list">
          ${d.milestones.map((m) => html`<div class="row" key=${m.id}>
            <input class="input" placeholder="Milestone" value=${m.name} onInput=${(e) => ms.update(m.id, { name: e.target.value })} aria-label="Milestone name" />
            <input class="input" type="date" style="flex:0 0 170px" value=${m.date} onChange=${(e) => ms.update(m.id, { date: e.target.value })} aria-label="Milestone date" />
            <button type="button" class="btn icon ghost" onClick=${() => ms.remove(m.id)} aria-label="Remove milestone"><${Icon} name="x" size=${16} /></button></div>`)}
          <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${ms.add}><${Icon} name="plus" size=${14} />Add milestone</button></div></div>
        ${driveFields}
        <div class="field"><span>Project management files</span><div class="edit-list">
          ${d.files.map((f) => html`<div class="row" key=${f.id}>
            <input class="input" placeholder="Name (e.g. Roadmap)" value=${f.name} onInput=${(e) => files.update(f.id, { name: e.target.value })} aria-label="File name" />
            <input class="input" style="flex:2" placeholder="https://docs.google.com/…" value=${f.url} onInput=${(e) => files.update(f.id, { url: e.target.value })} aria-label="File link" />
            <button type="button" class="btn icon ghost" onClick=${() => files.remove(f.id)} aria-label="Remove file"><${Icon} name="x" size=${16} /></button></div>`)}
          <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${files.add}><${Icon} name="plus" size=${14} />Add a file link</button></div></div>
        <div class="field"><span>Team members</span>
          <div class="team-picks">${people.map((u) => {
            const on = d.members.includes(u.uid);
            return html`<label key=${u.uid} class=${on ? 'on' : ''}><input type="checkbox" checked=${on}
              onChange=${() => set({ members: on ? d.members.filter((x) => x !== u.uid) : [...d.members, u.uid] })} />${u.name}</label>`;
          })}</div>
          <small>People can also join or leave a project themselves.${makeFolder || (portalFolder && !manualLinks) ? ' The Drive folder’s sharing follows this list.' : ''}</small></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${!!busy}>${busy || (isNew ? 'Create project' : 'Save project')}</button></div>
    </form>
  </${Modal}>`;
}
