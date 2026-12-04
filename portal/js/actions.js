// Task actions shared by every view, so closing work behaves the same everywhere:
// - a task that requires a file can't close until one is attached, and neither can a checklist item;
// - closing a task with open subtasks asks first (the subtasks stay open);
// - closing a subtask, or a task without subtasks, offers to log time (optional, can be turned off).
import { api, getState } from './store.js';
import { settingsOf } from './lib/constants.js';
import { rid } from './lib/util.js';
import { needsFile, subNeedsFile } from './selectors.js';
import { confirmDialog, timeDialog, toast, toastError } from './ui/overlays.js';

const me = () => getState().me;

async function askTime(what) {
  if (!settingsOf(me()).askTime) return false;
  return timeDialog({ what });
}

const logEntry = (r, subtaskId = null) => ({ id: rid(8), uid: me().uid, minutes: r.minutes, note: r.note ?? '', at: Date.now(), subtaskId });

export async function setStatus(task, status) {
  if (status === task.status) return true;
  if (status === 'done') return closeTask(task);
  const patch = { status };
  if (task.status === 'done') Object.assign(patch, { completedAt: null, completedBy: null });
  try { await api().updateTask(task.id, patch); return true; } catch (e) { toastError(e); return false; }
}

export async function closeTask(task) {
  if (needsFile(task)) {
    toast('This task needs at least one file in the project’s Drive folder before it can be closed. Open it and use “Upload to Drive.”', 'error');
    return false;
  }
  const open = (task.subtasks ?? []).filter((s) => !s.done);
  if (open.length) {
    const ok = await confirmDialog({
      title: 'Close with open subtasks?',
      body: `${open.length === 1 ? '1 subtask is' : `${open.length} subtasks are`} still open. Close the task anyway? Open subtasks stay as they are.`,
      confirm: 'Close task',
    });
    if (!ok) return false;
  }
  let timeLogs = task.timeLogs ?? [];
  if (!(task.subtasks ?? []).length) {
    const r = await askTime(`“${task.title}”`);
    if (r === null) return false;
    if (r) timeLogs = [...timeLogs, logEntry(r)];
  }
  try {
    await api().updateTask(task.id, { status: 'done', completedAt: Date.now(), completedBy: me().uid, timeLogs });
    toast(`Closed “${task.title}”.`);
    return true;
  } catch (e) { toastError(e); return false; }
}

export async function toggleSubtask(task, subId) {
  const sub = (task.subtasks ?? []).find((s) => s.id === subId);
  if (!sub) return;
  if (!sub.done && subNeedsFile(task, subId)) {
    toast(`“${sub.title}” needs a file before it can be checked off. Open the task and use “Add file” on that item.`, 'error');
    return;
  }
  let timeLogs = task.timeLogs ?? [];
  if (!sub.done) {
    const r = await askTime(`“${sub.title}”`);
    if (r === null) return;
    if (r) timeLogs = [...timeLogs, logEntry(r, subId)];
  }
  const subtasks = task.subtasks.map((s) => (s.id === subId
    ? { ...s, done: !s.done, doneAt: s.done ? null : Date.now(), doneBy: s.done ? null : me().uid }
    : s));
  try {
    await api().updateTask(task.id, { subtasks, timeLogs });
    if (!sub.done && subtasks.every((s) => s.done) && task.status !== 'done') {
      toast('All subtasks are done. Close the task when it’s ready.');
    }
  } catch (e) { toastError(e); }
}

export async function logTime(task, r, subtaskId = null) {
  try { await api().updateTask(task.id, { timeLogs: [...(task.timeLogs ?? []), logEntry(r, subtaskId)] }); toast('Time logged.'); } catch (e) { toastError(e); }
}

/** Put yourself on a task: primary if nobody has it yet, otherwise as a collaborator. */
export async function takeTask(task) {
  const uid = me().uid;
  const ids = task.assigneeIds ?? [];
  if (ids.includes(uid)) return;
  try {
    await api().updateTask(task.id, { assigneeIds: [...ids, uid], primaryAssignee: task.primaryAssignee ?? uid });
    toast(ids.length ? `You joined “${task.title}”.` : `“${task.title}” is yours.`);
  } catch (e) { toastError(e); }
}

export async function setPlan(taskKey, date) {
  const plan = { ...(me().plan ?? {}) };
  if (date) plan[taskKey] = date; else delete plan[taskKey];
  try { await api().updateMe({ plan }); } catch (e) { toastError(e); }
}
