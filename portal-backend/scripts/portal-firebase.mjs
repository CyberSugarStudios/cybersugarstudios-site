#!/usr/bin/env node
// Runs a Firebase CLI command against the team portal's own Firebase project, and nothing else.
//
// The target is always the projectId in portal/js/config.js (the project the website uses), never
// the CLI's "current project" or a .firebaserc alias. Before anything runs, it looks the project up,
// shows its name, and asks you to type its ID. So a deploy can't land on another project you own,
// such as APX, by accident.
//
//   npm run deploy:rules              → firebase deploy --only firestore
//   npm run deploy:functions          → firebase deploy --only functions
//   npm run secret:set -- MAIL_USER   → firebase functions:secrets:set MAIL_USER
//
// PORTAL_CONFIG and PORTAL_FIREBASE_BIN override the config file and the CLI (used by the tests).
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.resolve(here, '..');
const configPath = process.env.PORTAL_CONFIG || path.resolve(backend, '../portal/js/config.js');
const cli = process.env.PORTAL_FIREBASE_BIN || path.join(backend, 'node_modules/firebase-tools/lib/bin/firebase.js');

const stop = (msg) => { console.error(`\n✖ ${msg}\n`); process.exit(1); };

/** The firebaseConfig.projectId value in portal/js/config.js ('' when blank). */
export function readProjectId(source) {
  const block = source.match(/firebaseConfig\s*=\s*\{([\s\S]*?)\}/);
  const m = block?.[1].match(/projectId\s*:\s*['"]([^'"]*)['"]/);
  return m ? m[1].trim() : '';
}

const firebase = (args, opts = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...opts });

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    rl.question(question, (a) => { answered = true; rl.close(); resolve(a.trim()); });
    rl.on('close', () => { if (!answered) resolve(''); });
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) stop('Nothing to run. Use npm run deploy:rules, npm run deploy:functions, or npm run secret:set -- NAME.');
  if (args.some((a) => a === '--project' || a === '-P' || a.startsWith('--project='))) {
    stop('Don’t pass --project. This always uses the projectId in portal/js/config.js.');
  }
  if (args.some((a) => a === '--force' || a === '-f')) {
    stop('--force is turned off here: it lets the CLI delete things without asking.');
  }
  if (!existsSync(cli)) stop('The Firebase CLI isn’t installed yet. Run npm install in portal-backend first.');

  const id = readProjectId(readFileSync(configPath, 'utf8'));
  if (!id) stop('portal/js/config.js has no projectId yet. Paste the portal project’s web app config into it first (SETUP.md, step 2).');
  if (id.startsWith('demo-')) stop(`“${id}” is the local test project, not a real one.`);
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)) stop(`“${id}” doesn’t look like a Firebase project ID. Check projectId in portal/js/config.js.`);

  console.log('Checking which Firebase projects your login can see…');
  const list = firebase(['projects:list', '--json']);
  let projects = [];
  try { projects = JSON.parse(list.stdout).result ?? []; } catch { /* handled below */ }
  if (list.status !== 0 || !Array.isArray(projects)) {
    stop('Couldn’t list your Firebase projects. Run npx firebase login, then try again.');
  }
  const project = projects.find((p) => p.projectId === id);
  if (!project) {
    stop(`Your Firebase login can’t see a project with the ID “${id}”.\n  Check projectId in portal/js/config.js, or run npx firebase login:list to see which Google account is signed in.`);
  }

  console.log(`\n  Command:  firebase ${args.join(' ')}`);
  console.log(`  Project:  ${project.displayName || '(no name)'}  ·  ID ${id}  ·  number ${project.projectNumber ?? '?'}`);
  console.log('  This is the project in portal/js/config.js. Nothing else will be touched.\n');
  const typed = await ask('Type the project ID to continue: ');
  if (typed !== id) stop('That doesn’t match, so nothing was run.');

  const run = firebase([...args, '--project', id], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
