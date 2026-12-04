// Portal configuration. Fill this in once, after creating the Firebase project
// (step-by-step in portal-backend/SETUP.md).
//
// These values are public identifiers, not secrets: anyone can read them in the page source.
// What people can see and change is enforced by the Firestore security rules.

// Firebase console → Project settings → General → Your apps → Web app → SDK setup and configuration.
export const firebaseConfig = {
  apiKey: "AIzaSyDuhtX5FCHf8KZ1EGJb8QxAKfI9SEisceA",
  authDomain: "cybersugar-team-portal.firebaseapp.com",
  projectId: "cybersugar-team-portal",
  storageBucket: "cybersugar-team-portal.firebasestorage.app",
  messagingSenderId: "853241082768",
  appId: "1:853241082768:web:609cb3695014e7f9143915"
};

// Google Drive uploads (the Google Picker). Leave blank to turn uploads off; people can still attach
// Drive links by hand.
// - apiKey: Google Cloud console → APIs & Services → Credentials, a browser key restricted to
//   cybersugarstudios.com and the Google Picker API.
// - clientId: the "Web client (auto created by Google Service)" OAuth client ID on that same page.
// - appId: the Firebase project number (Project settings → General).
export const googleDrive = {
  apiKey: 'AIzaSyB39fVeGkaUdVRsouNqSbiR1ZByTxfxQa8',
  clientId: '853241082768-38ttjitddcu6bblsoa555h5srkq4mur1.apps.googleusercontent.com',
  appId: '853241082768',
};

// Used for "today", due dates, and the weekly reminder emails.
export const studioTimeZone = 'America/Los_Angeles';
