// Reading a design document: the whole document in order, with contents on the side (a list to open on
// phones). Also shows snapshots: `d.snap` is set, and `d.current` holds today's modules to compare with.
import { html } from '../../vendor/preact-htm.js';
import { isStarted } from '../lib/gdd.js';
import { cx } from '../lib/util.js';
import { Icon } from '../ui/icons.js';
import { BlockView, blockEmpty, StatusTag, FrozenTag, openThreads } from './gddBlocks.js';

export function Reader({ d, tree }) {
  const jump = (id) => document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const contents = html`${tree.map((c) => html`<div key=${c.id} class="toc-group"><b>${c.label}</b>
    ${c.modules.map((m) => html`<button key=${m.id} type="button" class=${cx(!isStarted(m) && 'faint')} onClick=${() => jump(m.id)}>${m.title}</button>
      ${m.children.map((k) => html`<button key=${k.id} type="button" class=${cx('sub', !isStarted(k) && 'faint')} onClick=${() => jump(k.id)}>${k.title}</button>`)}`)}</div>`)}`;
  return html`<div class="gdd-read">
    <nav class="toc" aria-label="Contents"><div class="toc-inner"><span class="label">Contents</span>${contents}</div></nav>
    <details class="toc-phone"><summary><${Icon} name="list" size=${16} />Contents</summary>${contents}</details>
    <article class="doc">
      ${tree.map((c) => html`<section key=${c.id} class="doc-cat"><h2>${c.label}</h2>
        ${c.modules.map((m) => html`<${DocModule} key=${m.id} m=${m} d=${d} />`)}</section>`)}
    </article>
  </div>`;
}

/** How a module in a snapshot compares with today's document. */
function SinceTag({ m, d }) {
  const now = d.current?.[m.id];
  if (!now) return html`<span class="chip low" title="This module isn’t in the document anymore">Deleted since</span>`;
  if ((now.version ?? 0) !== (m.version ?? 0)) return html`<span class="chip review" title=${`Version ${m.version ?? 0} here; version ${now.version} now`}>Changed since</span>`;
  return null;
}

function DocModule({ m, d, sub = false }) {
  const { base, comments, acc, snap } = d;
  const href = `${base}/${encodeURIComponent(m.id)}`;
  const linked = !snap || !!d.current?.[m.id];
  const threads = snap ? 0 : openThreads(comments, m.id);
  const ctx = { gid: d.gid, project: snap ? null : d.project, pillars: d.pillars };
  const shown = (m.blocks ?? []).filter((b) => !blockEmpty(b, ctx));
  const title = linked ? html`<a href=${href}>${m.title}</a>` : m.title;
  return html`<section class=${cx('doc-module', sub && 'sub')} id=${`m-${m.id}`}>
    <header>
      ${sub ? html`<h4>${title}</h4>` : html`<h3>${title}</h3>`}
      <span class="row" style="gap:6px"><${StatusTag} m=${m} /><${FrozenTag} m=${m} />${snap && html`<${SinceTag} m=${m} d=${d} />`}
        ${threads > 0 && html`<a class="chip comment-count" href=${`${href}?c=1`} title=${`${threads} open comment${threads === 1 ? '' : 's'}`}><${Icon} name="comment" size=${12} />${threads}</a>`}</span>
    </header>
    ${m.summary && html`<p class="summary">${m.summary}</p>`}
    ${!isStarted(m) || !shown.length
      ? html`<p class="muted not-yet">Not written yet.${!snap && acc.canChange(m) ? html` <a href=${href}>Write it</a>` : ''}</p>`
      : shown.map((b) => html`<${BlockView} key=${b.id} b=${b} ctx=${ctx} />`)}
    ${(m.children ?? []).map((k) => html`<${DocModule} key=${k.id} m=${k} d=${d} sub />`)}
  </section>`;
}
