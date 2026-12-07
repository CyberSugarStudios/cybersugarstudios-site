// Design documents. A project's team reads its design document; its lead starts it from a template and
// chooses who edits which modules. Pitches are design documents with no project yet: anyone can write
// one, and the whole studio reads and comments on them.
// Routes: #/projects/{id}/design[/{module}] and #/pitches/{id}[/{module}], with ?snap={id} for a snapshot.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import {
  moduleTree, isStarted, moduleDef, pillarNames, templateOf,
  templateModules, withProjectFacts,
} from '../lib/gdd.js';
import { fmtAgo } from '../lib/dates.js';
import { cx, storageGet, storageSet, firstName } from '../lib/util.js';
import { gddAccess, userOf, nameOf, isLeadOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Empty, Progress } from '../ui/components.js';
import { toast, toastError } from '../ui/overlays.js';
import { StatusTag, FrozenTag, openThreads, docHref } from './gddBlocks.js';
import { ModulePage } from './gddModule.js';
import { DocSettings, AddModules, MakeProject, TemplatePicker } from './gddDialogs.js';
import { Reader } from './gddReader.js';
import { Snapshots, SnapshotView } from './gddSnapshots.js';
import { ExportDialog } from './gddExport.js';
import { ImportDialog } from './gddImport.js';
import { loadImage } from './gddImages.js';

/** Live design document. `data` is undefined while loading, then { gdd, modules, comments }. */
function useGdd(gid, canRead) {
  const [data, setData] = useState(undefined);
  const [error, setError] = useState(null);
  useEffect(() => {
    setData(undefined);
    setError(null);
    if (!gid || !canRead) return undefined;
    return api().watchGdd(gid, (d) => { setError(null); setData(d); }, (err) => { console.error(err); setError(err); });
  }, [gid, canRead]);
  return { data, error };
}

