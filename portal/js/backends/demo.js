// Demo backend: sample studio data kept only in this browser (localStorage). It lets the team try
// every role's view before Firebase is set up, or at any time with ?demo in the address.
// People and tasks here are made up.
import { DEFAULT_CONFIG, DEFAULT_SETTINGS } from '../lib/constants.js';
import { today, addDays } from '../lib/dates.js';
import { rid, storageGet, storageSet } from '../lib/util.js';
import { gddTaskData } from '../lib/gdd.js';
import { seedGdds, demoGddApi } from './demoGdd.js';

const KEY = 'csPortalDemo:v4';
const SESSION = 'csPortalDemo:who';

export const DEMO_PEOPLE = [
  { uid: 'd-morgan', name: 'Morgan Reyes', teams: ['Business Administration'], isAdmin: true, title: 'Producer', blurb: 'Admin · Business Administration' },
  { uid: 'd-ivy', name: 'Ivy Chen', teams: ['Artist'], title: 'Character Artist', blurb: 'Artist · Lead on Interim' },
  { uid: 'd-theo', name: 'Theo Park', teams: ['Artist'], title: 'Character Animator', blurb: 'Artist' },
  { uid: 'd-rosa', name: 'Rosa Diaz', teams: ['Artist'], title: 'Background Artist', blurb: 'Artist' },
  { uid: 'd-sam', name: 'Sam Okafor', teams: ['Voice Actor'], blurb: 'Voice Actor' },
  { uid: 'd-lena', name: 'Lena Fischer', teams: ['Musician'], title: 'Composer', blurb: 'Musician' },
  { uid: 'd-kai', name: 'Kai Nakamura', teams: ['Audio'], title: 'Foley Artist', blurb: 'Audio' },
  { uid: 'd-jules', name: 'Jules Moreau', teams: ['Writer', 'Business Administration'], title: 'Narrative Designer', blurb: 'Writer and Business Administration' },
  { uid: 'd-dev', name: 'Dev Patel', teams: ['Programmer'], title: 'Gameplay Programmer', blurb: 'Programmer' },
];

