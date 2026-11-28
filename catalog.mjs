import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const storage = path.join(root, 'cards');
const communityDirectory = path.join(root, 'public', 'community');
const required = ['model', 'subject', 'background', 'text'];
const roles = [...required, 'lineart', 'effects', 'back', 'cover'];
const imageExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.avif'];
const communityImages = new Map([['wechat', '微信收款'], ['alipay', '支付宝收款'], ['support', '收款码'], ['qq', 'QQ 群']]);
const sortOrder = new Intl.Collator('zh-CN', { numeric: true });
const viewerFiles = new Set(['index.html', 'app.bundle.js', 'style.css']);
const pageFiles = new Set(['index.html', 'app.js', 'style.css', 'favicon.ico']);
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
  const images = new Map();
  for (const [method, label] of communityImages) {
    const name = imageExtensions.map((extension) => method + extension).find((filename) => files.includes(filename));
    if (!name) continue;
    const file = await localFile(communityDirectory, name);
    if (!file || !imageExtensions.includes(path.extname(file).toLowerCase())) continue;
    const code = { label, image: `/community/${name}` };
    images.set(code.image, file);
    if (method === 'qq') qq = code;
    else support.push(code);
  }
  return { info: { support, qq }, images };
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
    if (typeof name === 'string' && validFormat(role, name)) {
      const file = await localFile(base, name);
      if (file && validFormat(role, file)) assets[role] = file;
    }
    if (required.includes(role) && !assets[role]) throw new HttpError(422, `素材缺失或路径无效（${role}）。`);
  }
  if (!assets.cover) {
    const cover = await localFile(base, 'assets/cover.webp') ?? await localFile(base, 'assets/cover.png') ?? await localFile(directory, 'renders/front.png');
    if (cover && validFormat('cover', cover)) assets.cover = cover;
  }

  const text = (key) => typeof config[key] === 'string' ? config[key].trim() : '';
  const title = text('title') || segments.at(-1);
  const category = segments.length === 2 ? segments[0] : text('category');
  const key = routeKey(id);
  const media = Object.fromEntries(Object.entries(assets).map(([role, file]) => [role, `/media/${key}/${role}${path.extname(file).toLowerCase()}`]));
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

async function listCards({ strict = false } = {}) {
  const cards = [];
  async function scanCard(id) {
    try {
      cards.push(await readCard(id));
      return true;
    } catch (error) {
      if (error.status === 404 || error.code === 'ENOENT') return false;
      if (strict) throw new Error(`读取卡片失败（${id}）。${error.message}`, { cause: error });
      if (!(error instanceof HttpError)) console.error(`读取卡片失败 (${id})`, error);
      return true;
    }
  }

  await Promise.all((await subdirectories(storage)).map(async (name) => {
    if (await scanCard(name)) return;
    const children = await subdirectories(path.join(storage, name));
    await Promise.all(children.map((child) => scanCard(`${name}/${child}`)));
  }));
  cards.sort(({ meta: a }, { meta: b }) => Number(!a.edition) - Number(!b.edition)
    || sortOrder.compare(a.edition, b.edition) || sortOrder.compare(a.title, b.title) || sortOrder.compare(a.id, b.id));
  return cards;
}

export {
  HttpError, root, communityDirectory, communityImages, imageExtensions, roles,
  viewerFiles, pageFiles, componentFiles, communityInfo, listCards, localFile, readCard, routeId,
};
