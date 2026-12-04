// Security rules tests. Run with `npm test` from portal-backend/ (starts the Firestore emulator).
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, arrayUnion, arrayRemove, writeBatch,
} from 'firebase/firestore';

let env;

const task = (over = {}) => ({
  projectId: 'p1', team: 'Artist', title: 'Paint the hallway', description: '',
  status: 'todo', priority: 'normal', startDate: null, dueDate: '2026-12-20',
  assigneeIds: ['ari'], primaryAssignee: 'ari', requiresFile: false,
  attachments: [], subtasks: [], timeLogs: [], createdBy: 'ari', ...over,
});

const user = (uid, teams, over = {}) => ({
  uid, name: uid, email: `${uid}@example.com`, status: 'active', teams, isAdmin: false,
  settings: { theme: 'dark' }, ...over,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cybersugar-portal',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/ari'), user('ari', ['Artist'], { projectIds: ['p1'] }));
    await setDoc(doc(db, 'users/wes'), user('wes', ['Writer'], { projectIds: ['p1'] }));
    await setDoc(doc(db, 'users/ava'), user('ava', ['Artist', 'Audio'], { projectIds: ['p2'] }));
    await setDoc(doc(db, 'users/zed'), user('zed', ['Musician'], { projectIds: [] }));
    await setDoc(doc(db, 'users/boss'), user('boss', [], { isAdmin: true }));
    await setDoc(doc(db, 'users/pat'), user('pat', [], { status: 'pending' }));
    await setDoc(doc(db, 'projects/p1'), { name: 'Interim', status: 'active', members: ['ari', 'wes'] });
    await setDoc(doc(db, 'projects/p2'), { name: 'Solais', status: 'active', members: ['ava'] });
    await setDoc(doc(db, 'projects/old'), { name: 'Old', status: 'archived', members: [] });
    await setDoc(doc(db, 'tasks/t1'), task());
    await setDoc(doc(db, 'tasks/t2'), task({ team: 'Writer', title: 'Write intro', assigneeIds: [], primaryAssignee: null, createdBy: 'wes' }));
    await setDoc(doc(db, 'tasks/t3'), task({ projectId: 'p2', title: 'Solais art', assigneeIds: ['ava'], primaryAssignee: 'ava', createdBy: 'ava' }));
  });
});

after(async () => { await env.cleanup(); });

const as = (uid, email) => env.authenticatedContext(uid, { email: email ?? `${uid}@example.com` }).firestore();

test('new sign-ins can only request access for themselves, as pending', async () => {
  const db = as('newbie');
  await assertFails(setDoc(doc(db, 'users/newbie'), { ...user('newbie', []), status: 'active' }));
  await assertFails(setDoc(doc(db, 'users/newbie'), { ...user('newbie', [], { status: 'pending' }), isAdmin: true }));
  await assertFails(setDoc(doc(db, 'users/newbie'), user('newbie', ['Artist'], { status: 'pending' })));
  await assertFails(setDoc(doc(db, 'users/someone'), user('someone', [], { status: 'pending' })));
  await assertSucceeds(setDoc(doc(db, 'users/newbie'), user('newbie', [], { status: 'pending' })));
  await assertSucceeds(getDoc(doc(db, 'users/newbie')));
});

test('pending people see nothing but their own record', async () => {
  const db = as('pat');
  await assertSucceeds(getDoc(doc(db, 'users/pat')));
  await assertFails(getDocs(collection(db, 'projects')));
  await assertFails(getDoc(doc(db, 'tasks/t1')));
  await assertFails(getDoc(doc(db, 'users/ari')));
});

