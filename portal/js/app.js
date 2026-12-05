import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { useAppState, setState, getState, api } from './store.js';
import { viewer, nameOf, rolesOn, isLive } from './selectors.js';
import { TEAMS, settingsOf } from './lib/constants.js';
import { Icon } from './ui/icons.js';
import { Avatar, go } from './ui/components.js';
import { Overlays, Modal, toast, toastError } from './ui/overlays.js';
import { cx } from './lib/util.js';
import { SignIn, Pending, Disabled, Problem } from './views/gate.js';
import { Dashboard } from './views/dashboard.js';
import { TasksView } from './views/tasks.js';
import { TaskEditor } from './views/taskEditor.js';
import { Planner } from './views/planner.js';
import { ProjectsView } from './views/projects.js';
import { SettingsView } from './views/settings.js';
import { AdminView } from './views/admin.js';
import { AnalyticsView } from './views/analytics.js';
import { GddRoute } from './views/gdd.js';
import { PitchesView } from './views/pitches.js';
import { gddTaskData } from './lib/gdd.js';
import { today } from './lib/dates.js';
import { preloadDrive } from './drive.js';
import { autoDriveAvailable, foldersBehind, autoCatchUp, catchUpAll, connectDrive, describeFailures } from './driveProjects.js';

export function parseHash(h = location.hash) {
  const [path, qs] = h.replace(/^#\/?/, '').split('?');
  return {
    parts: path.split('/').filter(Boolean).map(decodeURIComponent),
    query: Object.fromEntries(new URLSearchParams(qs ?? '')),
    hash: h || '#/',
  };
}

function useRoute() {
  const [r, setR] = useState(parseHash());
  useEffect(() => {
    const f = () => { setR(parseHash()); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

function useTheme(me) {
  const theme = settingsOf(me).theme;
  useEffect(() => {
    if (!me) return;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('csPortalTheme', theme); } catch { /* fine */ }
  }, [theme, !!me]);
}

export function App() {
  const s = useAppState();
  const route = useRoute();
  useTheme(s.me);
  let body;
  if (s.auth === 'loading') body = html`<div class="boot"><img src="../images/logo-mark.png" alt="" width="56" height="56" /><p>Signing you in…</p></div>`;
  else if (s.auth === 'signedOut') body = html`<${SignIn} s=${s} />`;
  else if (s.auth === 'pending') body = html`<${Pending} s=${s} />`;
  else if (s.auth === 'disabled') body = html`<${Disabled} s=${s} />`;
  else if (s.auth === 'error') body = html`<${Problem} s=${s} />`;
  else body = html`<${Shell} s=${s} route=${route} />`;
  // New accounts choose light or dark on their first sign-in.
  const askTheme = s.me && s.me.settings?.themeAsked === false && s.mode !== 'demo';
  return html`${body}${askTheme && html`<${ThemeChoice} me=${s.me} />`}<${Overlays} />`;
}

function ThemeChoice({ me }) {
  const [busy, setBusy] = useState(false);
  const pick = async (theme) => {
    setBusy(true);
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('csPortalTheme', theme); } catch { /* fine */ }
    try { await api().updateMe({ settings: { ...settingsOf(me), theme, themeAsked: true } }); } catch (e) { toastError(e); setBusy(false); }
  };
  return html`<${Modal} title="Light or dark?" size="narrow" onClose=${() => pick(settingsOf(me).theme)}>
    <div class="modal-body stack">
      <p>Pick how the portal looks for you.</p>
      <div class="theme-pick">
        ${[['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([id, label, icon]) => html`<button key=${id} class=${`theme-card ${id}`} onClick=${() => pick(id)} disabled=${busy}>
          <span class="preview" aria-hidden="true"><i /><i /><i /></span><span class="row" style="gap:6px"><${Icon} name=${icon} size=${16} />${label}</span></button>`)}
      </div>
      <p class="hint">You can change this any time in Settings.</p>
    </div>
  </${Modal}>`;
}

// Admins: each person's list of projects (it decides who they can see) follows the projects' members.
function projectIdChanges(s) {
  if (!s.me?.isAdmin || !s.allPeople) return [];
  const want = {};
  for (const p of Object.values(s.projects)) for (const uid of p.members ?? []) (want[uid] ??= []).push(p.id);
  return Object.values(s.users).map((u) => ({ uid: u.uid, projectIds: (want[u.uid] ?? []).sort() }))
    .filter((c) => JSON.stringify([...(s.users[c.uid].projectIds ?? [])].sort()) !== JSON.stringify(c.projectIds));
}
let syncingIds = false;

// Members: a project lead can add people, but only the person themself (or an admin) can update
// their list of projects. So when someone was added to a project, they add it to their own list.
function myMissingProject(s) {
  const me = s.me;
  if (!me || me.isAdmin || me.status !== 'active') return null;
  const have = me.projectIds ?? [];
  return Object.values(s.projects).find((p) => (p.members ?? []).includes(me.uid) && !have.includes(p.id))?.id ?? null;
}

// Admins: every live project's lead gets a task to write its design document. If the lead changes, an
// open task moves to the new lead (unless the old one already finished it).
const gddTried = new Set();
let syncingGdd = false;
function gddTaskChange(s) {
  if (!s.me?.isAdmin || !s.ready || !s.allPeople) return null;
  for (const p of Object.values(s.projects)) {
    if (!isLive(p) || !p.lead || !(p.members ?? []).includes(p.lead)) continue;
    const lead = s.users[p.lead];
    const roles = lead?.status === 'active' ? rolesOn(p, lead) : [];
    if (!roles.length) continue;
    if (!p.gddTaskId) {
      if (!gddTried.has(p.id)) return { kind: 'create', p, team: roles[0] };
      continue;
    }
    const t = s.tasks[p.gddTaskId];
    if (!t || t.status === 'done' || t.gddLead === p.lead) continue;
    return { kind: 'reassign', p, t, team: roles.includes(t.team) ? t.team : roles[0] };
  }
  return null;
}

let background = null;          // the page behind an open task
let openedInApp = false;

const NAV = [
  { id: '', label: 'Dashboard', icon: 'home' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'planner', label: 'Planner', icon: 'calendar' },
  { id: 'projects', label: 'Projects', icon: 'folder' },
  { id: 'analytics', label: 'Analytics', icon: 'chart', admin: true },
  { id: 'admin', label: 'Admin', icon: 'shield', admin: true },
];

function Shell({ s, route }) {
  const v = viewer(s);
  const [menu, setMenu] = useState(false);
  const isTask = route.parts[0] === 'task';
  if (!isTask) { background = route; openedInApp = true; }
  const task = isTask ? s.tasks[route.parts[1]] : null;
  const bg = isTask ? (background ?? parseHash(task ? `#/tasks/${task.projectId}` : '#/')) : route;
  const page = bg.parts[0] ?? '';
  const pendingCount = v.realAdmin ? Object.values(s.users).filter((u) => u.status === 'pending').length : 0;

  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (!e.target.closest?.('.menu, .menu-btn')) setMenu(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); };
  }, [menu]);

  useEffect(() => { window.scrollTo(0, 0); }, [page, bg.parts[1], bg.parts[2]]);

  // Drive: load Google's sign-in script early, so Drive buttons can open Google's window straight away,
  // and keep the folders this admin made shared with the right people.
  const drive = autoDriveAvailable();
  useEffect(() => { if (drive) preloadDrive(); }, [drive]);
  useEffect(() => { if (drive && v.realAdmin) autoCatchUp(s); }, [s.projects, s.users, s.allPeople]);
  useEffect(() => {
    const changes = projectIdChanges(s);
    if (!changes.length || syncingIds) return;
    syncingIds = true;
    api().syncProjectIds(changes).catch((e) => console.warn('Couldn’t update project lists', e)).finally(() => { syncingIds = false; });
  }, [s.projects, s.users, s.allPeople]);
  useEffect(() => {
    if (!myMissingProject(s)) return undefined;
    // Wait a moment: joining updates both at once, and that write may still be on its way.
    const timer = setTimeout(() => {
      const now = getState();
      const missing = myMissingProject(now);
      if (!missing || syncingIds) return;
      syncingIds = true;
      api().updateMe({ projectIds: [...(now.me.projectIds ?? []), missing] })
        .catch((e) => console.warn('Couldn’t update your project list', e)).finally(() => { syncingIds = false; });
    }, 3000);
    return () => clearTimeout(timer);
  }, [s.projects, s.me]);

  const [gddTick, setGddTick] = useState(0);
  useEffect(() => {
    const c = gddTaskChange(s);
    if (!c || syncingGdd) return;
    syncingGdd = true;
    let job;
    if (c.kind === 'create') {
      gddTried.add(c.p.id);
      job = api().createGddTask(c.p.id, gddTaskData({ projectId: c.p.id, team: c.team, lead: c.p.lead, startDate: today() }));
    } else {
      const { t, p } = c;
      job = api().updateTask(t.id, {
        team: c.team, assigneeIds: [p.lead], primaryAssignee: p.lead, gddLead: p.lead,
        subtasks: (t.subtasks ?? []).map((x) => (x.done ? x : { ...x, assignee: p.lead })),
      });
    }
    job.catch((e) => console.warn('Couldn’t set up the design document task', e))
      .finally(() => { syncingGdd = false; setGddTick((x) => x + 1); });
  }, [s.projects, s.tasks, s.users, s.allPeople, gddTick]);

  const closeTask = () => {
    if (openedInApp && background) history.back();
    else location.replace(task ? `#/tasks/${task.projectId}` : '#/');
  };

  const adminOnly = (el) => (v.isAdmin ? el : html`<div class="page"><div class="card empty"><b>Admins only</b>
    ${v.viewingAs ? 'You’re viewing the portal as another role. Switch back to Admin in the header to see this page.' : 'Ask an admin if you need something here.'}</div></div>`);

  let view;
  switch (page) {
    case '': case 'dashboard': view = html`<${Dashboard} s=${s} v=${v} />`; break;
    case 'tasks': view = html`<${TasksView} s=${s} v=${v} route=${bg} />`; break;
    case 'planner': view = html`<${Planner} s=${s} v=${v} route=${bg} />`; break;
    case 'projects': view = bg.parts[2] === 'design'
      ? html`<${GddRoute} key=${`p:${bg.parts[1]}`} s=${s} v=${v} route=${bg} />`
      : html`<${ProjectsView} s=${s} v=${v} route=${bg} />`; break;
    case 'pitches': view = bg.parts[1]
      ? html`<${GddRoute} key=${`g:${bg.parts[1]}`} s=${s} v=${v} route=${bg} />`
      : html`<${PitchesView} s=${s} v=${v} />`; break;
    case 'settings': view = html`<${SettingsView} s=${s} v=${v} />`; break;
    case 'admin': view = adminOnly(html`<${AdminView} s=${s} v=${v} route=${bg} />`); break;
    case 'analytics': view = adminOnly(html`<${AnalyticsView} s=${s} v=${v} />`); break;
    default: view = html`<div class="page"><div class="card empty"><b>Page not found</b><a href="#/">Go to your dashboard</a></div></div>`;
  }

  const me = s.me;
  return html`
    <header class="topbar">
      <div class="inner">
        <a class="brand" href="#/" aria-label="CyberSugar Studios team portal home">
          <img src="../images/logo-mark.png" alt="" width="34" height="34" />
          <img class="wm" src="../images/wordmark-cybersugar.png" alt="CyberSugar" width="81" height="24" />
          <b>Team</b>
        </a>
        <nav class="mainnav" aria-label="Portal">
          ${NAV.filter((n) => !n.admin || v.isAdmin).map((n) => html`<a key=${n.id} href=${`#/${n.id}`}
            class=${cx(page === n.id || (n.id === '' && page === 'dashboard') || (n.id === 'projects' && page === 'pitches') ? 'on' : '')} aria-current=${page === n.id ? 'page' : undefined}>
            <${Icon} name=${n.icon} size=${17} />${n.label}${n.id === 'admin' && pendingCount ? html` <span class="pill-count" style="background:var(--brand-pink);color:#fff">${pendingCount}</span>` : ''}</a>`)}
        </nav>
        <div class="right">
          ${v.realAdmin && html`<label class="viewas"><${Icon} name="eye" size=${16} /><span>View as</span>
            <select value=${s.viewAs ?? ''} onChange=${(e) => setState({ viewAs: e.target.value || null })} aria-label="View the portal as a role">
              <option value="">Admin (you)</option>
              ${TEAMS.map((t) => html`<option value=${t.id}>${t.id}</option>`)}
            </select></label>`}
          <button class="menu-btn" onClick=${() => setMenu(!menu)} aria-haspopup="menu" aria-expanded=${menu} aria-label="Your account">
            <${Avatar} user=${me} size=${34} />
          </button>
        </div>
      </div>
      ${menu && html`<div class="menu" role="menu">
        <div class="who"><b>${me.name}</b>${me.title && html`<small>${me.title}</small>`}<small>${me.email}</small>
          <small>${[...(me.teams ?? []), me.isAdmin ? 'Admin' : null].filter(Boolean).join(', ') || 'No team yet'}</small></div>
        <a href="#/settings" role="menuitem" onClick=${() => setMenu(false)}><${Icon} name="sliders" />Settings</a>
        <a href="../" role="menuitem"><${Icon} name="external" />Studio website</a>
        <button role="menuitem" onClick=${() => { setMenu(false); api().signOut(); }}><${Icon} name="logout" />Sign out</button>
      </div>`}
    </header>
    ${v.viewingAs && html`<div class="banner viewing" role="status"><${Icon} name="eye" size=${16} />
      You’re viewing the portal as a ${v.viewingAs}: their dashboard, tasks, and teammates, across every project.
      <button onClick=${() => setState({ viewAs: null })}>Back to admin</button></div>`}
    ${s.mode === 'demo' && html`<${DemoBanner} s=${s} />`}
    ${drive && v.realAdmin && !v.viewingAs && html`<${DriveBanner} s=${s} />`}
    <main id="main">${view}</main>
    ${isTask && html`<${TaskEditor} key=${route.parts[1]} s=${s} v=${v} id=${route.parts[1]} query=${route.query} onClose=${closeTask} />`}
  `;
}

