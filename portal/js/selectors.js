// Who sees what. These mirror portal-backend/firestore.rules so the interface, demo mode, and an
// admin's "view as" all show exactly what a member of that role would see.
import { LIVE_PROJECT, TEAM_IDS, isOpen, teamInfo, priorityRank, inTeamOrder } from './lib/constants.js';
import { today } from './lib/dates.js';

/**
 * A person's roles on a project: what an admin set for them there, or else their usual roles (the teams
 * they were approved for). Only meaningful for the project's members.
 */
export const rolesOn = (p, u) => (u ? p?.roles?.[u.uid] ?? u.teams ?? [] : []);

/** Every role a person works in: their usual roles plus any an admin gave them on projects they're on. */
export const allRoles = (s, u) => inTeamOrder([
  ...(u?.teams ?? []),
  ...Object.values(s.projects).filter((p) => (p.members ?? []).includes(u?.uid)).flatMap((p) => p.roles?.[u.uid] ?? []),
]);

/**
 * The effective viewer: the signed-in person, or an admin viewing the portal as a role.
 * `teams` is every role they work in (for their dashboards); `rolesOn(p)` is what they work on in one project.
 */
export function viewer(s) {
  const me = s.me;
  if (!me) return null;
  if (me.isAdmin && s.viewAs) {
    return { uid: me.uid, teams: [s.viewAs], isAdmin: false, allProjects: true, viewingAs: s.viewAs, realAdmin: true, rolesOn: () => [s.viewAs] };
  }
  const base = { uid: me.uid, teams: allRoles(s, me), isAdmin: !!me.isAdmin, allProjects: !!me.isAdmin, viewingAs: null, realAdmin: !!me.isAdmin };
  return {
    ...base,
    rolesOn: me.isAdmin ? () => TEAM_IDS : (p) => ((p?.members ?? []).includes(me.uid) ? rolesOn(p, me) : []),
  };
}

export const isMember = (v, p) => !!p && (v.allProjects || (p.members ?? []).includes(v.uid));

/** The project's lead edits it like an admin, except removing people, deleting it, and its Drive setup. */
export const isLeadOf = (s, v, p) => !!p && !v.viewingAs && !!s.me && s.me.status === 'active'
  && p.lead === s.me.uid && (p.members ?? []).includes(s.me.uid);
/** Who can open a project's editor: admins (not while viewing as a role) and its lead. */
export const canEditProject = (s, v, p) => (v.isAdmin && !v.viewingAs) || isLeadOf(s, v, p);

/** "Name, Title" for tooltips and lists. */
export const nameWithTitle = (u) => (u?.title ? `${u.name}, ${u.title}` : u?.name ?? 'Someone');
export const isLive = (p) => LIVE_PROJECT.includes(p?.status);

