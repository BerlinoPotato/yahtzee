import {writeFile, mkdir, copyFile} from 'node:fs/promises';
import {assets} from './assets.js';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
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
// Installed clients need new worker bytes whenever a deployed dependency changes.
const fingerprint = createHash('sha256');
const integrity = {};
for (const asset of assets) {
  const bytes = await readFile(new URL(asset, output));
  integrity[asset] = 'sha256-' + createHash('sha256').update(bytes).digest('base64');
  fingerprint.update(asset).update(bytes);
}
const worker = new URL('offline-sw.js', output);
const source = await readFile(worker, 'utf8');
await writeFile(worker, source.replace(/'development-[\d.]+'/,
  JSON.stringify(fingerprint.digest('hex').slice(0, 20)))
  .replace('const integrityByFile = {};', 'const integrityByFile = ' + JSON.stringify(integrity) + ';'));
await writeFile(new URL('config.js',output),
  'export const ONLINE_ENDPOINT = ' + JSON.stringify(endpoint) + ';\nexport const EMULATORS = null;\nexport const FIREBASE_CONFIG = ' + JSON.stringify(config) + ';\n');
