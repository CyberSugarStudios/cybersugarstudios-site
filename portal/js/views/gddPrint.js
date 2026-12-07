// Printing a design document (or a snapshot of one), and saving it as a PDF from the print dialog. The
// print layout is its own page: a cover, the contents, and every module in order, with images and
// palettes, in light colors whatever the portal's theme. The web page export uses the same layout.
import { html, render } from '../../vendor/preact-htm.js';
import { moduleTree, isStarted, templateOf, moduleStatusLabel } from '../lib/gdd.js';
import { projectStatusLabel } from '../lib/constants.js';
import { fmtFull, fromMillis, today } from '../lib/dates.js';
import { imageIdsIn } from '../lib/images.js';
import { userOf } from '../selectors.js';
import { BlockView, blockEmpty } from './gddBlocks.js';
import { Picture, loadImage } from './gddImages.js';

/** The modules to print, in reading order. Unwritten ones are left out unless asked for. */
export function printTree(modules, unwritten) {
  const keep = (m) => unwritten || isStarted(m);
  return moduleTree(modules)
    .map((c) => ({ ...c, modules: c.modules.map((m) => ({ ...m, children: m.children.filter(keep) })).filter((m) => keep(m) || m.children.length) }))
    .filter((c) => c.modules.length);
}

/** The images a printout (or export) shows, by id: those in written modules, and the cover. */
export function printImageIds(d, tree, cover) {
  const ids = new Set(tree.flatMap((c) => c.modules.flatMap((m) => [m, ...m.children])).filter(isStarted).flatMap((m) => imageIdsIn(m.blocks)));
  if (cover && d.gdd.cover?.imageId) ids.add(d.gdd.cover.imageId);
  return [...ids];
}

/** The name for a printout or a downloaded file, like “Interim – Design document.” */
export function docName(d) {
  const name = d.snap?.title || d.gdd.title || d.project?.name || 'Design document';
  return d.snap ? `${name} – ${d.snap.name}` : `${name} – ${d.project ? 'Design document' : 'Pitch'}`;
}

/**
 * Lays the document out for printing and opens the print window. `d` is the open document: { s, gid, gdd,
 * modules, project, pillars }, plus `snap` for a snapshot.
 */
export async function printDocument(d, { cover = true, unwritten = false } = {}) {
  const tree = printTree(d.modules, unwritten);
  await Promise.all(printImageIds(d, tree, cover).map((id) => loadImage(d.gid, id).catch(() => null)));

  document.querySelector('.print-root')?.remove();
  const host = document.createElement('div');
  host.className = 'print-root';
  document.body.append(host);
  render(html`<${PrintDoc} d=${d} tree=${tree} cover=${cover} />`, host);
  await new Promise((r) => requestAnimationFrame(() => r()));
  await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {})));

  // The page title becomes the PDF's file name.
  const title = document.title;
  document.title = docName(d);
  const done = () => {
    removeEventListener('afterprint', done);
    document.body.classList.remove('printing');
    document.title = title;
    render(null, host);
    host.remove();
  };
  addEventListener('afterprint', done);
  document.body.classList.add('printing');
  window.print();
}

/**
 * The print layout. `made` names what's happening on the cover: “Printed” or “Exported.” The document,
 * its modules, and their parts carry their ids (and each module its version), so an exported web page
 * that someone edits can be imported back into the right places.
 */
export function PrintDoc({ d, tree, cover, made = 'Printed' }) {
  const { s, gdd, project, snap, gid } = d;
  const lead = project ? (project.lead ? userOf(s, project.lead) : null) : userOf(s, gdd.author);
  const ctx = { gid, project: snap ? null : project, pillars: d.pillars, print: true };
  const title = (snap?.title || gdd.title || project?.name || 'Untitled');
  const tagline = snap ? snap.tagline : gdd.tagline;
  return html`<div class="print-doc" data-gid=${gid} data-at=${String(Date.now())} data-snap=${snap?.name || undefined}>
    ${cover && html`<section class="p-cover">
      ${gdd.cover?.imageId && html`<div class="p-cover-img"><${Picture} gid=${gid} id=${gdd.cover.imageId} alt="" fit="cover" eager /></div>`}
      <p class="p-kind">${project ? 'Game design document' : 'Game pitch'}</p>
      <h1>${title}</h1>
      ${tagline && html`<p class="p-tagline">${tagline}</p>`}
      <dl class="p-facts">
        ${lead && html`<div><dt>${project ? 'Lead' : 'Pitched by'}</dt><dd>${lead.name}</dd></div>`}
        ${project && html`<div><dt>Status</dt><dd>${projectStatusLabel(project.status)}</dd></div>`}
        <div><dt>Template</dt><dd>${templateOf(gdd.template).label}</dd></div>
        ${snap ? html`<div><dt>Snapshot</dt><dd>${snap.name}, ${fmtFull(fromMillis(snap.at))}</dd></div>`
          : html`<div><dt>${made}</dt><dd>${fmtFull(today())}</dd></div>`}
      </dl>
      ${snap?.note && html`<p class="p-note">${snap.note}</p>`}
    </section>
    <section class="p-toc"><h2>Contents</h2>
      ${tree.map((c) => html`<div key=${c.id} class="p-toc-cat"><h3>${c.label}</h3><ol>
        ${c.modules.map((m) => html`<li key=${m.id}>${m.title}${m.children.length > 0 && html`<ol>${m.children.map((k) => html`<li key=${k.id}>${k.title}</li>`)}</ol>`}</li>`)}</ol></div>`)}
    </section>`}
    ${tree.map((c) => html`<section key=${c.id} class="p-cat"><h1 class="p-cat-title">${c.label}</h1>
      ${c.modules.map((m) => html`<${PrintModule} key=${m.id} m=${m} ctx=${ctx} />`)}</section>`)}
  </div>`;
}

function PrintModule({ m, ctx, sub = false }) {
  const shown = (m.blocks ?? []).filter((b) => !blockEmpty(b, ctx));
  return html`<article class=${sub ? 'p-mod sub' : 'p-mod'} data-mid=${m.id} data-v=${String(m.version ?? 0)}>
    <header>${sub ? html`<h3>${m.title}</h3>` : html`<h2>${m.title}</h2>`}
      <span class="p-status">${isStarted(m) ? `${moduleStatusLabel(m.status)}${m.frozen ? ' · Frozen' : ''}` : 'Not written yet'}</span></header>
    ${m.summary && html`<p class="summary">${m.summary}</p>`}
    ${isStarted(m) && shown.map((b) => html`<${BlockView} key=${b.id} b=${b} ctx=${ctx} />`)}
    ${(m.children ?? []).map((k) => html`<${PrintModule} key=${k.id} m=${k} ctx=${ctx} sub />`)}
  </article>`;
}
