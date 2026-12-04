// Account settings, saved to the person's account so they follow them to any device.
import { html, useState, useRef } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { settingsOf } from '../lib/constants.js';
import { allProjectsSorted, isLive, rolesOn } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Seg, Switch } from '../ui/components.js';
import { toast, toastError } from '../ui/overlays.js';

// Shrinks a picked picture to a small square JPEG, so it fits on the person's account record.
async function squarePhoto(file, size = 192) {
  if (!file.type.startsWith('image/')) throw new Error('That file isn’t a picture. Pick a JPEG, PNG, or similar.');
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That picture couldn’t be opened. Try a JPEG or PNG.'));
      i.src = src;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';                            // see-through pictures get white behind them
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    for (const q of [0.85, 0.7, 0.55]) {
      const data = c.toDataURL('image/jpeg', q);
      if (data.length < 150000) return data;
    }
    throw new Error('That picture is too detailed to save. Try a simpler one.');
  } finally { URL.revokeObjectURL(src); }
}

function PhotoControls({ s, me }) {
  const [busy, setBusy] = useState('');
  const picker = useRef();
  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('upload');
    try {
      await api().updateMe({ photoURL: await squarePhoto(file), photoCustom: true });
      toast('Photo updated.');
    } catch (err) { toastError(err, 'Your photo wasn’t changed'); } finally { setBusy(''); }
  };
  const google = async () => {
    setBusy('google');
    try { await api().useGooglePhoto(); toast(s.mode === 'demo' ? 'Photo removed. (Demo mode has no Google photo.)' : 'Now using your Google photo.'); }
    catch (err) { toastError(err, 'Your photo wasn’t changed'); } finally { setBusy(''); }
  };
  return html`<div class="field"><span>Photo</span>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="btn sm secondary" onClick=${() => picker.current?.click()} disabled=${!!busy}>
        <${Icon} name="upload" size=${14} />${busy === 'upload' ? 'Saving…' : 'Upload a photo'}</button>
      <input ref=${picker} type="file" accept="image/*" hidden onChange=${upload} />
      <button type="button" class="btn sm ghost" onClick=${google} disabled=${!!busy}>
        ${busy === 'google' ? 'Checking Google…' : me.photoCustom ? 'Use my Google photo' : 'Refresh my Google photo'}</button>
    </div>
    <small>${me.photoCustom ? 'You’re using a photo you uploaded.' : 'Your photo comes from your Google account and updates each time you sign in.'}</small></div>`;
}

export function SettingsView({ s, v }) {
  const me = s.me;
  const st = settingsOf(me);
  const save = async (patch, msg = 'Saved.') => {
    try { await api().updateMe({ settings: { ...st, ...patch } }); toast(msg); } catch (e) { toastError(e); }
  };
  const notify = (k, on) => save({ notify: { ...st.notify, [k]: on } });
  const saveName = async (name) => {
    if (!name || name === me.name) return;
    try { await api().updateMe({ name }); toast('Name updated.'); } catch (e) { toastError(e); }
  };
  const myProjects = allProjectsSorted(s).filter((p) => isLive(p) && (p.members ?? []).includes(me.uid));
  return html`<div class="page" style="max-width:820px">
    <div class="page-head"><div><h1>Settings</h1><p>These follow your account to any device.</p></div></div>
    <div class="stack">
      <section class="card">
        <h2>Profile</h2>
        <div class="row" style="gap:16px;align-items:flex-start">
          <${Avatar} user=${me} size=${72} />
          <div class="stack grow" style="gap:12px">
            <label class="field"><span>Display name</span>
              <input class="input" defaultValue=${me.name} onBlur=${(e) => saveName(e.target.value.trim())} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} /></label>
            <p class="muted">${me.email}</p>
            <${PhotoControls} s=${s} me=${me} />
            <div class="field"><span>Title</span>
              <p>${me.title || html`<span class="muted">None yet</span>`}</p>
              <small>Admins set titles. Yours shows next to your name around the portal.</small></div>
            <div class="field"><span>Roles</span>
              <p><b>Usual:</b> ${(me.teams ?? []).join(', ') || 'None yet'}${me.isAdmin ? ' · Admin' : ''}</p>
              ${myProjects.length > 0 && html`<ul class="role-list">${myProjects.map((p) => html`<li key=${p.id}>
                <a href=${`#/projects/${encodeURIComponent(p.id)}`}>${p.name}</a>${`: ${rolesOn(p, me).join(', ') || 'No role yet'}`}${p.roles?.[me.uid] ? '' : html` <span class="faint">(usual)</span>`}</li>`)}</ul>`}
              <small>Admins set your usual roles. When you join a project, you pick which of them you’ll work in there. The project’s lead or an admin can change that later.</small></div>
          </div>
        </div>
      </section>
      <section class="card">
        <h2>Appearance</h2>
        <${Seg} label="Theme" value=${st.theme} onChange=${(theme) => save({ theme }, theme === 'dark' ? 'Dark theme on.' : 'Light theme on.')}
          options=${[{ id: 'dark', label: 'Dark', icon: 'moon' }, { id: 'light', label: 'Light', icon: 'sun' }]} />
      </section>
      <section class="card">
        <h2><span class="row" style="gap:8px"><${Icon} name="bell" />Email notifications</span></h2>
        <p class="muted" style="margin-bottom:4px">Sent to ${me.email}.${s.mode === 'demo' ? ' (Demo mode doesn’t send email.)' : ''}</p>
        <${Switch} checked=${st.notify.assigned} onChange=${(on) => notify('assigned', on)} title="When I’m assigned a task">
          Right away, when someone adds you to a task or gives you a checklist item.</${Switch}>
        <${Switch} checked=${st.notify.weeklyAssigned} onChange=${(on) => notify('weeklyAssigned', on)} title="Weekly: my assigned tasks">
          Monday mornings, a list of everything open that’s assigned to you.</${Switch}>
        <${Switch} checked=${st.notify.weeklyUnassigned} onChange=${(on) => notify('weeklyUnassigned', on)} title="Weekly: unassigned tasks on my team">
          Monday mornings, open tasks on your team${(me.teams ?? []).length > 1 ? 's' : ''} that nobody has taken yet.</${Switch}>
      </section>
      <section class="card">
        <h2><span class="row" style="gap:8px"><${Icon} name="clock" />Time tracking</span></h2>
        <${Switch} checked=${st.askTime} onChange=${(on) => save({ askTime: on })} title="Ask me to log time when I close work">
          When you close a checklist item, or a task without a checklist, you can log how long it took. Always optional.</${Switch}>
      </section>
      <section class="card">
        <h2>Account</h2>
        <button class="btn secondary" onClick=${() => api().signOut()}><${Icon} name="logout" size=${16} />Sign out</button>
      </section>
    </div>
  </div>`;
}
