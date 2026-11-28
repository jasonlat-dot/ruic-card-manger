import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root, pageFiles, componentFiles, viewerFiles, listCards, communityInfo } from './catalog.mjs';

const output = path.resolve(root, 'dist');
const cards = await listCards({ strict: true });
const community = await communityInfo();
const staging = await mkdtemp(path.join(root, '.dist-'));

function buildPath(url) {
  const segments = url.slice(1).split('/').map(decodeURIComponent);
  return path.join(staging, ...segments);
}

async function copy(source, url) {
  const target = buildPath(url);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(source, target);
}

async function json(url, value) {
  const target = buildPath(url);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(value)}\n`);
}

if (path.dirname(output) !== root || path.dirname(staging) !== root) throw new Error('构建目录必须位于项目根目录。');

try {
  for (const file of [...pageFiles, '404.html']) {
    await copy(path.join(root, 'public', file), `/${file}`);
  }
  for (const file of componentFiles) {
    await copy(path.join(root, 'public', 'components', file), `/components/${file}`);
  }
  for (const file of [...viewerFiles, 'LICENSE']) {
    if (file !== 'index.html') await copy(path.join(root, 'viewer', file), `/viewer/${file}`);
  }

  await json('/api/cards.json', { cards: cards.map(({ meta }) => meta) });
  await json('/api/community.json', community.info);
  for (const [url, file] of community.images) await copy(file, url);

  for (const { meta, assets, config } of cards) {
    await copy(path.join(root, 'viewer', 'index.html'), `${meta.url}index.html`);
    await json(`${meta.url}card-config.json`, config);
    for (const [role, file] of Object.entries(assets)) await copy(file, config.assets[role]);
  }

  await rm(output, { recursive: true, force: true });
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}

console.log(`流光卡馆已构建至 dist/（${cards.length} 张卡片）`);