test('members see their own team\'s tasks, only on projects they joined', async () => {
  const db = as('ari');
  await assertSucceeds(getDoc(doc(db, 'tasks/t1')));
  await assertFails(getDoc(doc(db, 'tasks/t2')));   // Writer task on the same project
  await assertFails(getDoc(doc(db, 'tasks/t3')));   // Artist task on a project ari is not on
  await assertSucceeds(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p1'), where('team', 'in', ['Artist']))));
  await assertFails(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p1'))));
  await assertFails(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p2'), where('team', 'in', ['Artist']))));
});

test('people in several teams see each of their teams\' tasks', async () => {
  const db = as('ava');
  await assertSucceeds(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p2'), where('team', 'in', ['Artist', 'Audio']))));
});

test('members see the profiles of people who share a role or a project with them', async () => {
  const db = as('ari');
  await assertSucceeds(getDoc(doc(db, 'users/ava')));   // both Artists
  await assertSucceeds(getDoc(doc(db, 'users/wes')));   // both on p1
  await assertFails(getDoc(doc(db, 'users/zed')));      // nothing in common
  await assertSucceeds(getDocs(query(collection(db, 'users'), where('status', '==', 'active'), where('teams', 'array-contains-any', ['Artist']))));
  await assertSucceeds(getDocs(query(collection(db, 'users'), where('projectIds', 'array-contains-any', ['p1']))));
  await assertFails(getDocs(query(collection(db, 'users'), where('projectIds', 'array-contains-any', ['p2']))));
  await assertFails(getDocs(query(collection(db, 'users'), where('projectIds', 'array-contains-any', ['p1', 'p2']))));
  // Part of a long list of projects (the portal asks about 30 at a time).
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'users/ari'), { projectIds: ['p1', 'p3', 'p4'] }));
  await assertSucceeds(getDocs(query(collection(db, 'users'), where('projectIds', 'array-contains-any', ['p1', 'p3']))));
  await assertFails(getDocs(collection(db, 'users')));
});

test('members can change their own settings but not their teams, status, or admin access', async () => {
  const db = as('ari');
  await assertSucceeds(updateDoc(doc(db, 'users/ari'), { settings: { theme: 'light' } }));
  await assertSucceeds(updateDoc(doc(db, 'users/ari'), { plan: { t1: '2026-12-10' } }));
  await assertFails(updateDoc(doc(db, 'users/ari'), { teams: ['Artist', 'Writer'] }));
  await assertFails(updateDoc(doc(db, 'users/ari'), { isAdmin: true }));
  await assertFails(updateDoc(doc(db, 'users/ari'), { status: 'disabled' }));
  await assertFails(updateDoc(doc(db, 'users/ava'), { settings: { theme: 'light' } }));
});

test('joining or leaving a project updates the person\'s own list of projects, and nothing else can', async () => {
  const db = as('zed');
  const join = writeBatch(db);
  join.update(doc(db, 'projects/p2'), { members: arrayUnion('zed') });
  join.update(doc(db, 'users/zed'), { projectIds: arrayUnion('p2') });
  await assertSucceeds(join.commit());
  await assertSucceeds(getDoc(doc(db, 'users/ava')));   // now shares p2
  await assertFails(updateDoc(doc(db, 'users/zed'), { projectIds: arrayUnion('p1') }));         // not on p1
  await assertFails(updateDoc(doc(db, 'users/zed'), { projectIds: ['p2', 'p1', 'old'] }));       // more than one at once
  await assertFails(updateDoc(doc(db, 'users/ari'), { projectIds: arrayUnion('p2') }));          // someone else
  const leave = writeBatch(db);
  leave.update(doc(db, 'projects/p2'), { members: arrayRemove('zed') });
  leave.update(doc(db, 'users/zed'), { projectIds: arrayRemove('p2') });
  await assertSucceeds(leave.commit());
  await assertFails(updateDoc(doc(as('ari'), 'users/ari'), { projectIds: arrayRemove('p1') }));  // still on p1
});

test('members can join and leave projects, but only themselves', async () => {
  const db = as('ari');
  await assertSucceeds(getDocs(collection(db, 'projects')));
  await assertSucceeds(updateDoc(doc(db, 'projects/p2'), { members: arrayUnion('ari') }));
  await assertSucceeds(getDoc(doc(db, 'tasks/t3')));
  await assertSucceeds(updateDoc(doc(db, 'projects/p2'), { members: arrayRemove('ari') }));
  await assertFails(updateDoc(doc(db, 'projects/p2'), { members: arrayUnion('wes') }));
  await assertFails(updateDoc(doc(db, 'projects/p1'), { members: arrayRemove('wes') }));
  await assertFails(updateDoc(doc(db, 'projects/p2'), { members: arrayUnion('ari'), name: 'Mine now' }));
  await assertFails(updateDoc(doc(db, 'projects/old'), { members: arrayUnion('ari') }));
});

test('only admins create, edit, and delete projects', async () => {
  await assertFails(setDoc(doc(as('ari'), 'projects/p9'), { name: 'Nope', status: 'active', members: [] }));
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), { description: 'edited' }));
  await assertFails(deleteDoc(doc(as('ari'), 'projects/p1')));
  const db = as('boss');
  await assertSucceeds(setDoc(doc(db, 'projects/p9'), { name: 'New game', status: 'planning', members: [] }));
  await assertSucceeds(updateDoc(doc(db, 'projects/p1'), { description: 'edited' }));
  await assertSucceeds(deleteDoc(doc(db, 'projects/p9')));
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), { roles: { ari: ['Writer'] } }));
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), { order: 0 }));
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), { lead: 'ari' }));
  await assertSucceeds(updateDoc(doc(db, 'projects/p1'), { roles: { ari: ['Writer'] }, order: 0, lead: 'ari', tags: ['Video game'] }));
});

test('roles an admin sets on a project replace the person\'s usual roles there', async () => {
  await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'projects/p1'), { roles: { ari: ['Writer', 'Audio'] } }));
  const db = as('ari');
  await assertSucceeds(getDoc(doc(db, 'tasks/t2')));   // Writer task: ari is a Writer on p1
  await assertFails(getDoc(doc(db, 'tasks/t1')));      // Artist task: not ari's role on p1
  await assertSucceeds(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p1'), where('team', 'in', ['Writer', 'Audio']))));
  await assertFails(getDocs(query(collection(db, 'tasks'), where('projectId', '==', 'p1'), where('team', 'in', ['Artist']))));
  await assertSucceeds(setDoc(doc(db, 'tasks/n1'), task({ team: 'Audio' })));
  await assertFails(setDoc(doc(db, 'tasks/n2'), task({ requiresFile: true })));
  // Other members keep their usual roles.
  await assertSucceeds(getDoc(doc(as('wes'), 'tasks/t2')));
});