function seed() {
  const t = today();
  const d = (n) => addDays(t, n);
  const now = Date.now();
  const ago = (days) => now - days * 86400000;

  const users = Object.fromEntries(DEMO_PEOPLE.map((p) => [p.uid, {
    uid: p.uid, name: p.name, email: `${p.name.split(' ')[0].toLowerCase()}@example.com`, photoURL: null,
    status: 'active', teams: p.teams, isAdmin: !!p.isAdmin, title: p.title ?? '', settings: structuredClone(DEFAULT_SETTINGS), plan: {}, createdAt: ago(90),
  }]));
  users['d-nora'] = {
    uid: 'd-nora', name: 'Nora Quinn', email: 'nora@example.com', photoURL: null, status: 'pending', teams: [],
    isAdmin: false, settings: structuredClone(DEFAULT_SETTINGS), plan: {}, createdAt: ago(1),
  };

  const everyone = DEMO_PEOPLE.map((p) => p.uid).filter((u) => u !== 'd-morgan');
  const projects = {
    interim: {
      id: 'interim', name: 'Interim', status: 'active',
      description: 'Post-jam update for our GitHub Game Off 2026 entry: polish, bug fixes, and a downloadable build with saves. A narrative puzzle adventure about identity, memory, grief, and the passage of time.',
      audience: 'Players who love short, story-driven puzzle games, and the GitHub Game Off community.',
      genre: 'Narrative puzzle adventure', platform: 'Web (itch.io), then Windows and Mac', budget: '$0 (jam project), $250 for the v1.1 store assets',
      links: [{ id: 'l1', title: 'Play on itch.io', url: 'https://cybersugarstudios.itch.io/interim' }, { id: 'l2', title: 'Game Off 2026 entry', url: 'https://itch.io/jam/game-off-2026' }],
      tags: ['Video game'], lead: 'd-ivy', order: 0,
      roles: { 'd-theo': ['Artist', 'Audio'] },
      startDate: d(-21), endDate: d(38),
      milestones: [{ id: 'm1', name: 'Jam ratings close', date: d(4) }, { id: 'm2', name: 'Polish build', date: d(18) }, { id: 'm3', name: 'v1.1 release', date: d(36) }],
      driveFolderUrl: 'https://drive.google.com/drive/folders/demo-interim-folder',
      teamFolders: { Artist: 'https://drive.google.com/drive/folders/demo-interim-art', Audio: 'https://drive.google.com/drive/folders/demo-interim-audio', Musician: 'https://drive.google.com/drive/folders/demo-interim-music', 'Voice Actor': 'https://drive.google.com/drive/folders/demo-interim-vo' },
      files: [{ id: 'f1', name: 'Post-jam roadmap', url: 'https://docs.google.com/document/d/demo-roadmap' }, { id: 'f2', name: 'Playtest feedback tracker', url: 'https://docs.google.com/spreadsheets/d/demo-feedback' }],
      members: everyone.filter((u) => u !== 'd-jules'), createdBy: 'd-morgan', createdAt: ago(25),
    },
    apx: {
      id: 'apx', name: 'APX Starter Set', status: 'active',
      description: 'A printable starter adventure, pre-generated characters, and a quick-start rules booklet for the APX tabletop engine.',
      audience: 'Tabletop groups new to APX, and game masters looking for a one-night sci-fi adventure.',
      genre: 'Sci-fi tabletop RPG', platform: 'Print-and-play PDF, and playapx.com', budget: '$1,200 for printing samples',
      links: [{ id: 'l1', title: 'APX website', url: 'https://playapx.com' }],
      tags: ['Tabletop game'], lead: 'd-jules', order: 1,
      roles: { 'd-ivy': ['Artist', 'Writer'] },
      startDate: d(-12), endDate: d(70),
      milestones: [{ id: 'm1', name: 'Playtest kit', date: d(20) }, { id: 'm2', name: 'Print-ready PDF', date: d(64) }],
      driveFolderUrl: 'https://drive.google.com/drive/folders/demo-apx-folder',
      teamFolders: { Artist: 'https://drive.google.com/drive/folders/demo-apx-art', Writer: 'https://drive.google.com/drive/folders/demo-apx-writing' },
      files: [{ id: 'f1', name: 'Starter set brief', url: 'https://docs.google.com/document/d/demo-apx-brief' }],
      members: ['d-ivy', 'd-rosa', 'd-jules', 'd-dev'], createdBy: 'd-morgan', createdAt: ago(14),
    },
    solaisdc: {
      id: 'solaisdc', name: "Solais Director's Cut", status: 'planning',
      description: 'Expanded edition of Solais with a new chapter, remastered audio, and controller support.',
      genre: 'Atmospheric platformer', platform: 'Steam (Windows), web', tags: ['Video game'], lead: 'd-lena', order: 2, links: [],
      startDate: d(20), endDate: d(140),
      milestones: [{ id: 'm1', name: 'Kickoff', date: d(20) }, { id: 'm2', name: 'Vertical slice', date: d(75) }],
      driveFolderUrl: '', teamFolders: {}, files: [{ id: 'f1', name: 'Pitch deck', url: 'https://docs.google.com/presentation/d/demo-pitch' }],
      members: ['d-lena', 'd-kai'], createdBy: 'd-morgan', createdAt: ago(5),
    },
    solais: {
      id: 'solais', name: 'Solais', status: 'complete',
      description: 'Our GitHub Game Off 2025 entry: 11th overall out of 699 ranked games.',
      tags: ['Video game'], links: [{ id: 'l1', title: 'Play on itch.io', url: 'https://cybersugarstudios.itch.io/solais' }],
      startDate: d(-400), endDate: d(-360), milestones: [], driveFolderUrl: '', teamFolders: {}, files: [],
      members: everyone, createdBy: 'd-morgan', createdAt: ago(400),
    },
  };

  const tasks = {};
  const add = (o) => {
    const id = o.id ?? rid(8);
    const assigneeIds = o.assigneeIds ?? [];
    tasks[id] = {
      id, description: '', priority: 'normal', status: 'todo', startDate: null, dueDate: null,
      primaryAssignee: assigneeIds[0] ?? null, requiresFile: o.team === 'Artist', attachments: [], subtasks: [], timeLogs: [],
      createdBy: 'd-morgan', createdAt: ago(10), updatedAt: ago(1), updatedBy: 'd-morgan', ...o, assigneeIds,
    };
  };
  const sub = (title, assignee = null, done = false) => ({ id: rid(6), title, assignee, done, doneAt: done ? ago(2) : null, doneBy: done ? assignee : null });
  const log = (uid, minutes, daysAgo, subtaskId = null) => ({ id: rid(6), uid, minutes, at: ago(daysAgo), subtaskId, note: '' });
  const file = (name, by) => ({ id: rid(8), name, url: `https://drive.google.com/file/d/demo-${rid(8)}/view`, mimeType: 'image/png', uploadedBy: by, at: ago(3) });

  // Interim: art
  const s1 = sub('Rough sketches', 'd-ivy', true), s2 = sub('Line art', 'd-ivy', true), s3 = sub('Color pass', 'd-rosa');
  add({ projectId: 'interim', team: 'Artist', title: 'Repaint attic background for v1.1', status: 'doing', priority: 'high', startDate: d(-6), dueDate: d(3), assigneeIds: ['d-ivy', 'd-rosa'], primaryAssignee: 'd-ivy', subtasks: [s1, s2, s3], attachments: [file('attic_lines.png', 'd-ivy')], timeLogs: [log('d-ivy', 150, 5, s1.id), log('d-ivy', 210, 3, s2.id)], description: 'Players found the attic too dark to read during the shift puzzle. Brighten the window light and add the missing moth silhouettes.' });
  add({ projectId: 'interim', team: 'Artist', title: 'Emily walk-cycle cleanup', status: 'review', priority: 'normal', startDate: d(-9), dueDate: d(-1), assigneeIds: ['d-theo'], attachments: [file('emily_walk_v3.gif', 'd-theo')], timeLogs: [log('d-theo', 240, 2)] });
  add({ projectId: 'interim', team: 'Artist', title: 'Title screen animated moth', status: 'todo', priority: 'normal', startDate: d(2), dueDate: d(12), assigneeIds: [] });
  add({ projectId: 'interim', team: 'Artist', title: 'Store page capsule art (itch.io)', status: 'todo', priority: 'urgent', startDate: d(-2), dueDate: d(1), assigneeIds: ['d-rosa'], subtasks: [sub('630×500 cover', 'd-rosa'), sub('Banner 960×210', 'd-rosa')] });
  add({ projectId: 'interim', team: 'Artist', title: 'Kitchen props sheet', status: 'done', priority: 'low', startDate: d(-20), dueDate: d(-12), assigneeIds: ['d-rosa'], attachments: [file('kitchen_props.png', 'd-rosa')], timeLogs: [log('d-rosa', 300, 13)], completedAt: ago(13), completedBy: 'd-rosa' });
  add({ projectId: 'interim', team: 'Artist', title: 'Hallway lighting variants for the shift effect', status: 'todo', priority: 'high', startDate: d(4), dueDate: d(16), assigneeIds: [] });
  // Interim: audio, music, voice
  add({ projectId: 'interim', team: 'Audio', title: 'Footstep foley for carpet and wood', status: 'doing', priority: 'normal', startDate: d(-4), dueDate: d(5), assigneeIds: ['d-kai'], subtasks: [sub('Record carpet', 'd-kai', true), sub('Record wood floor', 'd-kai'), sub('Edit and export', 'd-kai')], timeLogs: [log('d-kai', 90, 2)] });
  add({ projectId: 'interim', team: 'Audio', title: 'Moth wing flutter sounds', status: 'todo', priority: 'low', startDate: d(3), dueDate: d(13), assigneeIds: ['d-theo'], requiresFile: false });
  add({ projectId: 'interim', team: 'Audio', title: 'Mix pass on the attic scene', status: 'todo', priority: 'normal', startDate: d(8), dueDate: d(20), assigneeIds: [] });
  add({ projectId: 'interim', team: 'Musician', title: 'Extended loop for the menu theme', status: 'todo', priority: 'normal', startDate: d(1), dueDate: d(14), assigneeIds: ['d-lena'] });
  add({ projectId: 'interim', team: 'Musician', title: 'Confirm licensing notes for featured songs', status: 'done', priority: 'high', startDate: d(-15), dueDate: d(-8), assigneeIds: ['d-lena'], completedAt: ago(9), completedBy: 'd-lena', timeLogs: [log('d-lena', 45, 9)] });
  add({ projectId: 'interim', team: 'Voice Actor', title: 'Pickup lines for Emily (scene 4)', status: 'todo', priority: 'high', startDate: d(0), dueDate: d(6), assigneeIds: ['d-sam'], subtasks: [sub('Read through the new script', 'd-sam'), sub('Record takes', 'd-sam'), sub('Upload WAVs', 'd-sam')] });
  // Interim: code
  add({ projectId: 'interim', team: 'Programmer', title: 'Save system for the downloadable build', status: 'doing', priority: 'urgent', startDate: d(-8), dueDate: d(2), assigneeIds: ['d-dev'], subtasks: [sub('Serialize puzzle state', 'd-dev', true), sub('Autosave on room change', 'd-dev'), sub('Settings persistence', 'd-dev')], timeLogs: [log('d-dev', 380, 4), log('d-dev', 220, 1)], requiresFile: false });
  add({ projectId: 'interim', team: 'Programmer', title: 'Fix moth collision when shifting dimensions', status: 'review', priority: 'high', startDate: d(-5), dueDate: d(0), assigneeIds: ['d-dev'], timeLogs: [log('d-dev', 120, 2)], requiresFile: false });
  add({ projectId: 'interim', team: 'Programmer', title: 'Lower browser build texture memory', status: 'todo', priority: 'normal', startDate: d(5), dueDate: d(15), assigneeIds: [], requiresFile: false });
  add({ projectId: 'interim', team: 'Programmer', title: 'Export Windows and Mac builds', status: 'todo', priority: 'normal', startDate: d(28), dueDate: d(34), assigneeIds: ['d-dev'], requiresFile: false });
  add({ projectId: 'interim', team: 'Business Administration', title: 'Devlog post for the post-jam update', status: 'todo', priority: 'normal', startDate: d(25), dueDate: d(35), assigneeIds: ['d-morgan'], requiresFile: false });
  // APX Starter Set
  add({ projectId: 'apx', team: 'Writer', title: 'Starter adventure: first draft', status: 'doing', priority: 'high', startDate: d(-10), dueDate: d(9), assigneeIds: ['d-jules'], subtasks: [sub('Outline', 'd-jules', true), sub('Act 1', 'd-jules', true), sub('Act 2', 'd-jules'), sub('Act 3', 'd-jules')], timeLogs: [log('d-jules', 180, 8), log('d-jules', 240, 3)], requiresFile: false });
  add({ projectId: 'apx', team: 'Writer', title: 'Pre-generated character backstories', status: 'todo', priority: 'normal', startDate: d(6), dueDate: d(22), assigneeIds: [], requiresFile: false });
  add({ projectId: 'apx', team: 'Writer', title: 'Flavor text for the pre-gen character cards', status: 'todo', priority: 'normal', startDate: d(8), dueDate: d(24), assigneeIds: ['d-ivy'], requiresFile: false });
  add({ projectId: 'apx', team: 'Writer', title: 'Quick-start rules booklet copy edit', status: 'todo', priority: 'low', startDate: d(30), dueDate: d(45), assigneeIds: [], requiresFile: false });
  add({ projectId: 'apx', team: 'Artist', title: 'Character portraits (4 pre-gens)', status: 'todo', priority: 'normal', startDate: d(10), dueDate: d(30), assigneeIds: ['d-ivy'], subtasks: [sub('Navigator', 'd-ivy'), sub('Engineer', 'd-ivy'), sub('Medic', 'd-rosa'), sub('Scout', 'd-rosa')] });
  add({ projectId: 'apx', team: 'Artist', title: 'Battle map: derelict station', status: 'todo', priority: 'normal', startDate: d(15), dueDate: d(40), assigneeIds: [] });
  add({ projectId: 'apx', team: 'Programmer', title: 'Import pre-gens into playapx.com', status: 'todo', priority: 'normal', startDate: d(40), dueDate: d(55), assigneeIds: ['d-dev'], requiresFile: false });
  add({ projectId: 'apx', team: 'Business Administration', title: 'Get print quotes for the starter box', status: 'review', priority: 'normal', startDate: d(-6), dueDate: d(3), assigneeIds: ['d-jules'], requiresFile: false, timeLogs: [log('d-jules', 60, 2)] });
  // Solais Director's Cut (planning)
  add({ projectId: 'solaisdc', team: 'Audio', title: 'Remaster ambience beds', status: 'todo', priority: 'normal', startDate: d(25), dueDate: d(60), assigneeIds: ['d-kai'], requiresFile: false });
  add({ projectId: 'solaisdc', team: 'Musician', title: 'Theme for the new chapter', status: 'todo', priority: 'normal', startDate: d(30), dueDate: d(80), assigneeIds: [], requiresFile: false });
  // Some history so analytics have something to show.
  const histTeams = ['Artist', 'Programmer', 'Audio', 'Writer', 'Musician', 'Voice Actor'];
  const histPeople = { Artist: ['d-ivy', 'd-theo', 'd-rosa'], Programmer: ['d-dev'], Audio: ['d-kai'], Writer: ['d-jules'], Musician: ['d-lena'], 'Voice Actor': ['d-sam'] };
  for (let i = 0; i < 34; i++) {
    const team = histTeams[i % histTeams.length];
    const who = histPeople[team][i % histPeople[team].length];
    const daysAgo = 3 + Math.floor((i * 37) % 80);
    add({
      projectId: daysAgo > 45 ? 'solais' : 'interim', team, title: `${team} task ${i + 1} (done)`, status: 'done',
      startDate: d(-daysAgo - 6), dueDate: d(-daysAgo), assigneeIds: [who], completedAt: ago(daysAgo), completedBy: who,
      attachments: team === 'Artist' ? [file(`asset_${i + 1}.png`, who)] : [], timeLogs: [log(who, 60 + ((i * 53) % 300), daysAgo)],
      createdAt: ago(daysAgo + 8),
    });
  }
  // Design documents: Interim's is well underway; APX and the Director's Cut don't have one yet.
  const gddTask = (pid, team, o) => {
    const id = `gdd-${pid}`;
    add({ ...gddTaskData({ projectId: pid, team, lead: projects[pid].lead, startDate: d(-3) }), id, createdAt: ago(3), ...o });
    projects[pid].gddTaskId = id;
    return tasks[id];
  };
  const it = gddTask('interim', 'Artist', { status: 'doing', startDate: d(-20), createdAt: ago(20) });
  it.subtasks.forEach((s, i) => { if (i < 4) Object.assign(s, { done: true, doneAt: ago(12 - i), doneBy: 'd-ivy' }); });
  gddTask('apx', 'Writer');
  gddTask('solaisdc', 'Musician');
  projects.interim.hasGdd = true;
  const docs = seedGdds({ projects, ago });

  for (const u of Object.values(users)) u.projectIds = Object.values(projects).filter((p) => p.members.includes(u.uid)).map((p) => p.id);
  return { users, projects, tasks, config: { ...DEFAULT_CONFIG }, ...docs };
}

