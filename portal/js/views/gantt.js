// Gantt charts: tasks on a project (grouped by team), and every project on one timeline.
import { html, useState, useRef, useEffect } from '../../vendor/preact-htm.js';
import { TEAMS, isOpen, statusLabel, projectStatusLabel } from '../lib/constants.js';
import { today, addDays, diffDays, isWeekend, fmt, fmtFull, isValid } from '../lib/dates.js';
import { cx } from '../lib/util.js';
import { subtaskProgress, userOf } from '../selectors.js';
import { Icon } from '../ui/icons.js';
import { Seg, Empty, go } from '../ui/components.js';

const ZOOM = { day: 30, week: 13, month: 4.5 };

/**
 * rows: [{ group: true, id, label, icon }] or
 *       [{ id, label, sub, start, end, cls, title, progress, onOpen, marks: [{ date, label, cls }] }]
 */
export function Timeline({ rows, range, labelHead = 'Task', legend, initialZoom }) {
  const now = today();
  const span = diffDays(range.end, range.start) + 1;
  const [zoom, setZoom] = useState(initialZoom ?? (span <= 50 ? 'day' : span <= 200 ? 'week' : 'month'));
  const scroller = useRef();
  // Fill the card: stretch days when the chart would otherwise stop short of the right edge.
  const [avail, setAvail] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const labelW = avail && avail < 640 ? 150 : 250;
  const dayW = Math.max(ZOOM[zoom], avail ? (avail - labelW) / span : 0);
  const width = Math.floor(span * dayW);
  const x = (d) => diffDays(d, range.start) * dayW;

  useEffect(() => {
    const el = scroller.current;
    if (el && now >= range.start && now <= range.end) el.scrollLeft = Math.max(0, x(now) - el.clientWidth / 3);
  }, [zoom, range.start, avail > 0]);

  const days = Array.from({ length: span }, (_, i) => addDays(range.start, i));
  const months = [];
  for (const d of days) {
    const key = d.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, start: d, n: 0 });
    months[months.length - 1].n++;
  }
  const ticks = zoom === 'day' ? days : zoom === 'week' ? days.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1) : [];
  const weekends = zoom === 'month' ? [] : days.filter(isWeekend);

  return html`<div class="gantt-wrap">
    <div class="row" style="padding:10px 12px;border-bottom:1px solid var(--line);justify-content:space-between">
      <span class="muted">${fmtFull(range.start)} to ${fmtFull(range.end)}</span>
      <${Seg} label="Zoom" value=${zoom} onChange=${setZoom} options=${[{ id: 'day', label: 'Days' }, { id: 'week', label: 'Weeks' }, { id: 'month', label: 'Months' }]} />
    </div>
    <div class="gantt-scroll" ref=${scroller}>
      <div class="gantt" style=${`width:${labelW + width}px;--gl:${labelW}px`}>
        <div class="g-row g-head">
          <div class="g-label">${labelHead}</div>
          <div class="g-track" style=${`width:${width}px`}>
            <div class="g-months">${months.map((m) => html`<div key=${m.key} style=${`left:${x(m.start)}px;width:${m.n * dayW}px`}>${fmt(m.start, m.n * dayW > 70 ? { month: 'long', year: 'numeric' } : { month: 'short' })}</div>`)}</div>
            <div class="g-days">${ticks.map((d) => html`<div key=${d} class=${zoom === 'day' && d === now ? 'today' : ''} style=${`left:${x(d)}px;width:${zoom === 'day' ? dayW : dayW * 7}px`}>${zoom === 'day' ? Number(d.slice(8)) : fmt(d)}</div>`)}
              ${zoom !== 'day' && now >= range.start && now <= range.end && html`<span class="g-today-tag" style=${`left:${x(now) + dayW / 2}px`}>Today</span>`}</div>
          </div>
        </div>
        <div style="position:relative">
          <div style=${`position:absolute;left:${labelW}px;top:0;bottom:0;width:${width}px;pointer-events:none`}>
            ${weekends.map((d) => html`<div key=${d} class="g-weekend" style=${`left:${x(d)}px;width:${dayW}px`} />`)}
            ${now >= range.start && now <= range.end && html`<div class="g-today" style=${`left:${x(now) + dayW / 2}px`} />`}
          </div>
          ${rows.map((r) => r.group
            ? html`<div class="g-row group" key=${`g-${r.id}`}><div class="g-label">${r.icon && html`<${Icon} name=${r.icon} size=${15} />`}${r.label}</div><div class="g-track" style=${`width:${width}px`} /></div>`
            : html`<div class="g-row" key=${r.id}>
                <div class="g-label">
                  ${r.lead}
                  <span class="nm" onClick=${r.onOpen} title=${r.label} role=${r.onOpen ? 'link' : undefined} tabindex=${r.onOpen ? 0 : undefined}
                    onKeyDown=${(e) => { if (e.key === 'Enter') r.onOpen?.(); }}>${r.label}</span>
                  ${r.sub && html`<small class="faint nowrap">${r.sub}</small>`}
                </div>
                <div class="g-track" style=${`width:${width}px`}>
                  ${r.start && r.end && html`<button class=${cx('g-bar', r.cls, (r.marks ?? []).some((m) => m.date === r.start) && 'mark-start')} title=${r.title ?? r.label}
                    style=${`left:${x(r.start)}px;width:${Math.max(dayW, (diffDays(r.end, r.start) + 1) * dayW)}px`} onClick=${r.onOpen} tabindex="-1">
                    ${r.progress > 0 && html`<i class="fill" style=${`width:${Math.round(r.progress * 100)}%`} />`}
                    <span>${(diffDays(r.end, r.start) + 1) * dayW > 60 ? r.barLabel ?? '' : ''}</span></button>`}
                  ${(r.marks ?? []).filter((m) => m.date >= range.start && m.date <= range.end).map((m) => html`<span key=${m.date + m.label} class=${cx('g-dia', m.cls)}
                    style=${`left:${x(m.date) + dayW / 2 - 6}px`} title=${`${m.label} · ${fmtFull(m.date)}`} />`)}
                </div>
              </div>`)}
        </div>
      </div>
    </div>
    ${legend && html`<div class="g-legend">${legend}</div>`}
  </div>`;
}

