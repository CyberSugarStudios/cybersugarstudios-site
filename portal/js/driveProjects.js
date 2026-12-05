// Project folders the portal makes and shares by itself.
//
// When an admin creates a project, the portal makes a folder for it in that admin's Google Drive (inside a
// "CyberSugar Team Portal" folder), with a subfolder for each role and one for the design document's images.
// It links them on the project and shares them: admins get the whole project folder, and everyone else gets
// the folders for their roles on it, plus the design document folder.
//
// Google only lets the portal change sharing on a folder from the account that made it. So when people join
// or leave later, the admin who made the folder brings its sharing up to date: on its own while they have
// the portal open with Drive connected, otherwise with one click on a reminder banner.
import { api, getState } from './store.js';
import {
  driveConfigured, driveToken, hasDriveToken, createProjectFolders, createDesignFolder, folderAccessChanges, updateFolderAccess, renameFolder, sharesByFolder,
} from './drive.js';
import { nameOf, userOf } from './selectors.js';
import { andList } from './lib/util.js';

/** Whether the portal can make Drive folders here (not in the demo, which has no Google connection). */
export const autoDriveAvailable = () => driveConfigured() && getState().mode !== 'demo';

/** Starts Drive sign-in. Call it in the click handler itself, before any await. */
export const connectDrive = () => {
  const p = driveToken(getState().me?.email);
  p.catch(() => { /* reported by whoever awaits it */ });
  return p;
};

export const isPortalFolder = (p) => !!(p?.driveFolderId && p.driveOwner);

/** Sharing changes needed on a project's folders (removals only once everyone's account has loaded). */
export function accessChanges(p, s = getState()) {
  return folderAccessChanges(p, s.users, !!s.allPeople);
}

/** How many people a project's folder sharing is waiting on. */
export const pendingCount = (changes) => new Set(changes.flatMap((c) => [...c.add.map((a) => a.uid), ...c.remove])).size;

/** Who couldn't be shared with, as one readable sentence (or ''). */
export function describeFailures(failed, s = getState()) {
  if (!failed.length) return '';
  const first = failed[0];
  const who = [...new Set(failed.map((f) => nameOf(s, f.uid)))];
  return `Drive access couldn’t be updated for ${andList(who)}. ${first.message}`;
}

// One Drive job at a time, so two updates never race to share the same folder or overwrite each other's
// record of who it's shared with. When the queue empties, check whether anything changed meanwhile.
let queue = Promise.resolve();
let jobs = 0;
function exclusive(fn) {
  jobs++;
  const run = queue.then(fn);
  queue = run.catch(() => {}).finally(() => { jobs--; if (!jobs) autoCatchUp(); });
  return run;
}

/**
 * Brings a portal-made folder's sharing in line with the project's members and saves the result. Makes the
 * design document folder first, for projects made before there was one. Returns the people it couldn't
 * share with.
 */
export async function shareProjectFolder(p, tok) {
  const changes = accessChanges(p);
  if (!changes.length) return [];
  const missing = changes.find((c) => c.key === 'design' && !c.folderId);
  if (missing) {
    const fields = await createDesignFolder(tok, p.driveFolderId);
    await api().updateProject(p.id, fields);
    missing.folderId = fields.designFolderId;
  }
  const before = sharesByFolder(p.driveShares);
  const next = { ...before };
  const failed = [];
  for (const c of changes) {
    if (!c.add.length && !c.remove.length) continue;
    const r = await updateFolderAccess(tok, c.folderId, { add: c.add, remove: c.remove, shares: before[c.key] ?? {} });
    next[c.key] = r.shares;
    failed.push(...r.failed);
  }
  await api().updateProject(p.id, { driveShares: next });
  return failed;
}

/**
 * Makes a project's Drive folders, links them on the project, and shares them.
 * `p` is the project as saved ({ id, name, members, … }); `tokP` comes from connectDrive().
 * Returns the people it couldn't share with.
 */