export function canSeeTask(s, v, t) {
  if (v.isAdmin) return true;
  const p = s.projects[t.projectId];
  return isMember(v, p) && v.rolesOn(p).includes(t.team);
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

/** People this viewer can see: everyone whose access is on, and anyone on a project with them. */
export const visibleUsers = (s, v) => memo(s, `users:${v.uid}:${v.viewingAs}`, () => {
  const mine = Object.values(s.projects).filter((p) => isMember(v, p));
  const sees = (u) => v.isAdmin || u.uid === v.uid || u.status === 'active' || mine.some((p) => (p.members ?? []).includes(u.uid));
  return Object.values(s.users).filter(sees).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
});

/** Projects whose tasks this viewer works on (project tabs, planner, dashboard). */
export const workProjects = (s, v) => memo(s, `wp:${v.uid}:${v.viewingAs}`, () =>
  Object.values(s.projects)
    .filter((p) => isLive(p) && isMember(v, p))
    .sort(projectOrder));

export const allProjectsSorted = (s) => memo(s, 'allp', () => Object.values(s.projects).sort(projectOrder));

// The order admins set (Projects → Reorder), with finished projects always after live ones. Projects
// nobody has placed yet go last, by status, start date, and name.
export function projectOrder(a, b) {
  const rank = { active: 0, planning: 1, paused: 2, complete: 3, archived: 4 };
  const placed = (p) => (Number.isFinite(p.order) ? p.order : Infinity);
  return Number(!isLive(a)) - Number(!isLive(b))
    || (placed(a) === placed(b) ? 0 : placed(a) < placed(b) ? -1 : 1)
    || (rank[a.status] ?? 5) - (rank[b.status] ?? 5) || (a.startDate ?? '').localeCompare(b.startDate ?? '') || (a.name ?? '').localeCompare(b.name ?? '');
}

export const userOf = (s, uid) => s.users[uid] ?? (s.me?.uid === uid ? s.me : null);
export const nameOf = (s, uid) => userOf(s, uid)?.name ?? 'Someone';

/** People who can be assigned a task: active members of the project with the task's role on it. */
export function candidatesFor(s, task) {
  const p = s.projects[task.projectId];
  return Object.values(s.users)
    .filter((u) => u.status === 'active' && (p?.members ?? []).includes(u.uid) && rolesOn(p, u).includes(task.team))
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

/** Roles this viewer may create tasks for on a project. */
export const creatableTeams = (v, p) => (v.isAdmin ? TEAM_IDS : v.rolesOn(p));

/** The project's lead first, then everyone else on it by name. */
export function projectPeople(s, p) {
  return (p.members ?? []).map((u) => userOf(s, u)).filter(Boolean)
    .sort((a, b) => Number(b.uid === p.lead) - Number(a.uid === p.lead) || (a.name ?? '').localeCompare(b.name ?? ''));
}

export const isMine = (t, uid) => (t.assigneeIds ?? []).includes(uid);
export const mySubtasks = (t, uid) => (t.subtasks ?? []).filter((x) => x.assignee === uid);
export const isUnassigned = (t) => !(t.assigneeIds ?? []).length;
export const isOverdue = (t, now = today()) => isOpen(t) && !!t.dueDate && t.dueDate < now;
export const needsFile = (t) => !!t.requiresFile && !(t.attachments ?? []).length;
/** Checklist items an admin marked as needing a file. */
export const subNeedsFileRule = (t, sid) => (t.fileSubtasks ?? []).includes(sid);
/** A file-required checklist item that has no file of its own yet. */
export const subNeedsFile = (t, sid) => subNeedsFileRule(t, sid) && !(t.attachments ?? []).some((a) => a.subtaskId === sid);
/** Waiting on a file: the task itself, or an open checklist item on it. */
export const owesFile = (t) => needsFile(t) || (t.subtasks ?? []).some((x) => !x.done && subNeedsFile(t, x.id));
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

/**
 * What this viewer can do with a design document (mirrors the rules). `gdd` may be null when it hasn't
 * been started; `p` is its project, or null for a pitch.
 */
export function gddAccess(s, v, gdd, p) {
  const me = s.me;
  const uid = me?.uid;
  const active = me?.status === 'active';
  const acting = active && !v.viewingAs;                 // an admin viewing as a role only looks
  const admin = acting && v.isAdmin;
  const pitch = !p;
  const read = active && (v.isAdmin || pitch || isMember(v, p));
  const lead = admin || (acting && (pitch ? !!gdd && gdd.author === uid : isLeadOf(s, v, p)));
  const editsAll = lead || (acting && read && (gdd?.editors ?? []).includes(uid));
  const editsModule = (m) => !!m && (editsAll || (acting && read && (m.editors ?? []).includes(uid)));
  return {
    read, lead, editsAll, pitch, admin,
    editsModule,
    /** Can change what this module says right now (frozen modules: only the lead, with a reason). */
    canChange: (m) => !!m && (lead || (editsModule(m) && !m.frozen)),
    comment: read && acting,
  };
}
