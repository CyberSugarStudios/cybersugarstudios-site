// Admin analytics. One filter row scopes everything below it. Every chart is a single series in the
// brand pink (validated against both theme surfaces), has hover/focus tooltips, and has a table view.
import { html, useState, useRef, useEffect } from '../../vendor/preact-htm.js';
import { TEAMS, isOpen } from '../lib/constants.js';
import { today, addDays, startOfWeek, fmt, fromMillis, fmtMinutes } from '../lib/dates.js';
import { sum } from '../lib/util.js';
import { visibleTasks, allProjectsSorted, userOf, isLive } from '../selectors.js';
import { Seg } from '../ui/components.js';

const PERIODS = [{ id: '4', label: '4 weeks' }, { id: '12', label: '12 weeks' }, { id: '26', label: '26 weeks' }];

export function AnalyticsView({ s, v }) {
  const [weeks, setWeeks] = useState('12');
  const [projectId, setProjectId] = useState('all');
  const [team, setTeam] = useState('all');
  const [hoursBy, setHoursBy] = useState('team');
  const [tip, setTip] = useState(null);
  const now = today();
  const n = Number(weeks);
  const firstWeek = addDays(startOfWeek(now), -7 * (n - 1));
  const projects = allProjectsSorted(s);

  const tasks = visibleTasks(s, v).filter((t) => (projectId === 'all' || t.projectId === projectId) && (team === 'all' || t.team === team));
  const open = tasks.filter((t) => isOpen(t) && isLive(s.projects[t.projectId]));
  const overdue = open.filter((t) => t.dueDate && t.dueDate < now);
  const doneIn = tasks.filter((t) => t.status === 'done' && t.completedAt && fromMillis(t.completedAt) >= firstWeek);
  const withDue = doneIn.filter((t) => t.dueDate);
  const onTime = withDue.filter((t) => fromMillis(t.completedAt) <= t.dueDate);
  const logs = tasks.flatMap((t) => (t.timeLogs ?? []).map((l) => ({ ...l, task: t }))).filter((l) => fromMillis(l.at) >= firstWeek);
  const minutes = sum(logs.map((l) => l.minutes || 0));

  // Completed per week
  const weeksList = Array.from({ length: n }, (_, i) => addDays(firstWeek, 7 * i));
  const perWeek = weeksList.map((w) => {
    const end = addDays(w, 6);
    const items = doneIn.filter((t) => { const d = fromMillis(t.completedAt); return d >= w && d <= end; });
    return { key: w, label: fmt(w), value: items.length, detail: `Week of ${fmt(w, { month: 'long', day: 'numeric' })}` };
  });

  // Open work by team, and by person
  const byTeam = TEAMS.map((tm) => {
    const ts = open.filter((t) => t.team === tm.id);
    const c = (st) => ts.filter((t) => t.status === st).length;
    return { key: tm.id, label: tm.id, value: ts.length, detail: `${c('todo')} to do, ${c('doing')} in progress, ${c('review')} in review`, cols: [c('todo'), c('doing'), c('review')] };
  }).filter((r) => r.value).sort((a, b) => b.value - a.value);
  const people = new Map();
  for (const t of open) for (const uid of t.assigneeIds ?? []) {
    const r = people.get(uid) ?? { key: uid, label: userOf(s, uid)?.name ?? 'Someone', value: 0, primary: 0, late: 0 };
    r.value++; if (t.primaryAssignee === uid) r.primary++; if (t.dueDate && t.dueDate < now) r.late++;
    people.set(uid, r);
  }
  const byPerson = [...people.values()].map((r) => ({ ...r, detail: `${r.primary} as primary, ${r.late} overdue`, cols: [r.primary, r.value - r.primary, r.late] }))
    .sort((a, b) => b.value - a.value);
  const unassigned = open.filter((t) => !(t.assigneeIds ?? []).length).length;

  // Hours logged
  const groupKey = { team: (l) => l.task.team, project: (l) => s.projects[l.task.projectId]?.name ?? 'Deleted project', person: (l) => userOf(s, l.uid)?.name ?? 'Someone' }[hoursBy];
  const hours = new Map();
  for (const l of logs) { const k = groupKey(l); hours.set(k, (hours.get(k) ?? 0) + (l.minutes || 0)); }
  const byHours = [...hours.entries()].map(([k, m]) => ({ key: k, label: k, value: m, display: fmtMinutes(m), detail: `${(m / 60).toFixed(1)} hours`, cols: [fmtMinutes(m)] }))
    .sort((a, b) => b.value - a.value);

  // Project progress
  const progress = projects.filter((p) => isLive(p) && (projectId === 'all' || p.id === projectId)).map((p) => {
    const ts = tasks.filter((t) => t.projectId === p.id);
    const d = ts.filter((t) => t.status === 'done').length;
    return { key: p.id, label: p.name, done: d, total: ts.length, value: ts.length ? d / ts.length : 0 };
  });

  const showTip = (e, r, valueText) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || rect.left + rect.width / 2;
    const y = e.clientY || rect.top;
    setTip({ x, y, value: valueText, label: r.label, detail: r.detail });
  };
  const tipProps = (r, valueText) => ({
    tabindex: 0, onPointerMove: (e) => showTip(e, r, valueText), onPointerLeave: () => setTip(null),
    onFocus: (e) => showTip(e, r, valueText), onBlur: () => setTip(null), 'aria-label': `${r.label}: ${valueText}${r.detail ? `, ${r.detail}` : ''}`,
  });

  return html`<div class="page">
    <div class="page-head"><div><h1>Analytics</h1><p>How work is moving across the studio.</p></div></div>
    <div class="toolbar">
      <${Seg} label="Period" value=${weeks} onChange=${setWeeks} options=${PERIODS.map((p) => ({ ...p, label: `Last ${p.label}` }))} />
      <div class="filters">
        <label>Project <select class="input" value=${projectId} onChange=${(e) => setProjectId(e.target.value)}>
          <option value="all">All projects</option>${projects.map((p) => html`<option value=${p.id}>${p.name}</option>`)}</select></label>
        <label>Team <select class="input" value=${team} onChange=${(e) => setTeam(e.target.value)}>
          <option value="all">All teams</option>${TEAMS.map((t) => html`<option value=${t.id}>${t.id}</option>`)}</select></label>
      </div>
    </div>
    <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
      <div class="tile"><div class="n kpi">${open.length}</div><div class="l">Open tasks</div></div>
      <div class=${`tile ${overdue.length ? 'alert' : ''}`}><div class="n kpi">${overdue.length}</div><div class="l">Overdue now</div></div>
      <div class="tile"><div class="n kpi">${doneIn.length}</div><div class="l">Finished in the last ${n} weeks</div></div>
      <div class="tile"><div class="n kpi">${withDue.length ? `${Math.round((onTime.length / withDue.length) * 100)}%` : '–'}</div><div class="l">Finished on time${withDue.length ? ` (${onTime.length} of ${withDue.length})` : ''}</div></div>
      <div class="tile"><div class="n kpi">${minutes ? fmtMinutes(minutes) : '0h'}</div><div class="l">Time logged</div></div>
    </div>
    <div class="grid two" style="align-items:start">
      <${ChartCard} title="Tasks finished per week" sub=${`Last ${n} weeks`}
        table=${{ head: ['Week of', 'Finished'], rows: perWeek.map((r) => [r.label, r.value]) }}>
        <${Columns} data=${perWeek} tipProps=${tipProps} />
      </${ChartCard}>
      <${ChartCard} title="Open tasks by team" sub=${unassigned ? `${unassigned} of ${open.length} open tasks have no assignee` : 'Every open task has an assignee'}
        table=${{ head: ['Team', 'To do', 'In progress', 'In review', 'Open'], rows: byTeam.map((r) => [r.label, ...r.cols, r.value]) }}>
        <${HBars} rows=${byTeam} tipProps=${tipProps} empty="No open tasks" />
      </${ChartCard}>
      <${ChartCard} title="Open tasks by person" sub="Each task counts once for every assignee"
        table=${{ head: ['Person', 'Primary', 'Collaborator', 'Overdue', 'Open'], rows: byPerson.map((r) => [r.label, ...r.cols, r.value]) }}>
        <${HBars} rows=${byPerson} tipProps=${tipProps} empty="Nobody has open tasks" />
      </${ChartCard}>
      <${ChartCard} title="Time logged" sub=${`Last ${n} weeks, by ${hoursBy}`}
        action=${html`<${Seg} label="Group time by" value=${hoursBy} onChange=${setHoursBy} options=${[{ id: 'team', label: 'Team' }, { id: 'project', label: 'Project' }, { id: 'person', label: 'Person' }]} />`}
        table=${{ head: [hoursBy === 'team' ? 'Team' : hoursBy === 'project' ? 'Project' : 'Person', 'Time'], rows: byHours.map((r) => [r.label, r.display]) }}>
        <${HBars} rows=${byHours} tipProps=${tipProps} empty="No time logged in this period" />
      </${ChartCard}>
      <${ChartCard} title="Live project progress" sub="Share of each project’s tasks that are done"
        table=${{ head: ['Project', 'Done', 'Tasks', 'Share'], rows: progress.map((r) => [r.label, r.done, r.total, `${Math.round(r.value * 100)}%`]) }}>
        ${progress.length ? html`<div class="hbars">${progress.map((r) => html`<div class="hbar" key=${r.key} ...${tipProps({ ...r, detail: `${r.done} of ${r.total} tasks done` }, `${Math.round(r.value * 100)}%`)}>
          <span class="lbl">${r.label}</span>
          <span class="trk meter">${r.value > 0 && html`<i style=${`width:${r.value * 100}%`} />`}</span>
          <span class="v">${Math.round(r.value * 100)}%</span></div>`)}</div>` : html`<p class="muted">No live projects match.</p>`}
      </${ChartCard}>
    </div>
    ${tip && html`<div class="chart-tip" role="tooltip" style=${`left:${Math.min(tip.x + 14, innerWidth - 240)}px;top:${tip.y + 14}px`}>
      <b>${tip.value}</b><span>${tip.label}</span>${tip.detail && html`<small>${tip.detail}</small>`}</div>`}
  </div>`;
}

