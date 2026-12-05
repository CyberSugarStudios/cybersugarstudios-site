// Firebase backend: Google sign-in, plus live Firestore subscriptions limited to what the security
// rules let this person read (their teams' tasks on projects they've joined; admins get everything).
import * as fb from '../../vendor/firebase.js';
import { DEFAULT_CONFIG, DEFAULT_SETTINGS } from '../lib/constants.js';
import { gddApi } from './firebaseGdd.js';

export function createFirebaseBackend({ config, emulator = false }, store) {
  const app = fb.initializeApp(config);
  const auth = fb.getAuth(app);
  const db = fb.initializeFirestore(app, { ignoreUndefinedProperties: true });
  if (emulator) {
    fb.connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
    fb.connectFirestoreEmulator(db, location.hostname, 8080);
    // Lets automated tests sign in without Google's popup. Only exists against the local emulator.
    window.__portalTestSignIn = (email, name) => fb.signInWithCredential(auth,
      fb.GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name })));
  }

  const { setState, getState } = store;
  const subs = new Map();          // name → unsubscribe
  let projectTasks = {};           // projectId → { taskId → task }
  let keys = { users: null, tasks: null };
  // Project membership and roles as the server has confirmed them. Joining a project shows up locally
  // before the server commits it, and a task query opened in that gap would be refused.
  let serverProjects = {};         // projectId → { members, roles }
  let userParts = {};              // query name → { uid → user }, merged into one list of people
  let retries = 0;
  let retryTimer = null;

  const stop = (name) => { subs.get(name)?.(); subs.delete(name); };
  const stopWhere = (pred) => { for (const k of [...subs.keys()]) if (pred(k)) stop(k); };
  const docs = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const fail = (what) => (err) => {
    console.error(what, err);
    setState({ auth: 'error', authError: `Couldn't load ${what}: ${err.message}` });
  };
  // Access can change mid-flight (an admin edits your teams, a project is deleted). Firestore can refuse a
  // query until the change reaches this browser, so try again a few times before showing an error.
  const softFail = (what, reset) => (err) => {
    if (err?.code !== 'permission-denied' || retries >= 5) return fail(what)(err);
    retries++;
    reset();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(syncData, 300 * retries);
  };
  const healthy = () => { retries = 0; };

  function stopData() {
    stopWhere((k) => k !== 'me');
    clearTimeout(retryTimer);
    projectTasks = {};
    serverProjects = {};
    userParts = {};
    keys = { users: null, tasks: null };
    if (getState().allPeople) setState({ allPeople: false });
  }

  function syncData() {
    const s = getState();
    const me = s.me;
    if (!me || me.status !== 'active') return stopData();

    if (!subs.has('config')) {
      subs.set('config', fb.onSnapshot(fb.doc(db, 'config', 'org'),
        (snap) => setState({ config: { ...DEFAULT_CONFIG, ...(snap.exists() ? snap.data() : {}) } }), fail('settings')));
    }
    if (!subs.has('projects')) {
      subs.set('projects', fb.onSnapshot(fb.collection(db, 'projects'), { includeMetadataChanges: true }, (snap) => {
        const next = {};
        for (const d of snap.docs) {
          const x = d.data();
          next[d.id] = d.metadata.hasPendingWrites ? serverProjects[d.id] ?? { members: [], roles: {} } : { members: x.members ?? [], roles: x.roles ?? {} };
        }
        serverProjects = next;
        setState({ projects: docs(snap) });
        syncTasks();
      }, fail('projects')));
    }

    // People: admins see everyone. Members see every active person, plus anyone on the projects they're on
    // even if that person's access is off, so their name still shows on past work (two queries, merged).
    const mine = [...new Set(me.projectIds ?? [])].sort().slice(0, 30);
    const usersKey = me.isAdmin ? 'all' : `active::${mine.join('|')}`;
    if (usersKey !== keys.users) {
      keys.users = usersKey;
      stopWhere((k) => k.startsWith('users'));
      userParts = {};
      const publishUsers = () => setState({ users: { ...Object.assign({}, ...Object.values(userParts)), [me.uid]: getState().me } });
      const part = (name, q) => subs.set(name, fb.onSnapshot(q, (snap) => {
        healthy(); userParts[name] = withUid(docs(snap)); publishUsers();
      }, softFail('people', resetUsers)));
      if (me.isAdmin) {
        subs.set('users', fb.onSnapshot(fb.collection(db, 'users'), (snap) => { healthy(); setState({ users: withUid(docs(snap)), allPeople: true }); }, softFail('people', resetUsers)));
      } else {
        part('users:active', fb.query(fb.collection(db, 'users'), fb.where('status', '==', 'active')));
        if (mine.length) part('users:projects', fb.query(fb.collection(db, 'users'), fb.where('projectIds', 'array-contains-any', mine)));
        publishUsers();
      }
    }
    syncTasks();
  }

  function syncTasks() {
    const s = getState();
    const me = s.me;
    if (!me || me.status !== 'active') return;
    // Each project's tasks for this person's roles on it (set by an admin, or else their usual roles).
    const rolesHere = (pid) => [...(serverProjects[pid].roles?.[me.uid] ?? me.teams ?? [])].sort().slice(0, 30);
    const joined = Object.keys(serverProjects).filter((pid) => serverProjects[pid].members.includes(me.uid) && rolesHere(pid).length).sort();
    const key = me.isAdmin ? 'all' : joined.map((pid) => `${pid}:${rolesHere(pid).join(',')}`).join('|');
    if (key === keys.tasks) return;
    keys.tasks = key;
    stopWhere((k) => k.startsWith('tasks:'));
    projectTasks = {};

    const publish = () => setState({ tasks: Object.assign({}, ...Object.values(projectTasks)), ready: true });
    if (me.isAdmin) {
      subs.set('tasks:all', fb.onSnapshot(fb.collection(db, 'tasks'), (snap) => { healthy(); projectTasks = { all: docs(snap) }; publish(); }, softFail('tasks', resetTasks)));
      return;
    }
    if (!joined.length) { publish(); return; }
    let pending = new Set(joined);
    for (const pid of joined) {
      const q = fb.query(fb.collection(db, 'tasks'), fb.where('projectId', '==', pid), fb.where('team', 'in', rolesHere(pid)));
      subs.set(`tasks:${pid}`, fb.onSnapshot(q, (snap) => {
        healthy();
        projectTasks[pid] = docs(snap);
        pending.delete(pid);
        if (!pending.size) publish();
      }, softFail('tasks', resetTasks)));
    }
  }

  function resetUsers() { keys.users = null; stopWhere((k) => k.startsWith('users')); userParts = {}; setState({ allPeople: false }); }
  function resetTasks() { keys.tasks = null; stopWhere((k) => k.startsWith('tasks:')); projectTasks = {}; }

  // Google hands Firebase the current profile photo each time someone signs in with Google.
  const googlePhoto = (user) => user?.providerData?.find((x) => x.providerId === 'google.com')?.photoURL || user?.photoURL || null;

  const withUid = (users) => Object.fromEntries(Object.entries(users).map(([id, u]) => [id, { ...u, uid: id }]));

  function start() {
    fb.onAuthStateChanged(auth, (user) => {
      stopData();
      stop('me');
      if (!user) {
        setState({ auth: 'signedOut', me: null, users: {}, projects: {}, tasks: {}, viewAs: null, ready: false, allPeople: false });
        return;
      }
      setState({ auth: 'loading' });
      const ref = fb.doc(db, 'users', user.uid);
      subs.set('me', fb.onSnapshot(ref, async (snap) => {
        if (!snap.exists()) {
          try {
            await fb.setDoc(ref, {
              uid: user.uid, name: user.displayName || user.email, email: user.email, photoURL: user.photoURL || null,
              status: 'pending', teams: [], isAdmin: false, settings: { ...structuredClone(DEFAULT_SETTINGS), themeAsked: false }, plan: {},
              projectIds: [],
              createdAt: Date.now(),
            });
          } catch (err) { fail('your account')(err); }
          return;
        }
        const me = { ...snap.data(), uid: user.uid };
        const auth = me.status === 'active' ? 'active' : me.status === 'disabled' ? 'disabled' : 'pending';
        setState((s) => ({ me, auth, users: { ...s.users, [me.uid]: me } }));
        syncData();
        // Keep the Google photo current, unless they picked their own picture in Settings.
        const google = googlePhoto(user);
        if (!me.photoCustom && google && google !== me.photoURL) fb.updateDoc(ref, { photoURL: google }).catch(() => {});
      }, fail('your account')));
    });
  }

  const uid = () => auth.currentUser?.uid;
  const stamp = () => ({ updatedAt: Date.now(), updatedBy: uid() });
  const gdd = gddApi({ db, uid });

  return {
    kind: emulator ? 'emulator' : 'firebase',
    ...gdd,
    start,
    async signIn() {
      const provider = new fb.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await fb.signInWithPopup(auth, provider);
    },
    signOut: () => fb.signOut(auth),

    async createTask(data) {
      const ref = fb.doc(fb.collection(db, 'tasks'));
      await fb.setDoc(ref, { ...data, createdBy: uid(), createdAt: Date.now(), ...stamp() });
      return ref.id;
    },
    updateTask: (id, patch) => fb.updateDoc(fb.doc(db, 'tasks', id), { ...patch, ...stamp() }),
    deleteTask: (id) => fb.deleteDoc(fb.doc(db, 'tasks', id)),

    async createProject(data) {
      const ref = fb.doc(fb.collection(db, 'projects'));
      await fb.setDoc(ref, { members: [], ...data, createdBy: uid(), createdAt: Date.now(), ...stamp() });
      return ref.id;
    },
    updateProject: (id, patch) => fb.updateDoc(fb.doc(db, 'projects', id), { ...patch, ...stamp() }),
    async deleteProject(id) {
      // Remove the project's design document and tasks too (admins have them all loaded).
      await gdd.deleteGddIfAny(id);
      const ids = Object.values(getState().tasks).filter((t) => t.projectId === id).map((t) => t.id);
      for (let i = 0; i < ids.length; i += 400) {
        const batch = fb.writeBatch(db);
        ids.slice(i, i + 400).forEach((tid) => batch.delete(fb.doc(db, 'tasks', tid)));
        await batch.commit();
      }
      await fb.deleteDoc(fb.doc(db, 'projects', id));
    },
    // Joining or leaving also updates the person's own list of projects, which decides who they can see.
    /** Joins a project with the roles picked for it (from the person's usual roles). */
    async joinProject(id, roles) {
      const me = getState().me;
      const usual = me?.teams ?? [];
      // Roles are stored only when they differ from the person's usual roles, like everywhere else.
      const same = roles.length === usual.length && roles.every((r) => usual.includes(r));
      const batch = fb.writeBatch(db);
      batch.update(fb.doc(db, 'projects', id), { members: fb.arrayUnion(uid()), [`roles.${uid()}`]: same ? fb.deleteField() : roles });
      batch.update(fb.doc(db, 'users', uid()), { projectIds: fb.arrayUnion(id) });
      await batch.commit();
    },
    async leaveProject(id) {
      // A lead who leaves gives up the lead spot too; an admin, or the next lead, picks someone else.
      const wasLead = getState().projects[id]?.lead === uid();
      const batch = fb.writeBatch(db);
      batch.update(fb.doc(db, 'projects', id), { members: fb.arrayRemove(uid()), [`roles.${uid()}`]: fb.deleteField(), ...(wasLead ? { lead: fb.deleteField() } : {}) });
      batch.update(fb.doc(db, 'users', uid()), { projectIds: fb.arrayRemove(id) });
      await batch.commit();
    },
    async reorderProjects(ids) {
      for (let i = 0; i < ids.length; i += 400) {
        const batch = fb.writeBatch(db);
        ids.slice(i, i + 400).forEach((pid, j) => batch.update(fb.doc(db, 'projects', pid), { order: i + j }));
        await batch.commit();
      }
    },
    /** Admins: bring each person's list of projects in line with the projects' members. */
    async syncProjectIds(changes) {
      for (let i = 0; i < changes.length; i += 400) {
        const batch = fb.writeBatch(db);
        changes.slice(i, i + 400).forEach(({ uid: id, projectIds }) => batch.update(fb.doc(db, 'users', id), { projectIds }));
        await batch.commit();
      }
    },
    /** Switches back to the Google profile photo, asking Google for the current one. */
    async useGooglePhoto() {
      const provider = new fb.GoogleAuthProvider();
      provider.setCustomParameters({ login_hint: auth.currentUser?.email ?? '' });
      let photo = googlePhoto(auth.currentUser);
      if (!emulator) {
        const r = await fb.reauthenticateWithPopup(auth.currentUser, provider);
        photo = googlePhoto(r.user) ?? photo;
      }
      await fb.updateDoc(fb.doc(db, 'users', uid()), { photoURL: photo, photoCustom: false });
    },

    updateMe: (patch) => fb.updateDoc(fb.doc(db, 'users', uid()), patch),
    adminUpdateUser: (id, patch) => fb.updateDoc(fb.doc(db, 'users', id), patch),
    async adminRemoveUser(id) {
      const batch = fb.writeBatch(db);
      for (const p of Object.values(getState().projects)) {
        if ((p.members ?? []).includes(id)) batch.update(fb.doc(db, 'projects', p.id), { members: fb.arrayRemove(id) });
      }
      batch.delete(fb.doc(db, 'users', id));
      await batch.commit();
    },
    updateConfig: (patch) => fb.setDoc(fb.doc(db, 'config', 'org'), patch, { merge: true }),
  };
}
