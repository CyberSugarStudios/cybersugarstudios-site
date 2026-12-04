// Task details: opens over the current page. Existing tasks save as you edit; new tasks save on "Create task".
import { html, useState, useEffect, useLayoutEffect, useRef } from '../../vendor/preact-htm.js';
import { api, getState } from '../store.js';
import { STATUSES, PRIORITIES, TEAM_IDS, teamInfo, isOpen, projectStatusLabel } from '../lib/constants.js';
import { fmtMinutes, fmtAgo, fmtFull, fromMillis } from '../lib/dates.js';
import { rid, cx, driveId, isGoogleUrl, safeUrl } from '../lib/util.js';
import {
  workProjects, candidatesFor, userOf, nameOf, needsFile, totalMinutes, subtaskProgress, teamFolder, creatableTeams, isMember,
} from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Avatar, Progress, Switch } from '../ui/components.js';
import { Modal, toast, toastError, confirmDialog, timeDialog } from '../ui/overlays.js';
import { setStatus, toggleSubtask, logTime } from '../actions.js';
import { driveConfigured, pickDriveFiles, pickLocalFiles } from '../drive.js';
import { waitingForAccess, folderOwnerName } from '../driveProjects.js';

// One-line text that wraps instead of scrolling sideways: grows to fit, and Enter finishes editing.
const fit = (el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } };
function WrapInput({ onEnter, onKeyDown, ...rest }) {
  const ref = useRef();
  useLayoutEffect(() => fit(ref.current), [rest.value]);
  useEffect(() => {
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => fit(ref.current));
    ro?.observe(ref.current);
    return () => ro?.disconnect();
  }, []);
  return html`<textarea ...${rest} ref=${ref} rows="1" onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.(e); } onKeyDown?.(e); }} />`;
}

