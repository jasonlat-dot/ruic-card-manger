import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import {
  HttpError, root, communityDirectory, communityImages, imageExtensions, roles,
  viewerFiles, pageFiles, componentFiles, communityInfo, listCards, localFile, readCard, routeId,
} from './catalog.mjs';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT ?? 4175);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.glb': 'model/gltf-binary',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': types['.json'] });
  res.end(JSON.stringify(data));
}

async function sendFile(req, res, filename) {
  const { size } = await stat(filename);
  res.writeHead(200, { 'Content-Type': types[path.extname(filename).toLowerCase()], 'Content-Length': size });
  if (req.method === 'HEAD') return res.end();
  await pipeline(createReadStream(filename), res);
}

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      throw new HttpError(405, '请求方法不支持。');
    }
    const { pathname, search } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/cards.json' || pathname === '/api/cards') {
      return sendJson(res, 200, { cards: (await listCards()).map(({ meta }) => meta) });
    }
    if (pathname === '/api/community.json' || pathname === '/api/community') {
      return sendJson(res, 200, (await communityInfo()).info);
    }

    const codeImage = pathname.match(/^\/community\/([a-z]+)(\.[a-z]+)$/);
    if (codeImage && communityImages.has(codeImage[1]) && imageExtensions.includes(codeImage[2])) {
      const filename = await localFile(communityDirectory, codeImage[1] + codeImage[2]);
      if (filename && imageExtensions.includes(path.extname(filename).toLowerCase())) return await sendFile(req, res, filename);
    }

    const view = pathname.match(/^\/view\/(?:group\/([^/]+)\/)?([^/]+)(?:\/([^/]*))?$/);
    if (view) {
      const [, category, name, file = ''] = view;
      const card = await readCard(routeId(category, name));
      if (view[3] === undefined) {
        res.writeHead(302, { Location: `${pathname}/${search}` });
        return res.end();
      }
      if (file === 'card-config.json') return sendJson(res, 200, card.config);
      const entry = file || 'index.html';
      if (viewerFiles.has(entry)) return await sendFile(req, res, path.join(root, 'viewer', entry));
    }

    const media = pathname.match(/^\/media\/(?:group\/([^/]+)\/)?([^/]+)\/([a-z]+)(\.[a-z]+)?$/);
    if (media && roles.includes(media[3])) {
      const [, category, name, role, extension] = media;
      const card = await readCard(routeId(category, name));
      const filename = card.assets[role];
      if (filename && (!extension || extension === '.glb' || extension === path.extname(filename).toLowerCase())) {
        return await sendFile(req, res, filename);
      }
    }

    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (pageFiles.has(file)) return await sendFile(req, res, path.join(root, 'public', file));
    const viewerFile = pathname.match(/^\/viewer\/([^/]+)$/)?.[1];
    if (viewerFiles.has(viewerFile) && viewerFile !== 'index.html') return await sendFile(req, res, path.join(root, 'viewer', viewerFile));
    const component = pathname.match(/^\/components\/([^/]+)$/)?.[1];
    if (componentFiles.has(component)) return await sendFile(req, res, path.join(root, 'public', 'components', component));
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    throw new HttpError(404, '页面不存在。');
  } catch (error) {
    if (res.headersSent) return;
    const status = error.status || (error instanceof URIError ? 400 : error.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error(error);
    sendJson(res, status, { error: error instanceof HttpError ? error.message : status === 404 ? '文件不存在。' : '请求无法完成。' });
  }
});

server.listen(port, host, () => console.log(`Ruic-card  http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${server.address().port}/`));