function ChartCard({ title, sub, action, table, children }) {
  return html`<section class="card">
    <div class="row" style="justify-content:space-between;align-items:flex-start;margin-bottom:12px">
      <div><h2 style="margin:0;font-size:1.02rem;font-weight:800">${title}</h2>${sub && html`<p class="hint">${sub}</p>`}</div>${action}
    </div>
    ${children}
    <details class="table-view"><summary>Show as a table</summary>
      <div class="table-wrap"><table class="data"><thead><tr>${table.head.map((h, i) => html`<th class=${i ? 'num' : ''}>${h}</th>`)}</tr></thead>
        <tbody>${table.rows.length ? table.rows.map((r) => html`<tr>${r.map((c, i) => html`<td class=${i ? 'num' : ''}>${c}</td>`)}</tr>`) : html`<tr><td colspan=${table.head.length} class="muted">No data</td></tr>`}</tbody></table></div>
    </details>
  </section>`;
}

function HBars({ rows, tipProps, empty }) {
  if (!rows.length) return html`<p class="muted" style="padding:12px 0">${empty}</p>`;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return html`<div class="hbars">${rows.map((r) => html`<div class="hbar" key=${r.key} ...${tipProps(r, r.display ?? String(r.value))}>
    <span class="lbl" title=${r.label}>${r.label}</span>
    <span class="trk">${r.value > 0 && html`<i style=${`width:${(r.value / max) * 100}%`} />`}</span>
    <span class="v">${r.display ?? r.value}</span></div>`)}</div>`;
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function useWidth() {
  const ref = useRef();
  const [w, setW] = useState(560);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Columns({ data, tipProps }) {
  const [ref, W] = useWidth();
  const H = 220; const padL = 30; const padR = 6; const padT = 22; const padB = 26;
  const maxV = Math.max(...data.map((d) => d.value), 0);
  const step = maxV <= 4 ? 1 : niceStep(maxV / 4);
  const top = Math.max(step, Math.ceil(maxV / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const plotH = H - padT - padB;
  const band = (W - padL - padR) / data.length;
  const bw = Math.min(24, band * 0.62);
  const y = (val) => padT + plotH - (val / top) * plotH;
  const every = Math.ceil(data.length / Math.max(1, Math.floor((W - padL) / 56)));
  const maxIdx = data.reduce((m, d, i) => (d.value > data[m].value ? i : m), 0);
  const labelAt = new Set([maxIdx, data.length - 1]);
  return html`<div ref=${ref} style="position:relative">
    <svg class="chart" width=${W} height=${H} role="img" aria-label=${`Tasks finished per week: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      ${ticks.map((t) => html`<g key=${t}><line class=${t === 0 ? 'axis' : 'gridline'} x1=${padL} x2=${W - padR} y1=${y(t)} y2=${y(t)} />
        <text x=${padL - 6} y=${y(t) + 4} text-anchor="end" style="font-variant-numeric:tabular-nums">${t}</text></g>`)}
      ${data.map((d, i) => {
        const x = padL + i * band + (band - bw) / 2;
        const h = (d.value / top) * plotH;
        const r = Math.min(4, h, bw / 2);
        const y0 = padT + plotH;
        const path = h > 0 ? `M${x},${y0} V${y0 - h + r} Q${x},${y0 - h} ${x + r},${y0 - h} H${x + bw - r} Q${x + bw},${y0 - h} ${x + bw},${y0 - h + r} V${y0} Z` : '';
        return html`<g key=${d.key} class="col" ...${tipProps(d, `${d.value} finished`)}>
          <rect x=${padL + i * band} y=${padT} width=${band} height=${plotH} fill="transparent" />
          ${path && html`<path d=${path} fill="var(--accent)" />`}
          ${labelAt.has(i) && d.value > 0 && html`<text class="val" x=${x + bw / 2} y=${y0 - h - 6} text-anchor="middle">${d.value}</text>`}
          ${i % every === 0 && html`<text x=${x + bw / 2} y=${H - 8} text-anchor="middle">${d.label}</text>`}
        </g>`;
      })}
    </svg>
  </div>`;
}
