// One small app-wide store. Backends (Firebase or demo) write into it; the UI re-renders on change.
import { useState, useEffect } from '../vendor/preact-htm.js';
import { DEFAULT_CONFIG } from './lib/constants.js';

let state = {
  mode: 'firebase',        // 'firebase' | 'emulator' | 'demo'
  auth: 'loading',         // 'loading' | 'signedOut' | 'pending' | 'disabled' | 'active' | 'error'
  authError: '',
  me: null,
  users: {},
  projects: {},
  tasks: {},
  config: DEFAULT_CONFIG,
  viewAs: null,            // a team id while an admin is viewing the portal as that role
  ready: false,            // first data load finished
  allPeople: false,        // an admin's full list of people has loaded
};

const listeners = new Set();
export const getState = () => state;

export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  for (const l of listeners) l(state);
}

export function useAppState() {
  const [s, set] = useState(state);
  useEffect(() => {
    listeners.add(set);
    set(state);
    return () => listeners.delete(set);
  }, []);
  return s;
}

let backend = null;
export const setBackend = (b) => { backend = b; };
export const api = () => backend;
