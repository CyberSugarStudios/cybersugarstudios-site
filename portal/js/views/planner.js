// Personal planner: everything assigned to you (tasks and checklist items) by day, for a day or a week.
// Items land on their due date unless you plan them for another day (drag a card, or use its calendar
// button). Plans are personal: they don't change the due date anyone else sees.
import { html, useState } from '../../vendor/preact-htm.js';
import { isOpen } from '../lib/constants.js';
import { today, addDays, startOfWeek, fmt, fmtLong, dueText, fromMillis } from '../lib/dates.js';
import { cx } from '../lib/util.js';
import { visibleTasks, isMine, isLive } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Seg, Empty, go } from '../ui/components.js';
import { closeTask, setStatus, toggleSubtask, setPlan } from '../actions.js';

function plannerItems(s, v) {
  const plan = s.me.plan ?? {};
  const items = [];
  for (const t of visibleTasks(s, v)) {
    if (!isLive(s.projects[t.projectId])) continue;
    const project = s.projects[t.projectId]?.name ?? '';
    if (isMine(t, v.uid)) {
      items.push({
        key: t.id, task: t, sub: null, title: t.title, project, open: isOpen(t),
        planned: plan[t.id] ?? null, date: plan[t.id] ?? t.dueDate ?? null,
        doneOn: t.status === 'done' && t.completedAt ? fromMillis(t.completedAt) : null,
      });
    }
    for (const x of t.subtasks ?? []) {
      if (x.assignee !== v.uid) continue;
      const key = `${t.id}:${x.id}`;
      items.push({
        key, task: t, sub: x, title: x.title, project, open: !x.done && isOpen(t),
        planned: plan[key] ?? null, date: plan[key] ?? t.dueDate ?? null,
        doneOn: x.done && x.doneAt ? fromMillis(x.doneAt) : null,
      });
    }
  }
  return items;
}

export function Planner({ s, v, route }) {
  const mode = route.parts[1] === 'day' ? 'day' : 'week';
  const now = today();
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(route.query.d ?? '') ? route.query.d : now;
  const items = plannerItems(s, v);
  const nav = (m, d) => go(`#/planner${m === 'day' ? '/day' : ''}${d && d !== now ? `?d=${d}` : ''}`);
  const step = mode === 'day' ? 1 : 7;

  const overdue = items.filter((i) => i.open && i.date && i.date < now).sort((a, b) => a.date.localeCompare(b.date));
  const unscheduled = items.filter((i) => i.open && !i.date);
  const on = (d) => items.filter((i) => (i.open ? i.date === d && !(i.date < now) : i.doneOn === d));

  return html`<div class="page">
    <div class="page-head">
      <div><h1>Planner</h1><p>Your tasks and checklist items. Drag a card to a day, or use its calendar button, to plan when you’ll do it.</p></div>
      <div class="actions">
        <${Seg} label="Planner view" value=${mode} onChange=${(m) => nav(m, anchor)} options=${[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }]} />
      </div>
    </div>
    <div class="row" style="margin-bottom:14px">
      <button class="btn icon secondary" onClick=${() => nav(mode, addDays(anchor, -step))} aria-label=${mode === 'day' ? 'Previous day' : 'Previous week'}><${Icon} name="left" /></button>
      <button class="btn secondary" onClick=${() => nav(mode, now)}>Today</button>
      <button class="btn icon secondary" onClick=${() => nav(mode, addDays(anchor, step))} aria-label=${mode === 'day' ? 'Next day' : 'Next week'}><${Icon} name="right" /></button>
      <b style="font-size:1.1rem;margin-left:6px">${mode === 'day' ? fmtLong(anchor) : `Week of ${fmt(startOfWeek(anchor), { month: 'long', day: 'numeric' })}`}</b>
    </div>
    ${mode === 'week' ? html`<${Week} s=${s} start=${startOfWeek(anchor)} on=${on} now=${now} />` : html`<${Day} s=${s} day=${anchor} on=${on} now=${now} items=${items} />`}
    <div class="tray">
      <section class="card"><h2 class="card-title">Overdue <span class="count">${overdue.length}</span></h2>
        ${overdue.length ? html`<div class="items">${overdue.map((i) => html`<${PCard} key=${i.key} i=${i} now=${now} />`)}</div>`
          : html`<p class="muted">Nothing overdue. Nice.</p>`}</section>
      <section class="card"><h2 class="card-title">No date <span class="count">${unscheduled.length}</span></h2>
        ${unscheduled.length ? html`<div class="items">${unscheduled.map((i) => html`<${PCard} key=${i.key} i=${i} now=${now} />`)}</div>`
          : html`<p class="muted">Everything you’re on has a date.</p>`}</section>
    </div>
  </div>`;
}

function Week({ start, on, now }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return html`<div class="planner-week">${days.map((d) => html`<${DayCol} key=${d} day=${d} items=${on(d)} now=${now} />`)}</div>`;
}

