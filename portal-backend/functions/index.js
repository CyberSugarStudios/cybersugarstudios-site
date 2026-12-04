// Email notifications for the team portal.
//
// - notifyNewAssignments: emails people when they're added to a task or given a subtask.
// - weeklyReminders: every Monday morning (Pacific), emails each person their open assigned work
//   and the unassigned tasks on their teams.
// Both honor each person's settings in the portal (Settings → Notifications).
//
// Mail goes out over SMTP. Set the MAIL_USER and MAIL_PASS secrets (see ../SETUP.md).
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString, defineInt } from 'firebase-functions/params';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import nodemailer from 'nodemailer';
import { newAssignments, notifyPrefs, buildAssignmentEmail, buildWeeklyDigest, todayIn } from './lib.js';

initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 5 });

const TIME_ZONE = 'America/Los_Angeles';
const MAIL_USER = defineSecret('MAIL_USER');
const MAIL_PASS = defineSecret('MAIL_PASS');
const MAIL_FROM = defineString('MAIL_FROM', { default: 'CyberSugar Studios <info@cybersugarstudios.com>' });
const SMTP_HOST = defineString('SMTP_HOST', { default: 'smtp.gmail.com' });
const SMTP_PORT = defineInt('SMTP_PORT', { default: 465 });
const PORTAL_URL = defineString('PORTAL_URL', { default: 'https://cybersugarstudios.com/portal/' });

let transport;
function mailer() {
  transport ??= nodemailer.createTransport({
    host: SMTP_HOST.value(),
    port: SMTP_PORT.value(),
    secure: SMTP_PORT.value() === 465,
    auth: { user: MAIL_USER.value(), pass: MAIL_PASS.value() },
  });
  return transport;
}

async function send(msg) {
  await mailer().sendMail({ from: MAIL_FROM.value(), ...msg });
  logger.info('Sent email', { to: msg.to, subject: msg.subject });
}

export const notifyNewAssignments = onDocumentWrittenWithAuthContext(
  { document: 'tasks/{taskId}', secrets: [MAIL_USER, MAIL_PASS] },
  async (event) => {
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    const actorId = event.authType === 'app_user' ? event.authId : null;
    const changes = newAssignments(before, after, actorId);
    if (!changes.length) return;

    const db = getFirestore();
    const [projectSnap, actorSnap, ...userSnaps] = await Promise.all([
      db.doc(`projects/${after.projectId}`).get(),
      actorId ? db.doc(`users/${actorId}`).get() : Promise.resolve(null),
      ...changes.map((c) => db.doc(`users/${c.uid}`).get()),
    ]);
    const today = todayIn(TIME_ZONE);
    await Promise.all(changes.map(async (change, i) => {
      const user = userSnaps[i].exists ? { uid: change.uid, ...userSnaps[i].data() } : null;
      if (!user || user.status !== 'active' || !user.email || !notifyPrefs(user).assigned) return;
      const msg = buildAssignmentEmail({
        user, task: after, taskId: event.params.taskId, change, project: projectSnap.data(),
        actorName: actorSnap?.exists ? actorSnap.data().name : null, today, portalUrl: PORTAL_URL.value(),
      });
      try { await send(msg); } catch (err) { logger.error('Assignment email failed', { uid: user.uid, err: String(err) }); }
    }));
  },
);

export const weeklyReminders = onSchedule(
  { schedule: 'every monday 08:00', timeZone: TIME_ZONE, secrets: [MAIL_USER, MAIL_PASS], timeoutSeconds: 300 },
  async () => {
    const db = getFirestore();
    const [usersSnap, projectsSnap, tasksSnap] = await Promise.all([
      db.collection('users').where('status', '==', 'active').get(),
      db.collection('projects').get(),
      db.collection('tasks').where('status', 'in', ['todo', 'doing', 'review']).get(),
    ]);
    const projectsById = new Map(projectsSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
    const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const today = todayIn(TIME_ZONE);
    let sent = 0;
    for (const d of usersSnap.docs) {
      const msg = buildWeeklyDigest({ user: { uid: d.id, ...d.data() }, tasks, projectsById, today, portalUrl: PORTAL_URL.value() });
      if (!msg) continue;
      try { await send(msg); sent++; } catch (err) { logger.error('Weekly email failed', { uid: d.id, err: String(err) }); }
    }
    logger.info(`Weekly reminders sent: ${sent}`);
  },
);
