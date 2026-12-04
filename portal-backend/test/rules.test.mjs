// Security rules tests. Run with `npm test` from portal-backend/ (starts the Firestore emulator).
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, arrayUnion, arrayRemove,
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
    await setDoc(doc(db, 'users/ari'), user('ari', ['Artist']));
    await setDoc(doc(db, 'users/wes'), user('wes', ['Writer']));
    await setDoc(doc(db, 'users/ava'), user('ava', ['Artist', 'Audio']));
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

test('members see only teammates\' profiles', async () => {
  const db = as('ari');
  await assertSucceeds(getDoc(doc(db, 'users/ava')));
  await assertFails(getDoc(doc(db, 'users/wes')));
  await assertSucceeds(getDocs(query(collection(db, 'users'), where('status', '==', 'active'), where('teams', 'array-contains-any', ['Artist']))));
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
});

test('members create and edit tasks for their teams; only admins delete', async () => {
  const db = as('ari');
  await assertSucceeds(setDoc(doc(db, 'tasks/n1'), task()));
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
  await assertSucceeds(setDoc(doc(db, 'tasks/n3'), task({ assigneeIds: ['ari', 'ava'], primaryAssignee: 'ava' })));
  await assertSucceeds(setDoc(doc(db, 'tasks/n4'), task({ assigneeIds: [], primaryAssignee: null })));
});

test('a task that requires a file cannot close without one', async () => {
  const db = as('ari');
  await assertSucceeds(updateDoc(doc(db, 'tasks/t1'), { requiresFile: true }));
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
