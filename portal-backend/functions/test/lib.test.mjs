// Unit tests for the notification logic. Run with `npm run test:functions` from portal-backend/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newAssignments, buildWeeklyDigest, buildAssignmentEmail, notifyPrefs, dueLabel, todayIn } from '../lib.js';

const base = {
  projectId: 'p1', team: 'Artist', title: 'Hallway art', status: 'todo', dueDate: '2026-12-10',
  assigneeIds: [], primaryAssignee: null, subtasks: [], requiresFile: true,
};

test('new task assignees and new subtask assignees are notified once each', () => {
  const after = {
    ...base, assigneeIds: ['ari', 'ava'], primaryAssignee: 'ari',
    subtasks: [{ id: 's1', title: 'Sketch', assignee: 'ava' }, { id: 's2', title: 'Color', assignee: 'wes' }],
  };
  const got = newAssignments(null, after);
  assert.deepEqual(got.map((c) => c.uid).sort(), ['ari', 'ava', 'wes']);
  assert.deepEqual(got.find((c) => c.uid === 'wes'), { uid: 'wes', task: false, subtasks: ['Color'] });
  assert.equal(got.find((c) => c.uid === 'ava').task, true);
});

test('unchanged assignments, finished work, and self-assignment send nothing', () => {
  const t = { ...base, assigneeIds: ['ari'], primaryAssignee: 'ari', subtasks: [{ id: 's1', title: 'Sketch', assignee: 'ari' }] };
  assert.deepEqual(newAssignments(t, { ...t, title: 'Renamed' }), []);
  assert.deepEqual(newAssignments(null, { ...t, status: 'done' }), []);
  assert.deepEqual(newAssignments(null, t, 'ari'), []);
  assert.deepEqual(newAssignments(t, null), []);
  // Moving a subtask from ari to ava notifies ava only.
  const moved = { ...t, subtasks: [{ id: 's1', title: 'Sketch', assignee: 'ava' }] };
  assert.deepEqual(newAssignments(t, moved), [{ uid: 'ava', task: false, subtasks: ['Sketch'] }]);
});

test('notification settings default to on', () => {
  assert.deepEqual(notifyPrefs({}), { assigned: true, weeklyAssigned: true, weeklyUnassigned: true });
  assert.equal(notifyPrefs({ settings: { notify: { weeklyUnassigned: false } } }).weeklyUnassigned, false);
});

const projectsById = new Map([
  ['p1', { name: 'Interim', status: 'active', members: ['ari', 'wes'] }],
  ['p2', { name: 'Solais', status: 'active', members: ['ava'] }],
  ['old', { name: 'Old', status: 'archived', members: ['ari'] }],
]);
const tasks = [
  { ...base, id: 't1', assigneeIds: ['ari'], primaryAssignee: 'ari', dueDate: '2026-12-01' },
  { ...base, id: 't2', title: 'Unclaimed art' },
  { ...base, id: 't3', title: 'Writer thing', team: 'Writer' },
  { ...base, id: 't4', title: 'Solais art', projectId: 'p2' },
  { ...base, id: 't5', title: 'Finished', assigneeIds: ['ari'], primaryAssignee: 'ari', status: 'done' },
  { ...base, id: 't6', title: 'Archived', projectId: 'old', assigneeIds: ['ari'], primaryAssignee: 'ari' },
  { ...base, id: 't7', title: 'Shared', team: 'Writer', assigneeIds: ['wes'], primaryAssignee: 'wes',
    subtasks: [{ id: 's', title: 'Art pass', assignee: 'ari', done: false }] },
];
const ari = { uid: 'ari', name: 'Ari Lee', email: 'ari@example.com', status: 'active', teams: ['Artist'] };

test('weekly digest lists open assigned work and unassigned team tasks on joined projects', () => {
  const msg = buildWeeklyDigest({ user: ari, tasks, projectsById, today: '2026-12-07', portalUrl: 'https://x.test/portal/' });
  assert.ok(msg);
  assert.equal(msg.to, 'ari@example.com');
  assert.match(msg.text, /Hallway art .*Overdue/);
  assert.match(msg.text, /Shared .*your subtasks: Art pass/);
  assert.match(msg.text, /Unassigned on your team \(1\)\n- Unclaimed art/);
  assert.doesNotMatch(msg.text, /Writer thing|Solais art|Finished|Archived/);
  assert.match(msg.html, /#\/task\/t1/);
  assert.equal(msg.subject, 'Your week: 2 open tasks, 1 unassigned on your team');
});

test('weekly digest uses the roles an admin set on a project, instead of usual roles there', () => {
  const withRoles = new Map([...projectsById].map(([id, p]) => [id, id === 'p1' ? { ...p, roles: { ari: ['Writer'] } } : p]));
  const msg = buildWeeklyDigest({ user: ari, tasks, projectsById: withRoles, today: '2026-12-07', portalUrl: 'u' });
  assert.match(msg.text, /Unassigned on your team \(1\)\n- Writer thing/);
  assert.doesNotMatch(msg.text, /Unclaimed art/);
});

test('weekly digest follows notification settings and skips empty or inactive people', () => {
  const noUnassigned = { ...ari, settings: { notify: { weeklyUnassigned: false } } };
  assert.doesNotMatch(buildWeeklyDigest({ user: noUnassigned, tasks, projectsById, today: '2026-12-07', portalUrl: 'u' }).text, /Unassigned/);
  const off = { ...ari, settings: { notify: { weeklyAssigned: false, weeklyUnassigned: false } } };
  assert.equal(buildWeeklyDigest({ user: off, tasks, projectsById, today: '2026-12-07', portalUrl: 'u' }), null);
  assert.equal(buildWeeklyDigest({ user: { ...ari, status: 'pending' }, tasks, projectsById, today: '2026-12-07', portalUrl: 'u' }), null);
  assert.equal(buildWeeklyDigest({ user: { ...ari, uid: 'nobody', teams: ['Musician'] }, tasks, projectsById, today: '2026-12-07', portalUrl: 'u' }), null);
});

test('assignment email names the task, due date, primary role, and file requirement, and escapes HTML', () => {
  const task = { ...base, title: 'Paint <hall>', assigneeIds: ['ari'], primaryAssignee: 'ari' };
  const msg = buildAssignmentEmail({
    user: ari, task, taskId: 't1', change: { uid: 'ari', task: true, subtasks: [] },
    project: { name: 'Interim' }, actorName: 'Charlie', today: '2026-12-07', portalUrl: 'https://x.test/portal',
  });
  assert.equal(msg.subject, 'New task: Paint <hall>');
  assert.match(msg.text, /Charlie assigned you "Paint <hall>" in Interim \(Artist\)\. You're the primary assignee\./);
  assert.match(msg.text, /Due: Due Thu, Dec 10/);
  assert.match(msg.text, /needs at least one file/);
  assert.match(msg.html, /Paint &lt;hall&gt;/);
  assert.match(msg.html, /https:\/\/x\.test\/portal\/#\/task\/t1/);
});

test('due labels and studio-time today', () => {
  assert.equal(dueLabel('2026-12-07', '2026-12-07'), 'Due today');
  assert.equal(dueLabel('2026-12-08', '2026-12-07'), 'Due tomorrow');
  assert.match(dueLabel('2026-12-01', '2026-12-07'), /^Overdue/);
  assert.equal(todayIn('America/Los_Angeles', new Date('2026-12-08T05:00:00Z')), '2026-12-07');
});
