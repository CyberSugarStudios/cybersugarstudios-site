// Google Drive uploads through Google's own file picker. The portal asks only for the narrow
// "drive.file" permission: it can see the files someone uploads or picks here, nothing else in their Drive.
import { googleDrive } from './config.js';
import { driveId } from './lib/util.js';

export const driveConfigured = () => !!(googleDrive.apiKey && googleDrive.clientId);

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

let token = null;
let tokenExpires = 0;
async function accessToken(email) {
  if (token && Date.now() < tokenExpires - 60000) return token;
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: googleDrive.clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      login_hint: email,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        token = r.access_token;
        tokenExpires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        resolve(token);
      },
      error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'The Google window was closed.' : (e?.message || 'Google sign-in for Drive failed.'))),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function loadPicker() {
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise((resolve, reject) => window.gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('Couldn’t load the Google file picker.')) }));
}

/**
 * Opens Google's picker on a Drive folder with two tabs: upload new files into that folder, or pick files
 * already in it. Resolves [{ id, name, url, mimeType }], or [] if the person closes it.
 */
export async function pickDriveFiles({ folderUrl, email, title = 'Add files' }) {
  const folder = driveId(folderUrl);
  const [tok] = await Promise.all([accessToken(email), loadPicker()]);
  const { picker } = window.google;
  return new Promise((resolve) => {
    const upload = new picker.DocsUploadView().setIncludeFolders(true);
    const browse = new picker.DocsView(picker.ViewId.DOCS).setIncludeFolders(true).setMode(picker.DocsViewMode.LIST);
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

/** Demo mode stand-in: choose files from this computer; only their names are kept. */
export function pickLocalFiles() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
    input.onchange = () => resolve([...input.files].map((f) => ({ id: `demo-${f.name}-${f.size}`, name: f.name, url: '', mimeType: f.type })));
    input.oncancel = () => resolve([]);
    input.click();
  });
}
