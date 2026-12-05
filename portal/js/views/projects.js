// Projects: every project with its charter, timeline, links, and files. Anyone can join a project's team,
// picking their roles from their usual ones. Admins create, edit, reorder, and delete projects, and set
// each person's roles on them. A project's lead can edit it too, but not take people off it or delete it.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { PROJECT_STATUSES, TEAMS, TEAM_IDS, projectStatusLabel, isOpen, teamInfo, inTeamOrder } from '../lib/constants.js';
import { today, fmtFull, diffDays } from '../lib/dates.js';
import { rid, safeUrl, driveId, cx, andList, firstName } from '../lib/util.js';
import { allProjectsSorted, visibleTasks, userOf, nameOf, isMember, isLive, rolesOn, projectPeople, canEditProject, nameWithTitle, isLeadOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Progress, Empty, Seg, Switch, go } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog } from '../ui/overlays.js';
import { ProjectsTimeline } from './gantt.js';
import { preloadDrive } from '../drive.js';
import { ProjectsTabs } from './pitches.js';
import {
  autoDriveAvailable, connectDrive, setUpProjectDrive, updateProjectDrive, accessChanges, pendingCount, isPortalFolder,
  waitingForAccess, opensWholeFolder, describeFailures, folderOwnerName,
} from '../driveProjects.js';

const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
const CHARTER = [
  { key: 'audience', label: 'Target audience', hint: 'Who it’s for' },
  { key: 'genre', label: 'Genre', hint: 'e.g. Cozy puzzle, deck-builder' },
  { key: 'platform', label: 'Platform', hint: 'e.g. PC and Switch, print and play' },
  { key: 'budget', label: 'Budget', hint: 'e.g. $5,000' },
];
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const sameRoles = (a, b) => a.length === b.length && a.every((r) => b.includes(r));

/** Every project tag: the studio's list (Admin → Project tags), plus any still on a project. */
export const projectTags = (s) => [...new Set([...(s.config.projectTags ?? []), ...Object.values(s.projects).flatMap((p) => p.tags ?? [])])];
// The Projects page filter. Paused projects count as active: they're underway, just on hold.
const FILTERS = [
  { id: 'active', label: 'Active', test: (p) => p.status === 'active' || p.status === 'paused', none: 'No active projects', word: 'active ' },
  { id: 'planning', label: 'Planning', test: (p) => p.status === 'planning', none: 'No projects in planning', word: 'planning ' },
  { id: 'done', label: 'Finished', test: (p) => !isLive(p), none: 'No finished projects', word: 'finished ' },
  { id: 'all', label: 'All', test: () => true, none: 'No projects yet', word: '' },
];
const leadOf = (s, p) => (p.lead && (p.members ?? []).includes(p.lead) ? userOf(s, p.lead) : null);

export function ProjectsView({ s, v, route }) {
  const [filter, setFilter] = useState('active');
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState(null);       // project, or {} for a new one
  const [reordering, setReordering] = useState(false);
  if (route.parts[1]) {
    const p = s.projects[route.parts[1]];
    return html`${p ? html`<${ProjectDetail} s=${s} v=${v} p=${p} onEdit=${() => setEditing(p)} />`
      : html`<div class="page"><div class="card"><${Empty} title="Project not found"><a href="#/projects">All projects</a></${Empty}></div></div>`}
      ${editing && html`<${ProjectEditor} s=${s} p=${editing} onClose=${() => setEditing(null)} />`}`;
  }
  const all = allProjectsSorted(s);
  const admin = v.isAdmin && !v.viewingAs;
  if (reordering && admin) return html`<div class="page"><${ProjectReorder} projects=${all} onDone=${() => setReordering(false)} /></div>`;
  const tags = projectTags(s).filter((t) => all.some((p) => (p.tags ?? []).includes(t)));
  const activeTag = tags.includes(tag) ? tag : '';
  const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
  const shown = all.filter((p) => f.test(p) && (!activeTag || (p.tags ?? []).includes(activeTag)));
  const progressOf = (p) => {
    const ts = visibleTasks(s, v).filter((t) => t.projectId === p.id);
    return ts.length ? ts.filter((t) => t.status === 'done').length / ts.length : 0;
  };
  return html`<div class="page">
    <${ProjectsTabs} on="projects" />
    <div class="page-head">
      <div><h1>Projects</h1><p>What the studio is working on. Join a project’s team to see your role’s tasks for it.</p></div>
      <div class="actions">
        <${Seg} label="Show projects" value=${filter} onChange=${setFilter} options=${FILTERS.map(({ id, label }) => ({ id, label }))} />
        ${admin && all.length > 1 && html`<button class="btn secondary" onClick=${() => setReordering(true)}><${Icon} name="list" size=${16} />Reorder</button>`}
        ${admin && html`<button class="btn primary" onClick=${() => setEditing({})}><${Icon} name="plus" />New project</button>`}
      </div>
    </div>
    ${tags.length > 0 && html`<div class="tag-filter" role="group" aria-label="Show projects tagged">
      <button class=${cx('chip tag pick', !activeTag && 'on')} aria-pressed=${!activeTag} onClick=${() => setTag('')}>All tags</button>
      ${tags.map((t) => html`<button key=${t} class=${cx('chip tag pick', activeTag === t && 'on')} aria-pressed=${activeTag === t}
        onClick=${() => setTag(activeTag === t ? '' : t)}><${Icon} name="tag" size=${12} />${t}</button>`)}</div>`}
    ${shown.length ? html`
      <div class="proj-grid">${shown.map((p) => html`<${ProjectCard} key=${p.id} s=${s} v=${v} p=${p} progress=${progressOf(p)} />`)}</div>
      <h2 style="margin:28px 0 12px;font-size:1.2rem">Timeline</h2>
      <${ProjectsTimeline} s=${s} projects=${shown} progressOf=${progressOf} />`
      : html`<div class="card"><${Empty} title=${activeTag ? `No ${f.word}projects tagged ${activeTag}` : f.none}>${admin && !activeTag && f.id !== 'done' ? 'Create one with “New project.”' : ''}</${Empty}></div>`}
    ${editing && html`<${ProjectEditor} s=${s} p=${editing} onClose=${() => setEditing(null)} />`}
  </div>`;
}

