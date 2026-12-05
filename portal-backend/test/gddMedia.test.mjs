// Security rules tests for design document images, covers, snapshots, and the design document Drive folder.
// Run with `npm test` from portal-backend/.
import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, writeBatch } from 'firebase/firestore';

let env;
const user = (uid, teams, over = {}) => ({
  uid, name: uid, email: `${uid}@example.com`, status: 'active', teams, isAdmin: false, settings: {}, ...over,
});
const mod = (over = {}) => ({
  type: 'custom', title: 'Art Direction', category: 'art', parentId: null, order: 10, summary: '',
  blocks: [], editors: [], status: 'draft', frozen: false, version: 0, ...over,
});
const PREVIEW = `data:image/webp;base64,${'A'.repeat(2000)}`;
const image = (by, over = {}) => ({ moduleId: 'm1', name: 'attic.png', preview: PREVIEW, w: 800, h: 480, driveId: 'abc', url: 'https://drive.google.com/file/d/abc/view', by, at: 1, ...over });
const snapshot = (by, over = {}) => ({ name: 'Pitch v1', note: '', title: 'Interim', tagline: '', count: 2, by, at: 1, ...over });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cybersugar-portal-gdd-media',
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
    await setDoc(doc(db, 'users/zed'), user('zed', ['Musician'], { projectIds: [] }));
    await setDoc(doc(db, 'users/boss'), user('boss', [], { isAdmin: true }));
    await setDoc(doc(db, 'projects/p1'), { name: 'Interim', status: 'active', members: ['ari', 'wes', 'kai'], lead: 'ari', driveOwner: 'boss', driveFolderId: 'f1' });
    await setDoc(doc(db, 'gdds/p1'), { projectId: 'p1', title: 'Interim', tagline: '', template: 'narrative', author: 'ari', editors: [], createdBy: 'ari' });
    await setDoc(doc(db, 'gdds/p1/modules/m1'), mod({ editors: ['wes'] }));
    await setDoc(doc(db, 'gdds/p1/modules/m2'), mod({ title: 'Design Bible', editors: ['wes'], frozen: true }));
    await setDoc(doc(db, 'gdds/pitch1'), { projectId: null, title: 'Lantern Post', tagline: '', template: 'blank', author: 'zed', editors: [], createdBy: 'zed' });
    await setDoc(doc(db, 'gdds/pitch1/modules/m1'), mod());
  });
});

after(async () => { await env.cleanup(); });

const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const seedImage = (path, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data));

test('a module’s editors and the lead add images; others on the team can only look', async () => {
  await assertSucceeds(setDoc(doc(as('wes'), 'gdds/p1/images/i1'), image('wes')));
  await assertSucceeds(setDoc(doc(as('ari'), 'gdds/p1/images/i2'), image('ari')));
  await assertFails(setDoc(doc(as('kai'), 'gdds/p1/images/i3'), image('kai')));            // not an editor
  await assertFails(setDoc(doc(as('zed'), 'gdds/p1/images/i4'), image('zed')));            // not on the project
  await assertFails(setDoc(doc(as('wes'), 'gdds/p1/images/i5'), image('ari')));            // in someone else's name
  await assertSucceeds(getDoc(doc(as('kai'), 'gdds/p1/images/i1')));
  await assertSucceeds(getDocs(collection(as('kai'), 'gdds/p1/images')));
  await assertFails(getDoc(doc(as('zed'), 'gdds/p1/images/i1')));
});

test('images must be previews, not anything else', async () => {
  const db = as('wes');
  await assertFails(setDoc(doc(db, 'gdds/p1/images/a'), image('wes', { preview: 'https://example.com/x.png' })));
  await assertFails(setDoc(doc(db, 'gdds/p1/images/b'), image('wes', { preview: `data:image/webp;base64,${'A'.repeat(760000)}` })));
  await assertFails(setDoc(doc(db, 'gdds/p1/images/c'), image('wes', { secret: true })));
  await assertFails(setDoc(doc(db, 'gdds/p1/images/d'), image('wes', { w: 0 })));
  await assertSucceeds(setDoc(doc(db, 'gdds/p1/images/e'), image('wes', { preview: `data:image/jpeg;base64,${'A'.repeat(600000)}` })));
  await assertFails(updateDoc(doc(db, 'gdds/p1/images/e'), { name: 'renamed.png' }));       // images never change
});

