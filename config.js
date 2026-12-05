// Production config.js is generated for the Pages artifact from the public web app settings.
const production = null;
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const EMULATORS = local ? { host: '127.0.0.1', authPort: 9099, databasePort: 9000 } : null;
export const FIREBASE_CONFIG = local ? {
  apiKey: 'demo-yahtzee-local-only',
  projectId: 'demo-yahtzee',
  databaseURL: 'https://demo-yahtzee-default-rtdb.firebaseio.com',
  authDomain: 'demo-yahtzee.firebaseapp.com',
  appId: '1:123:web:local'
} : production;
export const ONLINE_ENDPOINT = local ? 'http://127.0.0.1:8790' : '';