export function GddRoute({ s, v, route }) {
  const fromProject = route.parts[0] === 'projects';
  const gid = route.parts[1];
  const mid = fromProject ? route.parts[3] : route.parts[2];
  const project = fromProject ? s.projects[gid] ?? null : null;
  // Before it loads, reading rights come from the project (or, for a pitch, from being signed in).
  const pre = gddAccess(s, v, null, project);
  const canRead = fromProject ? !!project && pre.read : pre.read;
  const { data, error } = useGdd(gid, canRead);

  const back = fromProject
    ? html`<a href=${`#/projects/${encodeURIComponent(gid)}`} class="back"><${Icon} name="left" size=${16} />${project?.name ?? 'Project'}</a>`
    : html`<a href="#/pitches" class="back"><${Icon} name="left" size=${16} />All pitches</a>`;
  const frame = (body) => html`<div class="page gdd"><p class="crumbs">${back}</p>${body}</div>`;

  if (fromProject && !project) return frame(html`<div class="card"><${Empty} title="Project not found"><a href="#/projects">All projects</a></${Empty}></div>`);
  if (!canRead) {
    return frame(html`<div class="card"><${Empty} title="Only the project’s team reads its design document">
      Join ${project?.name ?? 'the project'}’s team to read it. <a href=${`#/projects/${encodeURIComponent(gid)}`}>Go to the project</a></${Empty}></div>`);
  }
  if (error) {
    const denied = String(error.code ?? '').includes('permission');
    if (denied && !fromProject) {
      return frame(html`<div class="card"><${Empty} title="You can’t open this pitch">
        It may have become a project, which only its team reads. <a href="#/projects">See the projects</a></${Empty}></div>`);
    }
    return frame(html`<div class="card"><${Empty} title="This design document didn’t load">
      ${denied ? 'You may not have access to it. If you just joined the project, try again in a moment.' : error.message}</${Empty}></div>`);
  }
  if (data === undefined) return frame(html`<div class="card"><${Empty} title="Loading the design document…" /></div>`);
  if (!data.gdd) {
    if (!fromProject) return frame(html`<div class="card"><${Empty} title="Pitch not found">It may have been deleted, or made into a project. <a href="#/pitches">All pitches</a></${Empty}></div>`);
    return frame(html`<${StartGdd} s=${s} v=${v} p=${project} />`);
  }
  // A pitch that became a project lives on the project now.
  if (!fromProject && data.gdd.projectId) {
    return frame(html`<div class="card"><${Empty} title="This pitch is a project now">
      <a href=${docHref(gid, data.gdd.projectId)}>Open its design document</a></${Empty}></div>`);
  }

  const acc = gddAccess(s, v, data.gdd, project);
  const base = docHref(gid, fromProject ? gid : null);
  const d = { s, v, gid, project, acc, base, query: route.query, ...data, pillars: pillarNames(data.modules) };
  if (mid) {
    const m = data.modules[mid];
    if (!m) return frame(html`<div class="card"><${Empty} title="Module not found">It may have been deleted. <a href=${base}>Back to the document</a></${Empty}></div>`);
    return html`<${ModulePage} key=${mid} d=${d} m=${m} />`;
  }
  if (route.query?.snap) return frame(html`<${SnapshotView} key=${route.query.snap} d=${d} sid=${route.query.snap} />`);
  return frame(html`<${GddDoc} d=${d} />`);
}

// ---------- Starting a project's design document ----------

function StartGdd({ s, v, p }) {
  const acc = gddAccess(s, v, null, p);
  const [template, setTemplate] = useState(() => (p.tags ?? []).some((t) => /tabletop/i.test(t)) ? 'tabletop' : 'narrative');
  const [busy, setBusy] = useState(false);
  const lead = p.lead ? userOf(s, p.lead) : null;
  if (!acc.lead) {
    return html`<div class="card"><${Empty} title=${`${p.name} doesn’t have a design document yet`}>
      ${lead ? `${firstName(lead.name)}, the project lead, will start it.` : 'Once the project has a lead, they’ll start it.'}</${Empty}></div>`;
  }
  const start = async () => {
    setBusy(true);
    try {
      const modules = templateModules(template).map((m) => withProjectFacts(m, p));
      await api().createGdd({ id: p.id, data: { title: p.name, tagline: '', template, projectId: p.id }, modules, projectPatch: { hasGdd: true } });
      tickStarted(s, p);
      toast('Design document started. Begin with the Core Concept.');
    } catch (e) { toastError(e, 'The design document wasn’t started'); setBusy(false); }
  };
  return html`<div class="page-head"><div><h1>Start ${p.name}’s design document</h1>
      <p>${isLeadOf(s, v, p) ? 'You’re the lead, so you start it. ' : ''}Pick the template closest to the game. Every module can be renamed, removed, or added to later.</p></div></div>
    <div class="card stack">
      <${TemplatePicker} value=${template} onChange=${setTemplate} />
      <div class="row" style="justify-content:flex-end"><button class="btn primary" onClick=${start} disabled=${busy}>
        <${Icon} name="book" size=${16} />${busy ? 'Starting…' : 'Start the design document'}</button></div>
    </div>`;
}

// Ticks "Start it from a template" on the lead's design document task, if they can see it.
function tickStarted(s, p) {
  const t = p.gddTaskId ? s.tasks[p.gddTaskId] : null;
  if (!t || t.status === 'done') return;
  const subtasks = (t.subtasks ?? []).map((x, i) => (i === 0 && !x.done ? { ...x, done: true, doneAt: Date.now(), doneBy: s.me.uid } : x));
  api().updateTask(t.id, { subtasks, status: t.status === 'todo' ? 'doing' : t.status }).catch((e) => console.warn('Couldn’t update the task', e));
}

// ---------- The document ----------

const VIEW_KEY = 'csPortalGddView';

function GddDoc({ d }) {
  const { s, gdd, modules, acc, project } = d;
  const [view, setView] = useState(() => storageGet(VIEW_KEY, 'read'));
  const [dialog, setDialog] = useState(null);       // 'settings' | 'add' | 'project' | 'snapshots' | 'export' | 'import'
  const pick = (x) => { setView(x); storageSet(VIEW_KEY, x); };
  const all = Object.values(modules);
  // Importing an edited export is for whoever can change at least one module.
  const canImport = all.some((m) => isStarted(m) && acc.canChange(m));
  const written = all.filter(isStarted).length;
  const done = all.filter((m) => isStarted(m) && m.status === 'done').length;
  const author = userOf(s, gdd.author);
  const docEditors = (gdd.editors ?? []).map((u) => userOf(s, u)).filter(Boolean);
  const tree = moduleTree(modules);

  return html`
    ${gdd.cover?.imageId && html`<${CoverBanner} gid=${d.gid} cover=${gdd.cover} />`}
    <div class="page-head">
      <div>
        <div class="row" style="gap:10px"><h1>${gdd.title || project?.name || 'Untitled'}</h1>
          ${acc.pitch ? html`<span class="chip tag"><${Icon} name="bulb" size=${12} />Pitch</span>` : html`<span class="chip team"><${Icon} name="book" size=${12} />Design document</span>`}</div>
        ${gdd.tagline && html`<p class="tagline">${gdd.tagline}</p>`}
        <p class="meta">${acc.pitch && author ? `Pitched by ${author.name} · ` : ''}${templateOf(gdd.template).label} template · Updated ${fmtAgo(gdd.updatedAt)}${gdd.updatedBy ? ` by ${firstName(nameOf(s, gdd.updatedBy))}` : ''}</p>
      </div>
      <div class="actions">
        ${acc.lead && html`<button class="btn secondary" onClick=${() => setDialog('add')}><${Icon} name="plus" size=${16} />Add modules</button>
          <button class="btn secondary" onClick=${() => setDialog('settings')}><${Icon} name="sliders" size=${16} />Settings</button>`}
        <button class="btn secondary" onClick=${() => setDialog('snapshots')}><${Icon} name="camera" size=${16} />Snapshots</button>
        <button class="btn secondary" onClick=${() => setDialog('export')} disabled=${!all.length}><${Icon} name="download" size=${16} />Export</button>
        ${canImport && html`<button class="btn secondary" onClick=${() => setDialog('import')}><${Icon} name="upload" size=${16} />Import</button>`}
        ${acc.pitch && acc.admin && html`<button class="btn primary" onClick=${() => setDialog('project')}><${Icon} name="folder" size=${16} />Make it a project</button>`}
      </div>
    </div>
    <div class="gdd-progress card">
      <div class="grow"><${Progress} value=${done} total=${all.length} label="Modules done" />
        <small class="muted">${done} of ${all.length} modules done · ${written} written</small></div>
      <div class="who-edits">
        ${docEditors.length ? html`<span class="avatars">${docEditors.map((u) => html`<${Avatar} key=${u.uid} user=${u} size=${24} />`)}</span>
          <small class="muted">Edit${docEditors.length === 1 ? 's' : ''} every module</small>` : ''}
        ${acc.editsAll && !acc.lead && html`<span class="chip team"><${Icon} name="edit" size=${12} />You edit every module</span>`}
        ${acc.lead && html`<span class="chip lead"><${Icon} name="star" size=${11} />${acc.pitch ? 'Your pitch' : 'You run this document'}</span>`}
      </div>
    </div>
    <div class="tabs" role="tablist" aria-label="How to show the document">
      <button role="tab" aria-selected=${view === 'read'} class=${view === 'read' ? 'on' : ''} onClick=${() => pick('read')}><${Icon} name="book" size=${16} />Read</button>
      <button role="tab" aria-selected=${view === 'overview'} class=${view === 'overview' ? 'on' : ''} onClick=${() => pick('overview')}><${Icon} name="layers" size=${16} />Overview</button>
    </div>
    ${!all.length ? html`<div class="card"><${Empty} title="No modules yet">${acc.lead ? 'Add some with “Add modules.”' : 'The lead hasn’t added any modules yet.'}</${Empty}></div>`
      : view === 'overview' ? html`<${Overview} d=${d} tree=${tree} />` : html`<${Reader} d=${d} tree=${tree} />`}
    ${dialog === 'settings' && html`<${DocSettings} d=${d} onClose=${() => setDialog(null)} />`}
    ${dialog === 'add' && html`<${AddModules} d=${d} onClose=${() => setDialog(null)} />`}
    ${dialog === 'project' && html`<${MakeProject} d=${d} onClose=${() => setDialog(null)} />`}
    ${dialog === 'snapshots' && html`<${Snapshots} d=${d} onClose=${() => setDialog(null)} />`}
    ${dialog === 'export' && html`<${ExportDialog} d=${d} onClose=${() => setDialog(null)} />`}
    ${dialog === 'import' && html`<${ImportDialog} d=${d} onClose=${() => setDialog(null)} />`}`;
}

/** The cover image across the top: the small copy right away, then the full preview. */
function CoverBanner({ gid, cover }) {
  const [full, setFull] = useState(null);
  useEffect(() => {
    let live = true;
    setFull(null);
    loadImage(gid, cover.imageId).then((img) => live && setFull(img?.preview ?? null)).catch(() => {});
    return () => { live = false; };
  }, [gid, cover.imageId]);
  return html`<div class="gdd-cover"><img src=${full || cover.thumb} alt="" /></div>`;
}

// Overview: every module at a glance, for keeping the document up to date.
function Overview({ d, tree }) {
  const { s, base, comments, acc } = d;
  const row = (m, sub) => {
    const href = `${base}/${encodeURIComponent(m.id)}`;
    const eds = (m.editors ?? []).map((u) => userOf(s, u)).filter(Boolean);
    const threads = openThreads(comments, m.id);
    return html`<div key=${m.id} class=${cx('mod-row', sub && 'sub')}>
      <div class="t"><a href=${href}><b>${m.title}</b></a>
        <small class=${m.summary ? 'muted' : 'faint'}>${m.summary || moduleDef(m.type).summary}</small></div>
      <span class="tags"><${StatusTag} m=${m} /><${FrozenTag} m=${m} /></span>
      <span class="eds">${eds.length ? html`<span class="avatars" title=${`Edited by ${eds.map((u) => u.name).join(', ')}`}>${eds.slice(0, 4).map((u) => html`<${Avatar} key=${u.uid} user=${u} size=${24} title="" />`)}</span>`
        : html`<small class="faint">${acc.pitch ? 'Author' : 'Lead'}${(d.gdd.editors ?? []).length ? ' and editors' : ''}</small>`}</span>
      <span class="cmts">${threads > 0 ? html`<a class="chip comment-count" href=${`${href}?c=1`}><${Icon} name="comment" size=${12} />${threads}</a>` : ''}</span>
      <small class="when muted">${isStarted(m) ? `${fmtAgo(m.updatedAt)}${m.updatedBy ? ` · ${firstName(nameOf(s, m.updatedBy))}` : ''}` : ''}</small>
    </div>`;
  };
  return html`<div class="stack">
    ${acc.lead && html`<p class="hint">Open a module to edit it, choose who edits it (Settings), freeze it, or see its history.</p>`}
    ${tree.map((c) => html`<section key=${c.id} class="card mods"><h2>${c.label}<span class="count">${c.modules.length + c.modules.reduce((n, m) => n + m.children.length, 0)}</span></h2>
      ${c.modules.map((m) => html`${row(m, false)}${m.children.map((k) => row(k, true))}`)}</section>`)}
  </div>`;
}

