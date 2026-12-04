// Portal configuration. Fill this in once, after creating the Firebase project
// (step-by-step in portal-backend/SETUP.md).
//
// These values are public identifiers, not secrets: anyone can read them in the page source.
// What people can see and change is enforced by the Firestore security rules.

// Firebase console → Project settings → General → Your apps → Web app → SDK setup and configuration.
export const firebaseConfig = {
  apiKey: "AIzaSyATciGnW9uSc6EkfzvGaoOYDaRy9krqfBw",
  authDomain: "cubersugar-team-portal.firebaseapp.com",
  projectId: "cubersugar-team-portal",
  storageBucket: "cubersugar-team-portal.firebasestorage.app",
  messagingSenderId: "258492002854",
  appId: "1:258492002854:web:592405490b00363601ace7"
};

// Google Drive uploads (the Google Picker). Leave blank to turn uploads off; people can still attach
// Drive links by hand.
// - apiKey: Google Cloud console → APIs & Services → Credentials, a browser key restricted to
//   cybersugarstudios.com and the Google Picker API.
// - clientId: the "Web client (auto created by Google Service)" OAuth client ID on that same page.
// - appId: the Firebase project number (Project settings → General).
export const googleDrive = {
  apiKey: '',
  clientId: '',
  appId: '',
};

// Used for "today", due dates, and the weekly reminder emails.
export const studioTimeZone = 'America/Los_Angeles';