function EditableText({ value, onCommit, multiline, wrap, className, placeholder, label, autoFocus }) {
  const [v, setV] = useState(value ?? '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(value ?? ''); }, [value]);
  const commit = () => { focused.current = false; if (v.trim() !== (value ?? '').trim()) onCommit(v.trim()); };
  const common = {
    class: cx('input', className), value: v, placeholder, 'aria-label': label, autoFocus,
    onFocus: () => { focused.current = true; }, onInput: (e) => setV(e.target.value), onBlur: commit,
  };
  if (wrap) return html`<${WrapInput} ...${common} onEnter=${(e) => { const d = e.target.closest('[role=dialog]'); if (d) d.focus({ preventScroll: true }); else e.target.blur(); }} onKeyDown=${(e) => { if (e.key === 'Escape') setV(value ?? ''); }} />`;
  return multiline
    ? html`<textarea ...${common} rows="4" />`
    : html`<input ...${common} onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setV(value ?? ''); } }} />`;
}

function newDraft(s, v, query) {
  const projects = workProjects(s, v);
  const projectId = (query.project && s.projects[query.project] && isMember(v, s.projects[query.project])) ? query.project : projects[0]?.id ?? '';
  const teams = creatableTeams(v, TEAM_IDS);
  const team = teams.includes(query.team) ? query.team : teams[0] ?? '';
  return {
    projectId, team, title: '', description: '', status: 'todo', priority: 'normal', startDate: null, dueDate: query.due || null,
    assigneeIds: [], primaryAssignee: null, requiresFile: (s.config.requiresFileTeams ?? []).includes(team),
    attachments: [], subtasks: [], timeLogs: [],
  };
}

/** Keep assignees valid for the task's team and project; keep exactly one primary. */
function tidy(s, t) {
  const ok = new Set(candidatesFor(s, t).map((u) => u.uid));
  const assigneeIds = (t.assigneeIds ?? []).filter((u) => ok.has(u));
  const primaryAssignee = assigneeIds.includes(t.primaryAssignee) ? t.primaryAssignee : assigneeIds[0] ?? null;
  const subtasks = (t.subtasks ?? []).map((x) => (x.assignee && !ok.has(x.assignee) ? { ...x, assignee: null } : x));
  return { ...t, assigneeIds, primaryAssignee, subtasks };
}

export function TaskEditor({ s, v, id, query, onClose }) {
  const isNew = id === 'new';
  const [draft, setDraft] = useState(() => (isNew ? newDraft(s, v, query) : null));
  const [saving, setSaving] = useState(false);
  const stored = isNew ? null : s.tasks[id];

  if (!isNew && !stored) {
    return html`<${Modal} title=${s.ready ? 'Task not available' : 'Loading task…'} size="narrow" onClose=${onClose}>
      <div class="modal-body">${s.ready
        ? 'This task was deleted, or it belongs to a team or project you’re not on. Join the project in Projects if you should be able to see it.'
        : html`<p class="muted">One moment…</p>`}</div></${Modal}>`;
  }
  const task = isNew ? draft : stored;
  const project = s.projects[task.projectId];
  const me = s.me;
  const canDelete = v.isAdmin && !isNew;

  // Existing tasks save immediately; a new task edits its draft until "Create task".
  const patch = async (p) => {
    if (isNew) { setDraft((d) => ({ ...d, ...p })); return; }
    try { await api().updateTask(id, p); } catch (e) { toastError(e); }
  };
  const patchTidy = (p) => {
    const next = tidy(s, { ...task, ...p });
    patch({ ...p, assigneeIds: next.assigneeIds, primaryAssignee: next.primaryAssignee, subtasks: next.subtasks });
  };

  const create = async () => {
    if (!task.title.trim()) { toast('Give the task a title first.', 'error'); return; }
    if (!task.projectId || !task.team) { toast('Choose a project and a team.', 'error'); return; }
    if (task.status === 'done' && needsFile(task)) { toast('A task that needs a file can’t start out done. Attach a file first.', 'error'); return; }
    setSaving(true);
    try {
      const data = tidy(s, { ...task, title: task.title.trim() });
      if (data.status === 'done') Object.assign(data, { completedAt: Date.now(), completedBy: me.uid });
      await api().createTask(data);
      toast(`Created “${data.title}”.`);
      onClose();
    } catch (e) { toastError(e, 'The task wasn’t created'); setSaving(false); }
  };

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this task?', body: `“${task.title}” and its subtasks, files list, and time logs will be deleted for everyone. Files stay in Drive.`, confirm: 'Delete task', danger: true });
    if (!ok) return;
    try { await api().deleteTask(id); toast('Task deleted.'); onClose(); } catch (e) { toastError(e, 'The task wasn’t deleted'); }
  };

  const projects = workProjects(s, v);
  const teams = creatableTeams(v, TEAM_IDS);
  const candidates = candidatesFor(s, task);
  const { done, total } = subtaskProgress(task);

  const foot = isNew
    ? html`<button class="btn ghost" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${create} disabled=${saving}>${saving ? 'Creating…' : 'Create task'}</button>`
    : html`${canDelete && html`<button class="btn danger" onClick=${remove} style="margin-right:auto"><${Icon} name="trash" size=${16} />Delete task</button>`}
      <span class="hint" style="align-self:center">Changes save automatically.</span><button class="btn secondary" onClick=${onClose}>Done</button>`;

  return html`<${Modal} title=${null} onClose=${onClose} labelledBy="task-title-label" foot=${foot} focusFirst=${isNew}>
    <div class="modal-head">
      <span class="chip team"><${Icon} name=${teamInfo(task.team).icon} size=${13} />${task.team || 'Team'}</span>
      <span class="muted grow" id="task-title-label">${isNew ? 'New task' : 'Task'} · ${project?.name ?? 'Project'}</span>
      <button class="btn icon ghost x" onClick=${onClose} aria-label="Close"><${Icon} name="x" /></button>
    </div>
    <div class="task-layout">
      <div class="task-main">
        <div class="stack" style="gap:8px">
          ${isNew
            ? html`<${WrapInput} class="input title" placeholder="Task title" value=${task.title} onInput=${(e) => patch({ title: e.target.value.replace(/\n/g, ' ') })} aria-label="Title" autofocus />`
            : html`<${EditableText} wrap className="title" value=${task.title} label="Title" onCommit=${(t) => (t ? patch({ title: t }) : toast('A task needs a title.', 'error'))} />`}
          ${isNew
            ? html`<textarea class="input" rows="4" placeholder="Details, links, acceptance notes…" value=${task.description} onInput=${(e) => patch({ description: e.target.value })} aria-label="Description" />`
            : html`<${EditableText} multiline value=${task.description} placeholder="Add details, links, or acceptance notes" label="Description" onCommit=${(d) => patch({ description: d })} />`}
        </div>

        <${Subtasks} s=${s} task=${task} isNew=${isNew} patch=${patch} candidates=${candidates} done=${done} total=${total} />
        <${Files} s=${s} task=${task} project=${project} patch=${patch} me=${me} isNew=${isNew} />
        ${!isNew && html`<${TimeLog} s=${s} task=${task} patch=${patch} me=${me} v=${v} />`}
      </div>

      <aside class="task-side">
        <label class="field"><span>Status</span>
          <select class="input" value=${task.status} onChange=${async (e) => {
            const next = e.target.value;
            if (isNew) { patch({ status: next }); return; }
            const ok = await setStatus(task, next);
            if (!ok) e.target.value = task.status;
          }}>${STATUSES.map((st) => html`<option value=${st.id}>${st.label}</option>`)}</select></label>
        <label class="field"><span>Priority</span>
          <select class="input" value=${task.priority} onChange=${(e) => patch({ priority: e.target.value })}>
            ${PRIORITIES.map((p) => html`<option value=${p.id}>${p.label}</option>`)}</select></label>
        <div class="grid two" style="gap:8px">
          <label class="field"><span>Start</span><input class="input" type="date" value=${task.startDate ?? ''} max=${task.dueDate ?? undefined}
            onChange=${(e) => patch({ startDate: e.target.value || null })} /></label>
          <label class="field"><span>Due</span><input class="input" type="date" value=${task.dueDate ?? ''} min=${task.startDate ?? undefined}
            onChange=${(e) => patch({ dueDate: e.target.value || null })} /></label>
        </div>
        ${task.startDate && task.dueDate && task.dueDate < task.startDate && html`<p class="overdue hint">The due date is before the start date.</p>`}
        <label class="field"><span>Project</span>
          <select class="input" value=${task.projectId} onChange=${(e) => patchTidy({ projectId: e.target.value })}>
            ${projects.concat(projects.some((p) => p.id === task.projectId) || !project ? [] : [project]).map((p) => html`<option value=${p.id}>${p.name}${p.status !== 'active' ? ` (${projectStatusLabel(p.status)})` : ''}</option>`)}
          </select></label>
        <label class="field"><span>Team</span>
          <select class="input" value=${task.team} onChange=${(e) => {
            const team = e.target.value;
            patchTidy(isNew ? { team, requiresFile: (s.config.requiresFileTeams ?? []).includes(team) } : { team });
          }} disabled=${teams.length < 2 && teams.includes(task.team)}>
            ${teams.concat(teams.includes(task.team) ? [] : [task.team]).map((t) => html`<option value=${t}>${t}</option>`)}
          </select></label>
        <${Assignees} s=${s} task=${task} patch=${patch} candidates=${candidates} me=${me} />
        <div>
          <${Switch} checked=${!!task.requiresFile} onChange=${(on) => patch({ requiresFile: on })} title="Requires a file to close">
            Someone must upload at least one file to the project’s Drive folder before this task can be closed.</${Switch}>
        </div>
        ${!isNew && html`<div class="hint">
          Created by ${nameOf(s, task.createdBy)} ${fmtAgo(task.createdAt)}${task.updatedAt && task.updatedAt !== task.createdAt ? html`<br />Updated ${fmtAgo(task.updatedAt)} by ${nameOf(s, task.updatedBy)}` : ''}
          ${task.status === 'done' && task.completedAt ? html`<br />Closed ${fmtFull(fromMillis(task.completedAt))} by ${nameOf(s, task.completedBy)}` : ''}
        </div>`}
      </aside>
    </div>
  </${Modal}>`;
}

