if (process.env.NODE_ENV === 'production') throw new Error('Local emulators cannot run in production.');
process.env.YAHTZEE_PROJECT_ID = 'demo-yahtzee';
process.env.YAHTZEE_DATABASE_URL = 'https://demo-yahtzee-default-rtdb.firebaseio.com';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= '127.0.0.1:9000';
process.env.YAHTZEE_ALLOWED_ORIGINS =
  [4173, 4174, 4175, 4176].flatMap(port => ['127.0.0.1', 'localhost'].map(host => 'http://' + host + ':' + port)).join(',');
process.env.YAHTZEE_BIND = '127.0.0.1';
await import('./index.mjs');
