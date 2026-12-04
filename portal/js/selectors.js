// Who sees what. These mirror portal-backend/firestore.rules so the interface, demo mode, and an
// admin's "view as" all show exactly what a member of that role would see.
import { LIVE_PROJECT, isOpen, teamInfo, priorityRank } from './lib/constants.js';
import { today } from './lib/dates.js';

/** The effective viewer: the signed-in person, or an admin viewing the portal as a role. */
export function viewer(s) {
  const me = s.me;
  if (!me) return null;
  if (me.isAdmin && s.viewAs) {
    return { uid: me.uid, teams: [s.viewAs], isAdmin: false, allProjects: true, viewingAs: s.viewAs, realAdmin: true };
  }
  return { uid: me.uid, teams: me.teams ?? [], isAdmin: !!me.isAdmin, allProjects: !!me.isAdmin, viewingAs: null, realAdmin: !!me.isAdmin };
}

export const isMember = (v, p) => !!p && (v.allProjects || (p.members ?? []).includes(v.uid));
export const isLive = (p) => LIVE_PROJECT.includes(p?.status);

export function canSeeTask(s, v, t) {
  if (v.isAdmin) return true;
  return v.teams.includes(t.team) && isMember(v, s.projects[t.projectId]);
}

const cache = new WeakMap();
function memo(s, key, fn) {
  let m = cache.get(s);
  if (!m) cache.set(s, (m = new Map()));
  if (!m.has(key)) m.set(key, fn());
  return m.get(key);
}

export const visibleTasks = (s, v) => memo(s, `tasks:${v.uid}:${v.viewingAs}`, () =>
  Object.values(s.tasks).filter((t) => canSeeTask(s, v, t)));

export const visibleUsers = (s, v) => memo(s, `users:${v.uid}:${v.viewingAs}`, () =>
  Object.values(s.users)
    .filter((u) => v.isAdmin || u.uid === v.uid || (u.status === 'active' && (u.teams ?? []).some((t) => v.teams.includes(t))))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')));

/** Projects whose tasks this viewer works on (project tabs, planner, dashboard). */
export const workProjects = (s, v) => memo(s, `wp:${v.uid}:${v.viewingAs}`, () =>
  Object.values(s.projects)
    .filter((p) => isLive(p) && isMember(v, p))
    .sort(projectOrder));

export const allProjectsSorted = (s) => memo(s, 'allp', () => Object.values(s.projects).sort(projectOrder));

function projectOrder(a, b) {
  const rank = { active: 0, planning: 1, paused: 2, complete: 3, archived: 4 };
  return (rank[a.status] ?? 5) - (rank[b.status] ?? 5) || (a.startDate ?? '').localeCompare(b.startDate ?? '') || a.name.localeCompare(b.name);
}

export const userOf = (s, uid) => s.users[uid] ?? (s.me?.uid === uid ? s.me : null);
export const nameOf = (s, uid) => userOf(s, uid)?.name ?? 'Someone';

/** People who can be assigned a task: active members of its team who are on the project. */
export function candidatesFor(s, task) {
  const p = s.projects[task.projectId];
  return Object.values(s.users)
    .filter((u) => u.status === 'active' && (u.teams ?? []).includes(task.team) && (p?.members ?? []).includes(u.uid))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

/** Teams this viewer may create tasks for. */
export const creatableTeams = (v, allTeams) => (v.isAdmin ? allTeams : v.teams);

export const isMine = (t, uid) => (t.assigneeIds ?? []).includes(uid);
export const mySubtasks = (t, uid) => (t.subtasks ?? []).filter((x) => x.assignee === uid);
export const isUnassigned = (t) => !(t.assigneeIds ?? []).length;
export const isOverdue = (t, now = today()) => isOpen(t) && !!t.dueDate && t.dueDate < now;
export const needsFile = (t) => !!t.requiresFile && !(t.attachments ?? []).length;
export const totalMinutes = (t) => (t.timeLogs ?? []).reduce((a, l) => a + (l.minutes || 0), 0);
export const subtaskProgress = (t) => {
  const subs = t.subtasks ?? [];
  return { done: subs.filter((x) => x.done).length, total: subs.length };
};

export function sortTasks(list, sort = 'due') {
  const by = {
    due: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || priorityRank(a.priority) - priorityRank(b.priority),
    priority: (a, b) => priorityRank(a.priority) - priorityRank(b.priority) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
    created: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
    updated: (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
    title: (a, b) => a.title.localeCompare(b.title),
    status: (a, b) => ['doing', 'review', 'todo', 'done'].indexOf(a.status) - ['doing', 'review', 'todo', 'done'].indexOf(b.status) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  }[sort] ?? (() => 0);
  return [...list].sort((a, b) => by(a, b) || a.title.localeCompare(b.title));
}

/** Drive folder for a team on a project (falls back to the project folder). */
export function teamFolder(p, team) {
  return (p?.teamFolders ?? {})[team] || p?.driveFolderUrl || '';
}

export const teamIcon = (team) => teamInfo(team).icon;
