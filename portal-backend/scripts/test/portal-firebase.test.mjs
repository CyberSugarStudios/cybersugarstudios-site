// The deploy guard: it must only ever run against the projectId in portal/js/config.js, and only after
// you type that ID.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProjectId } from '../portal-firebase.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.resolve(here, '../portal-firebase.mjs');
const fake = path.resolve(here, 'fake-firebase.mjs');

function run({ projectId, typed = '', args = ['deploy', '--only', 'firestore'], env = {} }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'portal-guard-'));
  const config = path.join(dir, 'config.js');
  const log = path.join(dir, 'calls.log');
  writeFileSync(config, `export const firebaseConfig = {\n  apiKey: 'k',\n  projectId: '${projectId}',\n};\nexport const googleDrive = { apiKey: '' };\n`);
  const r = spawnSync(process.execPath, [script, ...args], {
    input: `${typed}\n`, encoding: 'utf8',
    env: { ...process.env, PORTAL_CONFIG: config, PORTAL_FIREBASE_BIN: fake, FAKE_LOG: log, ...env },
  });
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { ...r, calls };
}

test('reads projectId from the firebaseConfig block only', () => {
  assert.equal(readProjectId("export const firebaseConfig = {\n  projectId: 'cybersugar-portal',\n};"), 'cybersugar-portal');
  assert.equal(readProjectId("export const firebaseConfig = {\n  projectId: '',\n};"), '');
  assert.equal(readProjectId("export const other = { projectId: 'apx-tabletop' };"), '');
});

test('deploys to the config project after the ID is typed', () => {
  const r = run({ projectId: 'cybersugar-portal', typed: 'cybersugar-portal' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /CyberSugar Team Portal/);
  assert.deepEqual(r.calls, [['deploy', '--only', 'firestore', '--project', 'cybersugar-portal']]);
});

test('runs nothing when the typed ID is wrong or empty', () => {
  for (const typed of ['apx-tabletop', '', 'yes']) {
    const r = run({ projectId: 'cybersugar-portal', typed });
    assert.equal(r.status, 1);
    assert.deepEqual(r.calls, []);
  }
});

test('refuses a blank, demo, or unknown project ID', () => {
  for (const projectId of ['', 'demo-cybersugar-portal', 'not-my-project']) {
    const r = run({ projectId, typed: projectId });
    assert.equal(r.status, 1, projectId);
    assert.deepEqual(r.calls, [], projectId);
  }
});

test('refuses --project and --force', () => {
  for (const args of [['deploy', '--project', 'apx-tabletop'], ['deploy', '-P', 'apx-tabletop'], ['deploy', '--project=apx-tabletop'], ['deploy', '--force']]) {
    const r = run({ projectId: 'cybersugar-portal', typed: 'cybersugar-portal', args });
    assert.equal(r.status, 1, args.join(' '));
    assert.deepEqual(r.calls, [], args.join(' '));
  }
});

test('stops when the CLI isn’t logged in', () => {
  const r = run({ projectId: 'cybersugar-portal', typed: 'cybersugar-portal', env: { FAKE_LOGGED_OUT: '1' } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /firebase login/);
  assert.deepEqual(r.calls, []);
});

test('passes secret names through', () => {
  const r = run({ projectId: 'cybersugar-portal', typed: 'cybersugar-portal', args: ['functions:secrets:set', 'MAIL_USER'] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.calls, [['functions:secrets:set', 'MAIL_USER', '--project', 'cybersugar-portal']]);
});
