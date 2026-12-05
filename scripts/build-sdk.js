import { build } from 'esbuild';
const result = await build({
  entryPoints: ['scripts/sdk-entry.js'],
  outfile: 'firebase-sdk.js',
  bundle: true,
  format: 'esm',
  minify: true,
  metafile: true,
  legalComments: 'eof',
  target: ['es2020'],
});

const modules = Object.keys(result.metafile.inputs);
if (modules.some(path => /node_modules\/(?:@firebase\/firestore|@grpc\/|firebase-tools\/)/.test(path))) {
  throw new Error('Unexpected server-side or Firestore dependency in the browser SDK.');
}
console.log('Bundled Firebase Auth and Realtime Database (' + modules.length + ' source modules).');