export function createDemoBackend(store) {
  const { setState, getState } = store;
  let db = storageGet(KEY, null) ?? seed();
  let who = storageGet(SESSION, null);

  const save = () => storageSet(KEY, db);
  function publish() {
    const me = who ? db.users[who] : null;
    if (!me) { setState({ auth: 'signedOut', me: null, users: {}, projects: {}, tasks: {}, ready: false }); return; }
    setState({
      auth: me.status === 'active' ? 'active' : me.status === 'disabled' ? 'disabled' : 'pending',
      me: { ...me }, users: { ...db.users }, projects: { ...db.projects }, tasks: { ...db.tasks }, config: { ...db.config }, ready: true, allPeople: !!me.isAdmin,
    });
  }
  const commit = () => { save(); publish(); };
  const delay = () => new Promise((r) => setTimeout(r, 60));
  const stamp = () => ({ updatedAt: Date.now(), updatedBy: who });

  const gdd = demoGddApi({ db: () => db, who: () => who, commit });

  return {
    kind: 'demo',
    ...gdd,
    people: () => DEMO_PEOPLE.concat([{ uid: 'd-nora', name: 'Nora Quinn', teams: [], blurb: 'New sign-in waiting for approval' }]),
    start() { setTimeout(publish, 0); },
    async signIn(uid) { who = uid; storageSet(SESSION, uid); setState({ viewAs: null }); publish(); },
    async signOut() { who = null; storageSet(SESSION, null); setState({ viewAs: null }); publish(); },
    reset() { db = seed(); commit(); gdd.notifyGdd(); },

    async createTask(data) { await delay(); const id = rid(12); db.tasks[id] = { ...data, id, createdBy: who, createdAt: Date.now(), ...stamp() }; commit(); return id; },
    async updateTask(id, patch) { db.tasks[id] = { ...db.tasks[id], ...patch, ...stamp() }; commit(); },
    async deleteTask(id) { delete db.tasks[id]; commit(); },

    async createProject(data) { await delay(); const id = rid(12); db.projects[id] = { members: [], ...data, id, createdBy: who, createdAt: Date.now(), ...stamp() }; commit(); return id; },
    async updateProject(id, patch) { db.projects[id] = { ...db.projects[id], ...patch, ...stamp() }; commit(); },
    async deleteProject(id) {
      await gdd.deleteGddIfAny(id);
      for (const t of Object.values(db.tasks)) if (t.projectId === id) delete db.tasks[t.id];
      delete db.projects[id]; commit();
    },
    async joinProject(id, roles) {
      const p = db.projects[id];
      const usual = db.users[who].teams ?? [];
      const rest = { ...(p.roles ?? {}) };
      delete rest[who];
      const same = roles.length === usual.length && roles.every((r) => usual.includes(r));
      db.projects[id] = { ...p, members: p.members.includes(who) ? p.members : [...p.members, who], roles: same ? rest : { ...rest, [who]: roles } };
      commit();
    },
    async leaveProject(id) {
      const p = db.projects[id];
      const roles = { ...(p.roles ?? {}) };
      delete roles[who];
      db.projects[id] = { ...p, members: p.members.filter((u) => u !== who), roles, lead: p.lead === who ? null : p.lead };
      commit();
    },
    async reorderProjects(ids) { ids.forEach((id, i) => { if (db.projects[id]) db.projects[id] = { ...db.projects[id], order: i }; }); commit(); },
    async syncProjectIds(changes) { for (const c of changes) if (db.users[c.uid]) db.users[c.uid] = { ...db.users[c.uid], projectIds: c.projectIds }; commit(); },
    async useGooglePhoto() { db.users[who] = { ...db.users[who], photoURL: null, photoCustom: false }; commit(); },

    async updateMe(patch) { db.users[who] = { ...db.users[who], ...patch }; commit(); },
    async adminUpdateUser(id, patch) { db.users[id] = { ...db.users[id], ...patch }; commit(); },
    async adminRemoveUser(id) {
      for (const p of Object.values(db.projects)) p.members = (p.members ?? []).filter((u) => u !== id);
      delete db.users[id]; commit();
    },
    async updateConfig(patch) { db.config = { ...db.config, ...patch }; commit(); },
  };
}
