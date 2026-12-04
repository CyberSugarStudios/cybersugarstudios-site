// Tasks page: one tab per project, filters and sorting, and a list or Gantt view.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { STATUSES, PRIORITIES, TEAMS, isOpen, statusLabel, projectStatusLabel } from '../lib/constants.js';
import { today, addDays, startOfWeek, fmtMinutes } from '../lib/dates.js';
import { storageGet, storageSet, cx, andList } from '../lib/util.js';
import {
  workProjects, visibleTasks, visibleUsers, userOf, isMine, mySubtasks, isUnassigned, sortTasks, subtaskProgress,
  needsFile, owesFile, totalMinutes, isMember,
} from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatars, StatusChip, PriorityChip, TeamChip, Due, Empty, Seg, go } from '../ui/components.js';
import { closeTask, setStatus } from '../actions.js';
import { ProjectGantt } from './gantt.js';

export const DEFAULT_FILTERS = { q: '', assignee: 'any', team: 'all', status: 'open', due: 'any', priority: 'any', sort: 'due', group: 'none' };

export function applyFilters(list, f, uid, now = today()) {
  const q = f.q.trim().toLowerCase();
  const weekEnd = addDays(startOfWeek(now), 6);
  return list.filter((t) => {
    if (q && !`${t.title} ${t.description ?? ''} ${(t.subtasks ?? []).map((x) => x.title).join(' ')}`.toLowerCase().includes(q)) return false;
    if (f.assignee === 'me' && !(isMine(t, uid) || mySubtasks(t, uid).length)) return false;
    if (f.assignee === 'unassigned' && !isUnassigned(t)) return false;
    if (!['any', 'me', 'unassigned'].includes(f.assignee) && !(t.assigneeIds ?? []).includes(f.assignee) && !mySubtasks(t, f.assignee).length) return false;
    if (f.team !== 'all' && t.team !== f.team) return false;
    if (f.status === 'open' && !isOpen(t)) return false;
    if (!['open', 'all'].includes(f.status) && t.status !== f.status) return false;
    if (f.priority !== 'any' && t.priority !== f.priority) return false;
    const d = t.dueDate;
    if (f.due === 'overdue' && !(d && d < now && isOpen(t))) return false;
    if (f.due === 'today' && d !== now) return false;
    if (f.due === 'week' && !(d && d >= now && d <= weekEnd)) return false;
    if (f.due === 'next30' && !(d && d >= now && d <= addDays(now, 30))) return false;
    if (f.due === 'none' && d) return false;
    return true;
  });
}

function useFilters(uid, preset) {
  const key = `csPortalFilters:${uid}`;
  const [f, setF] = useState(() => ({ ...DEFAULT_FILTERS, ...storageGet(key, {}), ...preset }));
  useEffect(() => { storageSet(key, f); }, [f]);
  return [f, (patch) => setF((x) => ({ ...x, ...patch }))];
}

