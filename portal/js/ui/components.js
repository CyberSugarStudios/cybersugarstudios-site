import { html, useState } from '../../vendor/preact-htm.js';
import { Icon } from './icons.js';
import { cx, initials, hashColor } from '../lib/util.js';
import { statusLabel, priorityLabel, teamInfo, isOpen } from '../lib/constants.js';
import { dueText, today } from '../lib/dates.js';

export function Avatar({ user, size = 28, primary = false, title }) {
  const name = user?.name ?? '?';
  const url = user?.photoURL;
  const [broken, setBroken] = useState('');           // a photo that didn't load (an old Google link, say): show initials
  return html`<span class=${cx('avatar', hashColor(user?.uid ?? name), primary && 'primary')}
    style=${`width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px`} title=${title ?? (user?.title ? `${name}, ${user.title}` : name)}>
    ${url && broken !== url ? html`<img src=${url} alt="" referrerpolicy="no-referrer" loading="lazy" onError=${() => setBroken(url)} />` : initials(name)}
  </span>`;
}

export function Avatars({ uids = [], primary, usersById, size = 26, max = 4 }) {
  if (!uids.length) return html`<span class="unassigned">Unassigned</span>`;
  const ordered = [...uids].sort((a, b) => (a === primary ? -1 : b === primary ? 1 : 0));
  const shown = ordered.slice(0, max);
  const names = ordered.map((u) => `${usersById(u)?.name ?? 'Someone'}${u === primary ? ' (primary)' : ''}`).join(', ');
  return html`<span class="avatars" title=${names} aria-label=${`Assigned to ${names}`}>
    ${shown.map((u) => html`<${Avatar} key=${u} user=${usersById(u) ?? { uid: u, name: '?' }} size=${size} primary=${u === primary} title=${''} />`)}
    ${ordered.length > max && html`<span class="avatar c4" style=${`width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`}>+${ordered.length - max}</span>`}
  </span>`;
}

export const StatusChip = ({ status }) => html`<span class=${cx('chip', status)}>${status === 'done' && html`<${Icon} name="check" size=${12} />`}${statusLabel(status)}</span>`;

export function PriorityChip({ priority, quiet = true }) {
  if (quiet && priority === 'normal') return null;
  return html`<span class=${cx('chip', priority)}><${Icon} name="flag" size=${12} />${priorityLabel(priority)}</span>`;
}

export const TeamChip = ({ team }) => html`<span class="chip team"><${Icon} name=${teamInfo(team).icon} size=${13} />${team}</span>`;

export function Due({ task, now = today() }) {
  if (!task.dueDate) return html`<span class="faint">No date</span>`;
  const late = isOpen(task) && task.dueDate < now;
  return html`<span class=${cx('nowrap', late && 'overdue')} title=${`Due ${task.dueDate}`}>${late && html`<${Icon} name="alert" size=${13} /> `}${dueText(task.dueDate, now)}</span>`;
}

export const Progress = ({ value, total, label }) => {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return html`<div class="progress" role="progressbar" aria-valuenow=${pct} aria-valuemin="0" aria-valuemax="100" aria-label=${label ?? `${pct}% complete`}><i style=${`width:${pct}%`} /></div>`;
};

export const Empty = ({ title, children }) => html`<div class="empty"><b>${title}</b>${children}</div>`;

export function Seg({ value, options, onChange, label }) {
  return html`<div class="seg" role="group" aria-label=${label}>
    ${options.map((o) => html`<button type="button" key=${o.id} class=${value === o.id ? 'on' : ''} aria-pressed=${value === o.id}
      onClick=${() => onChange(o.id)}>${o.icon && html`<${Icon} name=${o.icon} size=${15} />`}${o.label}</button>`)}
  </div>`;
}

export function Switch({ checked, onChange, title, children, disabled }) {
  return html`<label class="switch"><input type="checkbox" role="switch" checked=${checked} disabled=${disabled}
    onChange=${(e) => onChange(e.target.checked)} /><span><b>${title}</b>${children && html`<small>${children}</small>`}</span></label>`;
}

export const go = (hash) => { if (location.hash !== hash) location.hash = hash; };
