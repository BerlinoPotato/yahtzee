import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import {assets as files} from './assets.js';
const assets = new Map([...files, 'config.js'].map(file => [
  file, file.endsWith('.png') ? 'image/png' : file.endsWith('.webmanifest') ? 'application/manifest+json' :
    file.endsWith('.wav') ? 'audio/wav' : file.endsWith('.mp3') ? 'audio/mpeg' : file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript'
]));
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
}).listen(Number(process.env.SITE_PORT || 4173), '127.0.0.1');
