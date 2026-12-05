import {writeFile, mkdir, copyFile} from 'node:fs/promises';
import {assets} from './assets.js';
import {readConsoleConfig, onlineEndpoint} from './pages-config.js';

const config = readConsoleConfig(process.env.FIREBASE_WEB_CONFIG || '');
const output = new URL('../.local/pages/', import.meta.url);
await mkdir(output,{recursive:true});
// Publish only files loaded by the app. Keep account files, local databases and logs private.
const endpoint = onlineEndpoint(process.env.ONLINE_ENDPOINT || '');
await mkdir(new URL('js/',output), {recursive:true});
for (const asset of assets) {
  await copyFile(new URL('../'+asset,import.meta.url),new URL(asset,output));
}
await writeFile(new URL('config.js',output),
  'export const ONLINE_ENDPOINT = ' + JSON.stringify(endpoint) + ';\nexport const EMULATORS = null;\nexport const FIREBASE_CONFIG = ' + JSON.stringify(config) + ';\n');
