const webFields = new Set(['apiKey','authDomain','projectId','appId','databaseURL',
  'messagingSenderId','measurementId','storageBucket']);

export function publicWebConfig(input) {
  if (!input || Object.keys(input).some(key => !webFields.has(key))) {
    throw new Error('Expected a Firebase web app configuration containing public SDK fields only.');
  }
  const {projectId, apiKey, authDomain, appId, databaseURL} = input;
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) ||
      !/^AIza[\w-]{35}$/.test(apiKey) || !/^1:\d+:web:[a-f0-9]+$/i.test(appId) ||
      authDomain !== projectId + '.firebaseapp.com') throw new Error('Invalid Firebase web app settings.');
  const url = new URL(databaseURL);
  if (!/^https:\/\/[a-z0-9-]+(?:\.firebaseio\.com|\.[a-z0-9-]+\.firebasedatabase\.app)\/?$/.test(databaseURL)) {
    throw new Error('Expected a Firebase Realtime Database HTTPS origin.');
  }
  return {projectId, apiKey, authDomain, appId, databaseURL:url.origin};
}

export function readConsoleConfig(source) {
  try {
    const snippet = source.trim().match(/^(?:const\s+firebaseConfig\s*=\s*)?(\{[^{}]*\})\s*;?$/);
    if (!snippet) throw new Error();
    const json = snippet[1].replace(/([{,]\s*)([A-Za-z]+)\s*:/g, '$1"$2":').replace(/,\s*}$/, '}');
    return publicWebConfig(JSON.parse(json));
  } catch {
    throw new Error('Use only the firebaseConfig object from the Firebase web app settings.');
  }
}
export function onlineEndpoint(input) {
  if (!input) return '';
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Expected a public HTTPS backend URL.');
  }
  return url.href.replace(/\/$/, '');
}
