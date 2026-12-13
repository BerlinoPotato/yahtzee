import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const licences = await Promise.all(['three', 'cannon-es'].map(async name =>
  name + '\n' + await readFile(new URL('../node_modules/' + name + '/LICENSE', import.meta.url), 'utf8')));
const result = await build({
  entryPoints: ['dice-scene-source.js'],
  outfile: 'dice-scene.js',
  bundle: true,
  format: 'esm',
  minify: true,
  metafile: true,
  footer: { js: licences.join('\n').split(/\r?\n/).map(line => '// ' + line).join('\n') },
  target: ['es2020'],
});

await build({entryPoints:['physical-die-source.js'],outfile:'physical-die.js',bundle:true,format:'esm',minify:true,target:['es2020'],footer:{js:licences[0].split(/\r?\n/).map(line=>'// '+line).join('\n')}});
console.log('Bundled the 3D dice tray (' + Object.values(result.metafile.outputs)[0].bytes + ' bytes).');
