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

// This local fixture is omitted when build-pages.js generates production config.js.
export async function signInLocalAdmin(auth,testEmail) {
  if (!local || FIREBASE_CONFIG.projectId !== 'demo-yahtzee' || auth.emulatorConfig?.host !== EMULATORS.host ||
      auth.emulatorConfig.port !== EMULATORS.authPort) throw new Error('The local Auth emulator is required.');
  const {GoogleAuthProvider,signInWithCredential} = await import('./firebase-sdk.js');
  const email = String(testEmail || '').trim().toLowerCase();
  if (!/^[^@\s,]+@[^@\s,]+$/.test(email)) throw new Error('Enter a local test email address.');
  const encode = value => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  };
  const claims = {sub:email,email,email_verified:true,aud:'demo-yahtzee',iss:'https://accounts.google.com'};
  const token = encode({alg:'none',typ:'JWT'}) + '.' + encode(claims) + '.';
  await signInWithCredential(auth,GoogleAuthProvider.credential(token));
}
