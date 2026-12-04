// Pure helpers for the notification functions: no Firebase calls, so they're easy to test.

export const DEFAULT_NOTIFY = Object.freeze({ assigned: true, weeklyAssigned: true, weeklyUnassigned: true });

export function notifyPrefs(user) {
  return { ...DEFAULT_NOTIFY, ...(user?.settings?.notify ?? {}) };
}

const OPEN = new Set(['todo', 'doing', 'review']);
export const isOpen = (task) => OPEN.has(task?.status);

/**
 * Who was newly given work by this change? Returns one entry per person:
 * { uid, task: boolean (added to the task itself), subtasks: [titles of subtasks newly assigned to them] }.
 * `actorId` (the person who made the change) is skipped: you don't need an email about work you took.
 */
export function newAssignments(before, after, actorId = null) {
  if (!after || !isOpen(after)) return [];
  const prevTask = new Set(before?.assigneeIds ?? []);
  const prevSub = new Map((before?.subtasks ?? []).map((s) => [s.id, s.assignee ?? null]));
  const out = new Map();
  const entry = (uid) => {
    if (!out.has(uid)) out.set(uid, { uid, task: false, subtasks: [] });
    return out.get(uid);
  };
  for (const uid of after.assigneeIds ?? []) if (!prevTask.has(uid)) entry(uid).task = true;
  for (const s of after.subtasks ?? []) {
    if (!s.assignee || s.done) continue;
    if (prevSub.get(s.id) !== s.assignee) entry(s.assignee).subtasks.push(s.title);
  }
  if (actorId) out.delete(actorId);
  return [...out.values()];
}

/**
 * Is this task for one of the person's roles, on a project they're a member of? Their roles on a project
 * are what an admin set for them there, or else their usual roles (the same rule as the portal).
 */
export function onTheirTeam(user, task, projectsById) {
  const p = projectsById.get(task.projectId);
  if (!p || !(p.members ?? []).includes(user.uid)) return false;
  return (p.roles?.[user.uid] ?? user.teams ?? []).includes(task.team);
}

