// Bundled into ../portal/vendor/firebase.js by `npm run build:vendor`, so the portal has no build step
// and doesn't load Firebase from a CDN at runtime. Add exports here if the portal needs more of the SDK.
export { initializeApp } from 'firebase/app';
export {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut,
  onAuthStateChanged, connectAuthEmulator, signInWithCredential, browserLocalPersistence, setPersistence,
  reauthenticateWithPopup,
} from 'firebase/auth';
export {
  initializeFirestore, getFirestore, connectFirestoreEmulator, doc, collection, query, where,
  onSnapshot, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, arrayUnion,
  arrayRemove, deleteField, Timestamp,
} from 'firebase/firestore';
