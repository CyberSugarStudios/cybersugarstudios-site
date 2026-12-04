// Teams (user roles). Each team gets its own dashboard; tasks belong to exactly one team.
export const TEAMS = [
  {
    id: 'Artist', icon: 'palette', plural: 'Artists', focus: 'Art, animation, and visual assets',
    deliverable: 'art files', widgets: ['files', 'folders', 'review'],
  },
  {
    id: 'Voice Actor', icon: 'mic', plural: 'Voice Actors', focus: 'Voice lines and character performances',
    deliverable: 'recordings', widgets: ['files', 'folders', 'milestones'],
  },
  {
    id: 'Musician', icon: 'music', plural: 'Musicians', focus: 'Music, score, and licensed tracks',
    deliverable: 'tracks', widgets: ['files', 'folders', 'milestones'],
  },
  {
    id: 'Audio', icon: 'wave', plural: 'Audio', focus: 'Sound design, foley, and mixing',
    deliverable: 'sound files', widgets: ['files', 'folders', 'review'],
  },
  {
    id: 'Writer', icon: 'pen', plural: 'Writers', focus: 'Story, dialogue, and copy',
    deliverable: 'scripts', widgets: ['review', 'folders', 'milestones'],
  },
  {
    id: 'Programmer', icon: 'code', plural: 'Programmers', focus: 'Code, systems, and builds',
    deliverable: 'builds', widgets: ['doing', 'review', 'milestones'],
  },
  {
    id: 'Business Administration', icon: 'briefcase', plural: 'Business Administration',
    focus: 'Production, marketing, and operations', deliverable: 'documents', widgets: ['timelines', 'milestones', 'review'],
  },
];
export const TEAM_IDS = TEAMS.map((t) => t.id);
export const teamInfo = (id) => TEAMS.find((t) => t.id === id) ?? { id, icon: 'users', plural: id, focus: '', deliverable: 'files', widgets: [] };

export const STATUSES = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'In progress' },
  { id: 'review', label: 'In review' },
  { id: 'done', label: 'Done' },
];
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label ?? id;
export const OPEN_STATUSES = ['todo', 'doing', 'review'];
export const isOpen = (t) => OPEN_STATUSES.includes(t.status);

export const PRIORITIES = [
  { id: 'urgent', label: 'Urgent', rank: 0 },
  { id: 'high', label: 'High', rank: 1 },
  { id: 'normal', label: 'Normal', rank: 2 },
  { id: 'low', label: 'Low', rank: 3 },
];
export const priorityLabel = (id) => PRIORITIES.find((p) => p.id === id)?.label ?? id;
export const priorityRank = (id) => PRIORITIES.find((p) => p.id === id)?.rank ?? 2;

export const PROJECT_STATUSES = [
  { id: 'planning', label: 'Planning' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'complete', label: 'Complete' },
  { id: 'archived', label: 'Archived' },
];
export const projectStatusLabel = (id) => PROJECT_STATUSES.find((s) => s.id === id)?.label ?? id;
export const LIVE_PROJECT = ['planning', 'active', 'paused'];

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'dark',
  notify: { assigned: true, weeklyAssigned: true, weeklyUnassigned: true },
  askTime: true,
});

export function settingsOf(user) {
  const s = user?.settings ?? {};
  return {
    theme: s.theme === 'light' ? 'light' : 'dark',
    notify: { ...DEFAULT_SETTINGS.notify, ...(s.notify ?? {}) },
    askTime: s.askTime !== false,
  };
}

export const DEFAULT_CONFIG = Object.freeze({ requiresFileTeams: ['Artist'], projectTags: ['Video game', 'Tabletop game'] });

/** Roles in the standard order, without repeats. */
export const inTeamOrder = (ids) => TEAM_IDS.filter((t) => ids.includes(t)).concat([...new Set(ids)].filter((t) => !TEAM_IDS.includes(t)));
