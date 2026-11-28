const $ = (selector) => document.querySelector(selector);
const nameOrder = new Intl.Collator('zh-CN', { numeric: true });
const quickLimit = 10;
const catalog = $('#catalog');
const search = $('#catalog-query');
const categoryTrigger = $('#category-trigger');
const categoryMenu = $('#category-menu');
const categoryQuery = $('#category-query');
const selectedCategories = new Set();
const communityDialog = $('#community-dialog');
const supportButton = $('#support');
const joinButton = $('#join-qq');
let cards = [];
let librarySignature;
let fetching = false;
let selectedId;
let frame;

function appendArt(container, card) {
  for (const url of card.cover ? [card.cover] : card.layers) {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    image.loading = 'lazy';
    if (!card.cover) image.className = 'layer';
    else image.addEventListener('load', () => image.classList.toggle('portrait', image.naturalHeight > image.naturalWidth), { once: true });
    image.src = url;
    container.append(image);
  }
}

function selectCard(card, { share = false, reload = false } = {}) {
  const heading = $('.preview-heading');
  const host = $('#preview-frame');
  const empty = $('#preview-empty');
  if (!card) {
    selectedId = undefined;
    frame = undefined;
    heading.hidden = true;
    host.replaceChildren();
    empty.hidden = false;
    empty.textContent = '暂无可预览的卡片。';
    return;
  }

  $('#preview-title').textContent = card.title;
  const subtitle = $('#preview-subtitle');
  subtitle.textContent = card.subtitle;
  subtitle.hidden = !card.subtitle;
  const meta = $('#preview-meta');
  $('#preview-category').textContent = card.category || '未分类';
  meta.textContent = [card.edition, card.technique].filter(Boolean).join(' · ');
  meta.hidden = !meta.textContent;
  heading.hidden = false;
  empty.hidden = true;

  if (selectedId !== card.id || reload || !frame) {
    const url = new URL(card.url, window.location.origin);
    url.searchParams.set('embed', '1');
    const next = document.createElement('iframe');
    next.title = `${card.title} · 互动预览`;
    next.addEventListener('load', syncViewerViewport);
    next.src = url;
    host.replaceChildren(next);
    frame = next;
  }
  selectedId = card.id;
  if (share) {
    const url = new URL(window.location.href);
    url.searchParams.set('card', card.id);
    history.replaceState(null, '', url);
  }
}

function filteredCards() {
  const words = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = cards.filter((card) => {
    if (selectedCategories.size && !selectedCategories.has(card.category)) return false;
    const searchable = [card.title, card.subtitle, card.category || '未分类', card.edition, card.technique].join(' ').toLocaleLowerCase();
    return words.every((word) => searchable.includes(word));
  });
  if ($('#sort').value === 'name') visible.sort((a, b) => nameOrder.compare(a.title, b.title));
  return visible;
}

function updateSelectedCategories() {
  const tags = $('#selected-categories');
  tags.hidden = !selectedCategories.size;
  categoryTrigger.querySelector('span').textContent = selectedCategories.size ? '筛选分类' : '全部分类';
  for (const option of $('#category-options').querySelectorAll('input')) {
    option.checked = selectedCategories.has(option.value);
  }
  tags.replaceChildren(...Array.from(selectedCategories, (category) => {
    const button = document.createElement('button');
    button.className = 'selected-category';
    button.type = 'button';
    const label = document.createElement('span');
    label.textContent = category || '未分类';
    const remove = document.createElement('span');
    remove.className = 'remove-category';
    remove.textContent = '×';
    remove.setAttribute('aria-hidden', 'true');
    button.setAttribute('aria-label', `移除分类：${label.textContent}`);
    button.append(label, remove);
    button.addEventListener('click', () => {
      selectedCategories.delete(category);
      updateSelectedCategories();
      renderCatalog();
      (tags.querySelector('button') || categoryTrigger).focus({ preventScroll: true });
    });
    return button;
  }));
}

function filterCategoryOptions() {
  const entries = $('#category-options').children;
  const query = categoryQuery.value.trim().toLocaleLowerCase();
  let visible = 0;
  for (const entry of entries) {
    entry.hidden = !entry.textContent.toLocaleLowerCase().includes(query);
    if (!entry.hidden) visible++;
  }
  const empty = $('#category-empty');
  empty.hidden = visible > 0;
  empty.textContent = entries.length ? '没有匹配的分类。' : '暂无分类。';
}

