// Dashboards. Each role (team) gets its own: the person's work for that team, the team's unclaimed
// tasks, and widgets that fit the role (Drive folders and files to deliver for art and audio, review
// queues for writers and programmers, project timelines for business administration). Admins get a
// studio-wide overview.
import { html, useState } from '../../vendor/preact-htm.js';
import { teamInfo, isOpen, statusLabel, TEAMS, projectStatusLabel } from '../lib/constants.js';
import { today, addDays, startOfWeek, dueText, fmt, fmtFull, fmtAgo, diffDays } from '../lib/dates.js';
import { storageGet, storageSet, firstName, cx, andList } from '../lib/util.js';
import {
  visibleTasks, visibleUsers, workProjects, userOf, nameOf, isMine, mySubtasks, isUnassigned, isOverdue, owesFile, rolesOn,
  sortTasks, teamFolder, subtaskProgress, isMember, allProjectsSorted, isLeadOf, isLive,
} from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Avatars, StatusChip, Due, Empty, Progress, go } from '../ui/components.js';
import { closeTask, setStatus, takeTask, toggleSubtask } from '../actions.js';

export function Dashboard({ s, v }) {
  const roles = v.teams;
  const key = `csPortalRole:${v.uid}`;
  const [pick, setPick] = useState(() => storageGet(key, null));
  const showOverview = v.isAdmin;
  const tabs = [...(showOverview ? ['__studio'] : []), ...roles];
  const current = tabs.includes(pick) ? pick : tabs[0];
  const choose = (r) => { setPick(r); storageSet(key, r); };
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return html`<div class="page">
    <div class="hello"><div>
      <h1>${greet}, <em>${firstName(s.me.name)}</em>.</h1>
      <p class="sub">${fmtFull(today())} · ${v.viewingAs ? `Viewing as ${v.viewingAs}` : [...roles, v.isAdmin ? 'Admin' : null].filter(Boolean).join(', ') || 'No team yet'}</p>
    </div></div>
    <${DesignDocReminders} s=${s} v=${v} />
    ${tabs.length > 1 && html`<div class="role-tabs" role="tablist" aria-label="Dashboards">
      ${tabs.map((r) => html`<button key=${r} role="tab" aria-selected=${r === current} class=${r === current ? 'on' : ''} onClick=${() => choose(r)}>
        <${Icon} name=${r === '__studio' ? 'shield' : teamInfo(r).icon} size=${16} />${r === '__studio' ? 'Studio overview' : r}</button>`)}
    </div>`}
    ${!current ? html`<div class="card"><${Empty} title="You’re not on a team yet">An admin will add you to your team soon. Your dashboard fills in once they do.</${Empty}></div>`
      : current === '__studio' ? html`<${StudioOverview} s=${s} v=${v} />`
      : html`<${RoleDashboard} key=${current} s=${s} v=${v} role=${current} />`}
  </div>`;
}

// Leads see which of their projects still need a design document. Admins see projects without a lead,
// since nobody is writing those projects' design documents.
function DesignDocReminders({ s, v }) {
  if (v.viewingAs) return null;
  const live = allProjectsSorted(s).filter(isLive);
  const mine = live.filter((p) => isLeadOf(s, v, p) && !p.hasGdd);
  const leadless = v.isAdmin ? live.filter((p) => !(p.lead && (p.members ?? []).includes(p.lead))) : [];
  if (!mine.length && !leadless.length) return null;
  const href = (p) => `#/projects/${encodeURIComponent(p.id)}`;
  return html`<div class="reminders">
    ${mine.map((p) => html`<div class="callout gdd-warn" key=${p.id}><${Icon} name="book" size=${16} />
      <span class="grow"><b>${p.name}</b> doesn’t have a design document yet. You’re its lead, so you start it.</span>
      <a class="btn sm primary" href=${`${href(p)}/design`}>Start it</a></div>`)}
    ${leadless.length > 0 && html`<div class="callout"><${Icon} name="star" size=${16} />
      <span class="grow">${leadless.length === 1 ? html`<a href=${href(leadless[0])}><b>${leadless[0].name}</b></a> doesn’t have a lead` : html`${andList(leadless.map((p) => p.name))} don’t have leads`},
        so nobody is writing ${leadless.length === 1 ? 'its design document' : 'their design documents'}. Pick a lead with Edit on the project page.</span></div>`}
  </div>`;
}

