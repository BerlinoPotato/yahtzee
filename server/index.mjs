import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { firebaseStore, watchDeadlines } from './firebase-store.mjs';
import {configuredSender} from './turn-push.mjs';
import { onlineServer } from './http.mjs';

const {
  YAHTZEE_PROJECT_ID, YAHTZEE_DATABASE_URL, YAHTZEE_ALLOWED_ORIGINS,
  PORT = '8790', YAHTZEE_BIND = '127.0.0.1', FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_DATABASE_EMULATOR_HOST
} = process.env;
const emulator = Boolean(FIREBASE_AUTH_EMULATOR_HOST || FIREBASE_DATABASE_EMULATOR_HOST);

if (!YAHTZEE_PROJECT_ID || !YAHTZEE_DATABASE_URL || !YAHTZEE_ALLOWED_ORIGINS) {
  throw new Error('Set YAHTZEE_PROJECT_ID, YAHTZEE_DATABASE_URL and YAHTZEE_ALLOWED_ORIGINS before starting.');
}
if (emulator && (process.env.NODE_ENV === 'production' || !YAHTZEE_PROJECT_ID.startsWith('demo-') ||
    !FIREBASE_AUTH_EMULATOR_HOST || !FIREBASE_DATABASE_EMULATOR_HOST || YAHTZEE_BIND !== '127.0.0.1')) {
  throw new Error('Use both Firebase emulators, a demo project and a loopback binding for local testing.');
}
if (!emulator && !YAHTZEE_DATABASE_URL.startsWith('https://')) {
  throw new Error('A trusted Firebase Database URL must use HTTPS.');
}

const app = initializeApp({
  projectId: YAHTZEE_PROJECT_ID, databaseURL: YAHTZEE_DATABASE_URL,
  ...(emulator ? {} : { credential: applicationDefault() })
});
const auth = getAuth(app);
const store = firebaseStore(getDatabase(app));
const onError = () => console.error('A trusted Online game operation could not reach Firebase.');
const allowedOrigins = new Set(YAHTZEE_ALLOWED_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean));
const turnSender=configuredSender(getDatabase(app),process.env,()=>console.error('Turn notification delivery failed.'));
const http = onlineServer({ turnSender, store, allowedOrigins, onError, retentionSecret:process.env.YAHTZEE_RETENTION_SECRET,
  verifyIdToken: token => auth.verifyIdToken(token) });

const stop = watchDeadlines(store, onError);
http.on('close', stop);
if(turnSender)http.on('close',turnSender.close);
http.listen(Number(PORT), YAHTZEE_BIND, () => console.log('Yahtzee Online listening on port ' + PORT));
