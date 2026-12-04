// Stands in for the Firebase CLI in tests: lists two projects, and records any other command it's given.
import { appendFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args[0] === 'projects:list') {
  if (process.env.FAKE_LOGGED_OUT) { console.error('Failed to authenticate'); process.exit(1); }
  process.stdout.write(JSON.stringify({ status: 'success', result: [
    { projectId: 'apx-tabletop', projectNumber: '111', displayName: 'APX' },
    { projectId: 'cybersugar-portal', projectNumber: '222', displayName: 'CyberSugar Team Portal' },
  ] }));
  process.exit(0);
}
appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(args)}\n`);
