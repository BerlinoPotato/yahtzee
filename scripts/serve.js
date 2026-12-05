import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const assets = new Map(Object.entries({
  'index.html': 'text/html', 'style.css': 'text/css',
  'app.js': 'text/javascript', 'views.js': 'text/javascript', 'config.js': 'text/javascript',
  'client-state.js': 'text/javascript', 'firebase-sdk.js': 'text/javascript',
  'firebase-provider.js': 'text/javascript', 'firebase-model.js': 'text/javascript'
}));
createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname.replace(/^\/(yahtzee\/)?/, '') || 'index.html';
  if (!assets.has(path)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL('../' + path, import.meta.url));
    response.writeHead(200, {'Content-Type': assets.get(path) + '; charset=utf-8', 'Cache-Control': 'no-store'}).end(bytes);
  } catch {
    response.writeHead(404).end();
  }
}).listen(4173, '127.0.0.1', () => console.log('Scorecard at http://127.0.0.1:4173/yahtzee/'));
