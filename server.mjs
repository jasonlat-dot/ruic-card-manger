import { createReadStream } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const root = path.dirname(fileURLToPath(import.meta.url));
const storage = path.join(root, 'cards');
const communityDirectory = path.join(root, 'public', 'community');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT ?? 4175);
const required = ['model', 'subject', 'background', 'text'];
const roles = [...required, 'lineart', 'effects', 'back', 'cover'];
const imageExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.avif'];
const communityImages = new Map([['wechat', '微信收款'], ['alipay', '支付宝收款'], ['support', '收款码'], ['qq', 'QQ 群']]);
const sortOrder = new Intl.Collator('zh-CN', { numeric: true });
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.glb': 'model/gltf-binary',
};
const viewerFiles = new Set(['index.html', 'app.bundle.js', 'style.css']);
const pageFiles = new Set(['index.html', 'app.js', 'style.css']);
const componentFiles = new Set(['select.css', 'select.js', 'tooltip.css', 'tooltip.js', 'toast.css', 'toast.js']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function validId(id) {
  return id && !id.startsWith('.') && !/[\\/:\x00-\x1f]/.test(id);
}

function validFormat(role, filename) {
  const ext = path.extname(filename).toLowerCase();
  return role === 'model' ? ext === '.glb' : imageExtensions.includes(ext);
}

async function localFile(parent, filename) {
  if (typeof filename !== 'string' || /[\\:\x00-\x1f]/.test(filename) || filename.startsWith('/')) return null;
  const absolute = path.resolve(parent, filename);
  if (!inside(parent, absolute)) return null;
  try {
    const target = await realpath(absolute);
    if (inside(parent, target) && (await stat(target)).isFile()) return target;
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
  return null;
}

async function communityInfo() {
  const files = await readdir(communityDirectory).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const support = [];
  let qq = null;
  for (const [method, label] of communityImages) {
    const name = imageExtensions.map((extension) => method + extension).find((filename) => files.includes(filename));
    if (!name) continue;
    const file = await localFile(communityDirectory, name);
    if (!file || !imageExtensions.includes(path.extname(file).toLowerCase())) continue;
    const code = { label, image: `/community/${name}` };
    if (method === 'qq') qq = code;
    else support.push(code);
  }
  return { support, qq };
}

function routeKey(id) {
  const segments = id.split('/').map(encodeURIComponent);
  return segments.length === 2 ? `group/${segments.join('/')}` : segments[0];
}

function routeId(category, name) {
  const segments = category ? [category, name] : [name];
  const decoded = segments.map(decodeURIComponent);
  if (!decoded.every(validId)) throw new HttpError(404, '找不到这张卡片。');
  return decoded.join('/');
}

async function readCard(id) {
  const segments = id.split('/');
  const category = segments.length === 2 ? segments[0] : '';
  const directory = await realpath(path.join(storage, ...segments));
  if (!inside(await realpath(storage), directory)) throw new HttpError(404, '找不到这张卡片。');
  const configFile = await localFile(directory, 'web/card-config.json') ?? await localFile(directory, 'card-config.json');
  if (!configFile) throw new HttpError(404, '缺少 card-config.json。');
  const base = path.dirname(configFile);
  let config;
  try {
    config = JSON.parse((await readFile(configFile, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error instanceof SyntaxError) throw new HttpError(422, 'card-config.json 格式有误。');
    throw error;
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new HttpError(422, '卡片配置格式有误。');

  const assets = {};
  for (const role of roles) {
    const name = config.assets?.[role];
    if (typeof name === 'string' && validFormat(role, name)) assets[role] = await localFile(base, name);
    if (required.includes(role) && !assets[role]) throw new HttpError(422, `素材缺失或路径无效（${role}）。`);
  }
  assets.cover ??= await localFile(base, 'assets/cover.webp') ?? await localFile(base, 'assets/cover.png') ?? await localFile(directory, 'renders/front.png');

  const text = (key) => typeof config[key] === 'string' ? config[key].trim() : '';
  const title = text('title') || segments.at(-1);
  const key = routeKey(id);
  const media = Object.fromEntries(roles.filter((role) => assets[role]).map((role) => [role, `/media/${key}/${role === 'model' ? 'model.glb' : role}`]));
  const meta = {
    id, category, title, subtitle: text('subtitle'), description: text('description'), edition: text('edition'), technique: text('technique'),
    url: `/view/${key}/`, cover: media.cover,
    layers: ['background', 'subject', 'text'].map((role) => media[role]),
  };
  return { meta, assets, config: { ...config, title, assets: media } };
}

async function subdirectories(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter((entry) => entry.isDirectory() && validId(entry.name)).map((entry) => entry.name);
}

async function listCards() {
  const cards = [];
  async function scanCard(id) {
    try {
      cards.push((await readCard(id)).meta);
      return true;
    } catch (error) {
      if (error.status === 404 || error.code === 'ENOENT') return false;
      if (!(error instanceof HttpError)) console.error(`读取卡片失败 (${id})`, error);
      return true;
    }
  }

  await Promise.all((await subdirectories(storage)).map(async (name) => {
    if (await scanCard(name)) return;
    const children = await subdirectories(path.join(storage, name));
    await Promise.all(children.map((child) => scanCard(`${name}/${child}`)));
  }));
  cards.sort((a, b) => Number(!a.edition) - Number(!b.edition)
    || sortOrder.compare(a.edition, b.edition) || sortOrder.compare(a.title, b.title) || sortOrder.compare(a.id, b.id));
  return { cards };
}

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
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/api/cards') return sendJson(res, 200, await listCards());
    if (pathname === '/api/community') return sendJson(res, 200, await communityInfo());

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
        res.writeHead(302, { Location: `${pathname}/` });
        return res.end();
      }
      if (file === 'card-config.json') return sendJson(res, 200, card.config);
      const entry = file || 'index.html';
      if (viewerFiles.has(entry)) return await sendFile(req, res, path.join(root, 'viewer', entry));
    }

    const media = pathname.match(/^\/media\/(?:group\/([^/]+)\/)?([^/]+)\/([a-z]+)(?:\.glb)?$/);
    if (media && roles.includes(media[3])) {
      const [, category, name, role] = media;
      const card = await readCard(routeId(category, name));
      const filename = card.assets[role];
      if (filename) return await sendFile(req, res, filename);
    }

    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (pageFiles.has(file)) return await sendFile(req, res, path.join(root, 'public', file));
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
