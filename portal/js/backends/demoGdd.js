// Design documents for the demo: kept with the rest of the demo data in this browser, with a filled-in
// design document for Interim and a pitch to try things on. Same calls as the Firebase version.
import { makeModule, templateOf, charterFields } from '../lib/gdd.js';
import { rid } from '../lib/util.js';

const clone = (x) => structuredClone(x);

/** Fills a fresh module's blocks in order: text, list items, table rows, loop steps, and so on. */
function fill(m, values) {
  m.blocks.forEach((b, i) => {
    const v = values[i];
    if (v == null) return;
    if (b.kind === 'text') b.text = v;
    if (b.kind === 'list') b.items = v.map(([title, text]) => ({ id: rid(6), title, text }));
    if (b.kind === 'table') b.rows = v.map((cells) => ({ id: rid(6), cells: Object.fromEntries(b.columns.map((c, j) => [c.id, cells[j] ?? ''])) }));
    if (b.kind === 'loop') b.steps = v.map((text) => ({ id: rid(6), text }));
    if (b.kind === 'charter') b.values = { ...v };
    if (b.kind === 'milestones') b.items = v.map((x) => ({ id: x.id ?? rid(6), name: x.name, date: x.date }));
  });
  return m;
}

/** Sample design documents. Returns what to add to the demo data. */
export function seedGdds({ projects, ago }) {
  const gdds = {};
  const gddModules = {};
  const gddRevisions = {};
  const gddComments = {};

  function build(gid, gdd, entries) {
    gdds[gid] = { id: gid, tagline: '', editors: [], ...gdd };
    gddModules[gid] = {};
    gddRevisions[gid] = {};
    gddComments[gid] = {};
    const ids = {};
    templateOf(gdd.template).modules.forEach((type, i) => {
      const e = entries[type] ?? {};
      const m = makeModule(type, { order: (i + 1) * 10, editors: e.editors ?? [] });
      const id = rid(12);
      ids[type] = id;
      const at = ago(e.daysAgo ?? 6);
      const by = e.by ?? gdd.author;
      Object.assign(m, { id, createdBy: gdd.author, createdAt: ago(20), updatedAt: at, updatedBy: by });
      gddRevisions[gid][id] = {};
      for (const [k, earlier] of (e.earlier ?? []).entries()) {
        const v = clone(m);
        fill(v, earlier.values);
        if (earlier.summary) v.summary = earlier.summary;
        gddRevisions[gid][id][k + 1] = { id: String(k + 1), version: k + 1, title: v.title, summary: v.summary, blocks: v.blocks, status: 'draft', note: earlier.note ?? '', by: earlier.by ?? by, at: ago(earlier.daysAgo ?? 12) };
      }
      if (e.values) {
        fill(m, e.values);
        m.summary = e.summary ?? '';
        m.status = e.status ?? 'draft';
        m.version = (e.earlier?.length ?? 0) + 1;
        m.frozen = !!e.frozen;
        gddRevisions[gid][id][m.version] = { id: String(m.version), version: m.version, title: m.title, summary: m.summary, blocks: clone(m.blocks), status: m.status, note: e.note ?? '', by, at };
      }
      gddModules[gid][id] = m;
    });
    return ids;
  }
  const comment = (gid, moduleId, by, text, daysAgo, extra = {}) => {
    const id = rid(12);
    gddComments[gid][id] = { id, moduleId, threadId: null, text, by, at: ago(daysAgo), resolved: false, ...extra };
    return id;
  };

  // Interim: well underway.
  const p = projects.interim;
  const ids = build('interim', { title: 'Interim', tagline: 'A short puzzle adventure about a house that remembers more than you do.', template: 'narrative', projectId: 'interim', author: 'd-ivy', createdBy: 'd-ivy', createdAt: ago(20), updatedAt: ago(1), updatedBy: 'd-rosa' }, {
    coreConcept: {
      status: 'done', daysAgo: 9,
      summary: 'A grieving woman solves puzzles by shifting her grandmother’s house between two times.',
      earlier: [{ values: ['Emily clears out her grandmother’s house, which shifts between two times. Puzzles use both.'], summary: 'Puzzles in a house that shifts between two times.', daysAgo: 18 }],
      values: ['Emily comes home to clear out her grandmother’s house and finds it doesn’t stay still. Each time she **shifts**, the house slips between the summer she was nine and the winter after the funeral. You solve puzzles by carrying things across time: a key left in a coat in 1998 opens a drawer today, and a window opened in the past lets light into the present.\n\nIt’s a short, quiet game about grief, memory, and who we become after someone is gone. A moth that only Emily can see leads the way.'],
    },
    elevatorPitch: {
      status: 'done', daysAgo: 9,
      summary: 'Clear out your grandmother’s house, one memory at a time, in two times at once.',
      values: ['For players: *A short puzzle adventure about clearing out a house that remembers more than you do.*\n\nFor the jam page: a ninety-minute story about grief, told through puzzles that span two times.'],
    },
    essentials: {
      status: 'done', daysAgo: 12,
      summary: 'Web first, then Windows and Mac. Made in Godot.',
      values: [Object.fromEntries(charterFields.map(([k]) => [k, p[k] ?? ''])), [['Game engine', 'Godot 4'], ['Art', 'Krita and Aseprite'], ['Audio', 'Reaper'], ['Version control', 'GitHub']]],
    },
    pillars: {
      status: 'done', frozen: true, daysAgo: 11,
      summary: 'Four ideas every decision should serve.',
      earlier: [{ values: [[['Every room tells a story', 'Objects carry memories.'], ['Two times, one house', 'Every puzzle uses both times.'], ['Quiet, not sad', 'Warm, not gloomy.'], ['Short and finished', 'About ninety minutes.'], ['Hand-painted', 'Everything drawn by hand.']]], daysAgo: 16 }],
      note: 'Folded “Hand-painted” into Art Direction, then froze these after the team review.',
      values: [[
        ['Every room tells a story', 'Objects carry memories. Picking something up should tell you about the family, not just open a door.'],
        ['Two times, one house', 'Every puzzle uses both times. Shifting is the core verb, so it should always feel worth trying.'],
        ['Quiet, not sad', 'Grief is the subject, but the mood is warm: soft light, gentle music, and small jokes.'],
        ['Short and finished', 'About ninety minutes, with no filler. Cut anything that doesn’t serve the other three.'],
      ]],
    },
    inspirations: {
      daysAgo: 14,
      summary: 'Story-rich houses and time puzzles.',
      values: [[
        ['What Remains of Edith Finch', 'Each room is a story about one person', 'Puzzles instead of vignettes'],
        ['Gone Home', 'Learning about a family by exploring their house', 'Two times instead of one'],
        ['Braid', 'Time as the puzzle mechanic', 'Gentle, with no way to fail'],
      ]],
    },
    coreLoop: {
      status: 'done', daysAgo: 10,
      summary: 'Explore, find, shift, change the room, remember.',
      values: [['Explore a room', 'Find something that doesn’t belong', 'Shift to the other time', 'Use it to change the room', 'A memory opens the next room'], 'Later rooms ask you to shift more than once, and to carry things both ways.'],
    },
    mechanics: {
      editors: ['d-dev'], by: 'd-dev', status: 'review', daysAgo: 4,
      summary: 'Shifting, carrying, light, and memories.',
      values: [[
        ['Shift', 'Swap between 1998 and today, anywhere in the house', 'Primary', 'Two times, one house'],
        ['Carry', 'Pick up one object and bring it across', 'Primary', 'Every room tells a story'],
        ['Light', 'Open curtains and turn on lamps to change shadows', 'Secondary', 'Two times, one house'],
        ['Remember', 'Read notes and photos to learn the story', 'Tertiary', 'Every room tells a story'],
      ]],
    },
    controls: {
      by: 'd-dev', editors: ['d-dev'], daysAgo: 7,
      summary: 'Keyboard, controller, and touch for the web build.',
      values: [[
        ['Move', 'WASD or arrow keys', 'Left stick', 'Tap where to go'],
        ['Shift', 'Space', 'A', 'Shift button'],
        ['Pick up or use', 'E or click', 'X', 'Tap the object'],
        ['Pause', 'Esc', 'Start', 'Pause button'],
      ]],
    },
    storyOutline: {
      status: 'review', daysAgo: 8,
      summary: 'One week, one house, and the letter Emily never read.',
      values: ['**Beginning.** Emily arrives at the empty house with a stack of boxes and a week off work. The moth appears in the hallway mirror.\n\n**Middle.** Each room holds one memory of her grandmother. Shifting shows Emily the summer of 1998, and she starts to remember what she’d forgotten:\n- the argument in the kitchen\n- the letter that came after\n- the garden they planted together\n\n**End.** In the attic, Emily finds the letter she never read. She chooses what to keep, and the house finally stops shifting.'],
    },
    characters: {
      daysAgo: 8,
      summary: 'Emily, Grandma June, and the moth.',
      values: [[
        ['Emily', 'The player', 'Practical and guarded, and funny when she forgets to be careful', 'To get through the week without feeling anything'],
        ['Grandma June', 'Seen only in memories', 'Warm, stubborn, and a terrible cook', 'For Emily to come home'],
        ['The moth', 'Guide', 'Silent and curious', 'Nobody knows'],
      ]],
    },
    artDirection: {
      editors: ['d-rosa'], by: 'd-rosa', status: 'review', daysAgo: 1,
      summary: 'Hand-painted rooms; warm in 1998, cool today.',
      values: ['Hand-painted 2D rooms with soft edges and warm window light. **1998** is saturated and sunny. **Today** is the same room in cool grays, with dust sheets over the furniture.', [
        ['Keep furniture in the same place in both times', 'Move the layout between times (it breaks puzzles)'],
        ['Use light to point at what matters', 'Use outlines or glows to highlight objects'],
      ]],
    },
    music: {
      editors: ['d-lena'], by: 'd-lena', daysAgo: 5,
      summary: 'Solo piano and soft strings.',
      values: ['Solo piano and soft strings. Each room has a short theme, and the two times share melodies in different keys.', [
        ['Hallway', 'Curious', 'The main theme; it returns in every room'],
        ['Attic', 'Bittersweet', 'Full strings, for the ending'],
      ]],
    },
    sfx: { editors: ['d-kai'] },
    whySucceed: {
      daysAgo: 6,
      summary: 'A playable version, and a scope we can finish.',
      values: [[
        ['A playable version already exists', 'Players can try the jam version today, and their feedback shapes the update.'],
        ['A small, finished scope', 'Ninety minutes is easy to finish, easy to recommend, and easy to stream.'],
      ]],
    },
    timeline: {
      daysAgo: 6,
      summary: 'From jam ratings to the v1.1 release.',
      values: [p.milestones],
    },
    openQuestions: {
      daysAgo: 3,
      summary: 'Hints, and a voice for Grandma June.',
      values: [[
        ['Do we add a hint system?', 'Either the moth hints after a minute, or there’s a hint button. Ivy decides after the playtest.'],
        ['Does Grandma June get a voice?', 'Depends on Sam’s schedule. Morgan decides by the polish build.'],
      ]],
    },
  });
  const c1 = comment('interim', ids.coreConcept, 'd-dev', 'Should we say how long it is here? Ninety minutes feels like part of the concept.', 8);
  comment('interim', ids.coreConcept, 'd-ivy', 'Good call. It’s in the pillars, but I’ll add it here too.', 7, { threadId: c1 });
  const c2 = comment('interim', ids.mechanics, 'd-ivy', 'Can Light be Primary? Most of the attic puzzles use it.', 4);
  comment('interim', ids.mechanics, 'd-dev', 'Only the attic does. I’d keep it Secondary so we don’t overbuild it.', 3, { threadId: c2 });
  gddComments.interim[c2] = { ...gddComments.interim[c2], resolved: true, resolvedBy: 'd-ivy', resolvedAt: ago(2) };
  comment('interim', ids.artDirection, 'd-ivy', 'Can we try one room in both palettes before we call this done?', 1);

  // A pitch from Theo, not a project yet.
  const pid = 'lanternpost';
  const pitchIds = build(pid, { title: 'Lantern Post', tagline: 'A cozy delivery game about a mail carrier for ghosts.', template: 'blank', projectId: null, author: 'd-theo', createdBy: 'd-theo', createdAt: ago(6), updatedAt: ago(2), updatedBy: 'd-theo', editors: ['d-rosa'] }, {
    coreConcept: {
      daysAgo: 3, by: 'd-theo',
      summary: 'Deliver letters between the living and the dead in a seaside town.',
      values: ['You run the night shift at a small seaside post office, delivering letters between the living and the ghosts who haven’t moved on. Every letter is a small story, and every delivery helps someone say what they never got to say.'],
    },
    elevatorPitch: {
      daysAgo: 3, by: 'd-theo',
      summary: 'A cozy delivery game about a mail carrier for ghosts.',
      values: ['Like a slow evening walk, with a mailbag.'],
    },
    essentials: {
      daysAgo: 2, by: 'd-rosa',
      values: [{ platform: 'PC, then Switch', genre: 'Cozy delivery', audience: 'Players who like slow, kind games', budget: '' }, [['Game engine', 'Godot 4'], ['Art', ''], ['Audio', ''], ['Version control', 'GitHub']]],
    },
    pillars: {
      daysAgo: 2, by: 'd-theo',
      values: [[['Kind', 'Nobody is a villain. Every ghost is just unfinished.'], ['Slow on purpose', 'No timers and no way to fail a delivery.'], ['Small stories', 'Each letter is complete in a minute or two.']]],
    },
  });
  comment(pid, pitchIds.coreConcept, 'd-lena', 'I’d love to write the music for this. Lots of room for music boxes.', 2);

  return { gdds, gddModules, gddRevisions, gddComments };
}

