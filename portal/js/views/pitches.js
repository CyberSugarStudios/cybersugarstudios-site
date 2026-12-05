// Pitches: ideas for new games, written as design documents. Anyone can write one, the whole studio
// reads and comments on them, and an admin can make one into a project.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { fmtAgo } from '../lib/dates.js';
import { userOf, nameWithTitle } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty } from '../ui/components.js';
import { NewPitch } from './gddDialogs.js';

/** Projects and Pitches share a page, with a tab for each. */
export const ProjectsTabs = ({ on }) => html`<nav class="tabs page-tabs" aria-label="Projects and pitches">
  <a href="#/projects" class=${on === 'projects' ? 'on' : ''} aria-current=${on === 'projects' ? 'page' : undefined}><${Icon} name="folder" size=${16} />Projects</a>
  <a href="#/pitches" class=${on === 'pitches' ? 'on' : ''} aria-current=${on === 'pitches' ? 'page' : undefined}><${Icon} name="bulb" size=${16} />Pitches</a>
</nav>`;

export function PitchesView({ s, v }) {
  const [pitches, setPitches] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => api().watchPitches((p) => { setError(null); setPitches(p); }, (err) => { console.error(err); setError(err); }), []);
  const list = Object.values(pitches ?? {}).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return html`<div class="page">
    <${ProjectsTabs} on="pitches" />
    <div class="page-head">
      <div><h1>Pitches</h1><p>Ideas for new games. Anyone can write one, and everyone can read and comment. An admin can make a pitch into a project.</p></div>
      ${!v.viewingAs && html`<div class="actions"><button class="btn primary" onClick=${() => setCreating(true)}><${Icon} name="plus" />New pitch</button></div>`}
    </div>
    ${error ? html`<div class="card"><${Empty} title="Pitches didn’t load">${error.message}</${Empty}></div>`
      : pitches === null ? html`<div class="card"><${Empty} title="Loading pitches…" /></div>`
      : !list.length ? html`<div class="card"><${Empty} title="No pitches yet">Have an idea for a game? Start one with “New pitch.”</${Empty}></div>`
      : html`<div class="proj-grid">${list.map((g) => html`<${PitchCard} key=${g.id} s=${s} g=${g} />`)}</div>`}
    ${creating && html`<${NewPitch} onClose=${() => setCreating(false)} />`}
  </div>`;
}

function PitchCard({ s, g }) {
  const author = userOf(s, g.author);
  const eds = (g.editors ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const href = `#/pitches/${encodeURIComponent(g.id)}`;
  return html`<article class=${g.cover?.thumb ? 'proj pitch has-cover' : 'proj pitch'}>
    ${g.cover?.thumb && html`<a class="pitch-cover" href=${href} tabindex="-1" aria-hidden="true"><img src=${g.cover.thumb} alt="" loading="lazy" /></a>`}
    <div class="row" style="justify-content:space-between"><span class="chip tag"><${Icon} name="bulb" size=${12} />Pitch</span>
      ${g.author === s.me?.uid && html`<span class="chip team"><${Icon} name="star" size=${11} />Yours</span>`}</div>
    <h3><a href=${href}>${g.title || 'Untitled pitch'}</a></h3>
    ${g.tagline && html`<p class="desc">${g.tagline}</p>`}
    <div class="foot">
      <span class="row" style="gap:8px">
        <span class="avatars">${[author, ...eds].filter(Boolean).slice(0, 5).map((u, i) => html`<${Avatar} key=${u.uid} user=${u} size=${26} primary=${i === 0} title=${i === 0 ? `${nameWithTitle(u)} (wrote it)` : undefined} />`)}</span>
        <small class="muted">${author ? `By ${author.name}` : ''} · ${fmtAgo(g.updatedAt)}</small>
      </span>
      <a class="btn sm ghost" href=${href}>Read</a>
    </div>
  </article>`;
}