export function TasksView({ s, v, route }) {
  const tabs = workProjects(s, v);
  let pid = route.parts[1];
  const viewMode = route.parts[2] === 'gantt' ? 'gantt' : 'list';
  const extra = pid && s.projects[pid] && !tabs.some((p) => p.id === pid) && isMember(v, s.projects[pid]) ? [s.projects[pid]] : [];
  const allTabs = [...tabs, ...extra];
  if (!pid || !allTabs.some((p) => p.id === pid)) pid = allTabs[0]?.id;
  const preset = {};
  if (route.query.assignee) preset.assignee = route.query.assignee;
  if (route.query.due) preset.due = route.query.due;
  if (route.query.status) preset.status = route.query.status;
  if (route.query.team) preset.team = (v.isAdmin || v.teams.length > 1) ? route.query.team : 'all';
  const [f, setF] = useFilters(v.uid, preset);
  useEffect(() => { if (Object.keys(preset).length) setF(preset); }, [route.hash]);

  const tasks = visibleTasks(s, v);
  if (!allTabs.length) {
    return html`<div class="page"><div class="page-head"><div><h1>Tasks</h1></div></div>
      <div class="card"><${Empty} title="You’re not on any projects yet">
        ${v.teams.length ? html`Join a project’s team in <a href="#/projects">Projects</a> to see its tasks here.` : 'An admin needs to add you to a team first.'}
      </${Empty}></div></div>`;
  }
  const project = s.projects[pid];
  const projectTasks = tasks.filter((t) => t.projectId === pid);
  const teamsHere = v.isAdmin ? TEAMS.map((t) => t.id) : v.rolesOn(project);
  const people = visibleUsers(s, v).filter((u) => u.status === 'active' && (project.members ?? []).includes(u.uid));
  const canCreate = v.isAdmin || (teamsHere.length && isMember(v, project));
  // A saved role filter from another project doesn't apply here.
  const fx = teamsHere.includes(f.team) ? f : { ...f, team: 'all' };
  const filtered = sortTasks(applyFilters(projectTasks, fx, v.uid), f.sort);
  const filtersOn = JSON.stringify({ ...f, sort: 0, group: 0 }) !== JSON.stringify({ ...DEFAULT_FILTERS, sort: 0, group: 0 });
  const base = `#/tasks/${encodeURIComponent(pid)}`;

  return html`<div class="page">
    <div class="page-head">
      <div><h1>Tasks</h1><p>${v.isAdmin ? 'Every team’s tasks, by project.' : teamsHere.length ? `Your ${andList(teamsHere)} tasks on ${project.name}.` : `You don’t have a role on ${project.name} yet. An admin sets roles on its project page.`}</p></div>
      <div class="actions">
        <${Seg} label="Task view" value=${viewMode} onChange=${(m) => go(m === 'gantt' ? `${base}/gantt` : base)}
          options=${[{ id: 'list', label: 'List', icon: 'list' }, { id: 'gantt', label: 'Gantt', icon: 'gantt' }]} />
        ${canCreate && html`<a class="btn primary" href=${`#/task/new?project=${encodeURIComponent(pid)}`}><${Icon} name="plus" />New task</a>`}
      </div>
    </div>
    <nav class="tabs" aria-label="Projects">
      ${allTabs.map((p) => {
        const open = tasks.filter((t) => t.projectId === p.id && isOpen(t)).length;
        return html`<a key=${p.id} href=${`#/tasks/${encodeURIComponent(p.id)}${viewMode === 'gantt' ? '/gantt' : ''}`} class=${p.id === pid ? 'on' : ''}
          aria-current=${p.id === pid ? 'page' : undefined}>${p.name}<span class="pill-count">${open}</span></a>`;
      })}
    </nav>
    <div class="row" style="margin:-4px 0 14px;justify-content:space-between">
      <span class="muted">${projectStatusLabel(project.status)} · <a href=${`#/projects/${encodeURIComponent(pid)}`}>Project details, files, and timeline</a></span>
    </div>
    <div class="toolbar">
      <div class="search"><${Icon} name="search" size=${16} />
        <input class="input" type="search" placeholder="Search tasks" value=${f.q} onInput=${(e) => setF({ q: e.target.value })} aria-label="Search tasks" /></div>
      <div class="filters">
        <label>Assignee <select class="input" value=${f.assignee} onChange=${(e) => setF({ assignee: e.target.value })}>
          <option value="any">Anyone</option><option value="me">Me</option><option value="unassigned">Unassigned</option>
          ${people.filter((u) => u.uid !== v.uid).map((u) => html`<option value=${u.uid}>${u.name}</option>`)}
        </select></label>
        ${teamsHere.length > 1 && html`<label>Team <select class="input" value=${fx.team} onChange=${(e) => setF({ team: e.target.value })}>
          <option value="all">${v.isAdmin ? 'All teams' : 'All my teams'}</option>${teamsHere.map((t) => html`<option value=${t}>${t}</option>`)}</select></label>`}
        <label>Status <select class="input" value=${f.status} onChange=${(e) => setF({ status: e.target.value })}>
          <option value="open">Open</option>${STATUSES.map((st) => html`<option value=${st.id}>${st.label}</option>`)}<option value="all">All</option></select></label>
        <label>Due <select class="input" value=${f.due} onChange=${(e) => setF({ due: e.target.value })}>
          <option value="any">Any time</option><option value="overdue">Overdue</option><option value="today">Today</option>
          <option value="week">This week</option><option value="next30">Next 30 days</option><option value="none">No due date</option></select></label>
        <label>Priority <select class="input" value=${f.priority} onChange=${(e) => setF({ priority: e.target.value })}>
          <option value="any">Any</option>${PRIORITIES.map((p) => html`<option value=${p.id}>${p.label}</option>`)}</select></label>
        <label>Sort <select class="input" value=${f.sort} onChange=${(e) => setF({ sort: e.target.value })}>
          <option value="due">Due date</option><option value="priority">Priority</option><option value="status">Status</option>
          <option value="created">Newest</option><option value="updated">Recently updated</option><option value="title">Title</option></select></label>
        ${viewMode === 'list' && html`<label>Group <select class="input" value=${f.group} onChange=${(e) => setF({ group: e.target.value })}>
          <option value="none">None</option><option value="status">Status</option><option value="team">Team</option><option value="assignee">Primary assignee</option></select></label>`}
        ${filtersOn && html`<button class="btn sm ghost" onClick=${() => setF({ ...DEFAULT_FILTERS, sort: f.sort, group: f.group })}><${Icon} name="x" size=${14} />Clear filters</button>`}
      </div>
    </div>
    ${viewMode === 'gantt'
      ? html`<${ProjectGantt} s=${s} project=${project} tasks=${filtered} />`
      : html`<${TaskList} s=${s} v=${v} tasks=${filtered} group=${f.group} empty=${projectTasks.length
        ? html`<${Empty} title="No tasks match these filters"><button class="btn sm secondary" style="margin-top:8px" onClick=${() => setF({ ...DEFAULT_FILTERS, sort: f.sort, group: f.group })}>Clear filters</button></${Empty}>`
        : html`<${Empty} title="No tasks on this project yet">${canCreate && html`<a href=${`#/task/new?project=${encodeURIComponent(pid)}`}>Create the first one</a>`}</${Empty}>`} />`}
    <p class="hint" style="margin-top:10px">${filtered.length} of ${projectTasks.length} task${projectTasks.length === 1 ? '' : 's'} shown.</p>
  </div>`;
}

function groupsOf(tasks, group, s) {
  if (group === 'status') return STATUSES.map((st) => ({ key: st.id, label: statusLabel(st.id), items: tasks.filter((t) => t.status === st.id) })).filter((g) => g.items.length);
  if (group === 'team') return TEAMS.map((tm) => ({ key: tm.id, label: tm.id, icon: tm.icon, items: tasks.filter((t) => t.team === tm.id) })).filter((g) => g.items.length);
  if (group === 'assignee') {
    const keys = [...new Set(tasks.map((t) => t.primaryAssignee ?? ''))];
    return keys.map((k) => ({ key: k, label: k ? (userOf(s, k)?.name ?? 'Someone') : 'Unassigned', items: tasks.filter((t) => (t.primaryAssignee ?? '') === k) }))
      .sort((a, b) => (a.key === '' ? 1 : b.key === '' ? -1 : a.label.localeCompare(b.label)));
  }
  return [{ key: 'all', items: tasks }];
}

export function TaskList({ s, v, tasks, group = 'none', empty }) {
  if (!tasks.length) return html`<div class="tlist">${empty}</div>`;
  const groups = groupsOf(tasks, group, s);
  return html`<div class="tlist" role="table" aria-label="Tasks">
    <div class="thead" role="row"><span></span><span>Task</span><span>Team</span><span>Assignees</span><span>Due</span><span>Status</span></div>
    ${groups.map((g) => html`
      ${group !== 'none' && html`<div class="tgroup">${g.icon && html`<${Icon} name=${g.icon} size=${16} />`}${g.label}<span class="pill-count">${g.items.length}</span></div>`}
      ${g.items.map((t) => html`<${TaskRow} key=${t.id} s=${s} v=${v} task=${t} />`)}`)}
  </div>`;
}

export function TaskRow({ s, v, task }) {
  const { done, total } = subtaskProgress(task);
  const mins = totalMinutes(task);
  const isDone = task.status === 'done';
  const open = () => go(`#/task/${encodeURIComponent(task.id)}`);
  return html`<div class=${cx('trow', isDone && 'is-done')} role="row" tabindex="0" onClick=${open}
    onKeyDown=${(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); }}>
    <span onClick=${(e) => e.stopPropagation()}><input type="checkbox" class="check round" checked=${isDone}
      aria-label=${isDone ? `Reopen ${task.title}` : `Close ${task.title}`}
      onChange=${(e) => { e.target.checked = isDone; isDone ? setStatus(task, 'todo') : closeTask(task); }} /></span>
    <div style="min-width:0">
      <div class="ttl">${task.title}</div>
      <div class="meta">
        <${PriorityChip} priority=${task.priority} />
        ${total > 0 && html`<span title="Subtasks done"><${Icon} name="checklist" size=${14} />${done}/${total}</span>`}
        ${owesFile(task) ? html`<span class="chip need"><${Icon} name="upload" size=${12} />Needs file</span>`
          : (task.attachments ?? []).length > 0 && html`<span title="Files attached"><${Icon} name="clip" size=${14} />${task.attachments.length}</span>`}
        ${mins > 0 && html`<span title="Time logged"><${Icon} name="clock" size=${14} />${fmtMinutes(mins)}</span>`}
        ${mySubtasks(task, v.uid).length > 0 && !isMine(task, v.uid) && html`<span class="tag-sub" style="color:var(--accent);font-weight:800">Your subtask</span>`}
      </div>
    </div>
    <span><${TeamChip} team=${task.team} /></span>
    <span><${Avatars} uids=${task.assigneeIds} primary=${task.primaryAssignee} usersById=${(u) => userOf(s, u)} /></span>
    <span><${Due} task=${task} /></span>
    <span><${StatusChip} status=${task.status} /></span>
  </div>`;
}
