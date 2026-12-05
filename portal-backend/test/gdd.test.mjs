// Security rules tests for design documents and pitches. Run with `npm test` from portal-backend/.
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, writeBatch, arrayUnion,
} from 'firebase/firestore';

let env;
const user = (uid, teams, over = {}) => ({
  uid, name: uid, email: `${uid}@example.com`, status: 'active', teams, isAdmin: false, settings: {}, ...over,
});
const mod = (over = {}) => ({
  type: 'custom', title: 'Core Concept', category: 'overview', parentId: null, order: 10, summary: '',
  blocks: [{ id: 'b1', kind: 'text', text: '' }], editors: [], status: 'draft', frozen: false, version: 0, ...over,
});
const gdd = (over = {}) => ({ projectId: 'p1', title: 'Interim', tagline: '', template: 'narrative', author: 'ari', editors: [], createdBy: 'ari', ...over });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cybersugar-portal-gdd',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/ari'), user('ari', ['Artist'], { projectIds: ['p1'] }));
    await setDoc(doc(db, 'users/wes'), user('wes', ['Writer'], { projectIds: ['p1'] }));
    await setDoc(doc(db, 'users/kai'), user('kai', ['Audio'], { projectIds: ['p1'] }));
    await setDoc(doc(db, 'users/ava'), user('ava', ['Artist'], { projectIds: ['p2'] }));
    await setDoc(doc(db, 'users/zed'), user('zed', ['Musician'], { projectIds: [] }));
    await setDoc(doc(db, 'users/boss'), user('boss', [], { isAdmin: true }));
    await setDoc(doc(db, 'users/pat'), user('pat', [], { status: 'pending' }));
    await setDoc(doc(db, 'projects/p1'), { name: 'Interim', status: 'active', members: ['ari', 'wes', 'kai'], lead: 'ari' });
    await setDoc(doc(db, 'projects/p2'), { name: 'Solais', status: 'active', members: ['ava'], lead: 'ava' });
  });
});

after(async () => { await env.cleanup(); });

const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const seedDoc = () => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'gdds/p1'), gdd());
  await setDoc(doc(db, 'gdds/p1/modules/m1'), mod({ editors: ['wes'] }));
  await setDoc(doc(db, 'gdds/p1/modules/m2'), mod({ title: 'Mechanics', category: 'gameplay', order: 20 }));
});
// Saves a module the way the portal does: the module, plus its next version, in one write.
const save = (db, mid, base, patch, { note = '', rev = {} } = {}) => {
  const b = writeBatch(db);
  const next = { title: 'Core Concept', summary: '', blocks: [{ id: 'b1', kind: 'text', text: '' }], ...patch };
  b.update(doc(db, `gdds/p1/modules/${mid}`), { ...patch, version: base + 1 });
  b.set(doc(db, `gdds/p1/modules/${mid}/revisions/${base + 1}`), {
    version: base + 1, title: next.title, summary: next.summary, blocks: next.blocks, note, by: rev.by ?? 'x', at: 1, ...rev,
  });
  return b.commit();
};

test('a project’s lead starts its design document; nobody else on the team can', async () => {
  const start = (uid, id = 'p1', over = {}) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, `gdds/${id}`), gdd({ author: uid, createdBy: uid, ...over }));
    b.set(doc(db, `gdds/${id}/modules/new1`), mod());
    b.update(doc(db, 'projects/p1'), { hasGdd: true });
    return b.commit();
  };
  await assertFails(start('wes'));
  await assertFails(start('ari', 'p1x'));                                 // id must be the project's
  await assertFails(start('ari', 'p1', { editors: ['wes'] }));           // editors are added later
  await assertSucceeds(start('ari'));
  await assertFails(setDoc(doc(as('ava'), 'gdds/p2b'), gdd({ projectId: 'p1', author: 'ava', createdBy: 'ava' })));
});

test('the project’s team reads its design document; nobody else does', async () => {
  await seedDoc();
  await assertSucceeds(getDoc(doc(as('wes'), 'gdds/p1')));
  await assertSucceeds(getDocs(collection(as('kai'), 'gdds/p1/modules')));
  await assertSucceeds(getDoc(doc(as('boss'), 'gdds/p1/modules/m1')));
  await assertFails(getDoc(doc(as('ava'), 'gdds/p1')));
  await assertFails(getDocs(collection(as('zed'), 'gdds/p1/modules')));
  await assertFails(getDoc(doc(as('pat'), 'gdds/p1')));
  await assertSucceeds(getDoc(doc(as('ava'), 'gdds/p2')));             // not started yet: allowed to find out
});

