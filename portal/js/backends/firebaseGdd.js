// Design documents in Firestore. gdds/{id} is a project's design document (same id as the project) or a
// pitch (no project). Under it: modules (each with numbered revisions), comments, images (a stored preview
// of each picture), and snapshots (named copies of the whole document). These are loaded only while
// someone has a design document open, not with the rest of the portal; images load as they're shown.
import * as fb from '../../vendor/firebase.js';

export function gddApi({ db, uid }) {
  const gRef = (gid) => fb.doc(db, 'gdds', gid);
  const mCol = (gid) => fb.collection(db, 'gdds', gid, 'modules');
  const mRef = (gid, mid) => fb.doc(db, 'gdds', gid, 'modules', mid);
  const rCol = (gid, mid) => fb.collection(db, 'gdds', gid, 'modules', mid, 'revisions');
  const rRef = (gid, mid, v) => fb.doc(db, 'gdds', gid, 'modules', mid, 'revisions', String(v));
  const cCol = (gid) => fb.collection(db, 'gdds', gid, 'comments');
  const iCol = (gid) => fb.collection(db, 'gdds', gid, 'images');
  const sCol = (gid) => fb.collection(db, 'gdds', gid, 'snapshots');
  const smCol = (gid, sid) => fb.collection(db, 'gdds', gid, 'snapshots', sid, 'modules');
  const docs = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const now = () => Date.now();
  // One read of a query, straight from the server (a listener that stops after its first server answer).
  const once = (q) => new Promise((resolve, reject) => {
    const stop = fb.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) return;
      stop();
      resolve(snap);
    }, reject);
  });

  // Many writes, in batches. Firestore takes up to 500 writes at a time.
  async function commitAll(ops) {
    for (let i = 0; i < ops.length; i += 450) {
      const b = fb.writeBatch(db);
      ops.slice(i, i + 450).forEach((op) => op(b));
      await b.commit();
    }
  }

  // Deleting modules also deletes their versions, comments, and images. The modules go in the first batch.
  async function moduleDeletes(gid, mids) {
    const ops = mids.map((mid) => (b) => b.delete(mRef(gid, mid)));
    for (const mid of mids) {
      const byModule = (col) => once(fb.query(col, fb.where('moduleId', '==', mid)));
      const [revs, comments, images] = await Promise.all([once(rCol(gid, mid)), byModule(cCol(gid)), byModule(iCol(gid))]);
      for (const snap of [revs, comments, images]) snap.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
    }
    return ops;
  }

  const api = {
    /** Live design document: calls back with { gdd, modules, comments }, or gdd null if there's none yet. */
    watchGdd(gid, onData, onError) {
      let gdd;
      let modules = null;
      let comments = null;
      let inner = [];
      let tries = 0;
      let timer = null;
      const emit = () => {
        if (gdd === null) onData({ gdd: null, modules: {}, comments: {} });
        else if (gdd && modules && comments) onData({ gdd, modules, comments });
      };
      const stopInner = () => { inner.forEach((u) => u()); inner = []; modules = null; comments = null; };
      // Access can arrive a moment after the document does (just started, or just joined): try again a few times.
      const innerFailed = (err) => {
        stopInner();
        if (err?.code === 'permission-denied' && tries < 4) { tries++; clearTimeout(timer); timer = setTimeout(startInner, 400 * tries); return; }
        onError?.(err);
      };
      function startInner() {
        if (!gdd || inner.length) return;
        inner = [
          fb.onSnapshot(mCol(gid), (s) => { tries = 0; modules = docs(s); emit(); }, innerFailed),
          fb.onSnapshot(cCol(gid), (s) => { comments = docs(s); emit(); }, innerFailed),
        ];
      }
      const outer = fb.onSnapshot(gRef(gid), { includeMetadataChanges: true }, (snap) => {
        gdd = snap.exists() ? { id: snap.id, ...snap.data() } : null;
        if (!gdd) stopInner();
        // Modules are read only once the server has the document, since the rules check who it belongs to.
        else if (!snap.metadata.hasPendingWrites) startInner();
        emit();
      }, onError);
      return () => { outer(); stopInner(); clearTimeout(timer); };
    },

    /** Live list of pitches: design documents that aren't a project yet. */
    watchPitches(onData, onError) {
      return fb.onSnapshot(fb.query(fb.collection(db, 'gdds'), fb.where('projectId', '==', null)), (snap) => onData(docs(snap)), onError);
    },

    /** Starts a design document with its first modules. For a project, `id` is the project's id. */
    async createGdd({ id, data, modules, projectPatch }) {
      const ref = id ? gRef(id) : fb.doc(fb.collection(db, 'gdds'));
      const t = now();
      const b = fb.writeBatch(db);
      b.set(ref, { tagline: '', ...data, editors: [], author: uid(), createdBy: uid(), createdAt: t, updatedAt: t, updatedBy: uid() });
      for (const m of modules) b.set(fb.doc(mCol(ref.id)), { ...m, createdBy: uid(), createdAt: t, updatedAt: t, updatedBy: uid() });
      if (projectPatch && data.projectId) b.update(fb.doc(db, 'projects', data.projectId), { ...projectPatch, updatedAt: t, updatedBy: uid() });
      await b.commit();
      return ref.id;
    },
    updateGdd: (gid, patch) => fb.updateDoc(gRef(gid), { ...patch, updatedAt: now(), updatedBy: uid() }),

    /**
     * Saves what a module says as its next version. `base` is the version the edit started from; if
     * someone else saved in between, Firestore refuses it. Charter and milestone changes for a project
     * go to the project too (`projectPatch`).
     */
    async saveModule(gid, mid, content, { base, note = '', projectId = null, projectPatch = null }) {
      const version = base + 1;
      const t = now();
      const b = fb.writeBatch(db);
      b.update(mRef(gid, mid), { ...content, version, updatedAt: t, updatedBy: uid() });
      b.set(rRef(gid, mid, version), {
        version, title: content.title, summary: content.summary, blocks: content.blocks, status: content.status ?? 'draft',
        note: note.trim(), by: uid(), at: t,
      });
      b.update(gRef(gid), { updatedAt: t, updatedBy: uid() });
      if (projectId && projectPatch) b.update(fb.doc(db, 'projects', projectId), { ...projectPatch, updatedAt: t, updatedBy: uid() });
      try {
        await b.commit();
      } catch (err) {
        // The usual reason a save is refused: someone else saved this module first.
        const now = await fb.getDoc(mRef(gid, mid)).catch(() => null);
        if (now?.exists() && now.data().version !== base) throw Object.assign(new Error('stale'), { code: 'stale' });
        throw err;
      }
    },

    async addModules(gid, modules) {
      const t = now();
      const b = fb.writeBatch(db);
      const ids = modules.map((m) => {
        const ref = fb.doc(mCol(gid));
        b.set(ref, { ...m, createdBy: uid(), createdAt: t, updatedAt: t, updatedBy: uid() });
        return ref.id;
      });
      await b.commit();
      return ids;
    },
    /** Settings that aren't what a module says: editors, frozen, order, and category. */
    async updateModules(gid, changes) {
      await commitAll(changes.map(({ id, patch }) => (b) => b.update(mRef(gid, id), patch)));
    },
    async deleteModules(gid, mids) { await commitAll(await moduleDeletes(gid, mids)); },

    async listRevisions(gid, mid) {
      const snap = await once(rCol(gid, mid));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.version - a.version);
    },

    async addComment(gid, { moduleId, threadId = null, text }) {
      const ref = fb.doc(cCol(gid));
      await fb.setDoc(ref, { moduleId, threadId, text, by: uid(), at: now(), resolved: false });
      return { id: ref.id };
    },
    resolveComment: (gid, cid, resolved) =>
      fb.updateDoc(fb.doc(cCol(gid), cid), resolved ? { resolved: true, resolvedBy: uid(), resolvedAt: now() } : { resolved: false, resolvedBy: null, resolvedAt: null }),
    deleteComment: (gid, cid) => fb.deleteDoc(fb.doc(cCol(gid), cid)),

    /** Deletes a design document with everything in it. The document itself goes last. */
    async deleteGdd(gid) {
      const mods = await once(mCol(gid));
      const ops = await moduleDeletes(gid, mods.docs.map((d) => d.id));
      // Comments and images left from modules that no longer exist, the cover, and every snapshot.
      const [comments, images, snaps] = await Promise.all([once(cCol(gid)), once(iCol(gid)), once(sCol(gid))]);
      for (const snap of [comments, images]) snap.docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
      for (const sd of snaps.docs) {
        (await once(smCol(gid, sd.id))).docs.forEach((d) => ops.push((b) => b.delete(d.ref)));
        ops.push((b) => b.delete(sd.ref));
      }
      await commitAll(ops);
      await fb.deleteDoc(gRef(gid));
    },

    /** Deletes a project's design document, if it has one (when the project is deleted). */
    async deleteGddIfAny(gid) {
      const snap = await fb.getDoc(gRef(gid)).catch(() => null);
      if (snap?.exists()) await api.deleteGdd(gid);
    },

    // ---- Images ----
    /** Stores an image's preview. `data` is { moduleId (null for the cover), name, preview, w, h, driveId, url }. */
    async addImage(gid, data) {
      const ref = fb.doc(iCol(gid));
      await fb.setDoc(ref, { driveId: '', url: '', ...data, by: uid(), at: now() });
      return ref.id;
    },
    /** One image (null if it's gone). Images never change, so callers can keep them. */
    async getImage(gid, iid) {
      const snap = await fb.getDoc(fb.doc(iCol(gid), iid));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    async listImages(gid) {
      const snap = await once(iCol(gid));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    },
    deleteImage: (gid, iid) => fb.deleteDoc(fb.doc(iCol(gid), iid)),

    // ---- Snapshots ----
    /** Saves a named copy of the whole document. `modules` is { id: module }. */
    async takeSnapshot(gid, { name, note = '', title = '', tagline = '', modules }) {
      const ref = fb.doc(sCol(gid));
      const list = Object.entries(modules);
      const keep = ['type', 'title', 'category', 'parentId', 'order', 'summary', 'blocks', 'status', 'frozen', 'version'];
      await commitAll([
        (b) => b.set(ref, { name, note, title, tagline, count: list.length, by: uid(), at: now() }),
        ...list.map(([mid, m]) => (b) => b.set(fb.doc(smCol(gid, ref.id), mid), Object.fromEntries(keep.map((k) => [k, m[k] ?? null])))),
      ]);
      return ref.id;
    },
    async listSnapshots(gid) {
      const snap = await once(sCol(gid));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    },
    /** A snapshot with its modules: { snap, modules }, or null if it's gone. */
    async getSnapshot(gid, sid) {
      const s1 = await fb.getDoc(fb.doc(sCol(gid), sid));
      if (!s1.exists()) return null;
      return { snap: { id: s1.id, ...s1.data() }, modules: docs(await once(smCol(gid, sid))) };
    },
    async deleteSnapshot(gid, sid) {
      const mods = await once(smCol(gid, sid));
      await commitAll([...mods.docs.map((d) => (b) => b.delete(d.ref)), (b) => b.delete(fb.doc(sCol(gid), sid))]);
    },

    /** Admins: turns a pitch into a new project that uses it as its design document. */
    async pitchToProject(gid, project) {
      const t = now();
      const b = fb.writeBatch(db);
      b.set(fb.doc(db, 'projects', gid), { ...project, hasGdd: true, createdBy: uid(), createdAt: t, updatedAt: t, updatedBy: uid() });
      b.update(gRef(gid), { projectId: gid, updatedAt: t, updatedBy: uid() });
      await b.commit();
      return gid;
    },

    /** Admins: the "Write the design document" task for a project's lead. */
    async createGddTask(projectId, task) {
      const ref = fb.doc(fb.collection(db, 'tasks'));
      const t = now();
      const b = fb.writeBatch(db);
      b.set(ref, { ...task, createdBy: uid(), createdAt: t, updatedAt: t, updatedBy: uid() });
      b.update(fb.doc(db, 'projects', projectId), { gddTaskId: ref.id });
      await b.commit();
      return ref.id;
    },
  };
  return api;
}