function Assignees({ s, task, patch, candidates, me }) {
  const ids = task.assigneeIds ?? [];
  const extra = ids.filter((u) => !candidates.some((c) => c.uid === u)).map((u) => userOf(s, u) ?? { uid: u, name: 'Someone (not on this project)' });
  const toggle = (uid) => {
    if (ids.includes(uid)) {
      const next = ids.filter((u) => u !== uid);
      patch({ assigneeIds: next, primaryAssignee: task.primaryAssignee === uid ? next[0] ?? null : task.primaryAssignee });
    } else {
      patch({ assigneeIds: [...ids, uid], primaryAssignee: task.primaryAssignee ?? uid });
    }
  };
  const meCandidate = candidates.some((c) => c.uid === me.uid);
  return html`<div class="field">
    <span class="row" style="justify-content:space-between">Assignees
      ${meCandidate && !ids.includes(me.uid) && html`<button class="btn sm ghost" style="text-transform:none;letter-spacing:0" onClick=${() => toggle(me.uid)}>Assign me</button>`}</span>
    ${candidates.length || extra.length ? html`<div class="assignees" role="group" aria-label="Assignees">
      ${[...candidates, ...extra].map((u) => {
        const on = ids.includes(u.uid);
        const prim = task.primaryAssignee === u.uid;
        return html`<div class="assignee" key=${u.uid}>
          <input type="checkbox" class="check" checked=${on} onChange=${() => toggle(u.uid)} aria-label=${`Assign ${u.name}`} />
          <${Avatar} user=${u} size=${24} primary=${prim} />
          <span class="name">${u.name}${u.uid === me.uid ? ' (you)' : ''}</span>
          ${on && html`<button type="button" class=${cx('prim', prim && 'on')} onClick=${() => patch({ primaryAssignee: u.uid })}
            aria-pressed=${prim} title=${prim ? 'Primary assignee' : 'Make primary'}>${prim ? '★ Primary' : '☆ Make primary'}</button>`}
        </div>`;
      })}
    </div>
    ${ids.length > 1 && html`<small>The primary assignee owns the task; the others collaborate.</small>`}`
    : html`<small>Nobody on the ${task.team} team has joined this project yet. People join projects from the Projects page.</small>`}
  </div>`;
}