function renderCategories() {
  const categories = [...new Set(cards.map(({ category }) => category))]
    .sort((a, b) => Number(!a) - Number(!b) || nameOrder.compare(a, b));
  for (const category of selectedCategories) {
    if (!categories.includes(category)) selectedCategories.delete(category);
  }
  categoryQuery.closest('.category-search').hidden = categories.length < 7;
  if (categories.length < 7) categoryQuery.value = '';
  $('#category-options').replaceChildren(...categories.map((category) => {
    const row = document.createElement('label');
    row.className = 'category-option';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = category;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selectedCategories.add(category);
      else selectedCategories.delete(category);
      updateSelectedCategories();
      renderCatalog();
    });
    const check = document.createElement('span');
    check.className = 'category-check';
    check.setAttribute('aria-hidden', 'true');
    row.append(checkbox, check, document.createTextNode(category || '未分类'));
    return row;
  }));
  updateSelectedCategories();
  filterCategoryOptions();
}

function renderCards(target, visible) {
  const fragment = document.createDocumentFragment();
  for (const card of visible) {
    const element = $('#card-template').content.cloneNode(true);
    const button = element.querySelector('.card');
    button.dataset.card = card.id;
    button.setAttribute('aria-pressed', String(card.id === selectedId));
    const category = card.category || '未分类';
    button.querySelector('strong').textContent = card.title;
    button.querySelector('.card-tag').textContent = category;
    const meta = button.querySelector('small');
    meta.textContent = [card.edition, card.technique].filter(Boolean).join(' · ');
    meta.hidden = !meta.textContent;
    button.dataset.tipKind = 'card';
    button.dataset.tipTitle = card.title;
    button.dataset.tipPlacement = 'side';
    button.dataset.tip = [
      card.subtitle,
      `分类 · ${category}`,
      card.edition && `编号 · ${card.edition}`,
      card.technique && `材质 · ${card.technique}`,
      card.description && `\n${card.description}`,
    ].filter(Boolean).join('\n');
    appendArt(button.querySelector('.card-art'), card);
    button.addEventListener('click', () => {
      selectCard(card, { share: true });
      if (target === 'catalog-cards') {
        renderQuickCards();
        catalog.close();
        if (matchMedia('(max-width: 900px)').matches) $('.preview').scrollIntoView({ block: 'start' });
      } else {
        for (const option of $('#cards').children) option.setAttribute('aria-pressed', String(option === button));
      }
    });
    fragment.append(element);
  }
  $(`#${target}`).replaceChildren(fragment);
}

function renderQuickCards() {
  const visible = cards.slice(0, quickLimit);
  if (selectedId && !visible.some((card) => card.id === selectedId)) {
    const selected = cards.find((card) => card.id === selectedId);
    if (selected) visible.unshift(selected);
    if (visible.length > quickLimit) visible.pop();
  }
  renderCards('cards', visible);
  $('#count').textContent = cards.length > quickLimit ? `${visible.length} / ${cards.length} 张` : `${cards.length} 张`;
  const empty = $('#empty');
  empty.hidden = visible.length > 0;
  if (!visible.length) empty.textContent = '暂无卡片。';
}

function renderCatalog() {
  const visible = filteredCards();
  renderCards('catalog-cards', visible);
  $('#catalog-count').textContent = `${visible.length} 张`;
  const empty = $('#catalog-empty');
  empty.hidden = visible.length > 0;
  empty.textContent = cards.length ? '没有找到匹配的卡片。' : '暂无卡片。';
  $('#catalog-scroll').scrollTop = 0;
}

