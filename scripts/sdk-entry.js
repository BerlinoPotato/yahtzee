export { initializeApp, deleteApp } from 'firebase/app';
export { initializeAuth, browserLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut, onIdTokenChanged, updateCurrentUser, inMemoryPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
export { query, orderByChild, equalTo, getDatabase, connectDatabaseEmulator, ref, get, update, set, onValue, goOffline } from 'firebase/database';
