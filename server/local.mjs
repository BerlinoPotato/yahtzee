if (process.env.NODE_ENV === 'production') throw new Error('Local emulators cannot run in production.');
process.env.YAHTZEE_PROJECT_ID = 'demo-yahtzee';
process.env.YAHTZEE_DATABASE_URL = 'https://demo-yahtzee-default-rtdb.firebaseio.com';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIREBASE_DATABASE_EMULATOR_HOST ??= '127.0.0.1:9000';
process.env.YAHTZEE_ALLOWED_ORIGINS =
  'http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:4174,http://localhost:4174';
process.env.YAHTZEE_BIND = '127.0.0.1';
await import('./index.mjs');