test('module editors save new versions; everyone else on the team can only read', async () => {
  await seedDoc();
  const wes = as('wes');
  await assertSucceeds(save(wes, 'm1', 0, { summary: 'A moth finds its way home.' }, { rev: { by: 'wes' } }));
  await assertFails(updateDoc(doc(wes, 'gdds/p1/modules/m1'), { summary: 'No version kept' }));
  await assertFails(save(wes, 'm1', 1, { summary: 'Mismatch' }, { rev: { by: 'wes', summary: 'Something else' } }));
  await assertFails(save(wes, 'm1', 1, { summary: 'Someone else' }, { rev: { by: 'kai' } }));
  await assertFails(save(wes, 'm1', 0, { summary: 'Stale version' }, { rev: { by: 'wes' } }));
  await assertFails(updateDoc(doc(wes, 'gdds/p1/modules/m1'), { editors: ['wes', 'kai'] }));
  await assertFails(updateDoc(doc(wes, 'gdds/p1/modules/m1'), { frozen: true }));
  await assertFails(updateDoc(doc(wes, 'gdds/p1/modules/m1'), { order: 1 }));   // top-level order is the lead’s
  await assertFails(save(as('kai'), 'm1', 1, { summary: 'Not my module' }, { rev: { by: 'kai' } }));
  await assertFails(save(wes, 'm2', 0, { title: 'Mechanics', summary: 'Not mine either' }, { rev: { by: 'wes' } }));
  // The lead edits anything, and can make someone an editor of the whole document.
  await assertSucceeds(save(as('ari'), 'm2', 0, { title: 'Mechanics', summary: 'Drag lamps.' }, { rev: { by: 'ari' } }));
  await assertSucceeds(updateDoc(doc(as('ari'), 'gdds/p1/modules/m2'), { editors: ['kai'] }));
  await assertSucceeds(save(as('kai'), 'm2', 1, { title: 'Mechanics', summary: 'Drag lamps and mirrors.' }, { rev: { by: 'kai' } }));
  await assertFails(updateDoc(doc(wes, 'gdds/p1'), { editors: ['wes'] }));
  await assertSucceeds(updateDoc(doc(as('ari'), 'gdds/p1'), { editors: ['wes'] }));
  await assertSucceeds(save(wes, 'm2', 2, { title: 'Mechanics', summary: 'Wes can edit everything now.' }, { rev: { by: 'wes' } }));
  // Anyone on the team can mark the document as just updated, and nothing else.
  await assertSucceeds(updateDoc(doc(as('kai'), 'gdds/p1'), { updatedAt: 5, updatedBy: 'kai' }));
  await assertFails(updateDoc(doc(as('kai'), 'gdds/p1'), { tagline: 'Mine now' }));
  await assertFails(updateDoc(doc(as('ava'), 'gdds/p1'), { updatedAt: 5, updatedBy: 'ava' }));
  // Versions can be read by the team, and never changed.
  const revs = await assertSucceeds(getDocs(collection(as('kai'), 'gdds/p1/modules/m1/revisions')));
  if (revs.size !== 1) throw new Error(`expected 1 version, got ${revs.size}`);
  await assertFails(updateDoc(doc(as('ari'), 'gdds/p1/modules/m1/revisions/1'), { note: 'rewritten' }));
});

test('frozen modules change only by the lead, and only with a reason', async () => {
  await seedDoc();
  await assertFails(updateDoc(doc(as('wes'), 'gdds/p1/modules/m1'), { frozen: true }));
  await assertSucceeds(updateDoc(doc(as('ari'), 'gdds/p1/modules/m1'), { frozen: true }));
  await assertFails(save(as('wes'), 'm1', 0, { summary: 'Editors can’t change it now' }, { rev: { by: 'wes' } }));
  await assertFails(save(as('ari'), 'm1', 0, { summary: 'No reason given' }, { rev: { by: 'ari' } }));
  await assertSucceeds(save(as('ari'), 'm1', 0, { summary: 'With a reason' }, { note: 'Playtests showed the hook was unclear', rev: { by: 'ari' } }));
});

test('editors add and remove sub-modules under their modules', async () => {
  await seedDoc();
  const wes = as('wes');
  await assertSucceeds(setDoc(doc(wes, 'gdds/p1/modules/s1'), mod({ title: 'Act 1', parentId: 'm1', editors: ['wes'] })));
  await assertFails(setDoc(doc(wes, 'gdds/p1/modules/s2'), mod({ title: 'Act 2', parentId: 'm1', editors: [] })));     // keeps its parent’s editors
  await assertFails(setDoc(doc(wes, 'gdds/p1/modules/s3'), mod({ title: 'Act 3', parentId: 'm2' })));                  // not wes’s module
  await assertFails(setDoc(doc(wes, 'gdds/p1/modules/t1'), mod({ title: 'New top-level module' })));
  await assertFails(setDoc(doc(wes, 'gdds/p1/modules/s4'), mod({ title: 'Act 4', parentId: 'm1', editors: ['wes'], version: 3 })));
  await assertSucceeds(updateDoc(doc(wes, 'gdds/p1/modules/s1'), { order: 5 }));
  await assertSucceeds(deleteDoc(doc(wes, 'gdds/p1/modules/s1')));
  await assertFails(deleteDoc(doc(wes, 'gdds/p1/modules/m1')));
  await assertSucceeds(deleteDoc(doc(as('ari'), 'gdds/p1/modules/m1')));
});

