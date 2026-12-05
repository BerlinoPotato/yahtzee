import * as deployment from './config.js';
const { FIREBASE_CONFIG, EMULATORS } = deployment;
import {
  initializeApp, initializeAuth, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence,
  browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signOut,
  onIdTokenChanged, updateCurrentUser, ref, onValue
} from './firebase-sdk.js';

let googleAuth;

function accountAccess(scope, ...memberships) {
  let auth;
  let watchedUid;
  let watchedKey;
  let publish;
  let active;
  let stopAccess = () => {};
  let epoch = 0;

  function state(status, user = null, message = '') {
    active = status === 'allowed' ? user : null;
    publish?.({status,user,message});
  }

  // A reconnected SDK listener can briefly report its previous allowlist value.
  // Discard its entire database cache before subscribing on the new connection.
  function watchMembership(createClient, user, key) {
    let session;
    let stopped = false;
    let unsubscribe = [];
    function release() {
      const old = session;
      session = null;
      for (const stop of unsubscribe.splice(0)) stop();
      old?.close();
    }
    async function connect() {
      if (stopped) return;
      const client = createClient();
      session = client;
      try {
        await updateCurrentUser(client.auth,user);
        if (session !== client) return;
        let connected = false;
        const grants = new Map();
        function report() {
          if (session !== client || !connected) return;
          if ([...grants.values()].includes(true)) state('allowed',user);
          else if (grants.size === memberships.length) state('denied',user);
        }
        unsubscribe.push(onValue(ref(client.db,'.info/connected'), snap => {
          if (session !== client) return;
          if (connected && snap.val() !== true) {
            state('checking',null,'Reconnecting to verify ' + scope + ' access...');
            release();
            queueMicrotask(connect);
            return;
          }
          connected = snap.val() === true;
          report();
        }));
        for (const membership of memberships) {
          const record = value => { grants.set(membership,value); report(); };
          unsubscribe.push(onValue(ref(client.db,membership + '/' + key), snap => record(snap.val() === true),
            () => record(false)));
        }
      } catch {
        if (session === client) state('denied',user,'Could not verify ' + scope + ' access. Sign in again.');
      }
    }
    connect();
    return () => { stopped = true; release(); };
  }

  // This persistent identity is separate from every private player identity.
  function observe(report, createClient) {
    publish = report;
    if (auth) return;
    if (!FIREBASE_CONFIG?.databaseURL) {
      state('unavailable', null, 'Google sign-in has not been configured for this site.');
      return;
    }
    if (!googleAuth) {
      const app = initializeApp(FIREBASE_CONFIG, 'yahtzee-admin');
      googleAuth = initializeAuth(app, {
        persistence:[browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
        popupRedirectResolver:browserPopupRedirectResolver
      });
      if (EMULATORS) connectAuthEmulator(googleAuth, 'http://' + EMULATORS.host + ':' + EMULATORS.authPort, {disableWarnings:true});
    }
    auth = googleAuth;
    function resetWatch() {
      stopAccess();
      watchedUid = watchedKey = null;
    }
    onIdTokenChanged(auth, async user => {
      const sequence = ++epoch;
      if (!user) { resetWatch(); state('signed-out'); return; }
      if (watchedUid !== user.uid) { resetWatch(); state('checking'); }
      try {
        const token = await user.getIdTokenResult();
        if (sequence !== epoch) return;
        const email = token.claims.email;
        if (token.signInProvider !== 'google.com' || token.claims.email_verified !== true ||
            typeof email !== 'string' || !email || /[,#$\[\]/\u0000-\u001f\u007f]/.test(email)) {
          resetWatch();
          state('denied',user);
          return;
        }
        const key = email.toLowerCase().replaceAll('.', ',');
        if (watchedUid === user.uid && watchedKey === key) return;
        resetWatch();
        state('checking');
        watchedUid = user.uid;
        watchedKey = key;
        stopAccess = watchMembership(createClient,user,key);
      } catch {
        if (sequence === epoch) { resetWatch(); state('denied',user,'Could not verify ' + scope + ' access. Sign in again.'); }
      }
    });
  }

  async function getUser() {
    if (!active || active.uid !== auth?.currentUser?.uid) {
      throw Object.assign(new Error('Sign in with an approved Google account.'),{status:403});
    }
    return active;
  }

  function localEmulator() {
    return typeof deployment.signInLocalAdmin === 'function' && ['localhost','127.0.0.1'].includes(location.hostname) &&
      FIREBASE_CONFIG?.projectId === 'demo-yahtzee' && EMULATORS?.host === '127.0.0.1' &&
      auth?.emulatorConfig?.host === '127.0.0.1' && auth.emulatorConfig.port === EMULATORS.authPort;
  }

  async function signIn(testEmail) {
    if (!auth) throw new Error('Google sign-in is unavailable.');
    if (localEmulator()) {
      await deployment.signInLocalAdmin(auth,testEmail);
      return;
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    try { await signInWithPopup(auth,provider); }
    catch (error) {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
      const messages = {
        'auth/popup-blocked':'Allow pop-ups for this site, then sign in again.',
        'auth/unauthorized-domain':'This site is not an authorized Google sign-in domain.',
        'auth/operation-not-allowed':'Google sign-in has not been enabled for this site.'
      };
      throw new Error(messages[error.code] || 'Google sign-in failed. Check your connection and try again.');
    }
  }

  async function logout() {
    if (!auth) return;
    ++epoch;
    stopAccess();
    watchedUid = watchedKey = null;
    state('checking');
    try { await signOut(auth); }
    catch { state('denied',auth.currentUser,'Sign-out could not finish. Try signing out again.'); }
  }
  return {observe,getUser,localEmulator,signIn,logout};
}

export const adminAccess = accountAccess('admin','adminEmails');
export const soloAccess = accountAccess('solo','soloPlayerEmails','adminEmails');
export const {getUser:getAdminUser} = adminAccess;