test('only admins decide which tasks and checklist items need a file', async () => {
  const db = as('ari');
  // New tasks must start with the studio's default for their team (Artist tasks need a file by default).
  await assertFails(setDoc(doc(db, 'tasks/n1'), task({ requiresFile: false })));
  await assertSucceeds(setDoc(doc(db, 'tasks/n2'), task({ requiresFile: true })));
  await assertFails(setDoc(doc(db, 'tasks/n3'), task({ requiresFile: true, fileSubtasks: ['s1'] })));
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { requiresFile: true }));
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { fileSubtasks: ['s1'] }));
  await assertSucceeds(updateDoc(doc(as('boss'), 'tasks/t1'), { requiresFile: true, fileSubtasks: ['s1'] }));
  await assertSucceeds(updateDoc(doc(db, 'tasks/t1'), { status: 'doing' }));                 // other edits still fine
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { fileSubtasks: [] }));
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { requiresFile: false }));
  // The default follows Admin → Task rules.
  await setDoc(doc(as('boss'), 'config/org'), { requiresFileTeams: [] });
  await assertSucceeds(setDoc(doc(db, 'tasks/n4'), task({ requiresFile: false })));
  await assertFails(setDoc(doc(db, 'tasks/n5'), task({ requiresFile: true })));
});

test('people can upload a small photo of their own', async () => {
  const db = as('ari');
  await assertSucceeds(updateDoc(doc(db, 'users/ari'), { photoURL: `data:image/jpeg;base64,${'A'.repeat(20000)}`, photoCustom: true }));
  await assertFails(updateDoc(doc(db, 'users/ari'), { photoURL: `data:image/jpeg;base64,${'A'.repeat(250000)}` }));
  await assertSucceeds(updateDoc(doc(db, 'users/ari'), { photoURL: null, photoCustom: false }));
  await assertFails(updateDoc(doc(db, 'users/ava'), { photoURL: null }));
});

test('members create and edit tasks for their teams; only admins delete', async () => {
  const db = as('ari');
  await assertSucceeds(setDoc(doc(db, 'tasks/n1'), task({ requiresFile: true })));
  await assertFails(setDoc(doc(db, 'tasks/n2'), task({ team: 'Writer' })));
  await assertFails(setDoc(doc(db, 'tasks/n3'), task({ projectId: 'p2' })));
  await assertFails(setDoc(doc(db, 'tasks/n4'), task({ createdBy: 'ava' })));
  await assertSucceeds(updateDoc(doc(db, 'tasks/t1'), { status: 'doing' }));
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { team: 'Writer' }));
  await assertFails(deleteDoc(doc(db, 'tasks/t1')));
  await assertSucceeds(deleteDoc(doc(as('boss'), 'tasks/t1')));
});

test('an assigned task needs a primary assignee from its assignees', async () => {
  const db = as('ari');
  await assertFails(setDoc(doc(db, 'tasks/n1'), task({ assigneeIds: ['ari', 'ava'], primaryAssignee: null })));
  await assertFails(setDoc(doc(db, 'tasks/n2'), task({ assigneeIds: ['ari'], primaryAssignee: 'ava' })));
  await assertSucceeds(setDoc(doc(db, 'tasks/n3'), task({ assigneeIds: ['ari', 'ava'], primaryAssignee: 'ava', requiresFile: true })));
  await assertSucceeds(setDoc(doc(db, 'tasks/n4'), task({ assigneeIds: [], primaryAssignee: null, requiresFile: true })));
});

test('a task that requires a file cannot close without one', async () => {
  const db = as('ari');
  await assertSucceeds(updateDoc(doc(as('boss'), 'tasks/t1'), { requiresFile: true }));
  await assertFails(updateDoc(doc(db, 'tasks/t1'), { status: 'done' }));
  await assertSucceeds(updateDoc(doc(db, 'tasks/t1'), {
    attachments: [{ id: 'f1', name: 'hallway.png', url: 'https://drive.google.com/file/d/f1/view' }],
  }));
  await assertSucceeds(updateDoc(doc(db, 'tasks/t1'), { status: 'done' }));
});

test('admins see everything', async () => {
  const db = as('boss');
  await assertSucceeds(getDocs(collection(db, 'tasks')));
  await assertSucceeds(getDocs(collection(db, 'users')));
  await assertSucceeds(updateDoc(doc(db, 'users/pat'), { status: 'active', teams: ['Writer'] }));
});

test('config is readable by members and writable only by admins', async () => {
  await assertSucceeds(getDoc(doc(as('ari'), 'config/org')));
  await assertFails(setDoc(doc(as('ari'), 'config/org'), { requiresFileTeams: [] }));
  await assertSucceeds(setDoc(doc(as('boss'), 'config/org'), { requiresFileTeams: ['Artist'] }));
  await assertFails(getDoc(doc(as('pat'), 'config/org')));
});