export function setUpProjectDrive(p, tokP) {
  return exclusive(async () => {
    const tok = await tokP;
    const s = getState();
    const uid = s.me.uid;
    const roots = s.config.driveRoots ?? {};
    const { rootId, fields } = await createProjectFolders(tok, { name: p.name, rootId: roots[uid] });
    if (rootId !== roots[uid]) await api().updateConfig({ driveRoots: { ...roots, [uid]: rootId } });
    const linked = { ...fields, driveOwner: uid, driveShares: {} };
    await api().updateProject(p.id, linked);
    return shareProjectFolder({ ...p, ...linked }, tok);
  });
}

/** Saves a renamed project's name onto its folder, and its members onto the folder's sharing. */
export function updateProjectDrive(before, after, tokP) {
  return exclusive(async () => {
    const tok = await tokP;
    if (after.name !== before.name) await renameFolder(tok, before.driveFolderId, after.name);
    return shareProjectFolder({ ...before, ...after, driveShares: getState().projects[before.id]?.driveShares ?? before.driveShares }, tok);
  });
}

/** Portal-made folders this person manages whose sharing is behind their projects' members. */
export function foldersBehind(s = getState()) {
  if (!s.me?.isAdmin || !s.allPeople || !autoDriveAvailable()) return [];
  return Object.values(s.projects)
    .filter((p) => p.driveOwner === s.me.uid && p.driveFolderId)
    .map((p) => ({ p, changes: accessChanges(p, s) }))
    .filter((x) => x.changes.length);
}

const tried = new Set();       // changes already tried on their own this session, so failures don't repeat

/** Updates every folder that's behind. Returns the people it couldn't share with. */
export function catchUpAll(tokP) {
  return exclusive(async () => {
    const tok = await tokP;
    const failed = [];
    for (const { p } of foldersBehind()) failed.push(...(await shareProjectFolder(p, tok)));
    return failed;
  });
}

/**
 * Called whenever projects or people change. If this admin already has Drive connected in this tab, folders
 * catch up without asking. Each change is tried once on its own; anything left shows on the reminder banner.
 */
export function autoCatchUp(s = getState()) {
  if (jobs || !hasDriveToken()) return;
  const fresh = foldersBehind(s).flatMap(({ p, changes }) => changes.flatMap((c) => [
    ...(c.folderId ? [] : [`${p.id}/${c.key}:new`]),
    ...c.add.map((a) => `${p.id}/${c.key}+${a.uid}`), ...c.remove.map((uid) => `${p.id}/${c.key}-${uid}`)])).filter((k) => !tried.has(k));
  if (!fresh.length) return;
  fresh.forEach((k) => tried.add(k));
  catchUpAll(driveToken(s.me.email)).catch((e) => console.warn('Drive sharing update failed', e));
}

/** True when someone is still waiting for the folder's owner to share one of these role folders with them. */
export function waitingForAccess(p, uid, roles) {
  if (!isPortalFolder(p) || p.driveOwner === uid) return false;
  const shares = sharesByFolder(p.driveShares);
  if (shares.project?.[uid]) return false;
  return roles.some((r) => p.teamFolderIds?.[r] && !shares[r]?.[uid]);
}

/**
 * The Drive folder this person adds a project's design document images to: its design document folder once
 * it's shared with them (or a folder pasted by hand). Null if there isn't one they can use yet.
 */
export function designFolderFor(p, s = getState()) {
  if (!p) return null;
  const uid = s.me?.uid;
  if (!isPortalFolder(p)) return p.driveFolderUrl || null;
  if (!p.designFolderUrl) return null;
  if (p.driveOwner === uid || s.me?.isAdmin) return p.designFolderUrl;
  return sharesByFolder(p.driveShares).design?.[uid] ? p.designFolderUrl : null;
}

/** Whether this viewer can open a portal-made project's main folder (admins), or only their role folders. */
export const opensWholeFolder = (p, v) => !isPortalFolder(p) || v.isAdmin || p.driveOwner === v.uid;

/** The name of the admin who made a project's folder, for people who may not be able to see their profile. */
export const folderOwnerName = (s, p) => userOf(s, p.driveOwner)?.name ?? 'An admin';
