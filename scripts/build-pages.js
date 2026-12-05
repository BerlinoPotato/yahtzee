import {writeFile, mkdir, copyFile} from 'node:fs/promises';
import {readConsoleConfig} from './pages-config.js';

const config = readConsoleConfig(process.env.FIREBASE_WEB_CONFIG || '');
const output = new URL('../.local/pages/', import.meta.url);
await mkdir(output,{recursive:true});
// Publish only files loaded by the app. Keep account files, local databases and logs private.
const assets = ['index.html','style.css','app.js','views.js','client-state.js',
  'firebase-provider.js','firebase-model.js','firebase-sdk.js','.nojekyll'];
for (const asset of assets) {
  await copyFile(new URL('../'+asset,import.meta.url),new URL(asset,output));
}
await writeFile(new URL('config.js',output),
  'export const EMULATORS = null;\nexport const FIREBASE_CONFIG = ' + JSON.stringify(config) + ';\n');
