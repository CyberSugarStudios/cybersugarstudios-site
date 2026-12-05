// Google Drive: uploads through Google's own file picker, plus the project folders the portal makes and
// shares by itself. The portal asks only for the narrow "drive.file" permission: it can see the files
// and folders someone uploads, picks, or creates here, nothing else in their Drive.
import { googleDrive } from './config.js';
import { TEAM_IDS } from './lib/constants.js';
import { driveId } from './lib/util.js';
import { rolesOn } from './selectors.js';

export const driveConfigured = () => !!(googleDrive.apiKey && googleDrive.clientId);

const GIS = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
export const ROOT_FOLDER_NAME = 'CyberSugar Team Portal';
/** Each project folder has one of these for its design document's images, shared with the whole team. */
export const DESIGN_FOLDER_NAME = 'Design Document';
export const folderUrl = (id) => `https://drive.google.com/drive/folders/${id}`;

const scripts = {};
function loadScript(src) {
  scripts[src] ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = resolve;
    s.onerror = () => { delete scripts[src]; reject(new Error('Couldn’t reach Google. Check your connection and try again.')); };
    document.head.append(s);
  });
  return scripts[src];
}

/** Loads Google's sign-in script ahead of time, so a later click can open Google's window right away. */
export function preloadDrive() {
  if (driveConfigured()) loadScript(GIS).catch(() => { /* retried on the next click */ });
}

let token = null;
let tokenExpires = 0;
let pendingToken = null;
export const hasDriveToken = () => !!token && Date.now() < tokenExpires - 60000;

/**
 * A Drive access token for this person. Browsers only let Google's sign-in window open in direct
 * response to a click, so call this in the click handler itself, before any await.
 */
export function driveToken(email) {
  if (hasDriveToken()) return Promise.resolve(token);
  if (pendingToken) return pendingToken;
  const ask = () => new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: googleDrive.clientId,
      scope: SCOPE,
      login_hint: email,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        if (window.google.accounts.oauth2.hasGrantedAllScopes && !window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
          return reject(new Error('Google Drive access wasn’t allowed. Try again and tick the Drive box.'));
        }
        token = r.access_token;
        tokenExpires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        resolve(token);
      },
      error_callback: (e) => reject(new Error(
        e?.type === 'popup_closed' ? 'The Google window was closed.'
          : e?.type === 'popup_failed_to_open' ? 'Your browser blocked Google’s window. Allow pop-ups for this site, then try again.'
            : (e?.message || 'Google sign-in for Drive failed.'))),
    });
    client.requestAccessToken({ prompt: '' });
  });
  // If Google's script is already here, ask now, still inside the click. Otherwise load it first.
  pendingToken = (window.google?.accounts?.oauth2 ? ask() : loadScript(GIS).then(ask))
    .finally(() => { pendingToken = null; });
  return pendingToken;
}

// ---------- Drive REST calls ----------

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function driveError(status, body) {
  const msg = body?.error?.message ?? '';
  if (status === 401) return 'Your Google sign-in for Drive expired. Try again.';
  if (status === 403 && /has not been used|is disabled|not enabled/i.test(msg)) {
    return 'The Google Drive API isn’t turned on for the portal’s Google Cloud project yet (SETUP.md, step 10).';
  }
  if (status === 404) return 'Drive couldn’t find that folder. It may have been deleted.';
  return msg ? `Google Drive said: ${msg}` : `Google Drive returned an error (${status}).`;
}

async function call(tok, path, { method = 'GET', query = {}, body } = {}) {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries({ supportsAllDrives: true, ...query })) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${tok}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error('Couldn’t reach Google Drive. Check your connection and try again.');
    }
    if (r.status === 204) return null;
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    const reason = data?.error?.errors?.[0]?.reason ?? '';
    // Google asks apps to slow down and retry when it's busy.
    const busy = r.status === 429 || r.status >= 500 || /rateLimitExceeded/i.test(reason);
    if (busy && attempt < 4) { await wait(500 * 2 ** attempt); continue; }
    if (r.status === 401) { token = null; tokenExpires = 0; }
    throw Object.assign(new Error(driveError(r.status, data)), { status: r.status, reason });
  }
}

const createFolder = (tok, name, parent) => call(tok, 'files', {
  method: 'POST', query: { fields: 'id' }, body: { name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) },
});

async function folderStillThere(tok, id) {
  if (!id) return false;
  try {
    const f = await call(tok, `files/${id}`, { query: { fields: 'id,trashed' } });
    return !f.trashed;
  } catch (e) {
    // Gone, or not one this sign-in can use. Anything else (Drive busy, API switched off) is a real error.
    if (e.status === 404 || ['insufficientFilePermissions', 'appNotAuthorizedToFile'].includes(e.reason)) return false;
    throw e;
  }
}