const byDue = (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.title.localeCompare(b.title);

/**
 * Builds one person's weekly email from every task, or returns null when there's nothing to send.
 * Sections follow their notification settings: their open assigned work (tasks and subtasks), and
 * open tasks on their teams that nobody has taken yet.
 */
export function buildWeeklyDigest({ user, tasks, projectsById, today, portalUrl }) {
  if (user.status !== 'active' || !user.email) return null;
  const prefs = notifyPrefs(user);
  const live = (t) => isOpen(t) && projectsById.get(t.projectId)?.status !== 'archived';

  const assigned = [];
  const unassigned = [];
  for (const t of tasks) {
    if (!live(t)) continue;
    const mine = (t.assigneeIds ?? []).includes(user.uid);
    const mySubs = (t.subtasks ?? []).filter((s) => !s.done && s.assignee === user.uid).map((s) => s.title);
    if (prefs.weeklyAssigned && (mine || mySubs.length)) assigned.push({ ...t, mySubs: mine ? [] : mySubs });
    if (prefs.weeklyUnassigned && !(t.assigneeIds ?? []).length && onTheirTeam(user, t, projectsById)) {
      unassigned.push(t);
    }
  }
  if (!assigned.length && !unassigned.length) return null;
  assigned.sort(byDue);
  unassigned.sort(byDue);

  const first = (user.name || '').split(' ')[0] || 'there';
  const sections = [];
  if (assigned.length) sections.push({ title: `Your open work (${assigned.length})`, items: assigned });
  const roleCount = new Set(unassigned.map((t) => t.team)).size;
  if (unassigned.length) sections.push({ title: `Unassigned on your team${roleCount > 1 ? 's' : ''} (${unassigned.length})`, items: unassigned });

  const lineFor = (t) => {
    const p = projectsById.get(t.projectId);
    const due = t.dueDate ? dueLabel(t.dueDate, today) : 'No due date';
    const subs = t.mySubs?.length ? ` · your subtasks: ${t.mySubs.join(', ')}` : '';
    return { text: `${t.title} (${p?.name ?? 'Project'} · ${t.team}) · ${due}${subs}`, overdue: !!t.dueDate && t.dueDate < today, t };
  };

  const subject = assigned.length
    ? `Your week: ${assigned.length} open task${assigned.length === 1 ? '' : 's'}${unassigned.length ? `, ${unassigned.length} unassigned on your team` : ''}`
    : `${unassigned.length} unassigned task${unassigned.length === 1 ? '' : 's'} on your team`;

  const text = [
    `Hi ${first},`, '',
    ...sections.flatMap((s) => [s.title, ...s.items.map((t) => `- ${lineFor(t).text}`), '']),
    `Open the team portal: ${portalUrl}`,
    'Change these emails in Settings → Notifications.',
  ].join('\n');

  const html = emailShell(`
    <p style="margin:0 0 16px">Hi ${esc(first)},</p>
    ${sections.map((s) => `
      <h2 style="font-size:16px;margin:24px 0 8px;color:#e91c7b">${esc(s.title)}</h2>
      <ul style="margin:0;padding:0 0 0 18px">
        ${s.items.map((t) => {
          const l = lineFor(t);
          return `<li style="margin:0 0 6px"><a href="${esc(taskUrl(portalUrl, t.id))}" style="color:#171717;font-weight:700">${esc(t.title)}</a>
            <span style="color:#555"> · ${esc(projectsById.get(t.projectId)?.name ?? 'Project')} · ${esc(t.team)} · </span>
            <span style="color:${l.overdue ? '#e91c7b' : '#555'};font-weight:${l.overdue ? 700 : 400}">${esc(t.dueDate ? dueLabel(t.dueDate, today) : 'No due date')}</span>
            ${t.mySubs?.length ? `<br><span style="color:#555">Your subtasks: ${esc(t.mySubs.join(', '))}</span>` : ''}</li>`;
        }).join('')}
      </ul>`).join('')}
  `, portalUrl);

  return { to: user.email, subject, text, html };
}

/** Email for someone who was just given a task or subtasks. */
export function buildAssignmentEmail({ user, task, taskId, change, project, actorName, today, portalUrl }) {
  const first = (user.name || '').split(' ')[0] || 'there';
  const who = actorName ? `${actorName} assigned you` : 'You were assigned';
  const what = change.task
    ? `"${task.title}"`
    : `${change.subtasks.length === 1 ? 'a subtask' : `${change.subtasks.length} subtasks`} on "${task.title}"`;
  const subject = change.task ? `New task: ${task.title}` : `New subtask${change.subtasks.length === 1 ? '' : 's'} on ${task.title}`;
  const due = task.dueDate ? dueLabel(task.dueDate, today) : 'No due date';
  const primary = change.task && task.primaryAssignee === user.uid ? ' You\'re the primary assignee.' : '';
  const url = taskUrl(portalUrl, taskId);
  const text = [
    `Hi ${first},`, '',
    `${who} ${what} in ${project?.name ?? 'a project'} (${task.team}).${primary}`,
    `Due: ${due}`,
    ...(change.subtasks.length ? ['', 'Subtasks:', ...change.subtasks.map((s) => `- ${s}`)] : []),
    ...(task.requiresFile ? ['', 'This task needs at least one file uploaded to the project\'s Drive folder before it can be closed.'] : []),
    '', `Open it: ${url}`,
  ].join('\n');
  const html = emailShell(`
    <p style="margin:0 0 12px">Hi ${esc(first)},</p>
    <p style="margin:0 0 12px">${esc(who)} ${esc(what)} in <b>${esc(project?.name ?? 'a project')}</b> (${esc(task.team)}).${esc(primary)}</p>
    <p style="margin:0 0 12px"><b>Due:</b> ${esc(due)}</p>
    ${change.subtasks.length ? `<p style="margin:0 0 4px"><b>Subtasks:</b></p><ul style="margin:0 0 12px;padding-left:18px">${change.subtasks.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${task.requiresFile ? '<p style="margin:0 0 12px;color:#555">This task needs at least one file uploaded to the project\'s Drive folder before it can be closed.</p>' : ''}
    <p style="margin:20px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#e91c7b;color:#ffffff;font-weight:700;text-decoration:none;padding:10px 16px;border-radius:8px">Open task</a></p>
  `, portalUrl);
  return { to: user.email, subject, text, html };
}

export function dueLabel(due, today) {
  if (due === today) return 'Due today';
  const days = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  const pretty = new Date(`${due}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (days < 0) return `Overdue (was due ${pretty})`;
  if (days === 1) return 'Due tomorrow';
  return `Due ${pretty}`;
}

/** Today's date (YYYY-MM-DD) in the studio's time zone. */
export function todayIn(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const taskUrl = (portalUrl, id) => `${portalUrl.replace(/\/?$/, '/')}#/task/${encodeURIComponent(id)}`;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function emailShell(body, portalUrl) {
  return `<!doctype html><html><body style="margin:0;background:#f4f4f4;padding:24px 12px;font-family:Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171717">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e5e5">
    <div style="background:#171717;padding:14px 20px;color:#ffffff;font-weight:900;letter-spacing:.02em">CyberSugar Studios <span style="color:#00fcfc">Team Portal</span></div>
    <div style="padding:20px">${body}</div>
    <div style="padding:14px 20px;border-top:1px solid #eee;color:#777;font-size:12px">
      You get this because of your notification settings. <a href="${esc(portalUrl.replace(/\/?$/, '/'))}#/settings" style="color:#e91c7b">Change them in the portal</a>.
    </div>
  </div></body></html>`;
}
