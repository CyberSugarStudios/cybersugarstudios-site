// Entry point. Uses Firebase when it's configured (js/config.js), and the in-browser demo otherwise.
// Add ?demo to the address to open the demo any time, or ?emulator on localhost for the Firebase emulators.
import { html, render } from '../vendor/preact-htm.js';
import { firebaseConfig } from './config.js';
import { setState, getState, setBackend } from './store.js';
import { App } from './app.js';

const params = new URLSearchParams(location.search);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const emulator = local && params.has('emulator');
const demo = !emulator && (params.has('demo') || !firebaseConfig.projectId);

async function boot() {
  const store = { setState, getState };
  let backend;
  if (demo) {
    const { createDemoBackend } = await import('./backends/demo.js');
    backend = createDemoBackend(store);
  } else {
    const { createFirebaseBackend } = await import('./backends/firebase.js');
    const config = emulator ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-cybersugar-portal', appId: 'demo' } : firebaseConfig;
    backend = createFirebaseBackend({ config, emulator }, store);
  }
  setState({ mode: backend.kind });
  setBackend(backend);
  render(html`<${App} />`, document.getElementById('app'));
  backend.start();
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = '<div class="boot"><p>The team portal couldn’t start. Try reloading the page.</p></div>';
});