function RoleDashboard({ s, v, role }) {
  const info = teamInfo(role);
  const now = today();
  const weekEnd = addDays(startOfWeek(now), 6);
  const all = visibleTasks(s, v).filter((t) => t.team === role);
  const projects = workProjects(s, v);
  const liveIds = new Set(projects.map((p) => p.id));
  const live = all.filter((t) => liveIds.has(t.projectId));
  const mine = sortTasks(live.filter((t) => isOpen(t) && (isMine(t, v.uid) || mySubtasks(t, v.uid).some((x) => !x.done))), 'due');
  const queue = sortTasks(live.filter((t) => isOpen(t) && isUnassigned(t)), 'due');
  const dueWeek = mine.filter((t) => t.dueDate && t.dueDate >= now && t.dueDate <= weekEnd);
  const overdue = mine.filter((t) => isOverdue(t, now));
  // Teammates in this role: people with it on the viewer's projects (or as their usual role).
  const roleProjects = projects.filter((p) => v.rolesOn(p).includes(role));
  const teammates = visibleUsers(s, v).filter((u) => u.status === 'active'
    && (roleProjects.some((p) => (p.members ?? []).includes(u.uid) && rolesOn(p, u).includes(role)) || (u.teams ?? []).includes(role)));

  const widgets = {
    files: () => html`<${Card} title=${`${cap(info.deliverable)} to deliver`} count=${mine.filter(owesFile).length}>
      ${mine.filter(owesFile).length ? html`<div class="mini">${mine.filter(owesFile).map((t) => html`<${MiniTask} key=${t.id} s=${s} t=${t} extra=${html`<span class="chip need">Needs file</span>`} />`)}</div>`
        : html`<${Empty} title="Nothing waiting on a file">Tasks that need ${info.deliverable} in Drive before they can close show up here.</${Empty}>`}
    </${Card}>`,
    folders: () => {
      const links = roleProjects.map((p) => ({ p, url: teamFolder(p, role) })).filter((x) => x.url);
      return html`<${Card} title=${`${role} Drive folders`}>
        ${links.length ? html`<div class="folder-links">${links.map(({ p, url }) => html`<a key=${p.id} href=${url} target="_blank" rel="noopener">
          <${Icon} name="drive" />${p.name}<span class="grow" /><${Icon} name="external" size=${14} /></a>`)}</div>`
          : html`<${Empty} title="No folders yet">An admin adds each project’s Drive folders on its project page.</${Empty}>`}
      </${Card}>`;
    },
    review: () => {
      const list = sortTasks(live.filter((t) => t.status === 'review'), 'due');
      return html`<${Card} title="In review" count=${list.length}>
        ${list.length ? html`<div class="mini">${list.slice(0, 8).map((t) => html`<${MiniTask} key=${t.id} s=${s} t=${t} who />`)}</div>`
          : html`<${Empty} title="Nothing in review">Work marked “In review” on the ${role} team shows up here.</${Empty}>`}
      </${Card}>`;
    },
    doing: () => {
      const list = sortTasks(live.filter((t) => t.status === 'doing'), 'due');
      return html`<${Card} title="In progress on the team" count=${list.length}>
        ${list.length ? html`<div class="mini">${list.slice(0, 8).map((t) => html`<${MiniTask} key=${t.id} s=${s} t=${t} who />`)}</div>`
          : html`<${Empty} title="Nothing in progress" />`}
      </${Card}>`;
    },
    milestones: () => {
      const ms = projects.flatMap((p) => (p.milestones ?? []).map((m) => ({ ...m, p }))).filter((m) => m.date >= now && diffDays(m.date, now) <= 60).sort((a, b) => a.date.localeCompare(b.date));
      return html`<${Card} title="Upcoming milestones">
        ${ms.length ? html`<div class="milestones">${ms.slice(0, 6).map((m) => html`<div class="milestone" key=${m.p.id + m.id}>
          <span class="dia" /><span class="grow"><b>${m.name}</b> <span class="muted">· ${m.p.name}</span></span><span class="muted nowrap">${dueText(m.date, now)}</span></div>`)}</div>`
          : html`<${Empty} title="No milestones in the next 60 days" />`}
      </${Card}>`;
    },
    timelines: () => html`<${Card} title="Your projects">
      ${projects.length ? html`<div class="stack" style="gap:12px">${projects.map((p) => {
        const pts = visibleTasks(s, v).filter((t) => t.projectId === p.id && t.team === role);
        const done = pts.filter((t) => t.status === 'done').length;
        const left = p.endDate ? diffDays(p.endDate, now) : null;
        return html`<a key=${p.id} href=${`#/projects/${encodeURIComponent(p.id)}`} style="text-decoration:none;color:inherit;display:grid;gap:5px">
          <span class="row" style="justify-content:space-between"><b>${p.name}</b><span class="muted" style="font-size:.85rem">${left == null ? projectStatusLabel(p.status) : left >= 0 ? `${left} days left` : `Ended ${fmt(p.endDate)}`}</span></span>
          <${Progress} value=${done} total=${pts.length} label=${`${p.name}: ${done} of ${pts.length} ${role} tasks done`} />
          <small class="muted">${done} of ${pts.length} ${role} tasks done${p.endDate ? ` · ends ${fmtFull(p.endDate)}` : ''}</small></a>`;
      })}</div>` : html`<${Empty} title="No projects yet"><a href="#/projects">Browse projects</a></${Empty}>`}
    </${Card}>`,
  };

  return html`
    <div class="role-hero">
      <div class="ic"><${Icon} name=${info.icon} size=${28} /></div>
      <div><h2>${role} dashboard</h2><p>${info.focus}. ${projects.length ? `You’re on ${projects.length} project${projects.length === 1 ? '' : 's'}.` : ''}</p></div>
    </div>
    <div class="tiles">
      <a class="tile" href=${`#/tasks?assignee=me&status=open&team=${encodeURIComponent(role)}`}><div class="n">${mine.length}</div><div class="l">Your open ${role} tasks</div></a>
      <a class="tile" href="#/planner"><div class="n">${dueWeek.length}</div><div class="l">Due this week</div></a>
      <a class=${cx('tile', overdue.length && 'alert')} href=${`#/tasks?assignee=me&due=overdue&status=open&team=${encodeURIComponent(role)}`}><div class="n">${overdue.length}</div><div class="l">Overdue</div></a>
      <a class="tile" href=${`#/tasks?assignee=unassigned&status=open&team=${encodeURIComponent(role)}`}><div class="n">${queue.length}</div><div class="l">Unassigned on the team</div></a>
    </div>
    <div class="grid dash">
      <div class="stack">
        <${Card} title="Up next for you" count=${mine.length} action=${html`<a href="#/planner" class="hint">Open planner</a>`}>
          ${mine.length ? html`<div class="mini">${mine.slice(0, 8).map((t) => html`<${MyTask} key=${t.id} s=${s} v=${v} t=${t} />`)}</div>`
            : html`<${Empty} title="You’re all caught up">Nothing assigned to you on the ${role} team. Grab something from the team queue.</${Empty}>`}
        </${Card}>
        <${Card} title="Team queue: nobody’s on these yet" count=${queue.length}>
          ${queue.length ? html`<div class="mini">${queue.slice(0, 8).map((t) => html`<${MiniTask} key=${t.id} s=${s} t=${t}
            extra=${html`<button class="btn sm secondary" onClick=${() => takeTask(t)}>Take it</button>`} />`)}</div>`
            : html`<${Empty} title="The queue is empty">Every open ${role} task has an owner.</${Empty}>`}
        </${Card}>
        ${info.widgets.slice(0, 1).map((w) => html`<div key=${w}>${widgets[w]()}</div>`)}
      </div>
      <div class="stack">
        ${info.widgets.slice(1).map((w) => html`<div key=${w}>${widgets[w]()}</div>`)}
        <${Card} title=${`${info.plural} team`} count=${teammates.length}>
          <${Workload} s=${s} people=${teammates} tasks=${live} />
        </${Card}>
      </div>
    </div>`;
}

function StudioOverview({ s, v }) {
  const now = today();
  const tasks = visibleTasks(s, v);
  const live = allProjectsSorted(s).filter((p) => ['active', 'planning', 'paused'].includes(p.status));
  const liveIds = new Set(live.map((p) => p.id));
  const open = tasks.filter((t) => isOpen(t) && liveIds.has(t.projectId));
  const overdue = sortTasks(open.filter((t) => isOverdue(t, now)), 'due');
  const unassigned = open.filter(isUnassigned);
  const pending = Object.values(s.users).filter((u) => u.status === 'pending');
  const recent = tasks.filter((t) => t.status === 'done' && t.completedAt).sort((a, b) => b.completedAt - a.completedAt).slice(0, 6);
  const active = live.filter((p) => p.status === 'active');
  return html`
    <div class="tiles">
      <a class=${cx('tile', pending.length && 'alert')} href="#/admin"><div class="n">${pending.length}</div><div class="l">Waiting for approval</div></a>
      <a class="tile" href="#/analytics"><div class="n">${open.length}</div><div class="l">Open tasks</div></a>
      <a class=${cx('tile', overdue.length && 'alert')} href="#/analytics"><div class="n">${overdue.length}</div><div class="l">Overdue</div></a>
      <a class="tile" href="#/analytics"><div class="n">${unassigned.length}</div><div class="l">Unassigned</div></a>
    </div>
    <div class="grid dash">
      <div class="stack">
        ${pending.length > 0 && html`<${Card} title="New people waiting for access" count=${pending.length} action=${html`<a href="#/admin" class="hint">Review in Admin</a>`}>
          <div class="mini">${pending.map((u) => html`<a class="mini-row" key=${u.uid} href="#/admin"><${Avatar} user=${u} size=${28} />
            <span class="t"><b>${u.name}</b><small>${u.email} · asked ${fmtAgo(u.createdAt)}</small></span></a>`)}</div></${Card}>`}
        <${Card} title="Overdue across the studio" count=${overdue.length}>
          ${overdue.length ? html`<div class="mini">${overdue.slice(0, 10).map((t) => html`<${MiniTask} key=${t.id} s=${s} t=${t} who showTeam />`)}</div>`
            : html`<${Empty} title="Nothing overdue" />`}
        </${Card}>
      </div>
      <div class="stack">
        <${Card} title="Active projects" count=${active.length} action=${html`<a href="#/projects" class="hint">All projects</a>`}>
          ${active.length ? html`<div class="stack" style="gap:12px">${active.map((p) => {
            const pts = tasks.filter((t) => t.projectId === p.id);
            const done = pts.filter((t) => t.status === 'done').length;
            return html`<a key=${p.id} href=${`#/projects/${encodeURIComponent(p.id)}`} style="text-decoration:none;color:inherit;display:grid;gap:5px">
              <b>${p.name}</b>
              <${Progress} value=${done} total=${pts.length} /><small class="muted">${done} of ${pts.length} tasks done · ${(p.members ?? []).length} people</small></a>`;
          })}</div>` : html`<${Empty} title="No active projects">Projects show here once their status is Active. <a href="#/projects">All projects</a></${Empty}>`}
        </${Card}>
        <${Card} title="Recently finished">
          ${recent.length ? html`<div class="mini">${recent.map((t) => html`<a key=${t.id} class="mini-row" href=${`#/task/${encodeURIComponent(t.id)}`}>
            <span class="t"><b>${t.title}</b><small>${nameOf(s, t.completedBy)} · ${t.team} · ${fmtAgo(t.completedAt)}</small></span></a>`)}</div>`
            : html`<${Empty} title="Nothing finished yet" />`}
        </${Card}>
      </div>
    </div>`;
}

function Card({ title, count, action, children }) {
  return html`<section class="card"><h2>${title}${count != null && html` <span class="count">${count}</span>`}<span class="grow" />${action}</h2>${children}</section>`;
}

function MyTask({ s, v, t }) {
  const subs = mySubtasks(t, v.uid).filter((x) => !x.done);
  const onlySubs = !isMine(t, v.uid);
  const { done, total } = subtaskProgress(t);
  const href = `#/task/${encodeURIComponent(t.id)}`;
  return html`<div class="mini-row" onClick=${() => go(href)}>
    ${onlySubs && subs.length === 1
      ? html`<input type="checkbox" class="check" aria-label=${`Close checklist item ${subs[0].title}`} onClick=${(e) => { e.preventDefault(); e.stopPropagation(); toggleSubtask(t, subs[0].id); }} />`
      : html`<input type="checkbox" class="check round" checked=${t.status === 'done'} aria-label=${`Close ${t.title}`}
          onClick=${(e) => { e.preventDefault(); e.stopPropagation(); closeTask(t); }} />`}
    <a class="t" href=${href} onClick=${(e) => e.stopPropagation()}><b>${onlySubs && subs.length ? `${subs.map((x) => x.title).join(', ')}` : t.title}</b>
      <small>${onlySubs ? `Checklist on “${t.title}” · ` : ''}${s.projects[t.projectId]?.name ?? ''}${total ? ` · ${done}/${total} checklist` : ''}${t.primaryAssignee === v.uid && (t.assigneeIds ?? []).length > 1 ? ' · You’re primary' : ''}</small></a>
    ${owesFile(t) && html`<span class="chip need">Needs file</span>`}
    <${StatusChip} status=${t.status} />
    <span class="when"><${Due} task=${t} /></span>
  </div>`;
}

function MiniTask({ s, t, who, extra, showTeam }) {
  const href = `#/task/${encodeURIComponent(t.id)}`;
  return html`<div class="mini-row" onClick=${() => go(href)}>
    <a class="t" href=${href} onClick=${(e) => e.stopPropagation()}><b>${t.title}</b><small>${s.projects[t.projectId]?.name ?? ''}${showTeam ? ` · ${t.team}` : ''}${who ? ` · ${t.primaryAssignee ? nameOf(s, t.primaryAssignee) : 'Unassigned'}` : ''}</small></a>
    ${extra && html`<span onClick=${(e) => e.stopPropagation()}>${extra}</span>`}
    <span class="when"><${Due} task=${t} /></span>
  </div>`;
}

function Workload({ s, people, tasks }) {
  if (!people.length) return html`<${Empty} title="No teammates yet" />`;
  const counts = people.map((u) => ({ u, n: tasks.filter((t) => isOpen(t) && (t.assigneeIds ?? []).includes(u.uid)).length }));
  const max = Math.max(1, ...counts.map((c) => c.n));
  return html`<div class="workload">${counts.sort((a, b) => b.n - a.n).map(({ u, n }) => html`<div class="w" key=${u.uid}>
    <${Avatar} user=${u} size=${24} /><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${u.name}</span>
    <${Progress} value=${n} total=${max} label=${`${u.name}: ${n} open tasks`} /><b style="text-align:right">${n}</b></div>`)}
    <small class="hint">Open tasks each person is assigned to on this team.</small></div>`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