function Subtasks({ s, task, isNew, patch, candidates, done, total }) {
  const [adding, setAdding] = useState('');
  const subs = task.subtasks ?? [];
  const update = (sid, p) => patch({ subtasks: subs.map((x) => (x.id === sid ? { ...x, ...p } : x)) });
  const add = (e) => {
    e.preventDefault();
    const title = adding.trim();
    if (!title) return;
    patch({ subtasks: [...subs, { id: rid(8), title, assignee: null, done: false, doneAt: null, doneBy: null }] });
    setAdding('');
  };
  const mins = (sid) => (task.timeLogs ?? []).filter((l) => l.subtaskId === sid).reduce((a, l) => a + l.minutes, 0);
  return html`<section>
    <div class="section-title"><span class="row" style="gap:8px"><${Icon} name="checklist" />Checklist</span>
      ${total > 0 && html`<span class="muted" style="font-weight:700">${done} of ${total} done</span>`}</div>
    ${total > 0 && html`<div style="margin-bottom:8px"><${Progress} value=${done} total=${total} label="Checklist progress" /></div>`}
    <div class="subtasks">
      ${subs.map((x) => html`<div class=${cx('subtask', x.done && 'done')} key=${x.id}>
        <input type="checkbox" class="check" checked=${x.done} aria-label=${x.done ? `Reopen ${x.title}` : `Close ${x.title}`}
          onChange=${(e) => { e.target.checked = x.done; if (isNew) update(x.id, { done: !x.done }); else toggleSubtask(task, x.id); }} />
        <span class="grow"><${EditableText} value=${x.title} label="Subtask" onCommit=${(t) => (t ? update(x.id, { title: t }) : patch({ subtasks: subs.filter((y) => y.id !== x.id) }))} /></span>
        ${mins(x.id) > 0 && html`<span class="logged" title="Time logged"><${Icon} name="clock" size=${12} /> ${fmtMinutes(mins(x.id))}</span>`}
        <select class="input" value=${x.assignee ?? ''} onChange=${(e) => update(x.id, { assignee: e.target.value || null })} aria-label=${`Assignee for ${x.title}`}>
          <option value="">Unassigned</option>
          ${candidates.map((u) => html`<option value=${u.uid}>${u.name}</option>`)}
          ${x.assignee && !candidates.some((u) => u.uid === x.assignee) && html`<option value=${x.assignee}>${nameOf(s, x.assignee)}</option>`}
        </select>
        <button class="btn icon ghost" onClick=${() => patch({ subtasks: subs.filter((y) => y.id !== x.id) })} aria-label=${`Remove ${x.title}`}><${Icon} name="x" size=${16} /></button>
      </div>`)}
    </div>
    <form onSubmit=${add} class="row" style="margin-top:6px">
      <input class="input grow" placeholder="Add a checklist item" value=${adding} onInput=${(e) => setAdding(e.target.value)} aria-label="New checklist item" />
      <button class="btn secondary" disabled=${!adding.trim()}><${Icon} name="plus" size=${16} />Add</button>
    </form>
    ${total > 0 && html`<p class="hint" style="margin-top:6px">Each item can have its own assignee. Closing items doesn’t close the task.</p>`}
  </section>`;
}