function DayCol({ day, items, now }) {
  const [over, setOver] = useState(false);
  const drop = (e) => {
    e.preventDefault(); setOver(false);
    const key = e.dataTransfer.getData('text/x-plan-key');
    if (key) setPlan(key, day);
  };
  return html`<section class=${cx('day-col', day === now && 'today', over && 'drop')} aria-label=${fmtLong(day)}
    onDragOver=${(e) => { if (e.dataTransfer.types.includes('text/x-plan-key')) { e.preventDefault(); setOver(true); } }}
    onDragLeave=${() => setOver(false)} onDrop=${drop}>
    <header><b>${fmt(day, { weekday: 'short' })}</b><span>${fmt(day)}</span></header>
    <div class="items">${items.length ? items.map((i) => html`<${PCard} key=${i.key} i=${i} now=${now} />`) : html`<span class="faint" style="font-size:.8rem;padding:4px">Free</span>`}</div>
  </section>`;
}

function Day({ day, on, now, items }) {
  const list = on(day);
  const upcoming = items.filter((i) => i.open && i.date && i.date > day && i.date <= addDays(day, 7)).sort((a, b) => a.date.localeCompare(b.date));
  return html`<div class="day-view">
    <section class=${cx('card', day === now && 'today')}>
      <h2 class="card-title">${day === now ? 'Today' : fmtLong(day)} <span class="count">${list.length}</span></h2>
      ${list.length ? html`<div class="stack" style="gap:8px">${list.map((i) => html`<${PCard} key=${i.key} i=${i} now=${now} big />`)}</div>`
        : html`<${Empty} title="Nothing planned">Drag work here from the trays below, or plan it from a card’s calendar button.</${Empty}>`}
    </section>
    <section class="card"><h2 class="card-title">Next 7 days</h2>
      ${upcoming.length ? html`<div class="stack" style="gap:6px">${upcoming.map((i) => html`<div key=${i.key} class="row" style="gap:8px;flex-wrap:nowrap">
        <span class="muted nowrap" style="width:68px;font-size:.85rem">${dueText(i.date, now)}</span><${PCard} i=${i} now=${now} /></div>`)}</div>`
        : html`<p class="muted">Nothing else this week.</p>`}
    </section>
  </div>`;
}

function PCard({ i, now, big }) {
  const t = i.task;
  const done = !i.open;
  const toggle = (e) => {
    e.stopPropagation();
    e.target.checked = done;
    if (i.sub) { if (isOpen(t)) toggleSubtask(t, i.sub.id); }
    else if (done) setStatus(t, 'todo'); else closeTask(t);
  };
  const pickDate = (e) => {
    e.stopPropagation();
    const input = Object.assign(document.createElement('input'), { type: 'date', value: i.date ?? now });
    Object.assign(input.style, { position: 'fixed', opacity: 0, pointerEvents: 'none', left: `${e.clientX}px`, top: `${e.clientY}px` });
    document.body.append(input);
    input.addEventListener('change', () => { setPlan(i.key, input.value || null); input.remove(); });
    input.addEventListener('blur', () => setTimeout(() => input.remove(), 200));
    try { input.showPicker(); } catch { input.focus(); input.click(); }
  };
  return html`<div class=${cx('pcard', done && 'done')} draggable=${!done} style=${big ? 'padding:10px 12px;font-size:.95rem' : ''}
    onDragStart=${(e) => { e.dataTransfer.setData('text/x-plan-key', i.key); e.dataTransfer.effectAllowed = 'move'; }}
    onClick=${() => go(`#/task/${encodeURIComponent(t.id)}`)} role="link" tabindex="0"
    onKeyDown=${(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) go(`#/task/${encodeURIComponent(t.id)}`); }}>
    <div class="pt"><input type="checkbox" class=${cx('check', !i.sub && 'round')} checked=${done} onClick=${(e) => e.stopPropagation()} onChange=${toggle}
      aria-label=${done ? `Reopen ${i.title}` : `Close ${i.title}`} /><span class="grow">${i.title}</span>
      ${!done && html`<button class="btn icon ghost" style="padding:2px;margin:-2px -2px 0 0" onClick=${pickDate} aria-label=${`Plan ${i.title} for a day`} title="Plan for a day"><${Icon} name="calendar" size=${14} /></button>`}</div>
    <div class="pm">
      ${i.sub && html`<span class="tag-sub">Checklist</span>`}
      <span>${i.sub ? t.title : i.project}</span>
      ${t.dueDate && html`<span class=${cx(i.open && t.dueDate < now && 'overdue')}>${i.planned && i.planned !== t.dueDate ? `Due ${dueText(t.dueDate, now)}` : ''}</span>`}
      ${i.planned && html`<button class="btn sm ghost" style="padding:0 4px;font-size:.72rem" onClick=${(e) => { e.stopPropagation(); setPlan(i.key, null); }} title="Back to its due date">Unplan</button>`}
    </div>
  </div>`;
}
