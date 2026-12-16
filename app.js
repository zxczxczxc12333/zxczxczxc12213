'use strict';
/* в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
   РЃР»РєР° вЂ” Mini App
   в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ */

const tg = window.Telegram?.WebApp;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function emojiIcon(name, className = 'emoji-icon') {
  return `<svg class="${className}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="#emoji-${name}"></use></svg>`;
}

const state = {
  chatId: 0,
  groupSig: '',
  ornaments: [],
  top: [],
  me: null,
  stats: { total: 0, likes: 0, authors: 0 },
  initData: '',
  view: 'tree'
};

// Защита от повторных кликов, пока запрос лайка выполняется.
const pendingLikes = new Set();

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Telegram init в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function initTelegram() {
  if (!tg) {
    document.documentElement.classList.add('no-glass');
    return;
  }
  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();
    tg.enableClosingConfirmation?.();

    // Дизайн приложения всегда остаётся в тёмной теме — независимо от темы Telegram.
    const scheme = 'dark';
    document.documentElement.dataset.theme = scheme;
    tg.setHeaderColor?.('#05060c');
    tg.setBackgroundColor?.('#05060c');

    state.initData = tg.initData || '';

    const params = new URLSearchParams(location.search);
    const signedGroup = /^chat_(-\d+)_([a-f0-9]{24})$/i.exec(tg.initDataUnsafe?.start_param || '');
    const unsafeChat = tg.initDataUnsafe?.chat;
    if (signedGroup) {
      state.chatId = Number(signedGroup[1]);
      state.groupSig = signedGroup[2];
    } else if (unsafeChat && unsafeChat.id < 0) {
      // Р·Р°РїСѓСЃРє РёР· РіСЂСѓРїРїС‹: РіСЂСѓРїРїР° РїСЂРёС…РѕРґРёС‚ РІ РїРѕРґРїРёСЃР°РЅРЅРѕРј initData.chat
      state.chatId = unsafeChat.id;
      state.groupSig = '';
    } else {
      state.chatId = Number(params.get('group') || 0);
      state.groupSig = params.get('sig') || '';
    }
  } catch (e) {
    console.warn('tg init', e);
  }
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Haptics в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
const haptic = {
  light() { try { tg?.HapticFeedback?.impactOccurred('light'); } catch {} },
  soft() { try { tg?.HapticFeedback?.impactOccurred('soft'); } catch {} },
  medium() { try { tg?.HapticFeedback?.impactOccurred('medium'); } catch {} },
  success() { try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {} },
  error() { try { tg?.HapticFeedback?.notificationOccurred('error'); } catch {} },
  select() { try { tg?.HapticFeedback?.selectionChanged(); } catch {} }
};

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ API в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.initData) headers['X-Init-Data'] = state.initData;

  const url = new URL(path, location.origin);
  if (state.chatId && state.groupSig) {
    url.searchParams.set('group', String(state.chatId));
    url.searchParams.set('sig', state.groupSig);
  }
  if (opts.body && typeof opts.body === 'string') {
    try {
      const body = JSON.parse(opts.body);
      if (state.chatId && state.groupSig) {
        body.groupId = state.chatId;
        body.groupSig = state.groupSig;
      }
      opts = { ...opts, body: JSON.stringify(body) };
    } catch {}
  }

  const res = await fetch(url, { ...opts, headers });
  if (!res.ok) {
    let payload = null;
    try { payload = await res.json(); } catch {}
    const err = new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return res.json();
}