function Files({ s, task, project, patch, me, isNew }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState({ name: '', url: '' });
  const [busy, setBusy] = useState(false);
  const files = task.attachments ?? [];
  const folder = teamFolder(project, task.team);
  const demo = getState().mode === 'demo';
  const canUpload = demo || (driveConfigured() && !!driveId(folder));
  const waiting = !demo && canUpload && waitingForAccess(project, me.uid);
  const add = (list) => {
    const fresh = list.filter((f) => !files.some((x) => x.id === f.id))
      .map((f) => ({ id: f.id || rid(8), name: f.name || 'Drive file', url: f.url || '', mimeType: f.mimeType || '', uploadedBy: me.uid, at: Date.now() }));
    if (fresh.length) { patch({ attachments: [...files, ...fresh] }); toast(`${fresh.length === 1 ? 'File' : `${fresh.length} files`} added.`); }
  };
  const upload = async () => {
    setBusy(true);
    try {
      add(demo ? await pickLocalFiles() : await pickDriveFiles({ folderUrl: folder, email: me.email, title: `Add files to ${project?.name ?? 'the project'} › ${task.team}` }));
    } catch (e) { toastError(e, 'Drive didn’t open'); } finally { setBusy(false); }
  };
  const addLink = (e) => {
    e.preventDefault();
    const url = safeUrl(link.url);
    if (!url || !isGoogleUrl(url)) { toast('Paste a Google Drive or Google Docs link.', 'error'); return; }
    add([{ id: driveId(url) || rid(8), name: link.name.trim() || 'Drive file', url }]);
    setLink({ name: '', url: '' }); setLinkOpen(false);
  };
  const remove = (fid) => patch({ attachments: files.filter((f) => f.id !== fid) });

  return html`<section>
    <div class="section-title"><span class="row" style="gap:8px"><${Icon} name="clip" />Files</span>
      ${folder && html`<a href=${folder} target="_blank" rel="noopener" class="hint row" style="gap:4px"><${Icon} name="drive" size=${14} />Open ${task.team} folder</a>`}</div>
    ${task.requiresFile && html`<div class=${cx('callout', !needsFile(task) && 'ok')} style="margin-bottom:10px">
      <${Icon} name=${needsFile(task) ? 'alert' : 'check'} size=${16} />
      <span>${needsFile(task)
        ? html`<b>Needs a file to close.</b> Upload at least one file to ${project?.name ?? 'the project'}’s ${task.team} folder in Drive.`
        : 'File requirement met. This task can be closed.'}</span></div>`}
    ${files.length > 0 && html`<div class="files">${files.map((f) => html`<div class="file" key=${f.id}>
      <${Icon} name="drive" size=${16} />
      ${f.url ? html`<a href=${f.url} target="_blank" rel="noopener">${f.name}</a>` : html`<b style="flex:1">${f.name}</b>`}
      <small class="muted nowrap">${nameOf(s, f.uploadedBy)}${f.at ? `, ${fmtAgo(f.at)}` : ''}</small>
      <button class="btn icon ghost" onClick=${() => remove(f.id)} aria-label=${`Remove ${f.name} from this task`} title="Remove from this task (stays in Drive)"><${Icon} name="x" size=${15} /></button>
    </div>`)}</div>`}
    <div class="row" style="margin-top:8px">
      <button class="btn secondary" onClick=${upload} disabled=${!canUpload || busy}><${Icon} name="upload" size=${16} />${busy ? 'Opening Drive…' : demo ? 'Upload (demo)' : 'Upload to Drive'}</button>
      <button class="btn ghost" onClick=${() => setLinkOpen(!linkOpen)}><${Icon} name="link" size=${16} />Add a Drive link</button>
    </div>
    ${!canUpload && html`<p class="hint" style="margin-top:6px">${!driveConfigured()
      ? 'Drive uploads aren’t switched on yet (see SETUP.md). Upload in Drive, then add the link here.'
      : `No Drive folder is set for ${project?.name ?? 'this project'} yet. An admin can add one on the project page.`}</p>`}
    ${waiting && html`<p class="hint" style="margin-top:6px">${folderOwnerName(s, project)} hasn’t shared ${project.name}’s Drive folder with you yet, so uploading may not work until they do. They’ll see a reminder in the portal.</p>`}
    ${linkOpen && html`<form class="row" style="margin-top:8px" onSubmit=${addLink}>
      <input class="input" style="flex:1 1 140px" placeholder="File name" value=${link.name} onInput=${(e) => setLink({ ...link, name: e.target.value })} aria-label="File name" />
      <input class="input" style="flex:2 1 220px" placeholder="https://drive.google.com/…" value=${link.url} onInput=${(e) => setLink({ ...link, url: e.target.value })} aria-label="Drive link" />
      <button class="btn primary">Add</button></form>`}
    ${isNew && files.length === 0 && !task.requiresFile && html`<p class="hint" style="margin-top:6px">Optional.</p>`}
  </section>`;
}