function JoinButton({ s, v, p, size = '' }) {
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  if (v.viewingAs) return null;
  const member = (p.members ?? []).includes(v.uid);
  if (!member && !isLive(p)) return null;
  const leave = async () => {
    const ok = await confirmDialog({ title: `Leave ${p.name}?`, confirm: 'Leave project', body: p.lead === v.uid
      ? 'You’re the project lead. If you leave, the project won’t have a lead until an admin picks one. To hand the lead to someone else instead, use Edit first. Tasks assigned to you stay assigned.'
      : 'You’ll stop seeing its tasks. Tasks assigned to you stay assigned. You can join again any time.' });
    if (!ok) return;
    setBusy(true);
    try { await api().leaveProject(p.id); toast(`You left ${p.name}.`); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return html`<button class=${cx('btn', size, member ? 'ghost' : 'primary')} onClick=${member ? leave : () => setJoining(true)} disabled=${busy}>
    ${member ? 'Leave project' : html`<${Icon} name="plus" size=${16} />Join the team`}</button>
    ${joining && html`<${JoinDialog} s=${s} p=${p} onClose=${() => setJoining(false)} />`}`;
}

// Joining a project: people pick which of their usual roles they'll work in there. Admins can pick any role.
function JoinDialog({ s, p, onClose }) {
  const me = s.me;
  const options = me.isAdmin ? TEAM_IDS : inTeamOrder(me.teams ?? []);
  const [roles, setRoles] = useState(() => (options.length === 1 ? [...options] : []));
  const [busy, setBusy] = useState(false);
  const folders = Object.keys(p.teamFolders ?? {}).length > 0;
  const toggle = (r) => setRoles((xs) => (xs.includes(r) ? xs.filter((x) => x !== r) : inTeamOrder([...xs, r])));
  const join = async (e) => {
    e.preventDefault();
    if (!roles.length) return;
    setBusy(true);
    try {
      await api().joinProject(p.id, roles);
      toast(`You joined ${p.name}. Its ${andList(roles)} tasks are now in Tasks.`);
      onClose();
    } catch (err) { toastError(err, 'You weren’t added to the project'); setBusy(false); }
  };
  return html`<${Modal} title=${`Join ${p.name}`} size="narrow" onClose=${onClose}>
    <form onSubmit=${join}>
      <div class="modal-body stack">
        ${options.length ? html`<div class="field"><span id="join-roles">Your roles on this project</span>
          <div class="role-picks" role="group" aria-labelledby="join-roles">${options.map((t) => html`<button type="button" key=${t}
            class=${cx('chip tag pick', roles.includes(t) && 'on')} aria-pressed=${roles.includes(t)} onClick=${() => toggle(t)}>
            <${Icon} name=${roles.includes(t) ? 'check' : teamInfo(t).icon} size=${12} />${t}</button>`)}</div>
          <small>${`Pick at least one. You’ll see the project’s tasks for these roles${folders ? ', and their Drive folders' : ''}. `}${me.isAdmin
            ? 'As an admin, you can pick any role.' : 'You can pick from your usual roles. The project lead or an admin can change them later.'}</small></div>`
          : html`<p>You don’t have a role yet. An admin needs to give you one before you can join a project.</p>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${busy || !roles.length}>${busy ? 'Joining…' : 'Join the team'}</button></div>
    </form>
  </${Modal}>`;
}

const TagChips = ({ tags }) => (tags ?? []).map((t) => html`<span key=${t} class="chip tag"><${Icon} name="tag" size=${11} />${t}</span>`);

function ProjectCard({ s, v, p, progress }) {
  const people = projectPeople(s, p);
  const lead = leadOf(s, p);
  const member = isMember(v, p) && !v.allProjects;
  return html`<article class="proj">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <span class="row" style="gap:6px;flex-wrap:wrap"><span class=${`pstatus ${p.status}`}>${projectStatusLabel(p.status)}</span><${TagChips} tags=${p.tags} /></span>
      ${member && html`<span class="chip team"><${Icon} name="check" size=${12} />You’re on it</span>`}</div>
    <h3><a href=${`#/projects/${encodeURIComponent(p.id)}`}>${p.name}</a></h3>
    ${p.description && html`<p class="desc">${p.description}</p>`}
    ${(p.startDate || p.endDate) && html`<div class="when"><${Icon} name="calendar" size=${15} />${p.startDate ? fmtFull(p.startDate) : '?'} to ${p.endDate ? fmtFull(p.endDate) : '?'}</div>`}
    ${lead && html`<div class="when"><${Icon} name="star" size=${15} />Lead: ${lead.name}</div>`}
    ${(isMember(v, p)) && html`<div><${Progress} value=${Math.round(progress * 100)} total=${100} label="Your role’s tasks done" /><small class="muted">${Math.round(progress * 100)}% of ${v.isAdmin ? 'all' : 'your role’s'} tasks done</small></div>`}
    <div class="foot">
      <span class="row" style="gap:8px">
        <span class="avatars">${people.slice(0, 6).map((u) => html`<${Avatar} key=${u.uid} user=${u} size=${26} primary=${u.uid === p.lead} title=${u.uid === p.lead ? `${nameWithTitle(u)} (lead)` : undefined} />`)}</span>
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
  const canEdit = canEditProject(s, v, p);
  const member = isMember(v, p);
  const tasks = visibleTasks(s, v).filter((t) => t.projectId === p.id);
  const people = projectPeople(s, p);
  const lead = leadOf(s, p);
  const unknown = (p.members ?? []).length - people.length;
  const ms = [...(p.milestones ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  // Portal-made folders are shared by role: admins get the whole folder, members only their roles' folders.
  const portal = isPortalFolder(p);
  const whole = v.viewingAs ? !portal : opensWholeFolder(p, v);
  const myRoles = v.viewingAs ? [v.viewingAs] : rolesOn(p, s.me);
  const folders = TEAMS.map((t) => ({ team: t.id, url: (p.teamFolders ?? {})[t.id] }))
    .filter((f) => f.url && (whole || (member && myRoles.includes(f.team))));
  const mainFolder = p.driveFolderUrl && whole;
  // The design document's images folder is shared with the whole team.
  const designFolder = portal && p.designFolderUrl && (whole || member) ? p.designFolderUrl : null;
  const charter = CHARTER.filter((c) => p[c.key]);
  const links = p.links ?? [];
  const left = p.endDate ? diffDays(p.endDate, now) : null;
  const gddHref = `#/projects/${encodeURIComponent(p.id)}/design`;
  const leading = isLeadOf(s, v, p);
  const del = async () => {
    const n = Object.values(s.tasks).filter((t) => t.projectId === p.id).length;
    const ok = await confirmDialog({ title: `Delete ${p.name}?`, danger: true, confirm: 'Delete project',
      body: `This deletes the project, its ${n} task${n === 1 ? '' : 's'}${p.hasGdd ? ', and its design document' : ''} for everyone. Files in Drive aren’t touched. To keep the history, set the project to Archived instead.` });
    if (!ok) return;
    try { await api().deleteProject(p.id); toast(`${p.name} deleted.`); go('#/projects'); } catch (e) { toastError(e, 'The project wasn’t deleted'); }
  };
  return html`<div class="page">
    <p style="margin-bottom:10px"><a href="#/projects" class="row" style="gap:4px;display:inline-flex"><${Icon} name="left" size=${16} />All projects</a></p>
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px;flex-wrap:wrap"><h1>${p.name}</h1><span class=${`pstatus ${p.status}`}>${projectStatusLabel(p.status)}</span><${TagChips} tags=${p.tags} /></div>
        <p>${p.startDate ? fmtFull(p.startDate) : 'No start date'} to ${p.endDate ? fmtFull(p.endDate) : 'no end date'}${left != null && isLive(p) ? ` · ${left >= 0 ? `${left} days left` : `${-left} days past the end date`}` : ''}</p>
      </div>
      <div class="actions">
        ${member && p.hasGdd && html`<a class="btn secondary" href=${gddHref}><${Icon} name="book" size=${16} />Design document</a>`}
        ${member && html`<a class="btn secondary" href=${`#/tasks/${encodeURIComponent(p.id)}`}><${Icon} name="tasks" size=${16} />Tasks</a>
          <a class="btn secondary" href=${`#/tasks/${encodeURIComponent(p.id)}/gantt`}><${Icon} name="gantt" size=${16} />Gantt</a>`}
        <${JoinButton} s=${s} v=${v} p=${p} />
        ${canEdit && html`<button class="btn secondary" onClick=${onEdit}><${Icon} name="edit" size=${16} />Edit</button>`}
        ${admin && html`<button class="btn danger" onClick=${del}><${Icon} name="trash" size=${16} />Delete</button>`}
      </div>
    </div>
    ${leading && !p.hasGdd && isLive(p) && html`<div class="callout gdd-warn" style="margin-bottom:16px"><${Icon} name="book" size=${16} />
      <span class="grow">${p.name} doesn’t have a design document yet. You’re the lead, so you start it.</span>
      <a class="btn sm primary" href=${gddHref}>Start it</a></div>`}
    <div class="grid dash">
      <div class="stack">
        <section class="card"><h2>Project charter</h2>
          ${p.description ? html`<p style="white-space:pre-wrap">${p.description}</p>` : html`<p class="muted">No description yet.${canEdit ? ' Add one with Edit.' : ''}</p>`}
          ${charter.length > 0 && html`<dl class="charter">${charter.map((c) => html`<div key=${c.key}><dt>${c.label}</dt><dd>${p[c.key]}</dd></div>`)}</dl>`}
        </section>
        <section class="card"><h2>Timeline</h2>
          ${ms.length ? html`<div class="milestones">${ms.map((m) => html`<div class="milestone" key=${m.id}>
            <span class="dia" style=${m.date < now ? 'background:var(--line-strong)' : ''} /><span class="grow"><b>${m.name}</b></span>
            <span class=${cx('nowrap', m.date < now ? 'faint' : 'muted')}>${fmtFull(m.date)}${m.date >= now ? ` · ${inDays(diffDays(m.date, now))}` : ''}</span></div>`)}</div>`
            : html`<p class="muted">No milestones yet.</p>`}
          ${member && tasks.length > 0 && html`<div style="margin-top:16px"><${TeamProgress} tasks=${tasks} /></div>`}
        </section>
      </div>
      <div class="stack">
        <section class="card"><h2>Design document</h2>
          ${p.hasGdd
            ? (member ? html`<p class="muted">What we’re making and why: the concept, pillars, mechanics, art, audio, and plan, in one place.</p>
                <a class="btn secondary" style="margin-top:10px" href=${gddHref}><${Icon} name="book" size=${16} />Open the design document</a>`
              : html`<p class="muted">Join the team to read it.</p>`)
            : leading || (admin && !lead) ? html`<p class="muted">Not started yet.</p><a class="btn primary" style="margin-top:10px" href=${gddHref}><${Icon} name="book" size=${16} />Start it</a>`
            : html`<p class="muted">Not started yet.${lead ? ` ${firstName(lead.name)}, the lead, will start it.` : ' Once the project has a lead, they’ll start it.'}</p>`}
        </section>
        ${(links.length > 0 || canEdit) && html`<section class="card"><h2>Game links</h2>
          ${links.length ? html`<div class="linklist">${links.map((l) => html`<a key=${l.id} href=${l.url} target="_blank" rel="noopener">
            <${Icon} name="external" />${l.title}<small class="muted host">${hostOf(l.url)}</small></a>`)}</div>`
            : html`<p class="muted">No links yet. Add store pages, demos, and builds with Edit.</p>`}
        </section>`}
        <section class="card"><h2>Project files</h2>
          <div class="linklist">
            ${mainFolder && html`<a href=${p.driveFolderUrl} target="_blank" rel="noopener"><${Icon} name="drive" />Project Drive folder</a>`}
            ${designFolder && html`<a href=${designFolder} target="_blank" rel="noopener"><${Icon} name="image" />Design document images</a>`}
            ${(p.files ?? []).map((f) => html`<a key=${f.id} href=${f.url} target="_blank" rel="noopener"><${Icon} name="link" />${f.name}</a>`)}
            ${!mainFolder && !designFolder && !(p.files ?? []).length && !folders.length && html`<p class="muted">No files linked yet.${admin && !autoDriveAvailable() ? ' Add them with Edit.' : ''}</p>`}
          </div>
          <${DriveStatus} s=${s} v=${v} p=${p} admin=${admin} />
          ${folders.length > 0 && html`<h3 class="label" style="margin:16px 0 8px">${whole ? 'Team folders' : folders.length === 1 ? 'Your role’s folder' : 'Your roles’ folders'}</h3>
            <div class="linklist">${folders.map((f) => html`<a key=${f.team} href=${f.url} target="_blank" rel="noopener"><${Icon} name=${teamInfo(f.team).icon} />${f.team}</a>`)}</div>`}
        </section>
        <section class="card"><h2>Team <span class="count">${(p.members ?? []).length}</span></h2>
          ${people.length ? html`<div class="people-list">${people.map((u) => {
            const isLead = u.uid === p.lead;
            const roles = rolesOn(p, u);
            return html`<div class=${cx('person', isLead && 'lead')} key=${u.uid}><${Avatar} user=${u} size=${32} primary=${isLead} />
              <div class="grow"><div class="row" style="gap:6px;flex-wrap:wrap"><b>${u.name}</b>${isLead && html`<span class="chip lead"><${Icon} name="star" size=${11} />Lead</span>`}</div>
                <small class="muted">${[u.title, roles.join(', ') || 'No role yet'].filter(Boolean).join(' · ')}</small></div></div>`;
          })}</div>
          ${lead && html`<p class="hint" style="margin-top:10px">Questions about ${p.name}? Start with ${firstName(lead.name)}, the project lead.</p>`}`
          : html`<p class="muted">Nobody has joined yet.</p>`}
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
      <p class="hint" style="margin-top:6px">Makes a folder for this project in your Google Drive, with a subfolder for each role. Each member gets their roles’ folders, and admins get the whole folder.</p></div>`;
  }
  if (!isPortalFolder(p)) return null;
  const owner = p.driveOwner === v.uid;
  if (!v.allProjects && isMember(v, p) && waitingForAccess(p, v.uid, rolesOn(p, s.me))) {
    return html`<p class="hint" style="margin-top:10px">${folderOwnerName(s, p)} hasn’t shared your role’s folder with you yet. They’ll see a reminder in the portal.</p>`;
  }
  if (!admin) return null;
  const behind = pendingCount(accessChanges(p, s));
  return html`<p class="hint" style="margin-top:10px">${owner
    ? `In your Google Drive. Admins have the whole folder, and each member has their roles’ folders.${behind ? ` Sharing for ${behind} ${behind === 1 ? 'person is' : 'people is'} waiting.` : ''}`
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

// Admins set the order everyone sees projects in. Finished projects always come after active ones, so
// each group is ordered on its own. Drag a row by its handle, or use the arrows (phones and keyboards).
function ProjectReorder({ projects, onDone }) {
  const [lists, setLists] = useState(() => ({ live: projects.filter(isLive), done: projects.filter((p) => !isLive(p)) }));
  const [drag, setDrag] = useState(null);             // { key, id } while dragging
  const [busy, setBusy] = useState(false);
  const move = (key, from, to) => setLists((l) => {
    const xs = [...l[key]];
    const [x] = xs.splice(from, 1);
    xs.splice(to, 0, x);
    return { ...l, [key]: xs };
  });
  const save = async () => {
    setBusy(true);
    try {
      await api().reorderProjects([...lists.live, ...lists.done].map((p) => p.id));
      toast('Project order saved. Everyone sees projects in this order.');
      onDone();
    } catch (e) { toastError(e, 'The order wasn’t saved'); setBusy(false); }
  };
  const group = (key, title) => lists[key].length > 0 && html`<section class="card"><h2>${title}</h2>
    <ol class="reorder">${lists[key].map((p, i) => html`<li key=${p.id} draggable="true" class=${cx(drag?.id === p.id && 'dragging')}
      onDragStart=${(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); setDrag({ key, id: p.id }); }}
      onDragOver=${(e) => {
        if (drag?.key !== key) return;
        e.preventDefault();
        const from = lists[key].findIndex((x) => x.id === drag.id);
        if (from !== i) move(key, from, i);
      }}
      onDrop=${(e) => e.preventDefault()} onDragEnd=${() => setDrag(null)}>
      <span class="grip" aria-hidden="true"><${Icon} name="grip" size=${18} /></span>
      <span class="num">${i + 1}</span>
      <span class="grow name"><b>${p.name}</b><span class=${`pstatus ${p.status}`}>${projectStatusLabel(p.status)}</span></span>
      <button type="button" class="btn icon ghost" disabled=${i === 0} onClick=${() => move(key, i, i - 1)} aria-label=${`Move ${p.name} up`}><${Icon} name="up" size=${16} /></button>
      <button type="button" class="btn icon ghost" disabled=${i === lists[key].length - 1} onClick=${() => move(key, i, i + 1)} aria-label=${`Move ${p.name} down`}><${Icon} name="down" size=${16} /></button>
    </li>`)}</ol></section>`;
  return html`<div class="page-head">
      <div><h1>Reorder projects</h1><p>Drag projects, or use the arrows, to set the order everyone sees them in across the portal. Finished projects always come after active ones.</p></div>
      <div class="actions"><button class="btn ghost" onClick=${onDone} disabled=${busy}>Cancel</button>
        <button class="btn primary" onClick=${save} disabled=${busy}>${busy ? 'Saving…' : 'Save order'}</button></div>
    </div>
    <div class="stack">${group('live', 'Active')}${group('done', 'Finished')}</div>`;
}

// Admins edit everything. A project's lead edits it too, except: they can't take people who were already
// on the team off it, add new tags, or change its Drive folders.
function ProjectEditor({ s, p, onClose }) {
  const isNew = !p.id;
  const asAdmin = !!s.me.isAdmin;
  const auto = autoDriveAvailable();
  const portalFolder = isPortalFolder(p);
  const knownTags = s.config.projectTags ?? [];
  const onTeam = new Set(p.members ?? []);
  const [d, setD] = useState(() => ({
    name: p.name ?? '', description: p.description ?? '', status: p.status ?? 'planning', startDate: p.startDate ?? '', endDate: p.endDate ?? '',
    ...Object.fromEntries(CHARTER.map((c) => [c.key, p[c.key] ?? ''])),
    tags: [...(p.tags ?? [])],
    driveFolderUrl: p.driveFolderUrl ?? '', teamFolders: { ...(p.teamFolders ?? {}) },
    milestones: (p.milestones ?? []).map((m) => ({ ...m })), files: (p.files ?? []).map((f) => ({ ...f })),
    links: (p.links ?? []).map((l) => ({ ...l })),
    members: [...(p.members ?? [])],
    // Each member's roles here: what an admin set before, or else their usual roles.
    roles: Object.fromEntries((p.members ?? []).map((uid) => [uid, [...rolesOn(p, s.users[uid])]])),
    lead: p.lead ?? null,
  }));
  // New projects get portal-made Drive folders unless this is turned off. Pasted links are the fallback.
  const [makeFolder, setMakeFolder] = useState(isNew && auto);
  const [manualLinks, setManualLinks] = useState(asAdmin && !portalFolder && !(isNew && auto));
  const [newTag, setNewTag] = useState('');
  const [busy, setBusy] = useState('');
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const byName = (a, b) => (a.name ?? '').localeCompare(b.name ?? '');
  const memberRows = d.members.map((uid) => s.users[uid]).filter(Boolean).sort(byName);
  const addable = Object.values(s.users).filter((u) => u.status === 'active' && !d.members.includes(u.uid)).sort(byName);
  const allTags = [...new Set([...knownTags, ...(p.tags ?? []), ...d.tags])];
  const handingOver = !asAdmin && d.lead !== s.me.uid;
  useEffect(() => { if (auto) preloadDrive(); }, []);

  const addMember = (uid) => {
    const u = s.users[uid];
    if (!u) return;
    setD((x) => ({ ...x, members: [...x.members, uid], roles: { ...x.roles, [uid]: [...(u.teams ?? [])] } }));
  };
  const removeMember = (uid) => setD((x) => {
    const roles = { ...x.roles };
    delete roles[uid];
    // A lead can only remove people they just added. If one of them was about to become lead, it stays with the lead.
    return { ...x, members: x.members.filter((m) => m !== uid), roles, lead: x.lead === uid ? (asAdmin ? null : s.me.uid) : x.lead };
  });
  const toggleRole = (uid, role) => setD((x) => {
    const have = x.roles[uid] ?? [];
    return { ...x, roles: { ...x.roles, [uid]: have.includes(role) ? have.filter((r) => r !== role) : inTeamOrder([...have, role]) } };
  });
  const toggleTag = (t) => set({ tags: d.tags.includes(t) ? d.tags.filter((x) => x !== t) : [...d.tags, t] });
  const addTag = () => {
    const name = newTag.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!name) return;
    const existing = allTags.find((t) => t.toLowerCase() === name.toLowerCase());
    const t = existing ?? name;
    if (!d.tags.includes(t)) set({ tags: [...d.tags, t] });
    setNewTag('');
  };

  const save = (e) => {
    e.preventDefault();
    if (!d.name.trim()) { toast('Give the project a name.', 'error'); return; }
    if (d.startDate && d.endDate && d.endDate < d.startDate) { toast('The end date is before the start date.', 'error'); return; }
    const folderLinks = manualLinks ? [d.driveFolderUrl, ...Object.values(d.teamFolders)] : [];
    const badLink = [...folderLinks, ...d.files.map((f) => f.url), ...d.links.map((l) => l.url)].find((u) => u && u.trim() && !safeUrl(u));
    if (badLink) { toast(`“${badLink}” isn’t a full link. Links start with https://`, 'error'); return; }
    const roleless = memberRows.filter((u) => !(d.roles[u.uid] ?? []).length);
    if (roleless.length) { toast(`Give ${andList(roleless.map((u) => u.name))} at least one role on this project.`, 'error'); return; }
    // Roles are saved only where they differ from a person's usual roles, so changing someone's usual
    // roles (Admin → People) carries through to every project where nobody set them differently.
    const roles = {};
    for (const uid of d.members) {
      const u = s.users[uid];
      const r = u ? inTeamOrder(d.roles[uid] ?? []) : p.roles?.[uid];
      if (r && !(u && sameRoles(r, u.teams ?? []))) roles[uid] = r;
    }
    const data = {
      name: d.name.trim(), description: d.description.trim(), status: d.status, startDate: d.startDate || null, endDate: d.endDate || null,
      ...Object.fromEntries(CHARTER.map((c) => [c.key, d[c.key].trim()])),
      tags: d.tags,
      milestones: d.milestones.filter((m) => m.name.trim() && m.date).map((m) => ({ id: m.id, name: m.name.trim(), date: m.date })),
      files: d.files.filter((f) => f.url.trim()).map((f) => ({ id: f.id, name: f.name.trim() || 'File', url: f.url.trim() })),
      links: d.links.filter((l) => l.url.trim()).map((l) => ({ id: l.id, title: l.title.trim() || hostOf(l.url.trim()) || 'Link', url: safeUrl(l.url) })),
      members: d.members, roles, lead: d.lead && d.members.includes(d.lead) ? d.lead : null,
    };
    if (isNew) {
      const orders = Object.values(s.projects).map((x) => x.order).filter(Number.isFinite);
      data.order = orders.length ? Math.max(...orders) + 1 : 0;
    }
    if (manualLinks) {
      Object.assign(data, {
        driveFolderUrl: d.driveFolderUrl.trim(),
        teamFolders: Object.fromEntries(Object.entries(d.teamFolders).map(([k, u]) => [k, u.trim()]).filter(([, u]) => u)),
      });
      // Switching a portal-made folder to pasted links: stop managing the old folder.
      if (portalFolder) Object.assign(data, { driveFolderId: null, teamFolderIds: null, driveOwner: null, driveShares: null });
    }
    // Drive changes this save needs. Google's sign-in window must open in this click, before any await.
    const mine = asAdmin && auto && portalFolder && !manualLinks && p.driveOwner === s.me.uid;
    const sharing = mine && pendingCount(accessChanges({ ...p, members: data.members, roles: data.roles }, s)) > 0;
    const driveWork = isNew ? makeFolder : mine && (data.name !== p.name || sharing);
    const tokP = driveWork ? connectDrive() : null;
    if (handingOver) {
      const next = nameOf(s, data.lead);
      confirmDialog({ title: `Make ${next} the project lead?`, confirm: 'Hand over the lead',
        body: `You’ll stay on the team, but after this only ${firstName(next)} and admins can edit ${data.name}.` })
        .then((ok) => { if (ok) finish(data, tokP); });
      return;
    }
    finish(data, tokP);
  };

  const finish = async (data, tokP) => {
    setBusy('Saving…');
    let id = p.id;
    try {
      if (isNew) id = await api().createProject(data);
      else await api().updateProject(p.id, data);
    } catch (err) { toastError(err, 'The project wasn’t saved'); setBusy(''); return; }
    const added = data.tags.filter((t) => !knownTags.includes(t));
    if (added.length && asAdmin) {
      try { await api().updateConfig({ projectTags: [...knownTags, ...added] }); } catch (err) { toastError(err, 'The new tag wasn’t added to the tag list'); }
    }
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
    if (!tokP || driveOk) toast(isNew ? `${data.name} created${driveOk ? ', with its Drive folders' : ''}.` : handingOver ? `Project saved. ${nameOf(s, data.lead)} is now the project lead.` : 'Project saved.');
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
  const links = listEdit('links', { title: '', url: '' });
  const folderFollows = makeFolder || (portalFolder && !manualLinks);

  const pasteLinks = html`
    <label class="field"><span>Project Drive folder</span>
      <input class="input" placeholder="https://drive.google.com/drive/folders/…" value=${d.driveFolderUrl} onInput=${(e) => set({ driveFolderUrl: e.target.value })} />
      <small>${d.driveFolderUrl && !driveId(d.driveFolderUrl) ? 'That doesn’t look like a Drive folder link.' : 'Each team’s uploads go to its own subfolder below, or here if a team has none.'}</small></label>
    <details open=${Object.keys(p.teamFolders ?? {}).length > 0}><summary class="label" style="cursor:pointer;margin-bottom:8px">Team subfolders</summary>
      <div class="grid two">${TEAM_IDS.map((t) => html`<label class="field" key=${t}><span>${t}</span>
        <input class="input" placeholder="Drive folder link" value=${d.teamFolders[t] ?? ''} onInput=${(e) => set({ teamFolders: { ...d.teamFolders, [t]: e.target.value } })} /></label>`)}</div>
    </details>`;

  let driveFields;
  if (!asAdmin) {
    const owner = isPortalFolder(p) ? folderOwnerName(s, p) : null;
    driveFields = html`<div class="field"><span>Drive</span>
      <p class="muted">${p.driveFolderUrl
        ? `Only admins change this project’s Drive folders.${owner ? ` People you add get their roles’ folders the next time ${owner} uses the portal.` : ''}`
        : 'Only admins set up a project’s Drive folders.'}</p></div>`;
  } else if (isNew && auto) {
    driveFields = html`<div class="field"><span>Drive</span>
      <${Switch} checked=${makeFolder} onChange=${(on) => { setMakeFolder(on); setManualLinks(!on); }} title="Create a Drive folder for this project">
        Makes a folder in your Google Drive with a subfolder for each role and links them here. Each member gets their roles’ folders, and admins get the whole folder. People who join later get access too.</${Switch}></div>
      ${!makeFolder && pasteLinks}`;
  } else if (portalFolder && !manualLinks) {
    driveFields = html`<div class="field"><span>Drive</span>
      <div class="callout ok"><${Icon} name="drive" size=${16} /><span>${`The portal made this project’s folders in ${p.driveOwner === s.me.uid ? 'your' : `${nameOf(s, p.driveOwner)}’s`} Google Drive. Each member gets their roles’ folders, and admins get the whole folder. `}
        <a href=${p.driveFolderUrl} target="_blank" rel="noopener">Open the folder</a></span></div>
      <small><button type="button" class="btn sm ghost" style="padding-left:0" onClick=${() => setManualLinks(true)}>Use pasted folder links instead</button></small></div>`;
  } else {
    driveFields = pasteLinks;
  }

  return html`<${Modal} title=${isNew ? 'New project' : `Edit ${p.name}`} size="mid" onClose=${onClose}>
    <form onSubmit=${save}>
      <div class="modal-body stack">
        <label class="field"><span>Name</span><input class="input" value=${d.name} onInput=${(e) => set({ name: e.target.value })} required autofocus /></label>
        <div class="grid three">
          <label class="field"><span>Status</span><select class="input" value=${d.status} onChange=${(e) => set({ status: e.target.value })}>
            ${PROJECT_STATUSES.map((st) => html`<option value=${st.id}>${st.label}</option>`)}</select></label>
          <label class="field"><span>Start</span><input class="input" type="date" value=${d.startDate} onChange=${(e) => set({ startDate: e.target.value })} /></label>
          <label class="field"><span>End</span><input class="input" type="date" value=${d.endDate} onChange=${(e) => set({ endDate: e.target.value })} /></label>
        </div>
        <div class="field"><span>Tags</span>
          <div class="tag-picks">${allTags.map((t) => html`<button type="button" key=${t} class=${cx('chip tag pick', d.tags.includes(t) && 'on')}
            aria-pressed=${d.tags.includes(t)} onClick=${() => toggleTag(t)}><${Icon} name=${d.tags.includes(t) ? 'check' : 'tag'} size=${12} />${t}</button>`)}
            ${!asAdmin && !allTags.length && html`<span class="muted">No tags yet.</span>`}
            ${asAdmin && html`<span class="new-tag"><input class="input" placeholder="New tag" maxlength="30" value=${newTag} aria-label="New tag name"
              onInput=${(e) => setNewTag(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
              <button type="button" class="btn sm secondary" onClick=${addTag} disabled=${!newTag.trim()}>Add</button></span>`}</div>
          <small>${asAdmin ? 'New tags join the tag list for every project.' : 'Admins make the tag list.'}</small></div>

        <h3 class="form-section">Charter</h3>
        <label class="field"><span>Description</span><textarea class="input" rows="3" value=${d.description} onInput=${(e) => set({ description: e.target.value })} /></label>
        <div class="grid two">${CHARTER.map((c) => html`<label class="field" key=${c.key}><span>${c.label}</span>
          <input class="input" placeholder=${c.hint} value=${d[c.key]} onInput=${(e) => set({ [c.key]: e.target.value })} /></label>`)}</div>
        <div class="field"><span>Milestones</span><div class="edit-list">
          ${d.milestones.map((m) => html`<div class="row" key=${m.id}>
            <input class="input" placeholder="Milestone" value=${m.name} onInput=${(e) => ms.update(m.id, { name: e.target.value })} aria-label="Milestone name" />
            <input class="input" type="date" style="flex:0 0 170px" value=${m.date} onChange=${(e) => ms.update(m.id, { date: e.target.value })} aria-label="Milestone date" />
            <button type="button" class="btn icon ghost" onClick=${() => ms.remove(m.id)} aria-label="Remove milestone"><${Icon} name="x" size=${16} /></button></div>`)}
          <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${ms.add}><${Icon} name="plus" size=${14} />Add milestone</button></div></div>

        <h3 class="form-section">Team</h3>
        <div class="field"><span>People and roles</span>
          <div class="member-rows">${memberRows.map((u) => {
            const isLead = d.lead === u.uid;
            const roles = d.roles[u.uid] ?? [];
            return html`<div class=${cx('member-row', isLead && 'lead')} key=${u.uid}>
              <div class="who"><${Avatar} user=${u} size=${28} /><b>${u.name}</b>${u.title && html`<small class="muted">${u.title}</small>`}${isLead && html`<span class="chip lead"><${Icon} name="star" size=${11} />Lead</span>`}
                <span class="grow" />
                <button type="button" class=${cx('btn icon ghost lead-toggle', isLead && 'on')} aria-pressed=${isLead}
                  onClick=${() => { if (!isLead) set({ lead: u.uid }); else if (asAdmin) set({ lead: null }); }}
                  title=${isLead ? 'Project lead' : 'Make project lead'}
                  aria-label=${isLead ? `${u.name} is the project lead` : `Make ${u.name} the project lead`}><${Icon} name="star" size=${16} /></button>
                ${(asAdmin || !onTeam.has(u.uid)) && html`<button type="button" class="btn icon ghost" onClick=${() => removeMember(u.uid)} aria-label=${`Remove ${u.name} from the project`}><${Icon} name="x" size=${16} /></button>`}</div>
              <div class="role-picks" role="group" aria-label=${`${u.name}’s roles on this project`}>${TEAM_IDS.map((t) => html`<button type="button" key=${t}
                class=${cx('chip tag pick', roles.includes(t) && 'on')} aria-pressed=${roles.includes(t)} onClick=${() => toggleRole(u.uid, t)}>
                <${Icon} name=${teamInfo(t).icon} size=${12} />${t}</button>`)}</div>
            </div>`;
          })}
          ${!memberRows.length && html`<p class="muted">Nobody is on this project yet.</p>`}</div>
          ${addable.length > 0 && html`<select class="input add-person" value="" aria-label="Add a person to the project" onChange=${(e) => { addMember(e.target.value); e.target.value = ''; }}>
            <option value="">Add a person…</option>${addable.map((u) => html`<option key=${u.uid} value=${u.uid}>${u.name}${u.title ? `, ${u.title}` : ''}${(u.teams ?? []).length ? ` (${u.teams.join(', ')})` : ''}</option>`)}</select>`}
          <small>${asAdmin
            ? `Roles decide which tasks${folderFollows ? ' and Drive folders' : ''} each person gets on this project. They start as each person’s usual roles. The star marks the project lead, who can edit the project too and is listed first so people know who to ask. People can also join or leave on their own, picking from their usual roles.`
            : `Roles decide which tasks${portalFolder ? ' and Drive folders' : ''} each person gets on this project. People you add start with their usual roles. Only admins can take someone off the project. To hand the lead to someone else, select the star next to their name.`}</small></div>

        <h3 class="form-section">Links and files</h3>
        <div class="field"><span>Game links</span><div class="edit-list">
          ${d.links.map((l) => html`<div class="row" key=${l.id}>
            <input class="input" placeholder="Title (e.g. Steam page)" value=${l.title} onInput=${(e) => links.update(l.id, { title: e.target.value })} aria-label="Link title" />
            <input class="input" style="flex:2" placeholder="https://store.steampowered.com/…" value=${l.url} onInput=${(e) => links.update(l.id, { url: e.target.value })} aria-label="Link" />
            <button type="button" class="btn icon ghost" onClick=${() => links.remove(l.id)} aria-label="Remove link"><${Icon} name="x" size=${16} /></button></div>`)}
          <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${links.add}><${Icon} name="plus" size=${14} />Add a link</button></div>
          <small>Store pages, demos, and builds, such as itch.io, Steam, or Google Play. Everyone can see these.</small></div>
        ${driveFields}
        <div class="field"><span>Project management files</span><div class="edit-list">
          ${d.files.map((f) => html`<div class="row" key=${f.id}>
            <input class="input" placeholder="Name (e.g. Roadmap)" value=${f.name} onInput=${(e) => files.update(f.id, { name: e.target.value })} aria-label="File name" />
            <input class="input" style="flex:2" placeholder="https://docs.google.com/…" value=${f.url} onInput=${(e) => files.update(f.id, { url: e.target.value })} aria-label="File link" />
            <button type="button" class="btn icon ghost" onClick=${() => files.remove(f.id)} aria-label="Remove file"><${Icon} name="x" size=${16} /></button></div>`)}
          <button type="button" class="btn sm secondary" style="justify-self:start" onClick=${files.add}><${Icon} name="plus" size=${14} />Add a file link</button></div></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn primary" disabled=${!!busy}>${busy || (isNew ? 'Create project' : 'Save project')}</button></div>
    </form>
  </${Modal}>`;
}