async function loadTree() {
  const data = await api(`/api/tree?chat=${state.chatId}`);
  state.ornaments = data.ornaments || [];
  state.top = data.top || [];
  state.me = data.me;
  state.stats = data.stats || state.stats;
  renderTree();
  renderTop();
  renderProfile();
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Toast в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
let toastTimer;
function toast(msg, iconName = null) {
  const el = $('#toast');
  el.innerHTML = iconName
    ? `${emojiIcon(iconName, 'emoji-icon toast-emoji')} ${escapeHtml(msg)}`
    : escapeHtml(msg);
  el.classList.add('is-open');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-open'), 2600);
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РќР°РІРёРіР°С†РёСЏ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
const TITLES = { tree: 'Ёлка', top: 'Топ', profile: 'Профиль' };

function setView(name) {
  state.view = name;
  $$('.seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === name));
  $$('.tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === name));
  $('#navTitle').textContent = TITLES[name] || 'Ёлка';

  const idx = ['tree', 'top', 'profile'].indexOf(name);
  const thumb = $('#segThumb');
  if (thumb) thumb.style.transform = `translateX(${idx * 100}%)`;

  haptic.select();
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РћС‚СЂРёСЃРѕРІРєР° С‘Р»РєРё в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
/* РџРѕР·РёС†РёРё РІ РєРѕРѕСЂРґРёРЅР°С‚Р°С… СЂРµР°Р»СЊРЅРѕР№ С‘Р»РєРё 900Г—1350 вЂ” СЃРѕРІРїР°РґР°СЋС‚ СЃ СЃРµСЂРІРµСЂРЅС‹Рј СЂРµРЅРґРµСЂРѕРј. */
const SLOTS = [
  [450, 250], [380, 300], [520, 300],
  [330, 395], [450, 380], [575, 395],
  [300, 490], [400, 475], [510, 478], [615, 492],
  [275, 570], [380, 565], [470, 590], [560, 568], [645, 575],
  [255, 650], [355, 645], [455, 668], [555, 648], [680, 655],
  [235, 730], [340, 725], [450, 748], [560, 728], [655, 732],
  [215, 810], [325, 805], [440, 828], [550, 808], [685, 812],
  [195, 890], [305, 885], [425, 908], [540, 888], [665, 892]
];

const slotScale = (y) => 0.66 + Math.max(0, Math.min(1, (y - 250) / 660)) * 0.30;

function renderTree() {
  const layer = $('#ornamentLayer');
  layer.innerHTML = '';

  state.ornaments.forEach((o, i) => {
    const [sx, sy] = SLOTS[(o.slot ?? i) % SLOTS.length];
    const scale = slotScale(sy);

    const el = document.createElement('button');
    el.className = 'orn';
    el.type = 'button';
    el.dataset.id = o.id;
    el.style.left = `${(sx / 900) * 100}%`;
    el.style.top = `${(sy / 1350) * 100}%`;
    el.style.width = `${((78 * scale) / 900) * 100}%`;
    el.style.aspectRatio = '1';
    el.style.setProperty('--d', `${(i % 7) * 0.35}s`);

    const img = document.createElement('img');
    img.src = o.imageUrl;
    img.alt = o.author.name;
    img.loading = 'lazy';
    el.appendChild(img);

    if (o.likes > 0) {
      const badge = document.createElement('span');
      badge.className = 'orn-likes';
      badge.innerHTML = `${emojiIcon('heart', 'emoji-icon emoji-inline')} ${o.likes}`;
      el.appendChild(badge);
    }

    el.addEventListener('click', () => openDetail(o.id));
    layer.appendChild(el);
  });

  $('#treeStats').innerHTML =
    `<span><b>${state.stats.total}</b> украшений</span>` +
    `<span><b>${state.stats.likes}</b> лайков</span>` +
    `<span><b>${state.stats.authors}</b> участников</span>`;

  const addBtn = $('#addBtn');
  if (state.me && !state.me.canCreate) {
    addBtn.disabled = true;
    addBtn.innerHTML = '<svg viewBox="0 0 24 24" class="ico"><path d="M20 6L9 17l-5-5"/></svg> Твоя игрушка уже на ёлке';
  } else {
    addBtn.disabled = false;
    addBtn.innerHTML = '<svg viewBox="0 0 24 24" class="ico"><path d="M12 5v14M5 12h14"/></svg> Добавить украшение';
  }
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РўРѕРї в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function renderTop() {
  const list = $('#topList');
  if (!state.top.length) {
    list.innerHTML = `<div class="empty glass" style="border-radius:var(--r-card)"><span class="big">${emojiIcon('star')}</span>Пока пусто. Повесь первое украшение — и оно станет лидером.</div>`;
    return;
  }

  list.innerHTML = '';
  state.top.forEach((o, i) => {
    const item = document.createElement('div');
    item.className = 'top-item glass';
    item.innerHTML = `
      <span class="top-rank">${i + 1}</span>
      <img class="top-thumb" src="${o.imageUrl}" alt="${escapeHtml(o.author.name)}" loading="lazy" />
      <div class="top-info">
        <strong>${escapeHtml(o.author.name)}</strong>
        <span>${formatDate(o.createdAt)}</span>
      </div>
      <button type="button" class="like-btn ${o.liked ? 'is-liked' : ''}" data-like="${o.id}" ${pendingLikes.has(Number(o.id)) ? 'disabled' : ''}>
        <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.6C19 15.6 12 20 12 20z"/></svg>
        <span>${o.likes}</span>
      </button>`;
    item.addEventListener('click', (e) => {
      if (e.target.closest('[data-like]')) return;
      openDetail(o.id);
    });
    list.appendChild(item);
  });

  $$('[data-like]', list).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLike(Number(btn.dataset.like), btn);
    });
  });
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РџСЂРѕС„РёР»СЊ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function renderProfile() {
  const me = state.me;
  if (!me) {
    $('#profileName').textContent = 'Гость';
    $('#profileHandle').textContent = 'Войди через Telegram';
    return;
  }

  $('#profileName').textContent = me.name;
  $('#profileHandle').textContent = me.username ? `@${me.username}` : `ID ${me.tgId}`;
  $('#profileAvatar').innerHTML = emojiIcon(emojiFor(me.name));

  $('#statOrn').textContent = me.ornaments.length;
  $('#statLikes').textContent = me.totalLikes;
  $('#statTotal').textContent = state.stats.total;

  const grid = $('#myGrid');
  if (!me.ornaments.length) {
    grid.innerHTML = `<div class="empty glass" style="border-radius:var(--r-card);grid-column:1/-1"><span class="big">${emojiIcon('palette')}</span>Ты ещё не нарисовал игрушку.<br>Нажми «Добавить украшение».</div>`;
    return;
  }

  grid.innerHTML = '';
  me.ornaments.forEach((o) => {
    const card = document.createElement('div');
    card.className = 'my-card glass';
    card.innerHTML = `<img src="${o.imageUrl}" alt="" loading="lazy" />`;
    card.addEventListener('click', () => openDetail(o.id));
    grid.appendChild(card);
  });
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Р›Р°Р№РєРё в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function syncLikeState(id, liked, likes) {
  const nextLikes = Math.max(0, Number(likes) || 0);
  const lists = [state.ornaments, state.top, state.me?.ornaments || []];
  let previousLikes = null;

  for (const list of lists) {
    for (const ornament of list) {
      if (Number(ornament.id) !== Number(id)) continue;
      if (previousLikes === null) previousLikes = Number(ornament.likes) || 0;
      ornament.likes = nextLikes;
      ornament.liked = Boolean(liked);
    }
  }

  if (previousLikes !== null) {
    state.stats.likes = Math.max(0, (Number(state.stats.likes) || 0) + nextLikes - previousLikes);
  }
}

async function toggleLike(id, btn) {
  if (pendingLikes.has(Number(id))) return false;

  const known = [state.ornaments, state.top, state.me?.ornaments || []]
    .flat()
    .find((ornament) => Number(ornament.id) === Number(id));
  const previousLiked = Boolean(known?.liked);
  const previousLikes = Number(known?.likes) || 0;
  const optimisticLiked = !previousLiked;
  const optimisticLikes = Math.max(0, previousLikes + (optimisticLiked ? 1 : -1));
  const heartRect = btn?.getBoundingClientRect?.();

  pendingLikes.add(Number(id));
  if (known) {
    syncLikeState(id, optimisticLiked, optimisticLikes);
    renderTree();
    renderTop();
    renderProfile();
  }

  try {
    let result;
    try {
      result = await api(`/api/ornaments/${id}/like`, { method: 'POST' });
    } catch (error) {
      if (known) {
        syncLikeState(id, previousLiked, previousLikes);
        renderTree();
        renderTop();
        renderProfile();
      }
      haptic.error();
      toast('Не удалось поставить лайк');
      return false;
    }

    syncLikeState(id, Boolean(result.liked), Number(result.likes));
    if (result.liked) {
      haptic.success();
      if (heartRect) spawnHearts({ getBoundingClientRect: () => heartRect });
    } else {
      haptic.light();
    }

    // Сразу показываем ответ сервера, затем обновляем весь топ, чтобы пересчитать места.
    renderTree();
    renderTop();
    renderProfile();

    try {
      await loadTree();
    } catch (error) {
      console.warn('Не удалось обновить топ после лайка:', error);
    }
    return true;
  } finally {
    pendingLikes.delete(Number(id));
    renderTop();
  }
}

function spawnHearts(anchor) {
  const rect = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0 };
  for (let i = 0; i < 7; i++) {
    const h = document.createElement('span');
    h.className = 'heart-particle';
    h.innerHTML = emojiIcon('heart');
    h.style.left = `${rect.left + rect.width / 2}px`;
    h.style.top = `${rect.top}px`;
    document.body.appendChild(h);

    const dx = (Math.random() - 0.5) * 90;
    const dy = -60 - Math.random() * 70;

    h.animate(
      [
        { transform: 'translate(-50%, 0) scale(0.6)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.5}px), ${dy * 0.6}px) scale(1.1)`, opacity: 1, offset: 0.4 },
        { transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(0.7)`, opacity: 0 }
      ],
      { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    ).onfinish = () => h.remove();
  }
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Р”РµС‚Р°Р»СЊРЅР°СЏ РєР°СЂС‚РѕС‡РєР° в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function openDetail(id) {
  const o = state.ornaments.find((x) => x.id === id) || state.top.find((x) => x.id === id) || state.me?.ornaments.find((x) => x.id === id);
  if (!o) return;

  const mine = state.me && o.author.username === state.me.username;
  const body = $('#detailBody');
  body.innerHTML = `
    <div class="detail-top">
      <img class="detail-img" src="${o.imageUrl}" alt="" />
      <div class="detail-info">
        <h3>${escapeHtml(o.author.name)}</h3>
        <p>${formatDate(o.createdAt)} · ${emojiIcon('heart', 'emoji-icon emoji-inline')} ${o.likes}</p>
      </div>
    </div>
    <div class="detail-actions">
      <button class="btn-secondary" id="detailLike">
        <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.6C19 15.6 12 20 12 20z"/></svg>
        ${o.liked ? 'Убрать лайк' : 'Нравится'}
      </button>
      ${mine ? '<button class="btn-secondary btn-danger" id="detailDelete">Удалить</button>' : ''}
    </div>`;

  $('#detailLike').addEventListener('click', async (e) => {
    const changed = await toggleLike(o.id, e.currentTarget);
    if (changed) closeDetail();
  });

  const del = $('#detailDelete');
  if (del) {
    del.addEventListener('click', async () => {
      try {
        await api(`/api/ornaments/${o.id}`, { method: 'DELETE' });
        haptic.success();
        closeDetail();
        toast('Украшение снято с ёлки');
        await loadTree();
      } catch {
        haptic.error();
        toast('Не удалось удалить');
      }
    });
  }

  $('#detailSheet').classList.add('is-open');
  $('#detailBackdrop').classList.add('is-open');
  $('#detailSheet').setAttribute('aria-hidden', 'false');
  haptic.light();
}

function closeDetail() {
  $('#detailSheet').classList.remove('is-open');
  $('#detailBackdrop').classList.remove('is-open');
  $('#detailSheet').setAttribute('aria-hidden', 'true');
}

/* в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
   Р Р•Р”РђРљРўРћР 
   в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ */

const editor = {
  canvas: null,
  ctx: null,
  preview: null,
  previewCtx: null,
  drawing: false,
  tool: 'brush',
  color: '#FF3B30',
  size: 14,
  shape: 'ball',
  history: [],
  future: [],
  lastX: 0,
  lastY: 0,
  hasMarks: false
};

const PALETTE = [
  '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#007AFF', '#5AC8FA',
  '#AF52DE', '#FF2D55', '#FFFFFF', '#1C1C1E', '#8E8E93', '#A2845E'
];

function initEditor() {
  editor.canvas = $('#paintCanvas');
  editor.ctx = editor.canvas.getContext('2d', { willReadFrequently: true });
  editor.preview = $('#shapePreview');
  editor.previewCtx = editor.preview.getContext('2d');
  resetCanvas();

  const palette = $('#palette');
  PALETTE.forEach((c, i) => {
    const sw = document.createElement('button');
    sw.className = `swatch${i === 0 ? ' is-active' : ''}`;
    sw.style.background = c;
    sw.dataset.color = c;
    sw.setAttribute('aria-label', c);
    sw.addEventListener('click', () => {
      editor.color = c;
      editor.tool = 'brush';
      $$('.swatch').forEach((s) => s.classList.toggle('is-active', s === sw));
      $$('.tool[data-tool]').forEach((t) => t.classList.toggle('is-active', t.dataset.tool === 'brush'));
      haptic.select();
    });
    palette.appendChild(sw);
  });

  // СЂРёСЃРѕРІР°РЅРёРµ
  const pos = (e) => {
    const r = editor.canvas.getBoundingClientRect();
    const t = e.touches?.[0] ?? e;
    return {
      x: ((t.clientX - r.left) / r.width) * editor.canvas.width,
      y: ((t.clientY - r.top) / r.height) * editor.canvas.height
    };
  };

    const start = (e) => {
    e.preventDefault();
    pushHistory();
    editor.drawing = true;
    const p = pos(e);
    editor.lastX = p.x;
    editor.lastY = p.y;

    if (editor.tool === 'fill') {
      fillOrnamentBody(editor.color);
      editor.drawing = false;
      markUsed();
      return;
    }
    drawDot(p.x, p.y);
    markUsed();
  };

  const move = (e) => {
    if (!editor.drawing) return;
    e.preventDefault();
    const p = pos(e);
    drawLine(editor.lastX, editor.lastY, p.x, p.y);
    editor.lastX = p.x;
    editor.lastY = p.y;
  };

  const end = () => { editor.drawing = false; };

  editor.canvas.addEventListener('pointerdown', start);
  editor.canvas.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);

  // РёРЅСЃС‚СЂСѓРјРµРЅС‚С‹
  $$('.tool[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editor.tool = btn.dataset.tool;
      $$('.tool[data-tool]').forEach((t) => t.classList.toggle('is-active', t === btn));
      haptic.select();
    });
  });

  $('#photoUpload').addEventListener('click', () => $('#photoInput').click());
  $('#photoInput').addEventListener('change', (event) => {
    const file = event.currentTarget.files?.[0];
    if (file) loadPhotoFile(file);
    event.currentTarget.value = '';
  });

  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#clearBtn').addEventListener('click', () => {
    pushHistory();
    resetCanvas();
    editor.hasMarks = false;
    haptic.medium();
  });

  const slider = $('#brushSize');
  slider.addEventListener('input', () => {
    editor.size = Number(slider.value);
    $('#brushValue').textContent = slider.value;
  });

  // С„РѕСЂРјС‹
  $$('.shape-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushHistory();
      editor.shape = btn.dataset.shape;
      $$('.shape-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      drawBaseShape(editor.shape);
      haptic.select();
    });
  });
}

function loadPhotoFile(file) {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowedTypes.has(file.type)) {
    toast('Выбери фото в формате JPG, PNG или WebP');
    haptic.error();
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    toast('Фото слишком большое — максимум 12 МБ');
    haptic.error();
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();

  image.onload = () => {
    try {
      pushHistory();
      const canvasSize = editor.canvas.width;
      const scale = Math.max(canvasSize / image.naturalWidth, canvasSize / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      const x = (canvasSize - width) / 2;
      const y = (canvasSize - height) / 2;

      editor.ctx.clearRect(0, 0, canvasSize, canvasSize);
      editor.ctx.drawImage(image, x, y, width, height);
      editor.hasMarks = true;
      markUsed();
      editor.tool = 'brush';
      $('.tool[data-tool]').forEach((tool) => tool.classList.toggle('is-active', tool.dataset.tool === 'brush'));
      haptic.success();
      toast('Фото загружено — можешь дорисовать');
    } catch (error) {
      console.error('[editor] photo import:', error);
      toast('Не удалось обработать фото');
      haptic.error();
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    toast('Не удалось открыть это фото');
    haptic.error();
  };

  image.src = objectUrl;
}

function resetCanvas() {
  editor.ctx.clearRect(0, 0, editor.canvas.width, editor.canvas.height);
  editor.history.length = 0;
  editor.future.length = 0;
  drawBaseShape(editor.shape);
}

function drawBaseShape(shape) {
  const ctx = editor.previewCtx;
  const canvas = editor.preview;
  if (!ctx || !canvas) return;
  const W = canvas.width, H = canvas.height;
  const cx = W / 2, cy = H / 2;

  ctx.clearRect(0, 0, W, H);
  ctx.save();

  if (shape === 'ball') {
    const g = ctx.createRadialGradient(cx - 60, cy - 70, 20, cx, cy, W * 0.44);
    g.addColorStop(0, 'rgba(255,255,255,0.96)');
    g.addColorStop(0.55, 'rgba(240,244,255,0.92)');
    g.addColorStop(1, 'rgba(206,220,245,0.96)');
    ctx.beginPath();
    ctx.arc(cx, cy, W * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Р±Р»РёРє
    ctx.beginPath();
    ctx.ellipse(cx - W * 0.13, cy - H * 0.16, W * 0.10, H * 0.07, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  } else if (shape === 'star') {
    const R = W * 0.46, r = W * 0.20;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
    g.addColorStop(0, 'rgba(255,252,235,0.97)');
    g.addColorStop(1, 'rgba(255,225,170,0.95)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (shape === 'snowflake') {
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(240,250,255,0.96)';
    ctx.lineCap = 'round';
    ctx.lineWidth = W * 0.035;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((Math.PI / 3) * i);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -W * 0.44);
      ctx.stroke();
      // РІРµС‚РѕС‡РєРё
      ctx.beginPath();
      ctx.moveTo(0, -W * 0.26);
      ctx.lineTo(W * 0.11, -W * 0.36);
      ctx.moveTo(0, -W * 0.26);
      ctx.lineTo(-W * 0.11, -W * 0.36);
      ctx.stroke();
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else if (shape === 'bell') {
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.30, cy + W * 0.26);
    ctx.bezierCurveTo(cx - W * 0.30, cy - W * 0.28, cx - W * 0.15, cy - W * 0.40, cx, cy - W * 0.42);
    ctx.bezierCurveTo(cx + W * 0.15, cy - W * 0.40, cx + W * 0.30, cy - W * 0.28, cx + W * 0.30, cy + W * 0.26);
    ctx.closePath();
    const g = ctx.createLinearGradient(cx - W * 0.3, cy - W * 0.4, cx + W * 0.3, cy + W * 0.26);
    g.addColorStop(0, 'rgba(255,250,235,0.97)');
    g.addColorStop(1, 'rgba(246,214,150,0.95)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy + W * 0.33, W * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,225,170,0.98)';
    ctx.fill();
  }

  ctx.restore();
}

function drawDot(x, y) {
  const { ctx } = editor;
  ctx.save();
  ctx.globalCompositeOperation = editor.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.fillStyle = editor.color;
  ctx.beginPath();
  ctx.arc(x, y, editor.size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLine(x1, y1, x2, y2) {
  const { ctx } = editor;
  ctx.save();
  ctx.globalCompositeOperation = editor.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = editor.color;
  ctx.lineWidth = editor.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

/** Р—Р°Р»РёРІРєР°: РєСЂР°СЃРёРј С‚РµР»Рѕ РІС‹Р±СЂР°РЅРЅРѕР№ С„РѕСЂРјС‹ РїРѕРґ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёРј СЂРёСЃСѓРЅРєРѕРј. */
function fillOrnamentBody(color) {
  const { canvas } = editor;
  const W = canvas.width, cx = W / 2, cy = W / 2;
  const layer = document.createElement('canvas');
  layer.width = W; layer.height = W;
  const lc = layer.getContext('2d');
  lc.fillStyle = color;

  if (editor.shape === 'star') {
    const R = W * 0.46, r = W * 0.20;
    lc.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(ang) * rad, y = cy + Math.sin(ang) * rad;
      i === 0 ? lc.moveTo(x, y) : lc.lineTo(x, y);
    }
    lc.closePath();
    lc.fill();
  } else if (editor.shape === 'bell') {
    lc.beginPath();
    lc.moveTo(cx - W * 0.30, cy + W * 0.26);
    lc.bezierCurveTo(cx - W * 0.30, cy - W * 0.28, cx - W * 0.15, cy - W * 0.40, cx, cy - W * 0.42);
    lc.bezierCurveTo(cx + W * 0.15, cy - W * 0.40, cx + W * 0.30, cy - W * 0.28, cx + W * 0.30, cy + W * 0.26);
    lc.closePath();
    lc.fill();
    lc.beginPath();
    lc.arc(cx, cy + W * 0.33, W * 0.06, 0, Math.PI * 2);
    lc.fill();
  } else if (editor.shape === 'snowflake') {
    lc.save();
    lc.translate(cx, cy);
    lc.strokeStyle = color;
    lc.lineCap = 'round';
    lc.lineWidth = W * 0.035;
    for (let i = 0; i < 6; i++) {
      lc.save();
      lc.rotate((Math.PI / 3) * i);
      lc.beginPath();
      lc.moveTo(0, 0);
      lc.lineTo(0, -W * 0.44);
      lc.stroke();
      lc.beginPath();
      lc.moveTo(0, -W * 0.26);
      lc.lineTo(W * 0.11, -W * 0.36);
      lc.moveTo(0, -W * 0.26);
      lc.lineTo(-W * 0.11, -W * 0.36);
      lc.stroke();
      lc.restore();
    }
    lc.restore();
  } else {
    lc.beginPath();
    lc.arc(cx, cy, W * 0.44, 0, Math.PI * 2);
    lc.fill();
  }

  const ctx = editor.ctx;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

function floodFill(x, y, hex) {
  const { ctx, canvas } = editor;
  const W = canvas.width, H = canvas.height;
  if (x < 0 || y < 0 || x >= W || y >= H) return;

  const img = ctx.getImageData(0, 0, W, H);
  const data = img.data;
  const idx = (y * W + x) * 4;

  const target = [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
  const rgb = hexToRgb(hex);
  const fill = [rgb.r, rgb.g, rgb.b, 255];

  if (target.every((v, i) => Math.abs(v - fill[i]) < 8)) return;

  const tol = 40;
  const match = (i) =>
    Math.abs(data[i] - target[0]) < tol &&
    Math.abs(data[i + 1] - target[1]) < tol &&
    Math.abs(data[i + 2] - target[2]) < tol &&
    Math.abs(data[i + 3] - target[3]) < tol;

  const stack = [[x, y]];
  const seen = new Uint8Array(W * H);

  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
    const p = cy * W + cx;
    if (seen[p]) continue;
    seen[p] = 1;

    const i = p * 4;
    if (!match(i)) continue;

    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = 255;

    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }

  ctx.putImageData(img, 0, 0);
}

function hexToRgb(hex) {
  const v = hex.replace('#', '');
  const n = parseInt(v.length === 3 ? v.split('').map((c) => c + c).join('') : v, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function pushHistory() {
  try {
    editor.history.push(editor.ctx.getImageData(0, 0, editor.canvas.width, editor.canvas.height));
    if (editor.history.length > 25) editor.history.shift();
    editor.future.length = 0;
  } catch {}
}

function undo() {
  if (!editor.history.length) return;
  try {
    editor.future.push(editor.ctx.getImageData(0, 0, editor.canvas.width, editor.canvas.height));
    const snap = editor.history.pop();
    editor.ctx.putImageData(snap, 0, 0);
    haptic.light();
  } catch {}
}

function redo() {
  if (!editor.future.length) return;
  try {
    editor.history.push(editor.ctx.getImageData(0, 0, editor.canvas.width, editor.canvas.height));
    const snap = editor.future.pop();
    editor.ctx.putImageData(snap, 0, 0);
    haptic.light();
  } catch {}
}

function markUsed() {
  if (editor.hasMarks) return;
  editor.hasMarks = true;
  $('#canvasHint')?.classList.add('is-hidden');
}

function openEditor() {
  if (state.me && !state.me.canCreate) {
    toast('На этой ёлке у тебя уже есть игрушка');
    haptic.error();
    return;
  }
  $('#editorSheet').classList.add('is-open');
  $('#editorBackdrop').classList.add('is-open');
  $('#editorSheet').setAttribute('aria-hidden', 'false');
  haptic.medium();
}

function closeEditor() {
  $('#editorSheet').classList.remove('is-open');
  $('#editorBackdrop').classList.remove('is-open');
  $('#editorSheet').setAttribute('aria-hidden', 'true');
}

let saving = false;

async function saveOrnament() {
  if (saving) return;

  // РЅРµ РґР°С‘Рј СЃРѕС…СЂР°РЅРёС‚СЊ РїСѓСЃС‚РѕР№ С…РѕР»СЃС‚ (СЂР°РЅСЊС€Рµ СѓС…РѕРґРёР» Р±РµР»С‹Р№ РєРІР°РґСЂР°С‚-Р·Р°РіР»СѓС€РєР°)
  const px = editor.ctx.getImageData(0, 0, editor.canvas.width, editor.canvas.height).data;
  let painted = false;
  for (let i = 3; i < px.length; i += 4) {
    if (px[i] > 8) { painted = true; break; }
  }
  if (!painted) {
    haptic.error();
    toast('Сначала нарисуй игрушку или загрузи фото');
    return;
  }

  saving = true;

  const btn = $('#saveEdit');
  const original = btn.textContent;
  btn.textContent = 'Сохраняю…';

  try {
    const dataUrl = exportOrnament();

    const res = await api('/api/ornaments', {
      method: 'POST',
      body: JSON.stringify({ image: dataUrl, shape: editor.shape, chatId: state.chatId })
    });

    haptic.success();
    closeEditor();
    toast('Игрушка на ёлке!', 'tree');

    if (tg) {
      try { tg.HapticFeedback.notificationOccurred('success'); } catch {}
    }

    await loadTree();
    setView('tree');

    // СЃРѕРѕР±С‰Р°РµРј Р±РѕС‚Сѓ
    if (tg?.sendData) {
      try { tg.sendData(JSON.stringify({ type: 'ornament_created', id: res.ornament?.id })); } catch {}
    }
  } catch (e) {
    haptic.error();
    const msg = e.payload?.error === 'tree_full'
      ? `Ёлка заполнена: максимум ${SLOTS.length} игрушек`
      : e.status === 413 ? 'Изображение слишком большое — попробуй другое фото'
      : e.status === 409 ? 'У тебя уже есть игрушка на этой ёлке' : 'Не удалось сохранить игрушку';
    toast(msg);
  } finally {
    saving = false;
    btn.textContent = original;
  }
}

/** Р­РєСЃРїРѕСЂС‚: РѕР±СЂРµР·Р°РµРј РїРѕ СЃРѕРґРµСЂР¶РёРјРѕРјСѓ, РґР°С‘Рј РєРІР°РґСЂР°С‚, РїСЂРѕР·СЂР°С‡РЅС‹Р№ С„РѕРЅ. */
function exportOrnament() {
  const src = editor.canvas;
  const size = 512;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d');

  // РјР°СЃРєР° РІС‹Р±СЂР°РЅРЅРѕР№ С„РѕСЂРјС‹: РІСЃС‘ РІРЅРµ СЃРёР»СѓСЌС‚Р° вЂ” РїСЂРѕР·СЂР°С‡РЅРѕ
  ctx.save();
  const W = size, cx = size / 2, cy = size / 2;
  ctx.beginPath();
  if (editor.shape === 'star') {
    const R = W * 0.46, r = W * 0.20;
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(ang) * rad, y = cy + Math.sin(ang) * rad;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.clip();
  } else if (editor.shape === 'bell') {
    ctx.moveTo(cx - W * 0.30, cy + W * 0.26);
    ctx.bezierCurveTo(cx - W * 0.30, cy - W * 0.28, cx - W * 0.15, cy - W * 0.40, cx, cy - W * 0.42);
    ctx.bezierCurveTo(cx + W * 0.15, cy - W * 0.40, cx + W * 0.30, cy - W * 0.28, cx + W * 0.30, cy + W * 0.26);
    ctx.lineTo(cx + W * 0.36, cy + W * 0.30);
    ctx.lineTo(cx - W * 0.36, cy + W * 0.30);
    ctx.closePath();
    ctx.arc(cx, cy + W * 0.33, W * 0.09, 0, Math.PI * 2);
    ctx.clip();
  } else if (editor.shape !== 'snowflake') {
    ctx.arc(cx, cy, W * 0.46, 0, Math.PI * 2);
    ctx.clip();
  }
  ctx.drawImage(src, 0, 0, size, size);
  ctx.restore();
  return out.toDataURL('image/png');
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РЈС‚РёР»РёС‚С‹ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return 'только что';
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function emojiFor(name) {
  const icons = ['tree', 'snowman', 'reindeer', 'gift', 'bell', 'star', 'snowflake', 'sock'];
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return icons[h % icons.length];
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РЎРЅРµРі Рё РіРёСЂР»СЏРЅРґР° в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function initSnow() {
  const box = $('#snow');
  if (!box) return;
  const count = window.innerWidth < 420 ? 16 : 26;
  const frag = document.createDocumentFragment();

  for (let i = 0; i < count; i++) {
    const flake = document.createElement('i');
    flake.innerHTML = emojiIcon('snowflake', 'snow-glyph');
    flake.style.left = `${Math.random() * 100}%`;
    const flakeSize = 6 + Math.random() * 10;
    flake.style.width = `${flakeSize}px`;
    flake.style.height = `${flakeSize}px`;
    flake.style.animationDuration = `${12 + Math.random() * 16}s`;
    flake.style.animationDelay = `${-Math.random() * 20}s`;
    flake.style.setProperty('--dx', `${(Math.random() - 0.5) * 120}px`);
    frag.appendChild(flake);
  }
  box.appendChild(frag);
}

function initGarland() {
  const g = $('#garland');
  if (!g) return;
  const colors = ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#5AC8FA', '#AF52DE', '#FF2D55'];
  // РџСЂРѕС„РёР»СЊ СЃРёР»СѓСЌС‚Р° С‘Р»РєРё (Р·Р°РјРµСЂРµРЅ РїРѕ РєР°СЂС‚РёРЅРєРµ): y в†’ [left, right]
  const rows = [
    [250, 340, 565], [330, 300, 600], [410, 250, 640],
    [490, 215, 700], [570, 180, 745], [650, 150, 775],
    [730, 120, 800], [810, 100, 830], [890, 75, 845]
  ];
  let html = '';
  let i = 0;
  rows.forEach(([y, l, r]) => {
    for (let k = 0; k < 6; k++) {
      const f = (k + 0.5) / 6;
      const x = l + (r - l) * f;
      const yy = y + Math.sin(f * Math.PI * 2) * 12;
      const c = colors[i % colors.length];
      html += `<span class="light" style="left:${((x / 900) * 100).toFixed(2)}%;top:${((yy / 1350) * 100).toFixed(2)}%;
        background:${c};box-shadow:0 0 8px ${c},0 0 18px ${c}80;--dur:${(2 + (i % 5) * 0.4).toFixed(2)}s;--dl:${((i % 9) * 0.23).toFixed(2)}s"></span>`;
      i++;
    }
  });
  g.innerHTML = html;
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ Р‘Р»РёРє РїРѕ СЃС‚РµРєР»Сѓ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function initGlassSheen() {
  $$('.glass, .navbar, .tabbar').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    }, { passive: true });
  });
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РћРїСЂРµРґРµР»РµРЅРёРµ СЃР»Р°Р±РѕРіРѕ СѓСЃС‚СЂРѕР№СЃС‚РІР° в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
async function detectPerformance() {
  const cores = navigator.hardwareConcurrency || 2;
  const mem = navigator.deviceMemory || 4;

  if (cores <= 2 || mem <= 2) {
    document.documentElement.classList.add('lite-glass');
    return;
  }

  // РїСЂРѕСЃС‚РѕР№ FPS-С‚РµСЃС‚
  let frames = 0;
  const t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      frames++;
      if (performance.now() - t0 < 420) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  const fps = (frames / (performance.now() - t0)) * 1000;
  if (fps < 42) document.documentElement.classList.add('lite-glass');
}

/* в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ РРЅРёС†РёР°Р»РёР·Р°С†РёСЏ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ */
function bindEvents() {
  $$('.seg-btn').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $$('.tab-btn').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

  $('#addBtn').addEventListener('click', openEditor);
  $('#cancelEdit').addEventListener('click', () => { closeEditor(); haptic.light(); });
  $('#saveEdit').addEventListener('click', saveOrnament);
  $('#editorBackdrop').addEventListener('click', closeEditor);
  $('#detailBackdrop').addEventListener('click', closeDetail);

  $('#navBack').addEventListener('click', () => setView('tree'));

  $('#navAction').addEventListener('click', async () => {
    haptic.light();
    await loadTree();
    toast('Обновлено');
  });
}

async function boot() {
  initTelegram();
  initSnow();
  const garlandLayer = document.getElementById('garland');
  if (garlandLayer) garlandLayer.innerHTML = '';
  initEditor();
  bindEvents();
  initGlassSheen();

  detectPerformance();

  try {
    await loadTree();
  } catch (e) {
    if (e.status === 401) {
      toast('Открой приложение через Telegram');
      $('#ornamentLayer').innerHTML = '';
      $('#topList').innerHTML = `<div class="empty glass" style="border-radius:var(--r-card)"><span class="big">${emojiIcon('lock')}</span>Нужен вход через Telegram</div>`;
    } else {
      toast('Не удалось загрузить ёлку');
    }
  }
}

document.addEventListener('DOMContentLoaded', boot);