test('frozen modules take new images only from the lead; covers only from whoever runs the document', async () => {
  await assertFails(setDoc(doc(as('wes'), 'gdds/p1/images/f1'), image('wes', { moduleId: 'm2' })));
  await assertSucceeds(setDoc(doc(as('ari'), 'gdds/p1/images/f2'), image('ari', { moduleId: 'm2' })));
  await assertFails(setDoc(doc(as('wes'), 'gdds/p1/images/c1'), image('wes', { moduleId: null })));
  await assertSucceeds(setDoc(doc(as('ari'), 'gdds/p1/images/c2'), image('ari', { moduleId: null })));
  // On a pitch, its author.
  await assertSucceeds(setDoc(doc(as('zed'), 'gdds/pitch1/images/p1'), image('zed')));
  await assertFails(setDoc(doc(as('wes'), 'gdds/pitch1/images/p2'), image('wes')));
});

test('the lead sets the cover; nobody else can', async () => {
  const cover = { cover: { imageId: 'i1', thumb: 'data:image/webp;base64,AAAA' } };
  await assertFails(updateDoc(doc(as('wes'), 'gdds/p1'), cover));
  await assertSucceeds(updateDoc(doc(as('ari'), 'gdds/p1'), cover));
  await assertFails(updateDoc(doc(as('ari'), 'gdds/p1'), { cover: { imageId: 'i1', thumb: 'x'.repeat(90000) } }));
  await assertFails(updateDoc(doc(as('ari'), 'gdds/p1'), { cover: { imageId: 'i1', thumb: 'x', extra: 1 } }));
  await assertSucceeds(updateDoc(doc(as('ari'), 'gdds/p1'), { cover: null }));
});

test('images go when their uploader or the lead deletes them, or with their module', async () => {
  await seedImage('gdds/p1/images/w1', image('wes'));
  await seedImage('gdds/p1/images/w2', image('wes'));
  await seedImage('gdds/p1/images/w3', image('wes'));
  await assertFails(deleteDoc(doc(as('kai'), 'gdds/p1/images/w1')));
  await assertSucceeds(deleteDoc(doc(as('wes'), 'gdds/p1/images/w1')));
  await assertSucceeds(deleteDoc(doc(as('ari'), 'gdds/p1/images/w2')));
  // Once the module is gone, anyone who reads the document may clear its images away.
  await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'gdds/p1/modules/m1')));
  await assertSucceeds(deleteDoc(doc(as('kai'), 'gdds/p1/images/w3')));
});

test('the lead takes and deletes snapshots; the team reads them; nobody changes them', async () => {
  const take = (uid, id, over = {}) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, `gdds/p1/snapshots/${id}`), snapshot(uid, over));
    b.set(doc(db, `gdds/p1/snapshots/${id}/modules/m1`), mod());
    return b.commit();
  };
  await assertFails(take('wes', 's0'));
  await assertFails(take('ari', 's0', { name: '' }));
  await assertFails(take('ari', 's0', { by: 'wes' }));
  await assertSucceeds(take('ari', 's1'));
  await assertSucceeds(getDoc(doc(as('kai'), 'gdds/p1/snapshots/s1')));
  await assertSucceeds(getDocs(collection(as('kai'), 'gdds/p1/snapshots/s1/modules')));
  await assertFails(getDoc(doc(as('zed'), 'gdds/p1/snapshots/s1')));
  await assertFails(updateDoc(doc(as('ari'), 'gdds/p1/snapshots/s1'), { name: 'Renamed' }));
  await assertFails(setDoc(doc(as('wes'), 'gdds/p1/snapshots/s1/modules/m9'), mod()));
  await assertFails(setDoc(doc(as('ari'), 'gdds/p1/snapshots/nope/modules/m9'), mod()));   // only inside a snapshot
  await assertFails(deleteDoc(doc(as('wes'), 'gdds/p1/snapshots/s1')));
  await assertSucceeds(deleteDoc(doc(as('ari'), 'gdds/p1/snapshots/s1/modules/m1')));
  await assertSucceeds(deleteDoc(doc(as('ari'), 'gdds/p1/snapshots/s1')));
  // A pitch's author takes snapshots of their pitch; an admin can too.
  const db = as('zed');
  await assertSucceeds(setDoc(doc(db, 'gdds/pitch1/snapshots/s2'), snapshot('zed')));
  await assertSucceeds(setDoc(doc(as('boss'), 'gdds/pitch1/snapshots/s3'), snapshot('boss')));
});

test('only admins save a project’s design document folder; leads can’t', async () => {
  const folder = { designFolderId: 'f2', designFolderUrl: 'https://drive.google.com/drive/folders/f2' };
  await assertFails(updateDoc(doc(as('ari'), 'projects/p1'), folder));
  await assertSucceeds(updateDoc(doc(as('ari'), 'projects/p1'), { description: 'Still allowed' }));
  await assertSucceeds(updateDoc(doc(as('boss'), 'projects/p1'), folder));
});
