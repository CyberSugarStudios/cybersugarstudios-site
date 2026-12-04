// Project folders the portal makes and shares by itself.
//
// When an admin creates a project, the portal makes a folder for it in that admin's Google Drive (inside a
// "CyberSugar Team Portal" folder), with a subfolder for each team. It links them on the project and shares
// the project folder with the project's members and the studio's admins, so they can upload.
//
// Google only lets the portal change sharing on a folder from the account that made it. So when people join
// or leave later, the admin who made the folder brings its sharing up to date: on its own while they have
// the portal open with Drive connected, otherwise with one click on a reminder banner.
import { api, getState } from './store.js';
import {
  driveConfigured, driveToken, hasDriveToken, createProjectFolders, folderAccessChanges, updateFolderAccess, renameFolder,
} from './drive.js';
import { nameOf, userOf } from './selectors.js';

/** Whether the portal can make Drive folders here (not in the demo, which has no Google connection). */
export const autoDriveAvailable = () => driveConfigured() && getState().mode !== 'demo';

/** Starts Drive sign-in. Call it in the click handler itself, before any await. */
export const connectDrive = () => {
  const p = driveToken(getState().me?.email);
  p.catch(() => { /* reported by whoever awaits it */ });
  return p;
};

export const isPortalFolder = (p) => !!(p?.driveFolderId && p.driveOwner);

/** Changes needed on a project folder, worked out only once everyone's account has loaded. */
export function accessChanges(p, s = getState()) {
  return folderAccessChanges(p, s.users, !!s.allPeople);
}

/** Who couldn't be shared with, as one readable sentence (or ''). */
export function describeFailures(failed, s = getState()) {
  if (!failed.length) return '';
  const first = failed[0];
  const who = failed.map((f) => nameOf(s, f.uid));
  return `Drive access couldn’t be updated for ${listNames(who)}. ${first.message}`;
}

const listNames = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);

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
 * Brings a portal-made folder's sharing in line with the project's members and saves the result.
 * Returns the people it couldn't share with.
 */
export async function shareProjectFolder(p, tok) {
  const { add, remove } = accessChanges(p);
  if (!add.length && !remove.length) return [];
  const { shares, failed } = await updateFolderAccess(tok, p.driveFolderId, { add, remove, shares: p.driveShares ?? {} });
  await api().updateProject(p.id, { driveShares: shares });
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
    .map((p) => ({ p, ...accessChanges(p, s) }))
    .filter((x) => x.add.length || x.remove.length);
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
  const fresh = foldersBehind(s).flatMap(({ p, add, remove }) => [
    ...add.map((a) => `${p.id}+${a.uid}`), ...remove.map((uid) => `${p.id}-${uid}`)]).filter((k) => !tried.has(k));
  if (!fresh.length) return;
  fresh.forEach((k) => tried.add(k));
  catchUpAll(driveToken(s.me.email)).catch((e) => console.warn('Drive sharing update failed', e));
}

/** True when a member is waiting for the folder's owner to share it with them. */
export function waitingForAccess(p, uid) {
  return isPortalFolder(p) && p.driveOwner !== uid && !(p.driveShares ?? {})[uid];
}

/** The name of the admin who made a project's folder, for people who may not be able to see their profile. */
export const folderOwnerName = (s, p) => userOf(s, p.driveOwner)?.name ?? 'An admin';