async function syncLibrary(refreshRequested = false) {
  if (fetching) return;
  fetching = true;
  const refresh = $('#refresh');
  refresh.disabled = true;
  try {
    const response = await fetch('/api/cards.json', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const next = await response.json();
    const signature = JSON.stringify(next.cards);
    if (signature !== librarySignature || refreshRequested) {
      librarySignature = signature;
      cards = next.cards;
      renderCategories();
      const requested = selectedId ?? new URLSearchParams(window.location.search).get('card');
      selectCard(cards.find((card) => card.id === requested) ?? cards[0], { reload: refreshRequested });
      renderQuickCards();
      if (catalog.open) renderCatalog();
    }
    if (refreshRequested) window.Toast.success(`卡库已刷新 · ${cards.length} 张`, { id: 'library-refresh', position: 'top-right' });
  } catch {
    if (librarySignature === undefined) {
      $('#empty').textContent = '暂时无法读取卡库，请稍后刷新。';
      $('#preview-empty').textContent = '卡片暂时无法载入。';
    }
    if (refreshRequested) window.Toast.error('刷新失败，请稍后重试。', { id: 'library-refresh', position: 'top-right' });
  } finally {
    refresh.disabled = false;
    fetching = false;
  }
}

function showCommunity(title, instructions, codes) {
  $('#community-title').textContent = title;
  $('#community-instructions').textContent = instructions;
  $('#community-codes').replaceChildren(...codes.map(({ image, label }) => {
    const figure = document.createElement('figure');
    const code = new Image();
    code.alt = `${label}二维码`;
    code.src = image;
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(code, caption);
    return figure;
  }));
  communityDialog.showModal();
}

async function loadCommunity() {
  try {
    const response = await fetch('/api/community.json');
    if (!response.ok) return;
    const { support, qq } = await response.json();
    supportButton.hidden = !support.length;
    joinButton.hidden = !qq;
    supportButton.onclick = () => showCommunity('打赏', '使用对应的 App 扫码打赏。', support);
    joinButton.onclick = () => showCommunity('加入 QQ 群', '打开手机 QQ，扫一扫加入群聊。', [qq]);
  } catch {
    // A community request should never prevent the card library from loading.
  }
}

$('#close-community').addEventListener('click', () => communityDialog.close());
communityDialog.addEventListener('click', (event) => {
  if (event.target === communityDialog) communityDialog.close();
});
$('#refresh').addEventListener('click', () => {
  syncLibrary(true);
  loadCommunity();
});
$('#browse').addEventListener('click', () => {
  renderCatalog();
  catalog.showModal();
  $('#close-catalog').focus({ preventScroll: true });
});
$('#close-catalog').addEventListener('click', () => catalog.close());
catalog.addEventListener('click', (event) => {
  if (event.target === catalog) catalog.close();
});
function placeCategoryMenu() {
  const rect = categoryTrigger.getBoundingClientRect();
  const width = Math.min(280, innerWidth - 16);
  const below = innerHeight - rect.bottom - 14;
  const above = rect.top - 14;
  const up = below < 230 && above > below;
  Object.assign(categoryMenu.style, {
    width: `${width}px`,
    left: `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`,
    top: up ? 'auto' : `${rect.bottom + 6}px`,
    bottom: up ? `${innerHeight - rect.top + 6}px` : 'auto',
    maxHeight: `${Math.min(306, up ? above : below)}px`,
  });
}
categoryMenu.addEventListener('beforetoggle', (event) => {
  const open = event.newState === 'open';
  categoryTrigger.setAttribute('aria-expanded', String(open));
  if (open) placeCategoryMenu();
  else {
    categoryQuery.value = '';
    filterCategoryOptions();
  }
});
categoryQuery.addEventListener('input', filterCategoryOptions);
catalog.addEventListener('close', () => {
  if (categoryMenu.matches(':popover-open')) categoryMenu.hidePopover();
});
const clearSearch = $('#clear-search');
function updateSearch() {
  clearSearch.hidden = !search.value;
  renderCatalog();
}
search.addEventListener('input', updateSearch);
clearSearch.addEventListener('click', () => {
  search.value = '';
  updateSearch();
  search.focus();
});
$('#sort').addEventListener('change', renderCatalog);
function syncViewerViewport() {
  frame?.contentWindow?.postMessage({ type: 'ruic:viewport', height: window.innerHeight }, window.location.origin);
}
window.addEventListener('resize', syncViewerViewport);
window.addEventListener('resize', () => {
  if (categoryMenu.matches(':popover-open')) placeCategoryMenu();
});
window.addEventListener('message', (event) => {
  if (!frame || event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
  const { type, height } = event.data ?? {};
  if (type === 'ruic:viewer-height' && Number.isFinite(height) && height > 0 && height <= 5000) {
    frame.style.height = `${Math.ceil(height)}px`;
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncLibrary(); });
syncLibrary();
loadCommunity();