test('comments: everyone who reads can comment; the author and the module’s editors resolve', async () => {
  await seedDoc();
  const c = (by, over = {}) => ({ moduleId: 'm1', threadId: null, text: 'Is this turn-based?', by, at: 1, resolved: false, ...over });
  await assertSucceeds(setDoc(doc(as('kai'), 'gdds/p1/comments/c1'), c('kai')));
  await assertSucceeds(setDoc(doc(as('ari'), 'gdds/p1/comments/c2'), c('ari', { threadId: 'c1', text: 'Real time, for now.' })));
  await assertFails(setDoc(doc(as('kai'), 'gdds/p1/comments/c3'), c('wes')));            // as someone else
  await assertFails(setDoc(doc(as('ava'), 'gdds/p1/comments/c4'), c('ava')));            // not on the team
  await assertFails(setDoc(doc(as('kai'), 'gdds/p1/comments/c5'), c('kai', { text: '' })));
  await assertFails(updateDoc(doc(as('ari'), 'gdds/p1/comments/c1'), { text: 'edited' }));
  await assertSucceeds(updateDoc(doc(as('wes'), 'gdds/p1/comments/c1'), { resolved: true, resolvedBy: 'wes', resolvedAt: 2 }));   // module editor
  await assertSucceeds(updateDoc(doc(as('kai'), 'gdds/p1/comments/c1'), { resolved: false, resolvedBy: null, resolvedAt: null }));  // its author
  await assertFails(updateDoc(doc(as('kai'), 'gdds/p1/comments/c2'), { resolved: true }));   // neither
  await assertFails(deleteDoc(doc(as('kai'), 'gdds/p1/comments/c2')));
  await assertSucceeds(deleteDoc(doc(as('kai'), 'gdds/p1/comments/c1')));
});

test('anyone can pitch; the whole studio reads and comments; an admin makes it a project', async () => {
  const zed = as('zed');
  const pitch = { projectId: null, title: 'Lantern Post', tagline: '', template: 'puzzle', author: 'zed', editors: [], createdBy: 'zed' };
  await assertFails(setDoc(doc(as('pat'), 'gdds/x1'), { ...pitch, author: 'pat', createdBy: 'pat' }));
  await assertFails(setDoc(doc(zed, 'gdds/x1'), { ...pitch, author: 'ari' }));
  await assertSucceeds(setDoc(doc(zed, 'gdds/x1'), pitch));
  await assertSucceeds(setDoc(doc(zed, 'gdds/x1/modules/m1'), mod()));
  await assertSucceeds(getDoc(doc(as('ari'), 'gdds/x1')));
  await assertSucceeds(getDocs(query(collection(as('ava'), 'gdds'), where('projectId', '==', null))));
  await assertFails(getDocs(collection(as('ava'), 'gdds')));
  await assertSucceeds(setDoc(doc(as('ava'), 'gdds/x1/comments/c1'), { moduleId: 'm1', threadId: null, text: 'Love it', by: 'ava', at: 1, resolved: false }));
  const pitchSave = (db, by, base) => {
    const b = writeBatch(db);
    b.update(doc(db, 'gdds/x1/modules/m1'), { summary: `by ${by}`, version: base + 1 });
    b.set(doc(db, `gdds/x1/modules/m1/revisions/${base + 1}`), { version: base + 1, title: 'Core Concept', summary: `by ${by}`, blocks: [{ id: 'b1', kind: 'text', text: '' }], note: '', by, at: 1 });
    return b.commit();
  };
  await assertFails(pitchSave(as('ari'), 'ari', 0));
  await assertSucceeds(updateDoc(doc(zed, 'gdds/x1'), { editors: ['ari'] }));
  await assertSucceeds(pitchSave(as('ari'), 'ari', 0));
  await assertFails(updateDoc(doc(zed, 'gdds/x1'), { projectId: 'x1' }));                 // only admins
  await assertFails(deleteDoc(doc(as('ari'), 'gdds/x1')));
  // An admin makes it a project with Ava as lead. Now only that project’s team reads it.
  const boss = as('boss');
  const b = writeBatch(boss);
  b.set(doc(boss, 'projects/x1'), { name: 'Lantern Post', status: 'planning', members: ['ava'], lead: 'ava', hasGdd: true });
  b.update(doc(boss, 'gdds/x1'), { projectId: 'x1' });
  await assertSucceeds(b.commit());
  await assertFails(getDoc(doc(zed, 'gdds/x1')));
  await assertSucceeds(getDoc(doc(as('ava'), 'gdds/x1/modules/m1')));
  await assertFails(deleteDoc(doc(as('ava'), 'gdds/x1')));                                // a project's document stays
});

test('a pitch’s author can delete it', async () => {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'gdds/x2'), { projectId: null, title: 'Idea', author: 'zed', editors: [], createdBy: 'zed' }));
  await assertSucceeds(deleteDoc(doc(as('zed'), 'gdds/x2')));
});

test('only admins set a project’s design document task', async () => {
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), { gddTaskId: 't1' }));
  await assertSucceeds(updateDoc(doc(as('ari'), 'projects/p1'), { hasGdd: true }));
  await assertSucceeds(updateDoc(doc(as('boss'), 'projects/p1'), { gddTaskId: 't1' }));
  await assertSucceeds(updateDoc(doc(as('boss'), 'projects/p1'), { members: arrayUnion('zed') }));
});