function rangeFor(dates, pad = [3, 7]) {
  const valid = dates.filter(isValid).sort();
  const now = today();
  if (!valid.length) return { start: addDays(now, -pad[0]), end: addDays(now, 30) };
  let first = valid[0];
  let last = valid[valid.length - 1];
  // Include today when it's close, so the chart shows where things stand.
  if (first > now && diffDays(first, now) <= 30) first = now;
  if (last < now && diffDays(now, last) <= 30) last = now;
  if (diffDays(last, first) < 14) last = addDays(first, 14);
  return { start: addDays(first, -pad[0]), end: addDays(last, pad[1]) };
}

const taskSpan = (t) => {
  const start = t.startDate || t.dueDate;
  const end = t.dueDate || t.startDate;
  if (!start) return null;
  return start <= end ? { start, end } : { start: end, end: start };
};

const STATUS_LEGEND = html`
  <span><i style="background:var(--bar-todo)" />To do</span><span><i style="background:var(--bar-doing)" />In progress</span>
  <span><i style="background:var(--bar-review)" />In review</span><span><i style="background:var(--bar-done)" />Done</span>
  <span><i style="background:none;box-shadow:inset 0 0 0 2px var(--overdue)" />Overdue</span>
  <span><i style="background:var(--brand-cyan);width:10px;height:10px;transform:rotate(45deg);border-radius:2px" />Milestone</span>
  <span><i style="background:var(--accent);width:2px" />Today</span>`;

