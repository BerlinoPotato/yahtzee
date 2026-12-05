export { initializeApp, deleteApp } from 'firebase/app';
export { initializeAuth, updateCurrentUser, inMemoryPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
export { getDatabase, connectDatabaseEmulator, ref, get, update, set, onValue, goOffline } from 'firebase/database';
