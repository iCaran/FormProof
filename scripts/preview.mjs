import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { root } from './files.mjs';

await import('./build-web.mjs');

const host = '127.0.0.1';
const port = Number(process.env.FORMPROOF_PREVIEW_PORT ?? 4173);
const types = new Map([
  ['html', 'text/html; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['js', 'text/javascript; charset=utf-8'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
]);

const server = createServer(async (request, response) => {
  const pathname = request.url?.split('?')[0];
  const asset = pathname === '/' ? '/index.html' : pathname;
  const match = /^\/([\w-]+(?:\.[\w-]+)*\.(\w+))$/u.exec(asset ?? '');
  const type = match && types.get(match[2]);
  if (request.method !== 'GET' || !type) {
    response.writeHead(404).end();
    return;
  }
  let body;
  try {
    body = await readFile(join(root, 'apps/web/dist', match[1]));
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': type }).end(body);
});

server.listen(port, host, () => {
  console.log(`FormProof preview: http://${host}:${server.address().port}/`);
});