export function ProjectGantt({ s, project, tasks }) {
  const now = today();
  const scheduled = tasks.filter(taskSpan);
  const unscheduled = tasks.filter((t) => !taskSpan(t));
  const milestones = project.milestones ?? [];
  const range = rangeFor([project.startDate, project.endDate, ...scheduled.flatMap((t) => [t.startDate, t.dueDate]), ...milestones.map((m) => m.date)]);

  const rows = [];
  if (milestones.length || project.startDate || project.endDate) {
    rows.push({
      id: '_project', label: project.name, sub: 'Project', cls: 'project',
      start: project.startDate || null, end: project.endDate || null, barLabel: `${project.name} · ${projectStatusLabel(project.status)}`,
      marks: milestones.map((m) => ({ date: m.date, label: m.name })),
      title: `${project.name}: ${project.startDate ? fmtFull(project.startDate) : '?'} to ${project.endDate ? fmtFull(project.endDate) : '?'}`,
    });
  }
  for (const team of TEAMS) {
    const list = scheduled.filter((t) => t.team === team.id).sort((a, b) => taskSpan(a).start.localeCompare(taskSpan(b).start));
    if (!list.length) continue;
    rows.push({ group: true, id: team.id, label: team.id, icon: team.icon });
    for (const t of list) {
      const sp = taskSpan(t);
      const { done, total } = subtaskProgress(t);
      const late = isOpen(t) && t.dueDate && t.dueDate < now;
      const who = t.primaryAssignee ? userOf(s, t.primaryAssignee)?.name : 'Unassigned';
      rows.push({
        id: t.id, label: t.title, ...sp, cls: cx(t.status, late && 'late'), barLabel: who ?? '',
        progress: t.status === 'done' ? 0 : total ? done / total : 0,
        sub: t.dueDate ? fmt(t.dueDate) : '',
        title: `${t.title}\n${statusLabel(t.status)} · ${who ?? 'Unassigned'}\n${fmtFull(sp.start)} to ${fmtFull(sp.end)}${total ? `\nSubtasks: ${done}/${total}` : ''}`,
        onOpen: () => go(`#/task/${encodeURIComponent(t.id)}`),
      });
    }
  }

  if (!scheduled.length && !rows.length) {
    return html`<div class="card"><${Empty} title="Nothing to chart yet">Give tasks a start or due date, or set the project’s dates, and they’ll appear here.</${Empty}>
      ${unscheduled.length > 0 && html`<${Unscheduled} tasks=${unscheduled} />`}</div>`;
  }
  return html`<div class="stack">
    <${Timeline} rows=${rows} range=${range} legend=${STATUS_LEGEND} />
    ${unscheduled.length > 0 && html`<div class="card"><${Unscheduled} tasks=${unscheduled} /></div>`}
  </div>`;
}

function Unscheduled({ tasks }) {
  return html`<div><h2 class="card-title">No dates yet <span class="count">${tasks.length}</span></h2>
    <div class="mini">${tasks.map((t) => html`<a key=${t.id} class="mini-row" href=${`#/task/${encodeURIComponent(t.id)}`}>
      <span class="t"><b>${t.title}</b><small>${t.team} · ${statusLabel(t.status)}</small></span></a>`)}</div></div>`;
}

export function ProjectsTimeline({ s, projects, progressOf }) {
  const dated = projects.filter((p) => p.startDate || p.endDate);
  if (!dated.length) return null;
  const range = rangeFor(dated.flatMap((p) => [p.startDate, p.endDate, ...(p.milestones ?? []).map((m) => m.date)]), [7, 14]);
  const rows = dated.map((p) => ({
    id: p.id, label: p.name, sub: projectStatusLabel(p.status), cls: p.status === 'active' || p.status === 'planning' ? 'project' : 'done',
    start: p.startDate || p.endDate, end: p.endDate || p.startDate, barLabel: p.name,
    progress: progressOf?.(p) ?? 0,
    marks: (p.milestones ?? []).map((m) => ({ date: m.date, label: m.name })),
    title: `${p.name}: ${fmtFull(p.startDate || p.endDate)} to ${fmtFull(p.endDate || p.startDate)}`,
    onOpen: () => go(`#/projects/${encodeURIComponent(p.id)}`),
  }));
  return html`<${Timeline} rows=${rows} range=${range} labelHead="Project" initialZoom="month"
    legend=${html`<span><i style="background:var(--accent)" />Live project</span><span><i style="background:var(--bar-done)" />Finished</span>
      <span><i style="background:var(--brand-cyan);width:10px;height:10px;transform:rotate(45deg);border-radius:2px" />Milestone</span>
      <span><i style="background:var(--accent);width:2px" />Today</span>`} />`;
}