// Shown to the admin who made some project folders when people joined or left those projects and Drive
// isn't connected in this tab yet. One click shares (or unshares) every folder that's behind.
function DriveBanner({ s }) {
  const [busy, setBusy] = useState(false);
  const behind = foldersBehind(s);
  if (!behind.length) return null;
  const all = behind.flatMap((x) => x.changes);
  const adding = new Set(all.flatMap((c) => c.add.map((a) => a.uid)));
  const removing = all.reduce((n, c) => n + c.remove.length, 0);
  const projects = behind.map((x) => x.p.name);
  const where = projects.length === 1 ? `${projects[0]}’s Drive folders` : `${projects.length} projects’ Drive folders`;
  // Projects made before design documents had a Drive folder get one the first time this runs.
  const making = behind.filter((x) => x.changes.some((c) => !c.folderId)).map((x) => x.p.name);
  const text = making.length && !removing
    ? (making.length === 1 ? `${making[0]} needs a Drive folder for its design document’s images.` : `${making.length} projects need a Drive folder for their design documents’ images.`)
    : adding.size && !removing
      ? (adding.size === 1 ? `${nameOf(s, [...adding][0])} is waiting for access to ${where}.` : `${adding.size} people are waiting for access to ${where}.`)
      : `Access to ${where} needs updating for the project’s team.`;
  const update = async () => {
    const tokP = connectDrive();
    setBusy(true);
    try {
      const failed = await catchUpAll(tokP);
      if (failed.length) toast(describeFailures(failed), 'error'); else toast('Drive access is up to date.');
    } catch (e) { toastError(e, 'Drive access wasn’t updated'); } finally { setBusy(false); }
  };
  return html`<div class="banner drive" role="status"><${Icon} name="drive" size=${16} />${text}
    <button onClick=${update} disabled=${busy}>${busy ? 'Updating…' : 'Update Drive access'}</button></div>`;
}

function DemoBanner({ s }) {
  return html`<div class="banner demo" role="status">
    Demo mode: sample data, saved only in this browser. You’re ${nameOf(s, s.me?.uid)}.
    <button onClick=${() => api().signOut()}>Switch person</button>
    <button onClick=${() => { api().reset(); go('#/'); }}>Reset sample data</button>
  </div>`;
}