function TimeLog({ s, task, patch, me, v }) {
  const logs = [...(task.timeLogs ?? [])].sort((a, b) => b.at - a.at);
  const total = totalMinutes(task);
  const subTitle = (sid) => (task.subtasks ?? []).find((x) => x.id === sid)?.title;
  const add = async () => {
    const r = await timeDialog({ what: `“${task.title}”` });
    if (r) logTime(task, r);
  };
  return html`<section>
    <div class="section-title"><span class="row" style="gap:8px"><${Icon} name="clock" />Time ${total > 0 && html`<span class="muted">${fmtMinutes(total)} total</span>`}</span>
      <button class="btn sm ghost" onClick=${add}><${Icon} name="plus" size=${14} />Log time</button></div>
    ${logs.length ? html`<div class="timelog">${logs.map((l) => html`<div class="r" key=${l.id}>
      <b>${fmtMinutes(l.minutes)}</b><span class="grow">${nameOf(s, l.uid)}${subTitle(l.subtaskId) ? ` · ${subTitle(l.subtaskId)}` : ''}${l.note ? ` · ${l.note}` : ''}</span>
      <span class="nowrap">${fmtFull(fromMillis(l.at))}</span>
      ${(l.uid === me.uid || v.isAdmin) && html`<button class="btn icon ghost" style="padding:2px" onClick=${() => patch({ timeLogs: task.timeLogs.filter((x) => x.id !== l.id) })} aria-label="Delete this time entry"><${Icon} name="x" size=${13} /></button>`}
    </div>`)}</div>`
    : html`<p class="hint">No time logged. You’ll be asked when you close a checklist item, or this task if it has no checklist.</p>`}
  </section>`;
}