/**
 * Makes a project's folder, with a subfolder for each team and one for the design document, inside the
 * portal's own folder in this person's Drive (made too if it doesn't exist yet or was deleted). Returns the
 * portal folder's ID and the fields to save on the project.
 */
export async function createProjectFolders(tok, { name, rootId }) {
  const root = (await folderStillThere(tok, rootId)) ? rootId : (await createFolder(tok, ROOT_FOLDER_NAME)).id;
  const project = await createFolder(tok, name, root);
  const teamFolderIds = {};
  let design;
  try {
    // One at a time: Drive limits how fast one person can make files.
    for (const team of TEAM_IDS) teamFolderIds[team] = (await createFolder(tok, team, project.id)).id;
    design = (await createFolder(tok, DESIGN_FOLDER_NAME, project.id)).id;
  } catch (e) {
    // Don't leave a half-made folder behind for the next try to duplicate.
    await call(tok, `files/${project.id}`, { method: 'PATCH', body: { trashed: true } }).catch(() => {});
    throw e;
  }
  return {
    rootId: root,
    fields: {
      driveFolderId: project.id,
      driveFolderUrl: folderUrl(project.id),
      teamFolderIds,
      teamFolders: Object.fromEntries(Object.entries(teamFolderIds).map(([team, id]) => [team, folderUrl(id)])),
      designFolderId: design,
      designFolderUrl: folderUrl(design),
    },
  };
}

/** The design document folder for a project made before projects had one. Returns the fields to save. */
export async function createDesignFolder(tok, projectFolderId) {
  const { id } = await createFolder(tok, DESIGN_FOLDER_NAME, projectFolderId);
  return { designFolderId: id, designFolderUrl: folderUrl(id) };
}

export const renameFolder = (tok, id, name) => call(tok, `files/${id}`, { method: 'PATCH', query: { fields: 'id' }, body: { name } });

/**
 * The portal's record of who it shared a project's folders with: { project | role: { uid: permissionId } }.
 * Folders shared by an earlier version (one flat { uid: permissionId } on the project folder) read as
 * shares of the project folder, so they're moved to the right role folders on the next update.
 */
export function sharesByFolder(driveShares) {
  if (!driveShares) return {};
  const values = Object.values(driveShares);
  return values.length && typeof values[0] === 'string' ? { project: driveShares } : driveShares;
}

/**
 * Who should have edit access to each of a portal-made project's folders:
 * - admins: the whole project folder (and so every role folder in it);
 * - other members: the folders for their roles on this project, and the design document folder.
 * Returns [{ key, folderId, add: [{ uid, email }], remove: [uid] }] for folders whose sharing is out of date.
 * A project made before design document folders existed gets { key: 'design', folderId: null }: the folder
 * still needs making. Pass everyone=false while the full list of people is still loading, so nobody loses
 * access by mistake.
 */
export function folderAccessChanges(p, users, everyone = true) {
  if (!p?.driveFolderId || !p.driveOwner) return [];
  const folders = { project: p.driveFolderId, ...(p.teamFolderIds ?? {}), design: p.designFolderId ?? null };
  const want = Object.fromEntries(Object.keys(folders).map((k) => [k, new Map()]));
  for (const u of Object.values(users ?? {})) {
    if (!u?.uid || u.uid === p.driveOwner || u.status !== 'active' || !u.email) continue;
    if (u.isAdmin) { want.project.set(u.uid, u.email); continue; }
    if (!(p.members ?? []).includes(u.uid)) continue;
    for (const role of rolesOn(p, u)) want[role]?.set(u.uid, u.email);
    want.design.set(u.uid, u.email);
  }
  const shares = sharesByFolder(p.driveShares);
  const out = [];
  for (const key of Object.keys(folders)) {
    const have = shares[key] ?? {};
    const add = [...want[key]].filter(([uid]) => !have[uid]).map(([uid, email]) => ({ uid, email }));
    const remove = everyone ? Object.keys(have).filter((uid) => !want[key].has(uid)) : [];
    if (add.length || remove.length || !folders[key]) out.push({ key, folderId: folders[key], add, remove });
  }
  return out;
}

async function shareWith(tok, folderId, email) {
  const body = { type: 'user', role: 'writer', emailAddress: email };
  const send = (notify) => call(tok, `files/${folderId}/permissions`, { method: 'POST', query: { sendNotificationEmail: notify, fields: 'id' }, body });
  try {
    return await send(false);
  } catch (e) {
    // Google insists on an email invitation for addresses without a Google account.
    if (e.status === 400 && /notif/i.test(e.message)) return send(true);
    throw e;
  }
}