/** The design document calls, working on the demo data. */
export function demoGddApi({ db, who, commit }) {
  const watchers = new Set();
  const state = () => db();
  const delay = () => new Promise((r) => setTimeout(r, 60));
  const now = () => Date.now();
  const ensure = (gid) => {
    const d = state();
    d.gdds ??= {}; d.gddModules ??= {}; d.gddRevisions ??= {}; d.gddComments ??= {};
    d.gddModules[gid] ??= {}; d.gddRevisions[gid] ??= {}; d.gddComments[gid] ??= {};
    return d;
  };
  const touch = (gid) => { const d = state(); if (d.gdds?.[gid]) d.gdds[gid] = { ...d.gdds[gid], updatedAt: now(), updatedBy: who() }; };
  const done = () => { commit(); notify(); };
  function notify() { for (const w of watchers) setTimeout(() => watchers.has(w) && w(), 0); }
  function watch(fn) { watchers.add(fn); setTimeout(() => watchers.has(fn) && fn(), 0); return () => watchers.delete(fn); }

  const deleteModulesNow = (gid, mids) => {
    const d = ensure(gid);
    for (const mid of mids) {
      delete d.gddModules[gid][mid];
      delete d.gddRevisions[gid][mid];
      for (const c of Object.values(d.gddComments[gid])) if (c.moduleId === mid) delete d.gddComments[gid][c.id];
    }
  };

  const api = {
    notifyGdd: notify,
    watchGdd(gid, onData) {
      return watch(() => {
        const d = state();
        const g = d.gdds?.[gid];
        if (!g) onData({ gdd: null, modules: {}, comments: {} });
        else onData({ gdd: clone(g), modules: clone(d.gddModules?.[gid] ?? {}), comments: clone(d.gddComments?.[gid] ?? {}) });
      });
    },
    watchPitches(onData) {
      return watch(() => onData(clone(Object.fromEntries(Object.entries(state().gdds ?? {}).filter(([, g]) => g.projectId == null)))));
    },

    async createGdd({ id, data, modules, projectPatch }) {
      await delay();
      const gid = id ?? rid(12);
      const d = ensure(gid);
      if (d.gdds[gid]) throw Object.assign(new Error('This design document already exists.'), { code: 'already-exists' });
      const t = now();
      d.gdds[gid] = { tagline: '', ...data, id: gid, editors: [], author: who(), createdBy: who(), createdAt: t, updatedAt: t, updatedBy: who() };
      for (const m of modules) { const mid = rid(12); d.gddModules[gid][mid] = { ...clone(m), id: mid, createdBy: who(), createdAt: t, updatedAt: t, updatedBy: who() }; }
      if (projectPatch && data.projectId && d.projects[data.projectId]) d.projects[data.projectId] = { ...d.projects[data.projectId], ...projectPatch, updatedAt: t, updatedBy: who() };
      done();
      return gid;
    },
    async updateGdd(gid, patch) {
      const d = ensure(gid);
      d.gdds[gid] = { ...d.gdds[gid], ...patch, updatedAt: now(), updatedBy: who() };
      done();
    },

    async saveModule(gid, mid, content, { base, note = '', projectId = null, projectPatch = null }) {
      await delay();
      const d = ensure(gid);
      const m = d.gddModules[gid][mid];
      if (!m) throw new Error('This module was deleted.');
      if (m.version !== base) throw Object.assign(new Error('stale'), { code: 'stale' });
      const version = base + 1;
      const t = now();
      d.gddModules[gid][mid] = { ...m, ...clone(content), version, updatedAt: t, updatedBy: who() };
      d.gddRevisions[gid][mid] ??= {};
      d.gddRevisions[gid][mid][version] = {
        id: String(version), version, title: content.title, summary: content.summary, blocks: clone(content.blocks), status: content.status ?? 'draft',
        note: note.trim(), by: who(), at: t,
      };
      touch(gid);
      if (projectId && projectPatch && d.projects[projectId]) d.projects[projectId] = { ...d.projects[projectId], ...projectPatch, updatedAt: t, updatedBy: who() };
      done();
    },
    async addModules(gid, modules) {
      const d = ensure(gid);
      const t = now();
      const ids = modules.map((m) => {
        const mid = rid(12);
        d.gddModules[gid][mid] = { ...clone(m), id: mid, createdBy: who(), createdAt: t, updatedAt: t, updatedBy: who() };
        return mid;
      });
      done();
      return ids;
    },
    async updateModules(gid, changes) {
      const d = ensure(gid);
      for (const { id, patch } of changes) if (d.gddModules[gid][id]) d.gddModules[gid][id] = { ...d.gddModules[gid][id], ...clone(patch) };
      done();
    },
    async deleteModules(gid, mids) { deleteModulesNow(gid, mids); done(); },
    async listRevisions(gid, mid) {
      await delay();
      return clone(Object.values(state().gddRevisions?.[gid]?.[mid] ?? {})).sort((a, b) => b.version - a.version);
    },

    async addComment(gid, { moduleId, threadId = null, text }) {
      const d = ensure(gid);
      const id = rid(12);
      d.gddComments[gid][id] = { id, moduleId, threadId, text, by: who(), at: now(), resolved: false };
      done();
      return { id };
    },
    async resolveComment(gid, cid, resolved) {
      const d = ensure(gid);
      d.gddComments[gid][cid] = { ...d.gddComments[gid][cid], ...(resolved ? { resolved: true, resolvedBy: who(), resolvedAt: now() } : { resolved: false, resolvedBy: null, resolvedAt: null }) };
      done();
    },
    async deleteComment(gid, cid) { const d = ensure(gid); delete d.gddComments[gid][cid]; done(); },

    async deleteGdd(gid) {
      const d = ensure(gid);
      delete d.gdds[gid]; delete d.gddModules[gid]; delete d.gddRevisions[gid]; delete d.gddComments[gid];
      done();
    },
    async deleteGddIfAny(gid) { if (state().gdds?.[gid]) await api.deleteGdd(gid); },

    async pitchToProject(gid, project) {
      await delay();
      const d = ensure(gid);
      const t = now();
      d.projects[gid] = { members: [], ...clone(project), id: gid, hasGdd: true, createdBy: who(), createdAt: t, updatedAt: t, updatedBy: who() };
      d.gdds[gid] = { ...d.gdds[gid], projectId: gid, updatedAt: t, updatedBy: who() };
      done();
      return gid;
    },
    async createGddTask(projectId, task) {
      const d = state();
      const id = rid(12);
      const t = now();
      d.tasks[id] = { ...clone(task), id, createdBy: who(), createdAt: t, updatedAt: t, updatedBy: who() };
      d.projects[projectId] = { ...d.projects[projectId], gddTaskId: id };
      done();
      return id;
    },
  };
  return api;
}
