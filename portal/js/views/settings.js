// Account settings, saved to the person's account so they follow them to any device.
import { html } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { settingsOf } from '../lib/constants.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Seg, Switch } from '../ui/components.js';
import { toast, toastError } from '../ui/overlays.js';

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
  return html`<div class="page" style="max-width:820px">
    <div class="page-head"><div><h1>Settings</h1><p>These follow your account to any device.</p></div></div>
    <div class="stack">
      <section class="card">
        <h2>Profile</h2>
        <div class="row" style="gap:16px;align-items:flex-start">
          <${Avatar} user=${me} size=${64} />
          <div class="stack grow" style="gap:10px">
            <label class="field"><span>Display name</span>
              <input class="input" defaultValue=${me.name} onBlur=${(e) => saveName(e.target.value.trim())} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }} /></label>
            <p class="muted">${me.email}</p>
            <p><b>Teams:</b> ${(me.teams ?? []).join(', ') || 'None yet'}${me.isAdmin ? ' · Admin' : ''}</p>
            <p class="hint">Your photo comes from your Google account. Ask an admin to change your teams.</p>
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