/**
 * Shares a folder with `add` ([{ uid, email }]) and takes back the portal's shares for `remove` (uids).
 * `shares` is the project's record of the portal's shares ({ uid: permissionId }). Returns the updated
 * record and anyone it couldn't change ([{ uid, message }]).
 */
export async function updateFolderAccess(tok, folderId, { add, remove, shares }) {
  const next = { ...shares };
  const failed = [];
  for (const { uid, email } of add) {
    try { next[uid] = (await shareWith(tok, folderId, email)).id; } catch (e) { failed.push({ uid, message: e.message }); }
  }
  for (const uid of remove) {
    try {
      await call(tok, `files/${folderId}/permissions/${encodeURIComponent(shares[uid])}`, { method: 'DELETE' });
      delete next[uid];
    } catch (e) {
      if (e.status === 404) delete next[uid];      // already gone
      else failed.push({ uid, message: e.message });
    }
  }
  return { shares: next, failed };
}

// ---------- File picker ----------

async function loadPicker() {
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((resolve, reject) => window.gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('Couldn’t load the Google file picker.')) }));
}

/**
 * Opens Google's picker on a Drive folder with two tabs: upload new files into that folder, or pick files
 * already in it. With `images`, the second tab shows only images, as thumbnails. Resolves
 * [{ id, name, url, mimeType }], or [] if the person closes it. Without a folder, uploads go to My Drive.
 */
export async function pickDriveFiles({ folderUrl: url, email, title = 'Add files', images = false }) {
  const folder = driveId(url);
  const [tok] = await Promise.all([driveToken(email), loadPicker()]);
  const { picker } = window.google;
  return new Promise((resolve) => {
    const upload = new picker.DocsUploadView().setIncludeFolders(true);
    const browse = images
      ? new picker.DocsView(picker.ViewId.DOCS_IMAGES).setIncludeFolders(true).setMode(picker.DocsViewMode.GRID)
      : new picker.DocsView(picker.ViewId.DOCS).setIncludeFolders(true).setMode(picker.DocsViewMode.LIST);
    if (folder) { upload.setParent(folder); browse.setParent(folder); }
    const builder = new picker.PickerBuilder()
      .setTitle(title)
      .addView(upload)
      .addView(browse)
      .enableFeature(picker.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(tok)
      .setDeveloperKey(googleDrive.apiKey)
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.PICKED) {
          resolve((data[picker.Response.DOCUMENTS] ?? []).map((d) => ({
            id: d[picker.Document.ID], name: d[picker.Document.NAME], url: d[picker.Document.URL], mimeType: d[picker.Document.MIME_TYPE] ?? '',
          })));
        } else if (action === picker.Action.CANCEL) {
          resolve([]);
        }
      });
    if (googleDrive.appId) builder.setAppId(googleDrive.appId);
    builder.build().setVisible(true);
  });
}

/**
 * Downloads a file someone just picked or uploaded with the picker, to make its preview. Formats the
 * browser can't open (like PSD or TIFF) fall back to the thumbnail Google makes. Resolves
 * { blob, name, url }.
 */
export async function downloadDriveImage(tok, id) {
  const meta = await call(tok, `files/${id}`, { query: { fields: 'id,name,mimeType,size,webViewLink,thumbnailLink' } });
  const big = Number(meta.size) > 40 * 1024 * 1024;
  const fetchBlob = async (href, auth) => {
    const r = await fetch(href, auth ? { headers: { Authorization: `Bearer ${tok}` } } : {});
    if (!r.ok) throw Object.assign(new Error(driveError(r.status, await r.json().catch(() => ({})))), { status: r.status });
    return r.blob();
  };
  const viewable = /^image\/(png|jpe?g|webp|gif|bmp|avif|svg\+xml)$/i.test(meta.mimeType ?? '');
  let blob = null;
  if (viewable && !big) {
    try {
      blob = await fetchBlob(`${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, true);
    } catch (e) {
      if (e.status === 401) { token = null; tokenExpires = 0; }
      if (!meta.thumbnailLink) throw e;
    }
  }
  if (!blob && meta.thumbnailLink) {
    try { blob = await fetchBlob(meta.thumbnailLink.replace(/=s\d+$/, '=s1600'), false); } catch { /* reported below */ }
  }
  if (!blob) throw new Error(`Google Drive couldn’t make a preview of ${meta.name ?? 'that file'}. Try a PNG, JPEG, or WebP version.`);
  return { blob, name: meta.name ?? '', url: meta.webViewLink ?? '' };
}

/** Demo mode stand-in: choose files from this computer; only their names are kept. */
export function pickLocalFiles() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
    input.onchange = () => resolve([...input.files].map((f) => ({ id: `demo-${f.name}-${f.size}`, name: f.name, url: '', mimeType: f.type })));
    input.oncancel = () => resolve([]);
    input.click();
  });
}
