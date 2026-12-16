'use strict';

require('dotenv').config();

const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const db = require('./db');
const { validateInitData, verifyChatId } = require('./auth');
const { saveOrnamentImage, slotFor, SLOTS, DATA_DIR } = require('./render');
const botModule = require('./bot');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) throw new Error('BOT_TOKEN is required. Copy .env.example to .env and set the bot token.');
const PORT = Number(process.env.PORT || 3100);

// Repair duplicate slots left by older versions before accepting new ornaments.
const slotRepair = db.repairSlots(SLOTS.length);
if (slotRepair.repaired) console.log(`[db] исправлено занятых слотов: ${slotRepair.repaired}`);
if (slotRepair.overCapacity.length) {
  console.warn('[db] есть ёлки с количеством игрушек выше вместимости:', slotRepair.overCapacity);
}

const app = express();
app.use(express.json({ limit: '12mb' }));

/* ---------- CORS (Mini App живёт на том же домене, но пусть будет) ---------- */
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Init-Data');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

/* ---------- Статика ---------- */
// Не публикуем весь корень проекта: в нём находятся код бота, конфигурация и /data.
// Разрешены только файлы, которые реально нужны браузеру.
const PUBLIC_ROOT_FILES = new Set([
  '/',
  '/index.html',
  '/landing.html',
  '/styles.css',
  '/app.js',
  '/tree-web.webp',
  '/fonts/PressStart2P-Regular.ttf'
]);
const servePublicFile = express.static(__dirname, {
  etag: true,
  dotfiles: 'deny',
  index: 'index.html',
  setHeaders(res, filePath) {
    if (/\.(html|js|css)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
  }
});
app.use((req, res, next) => {
  if (!PUBLIC_ROOT_FILES.has(req.path)) return next();
  servePublicFile(req, res, next);
});

// Картинки игрушек остаются публичными: они используются в общей ёлке и профилях.
app.use('/media', express.static(path.join(DATA_DIR, 'ornaments'), { maxAge: '7d' }));

/* ---------- Аутентификация ---------- */
function auth(req, res, next) {
  const raw = req.get('X-Init-Data') || req.query.initData || '';
  const session = validateInitData(raw, BOT_TOKEN);

  if (!session) {
    if (process.env.ALLOW_INSECURE === '1') {
      req.user = db.upsertUser({ id: 999999, first_name: 'Локальный тест' });
      const testGroup = Number(req.query.group ?? req.body?.groupId ?? 0);
      const testSig = req.query.sig ?? req.body?.groupSig ?? '';
      if (testGroup && !verifyChatId(testGroup, testSig, BOT_TOKEN)) {
        return res.status(403).json({ error: 'invalid group signature' });
      }
      req.chatId = testGroup || Number(process.env.DEFAULT_GROUP_ID || 0) || 0;
      req.insecure = true;
      return next();
    }
    return res.status(401).json({ error: 'invalid initData' });
  }

  req.tgUser = session.user;
  req.user = db.upsertUser(session.user);

  const signedGroupId = Number(req.query.group ?? req.body?.groupId ?? 0);
  const signature = req.query.sig ?? req.body?.groupSig ?? '';

  if (signedGroupId) {
    if (!verifyChatId(signedGroupId, signature, BOT_TOKEN)) {
      return res.status(403).json({ error: 'invalid group signature' });
    }
    req.chatId = signedGroupId;
  } else {
    req.chatId = session.chatId || 0;
  }

  // Группа по умолчанию: одна ёлка на бота, если группа не указана явно.
  if (!req.chatId) {
    req.chatId = Number(process.env.DEFAULT_GROUP_ID || 0) || 0;
  }

  next();
}

/* ---------- Хелперы ---------- */

function ornamentView(row, viewerId) {
  const liked = viewerId
    ? Boolean(db.db.prepare('SELECT 1 AS y FROM likes WHERE ornament_id = ? AND user_id = ?').get(row.id, viewerId))
    : false;

  return {
    id: row.id,
    imageUrl: row.image_url,
    shape: row.shape,
    slot: row.slot,
    likes: row.likes ?? 0,
    liked,
    author: {
      tgId: null,
      name: [row.first_name, row.last_name].filter(Boolean).join(' ').trim() ||
        (row.username ? `@${row.username}` : 'Гость'),
      username: row.username ?? null
    },
    createdAt: row.created_at
  };
}

/* ---------- API ---------- */

app.get('/api/health', (_req, res) => res.json({ ok: true, uptime: process.uptime(), appUrl: botModule.state.appUrl }));
app.get('/g/:chatId/:sig', (req, res) => {
  const chatId = Number(req.params.chatId);
  if (!verifyChatId(chatId, req.params.sig, BOT_TOKEN)) return res.sendStatus(404);
  res.redirect(`/landing.html?group=${chatId}&sig=${encodeURIComponent(req.params.sig)}`);
});

/** Всё состояние ёлки: украшения, топ, профиль. */
app.get('/api/tree', auth, (req, res) => {
  const chatId = req.chatId;
  const rows = db.ornamentsByChat(chatId);
  const top = db.topOrnaments(chatId, 12);

  const mine = req.user ? db.userOrnaments(req.user.id, chatId) : [];
  const myCount = req.user ? db.countByUser(req.user.id, chatId) : 0;

  res.json({
    chatId,
    ornaments: rows.map((r) => ornamentView(r, req.user?.id)),
    top: top.map((r) => ornamentView(r, req.user?.id)),
    me: req.user
      ? {
          name: [req.user.first_name, req.user.last_name].filter(Boolean).join(' ').trim() || 'Гость',
          username: req.user.username,
          tgId: req.user.tg_id,
          totalLikes: db.totalLikesForUser(req.user.id, chatId),
          ornaments: mine.map((r) => ornamentView(r, req.user.id)),
          ornamentsInChat: myCount,
          canCreate: myCount === 0
        }
      : null,
    stats: {
      total: rows.length,
      likes: rows.reduce((a, r) => a + (r.likes ?? 0), 0),
      authors: new Set(rows.map((r) => r.user_id)).size
    }
  });
});

/** Создать украшение. */
app.post('/api/ornaments', auth, async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'no user' });

    const shape = ['ball', 'star', 'snowflake', 'bell'].includes(req.body?.shape) ? req.body.shape : 'ball';
    const { image } = req.body ?? {};
    if (typeof image !== 'string' || !/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      return res.status(400).json({ error: 'image required (PNG or WebP data URL)' });
    }
    if (image.length > 2 * 1024 * 1024) {
      return res.status(413).json({ error: 'image too large' });
    }

    const chatId = req.chatId;
    const limit = Math.max(1, Number(process.env.MAX_ORNAMENTS_PER_USER || 1));

    const base64 = image.slice(image.indexOf(',') + 1);
    const buffer = Buffer.from(base64, 'base64');
    if (!buffer.length || buffer.length > 1536 * 1024) {
      return res.status(413).json({ error: 'invalid or oversized image' });
    }

    const imageUrl = await saveOrnamentImage(buffer, req.user.id);
    const created = db.createOrnamentIfBelowLimit({
      userId: req.user.id,
      chatId,
      imageUrl,
      shape,
      positionX: 0,
      positionY: 0,
      rotation: Math.random() * 12 - 6,
      size: 1
    }, limit, SLOTS.length);

    if (!created || created.full) {
      fs.promises.unlink(path.join(DATA_DIR, 'ornaments', path.basename(imageUrl))).catch(() => {});
      if (created?.full) {
        return res.status(409).json({ error: 'tree_full', message: `Ёлка заполнена: максимум ${SLOTS.length} игрушек` });
      }
      return res.status(409).json({ error: 'limit', message: 'У тебя уже есть игрушка на этой ёлке' });
    }

    const { row, slot } = created;
    const [positionX, positionY] = slotFor(slot);
    db.db.prepare('UPDATE ornaments SET position_x = ?, position_y = ? WHERE id = ?').run(positionX, positionY, row.id);
    row.position_x = positionX;
    row.position_y = positionY;

    const count = db.countByChat(chatId);
    const name = [req.user.first_name, req.user.last_name].filter(Boolean).join(' ').trim() || 'Гость';

    if (chatId) botModule.notifyNewOrnament(chatId, name, count, row, 0, db.getGroupThread(chatId));

    res.json({ ok: true, ornament: ornamentView(row, req.user.id), total: count });
  } catch (e) {
    console.error('[api] ornaments:', e);
    res.status(500).json({ error: 'server', message: e.message });
  }
});

/** Лайк / снятие лайка. */
app.post('/api/ornaments/:id/like', auth, (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'no user' });
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'bad id' });

  const row = db.ornamentById(id);
  if (!row || row.chat_id !== req.chatId) return res.status(404).json({ error: 'not found' });

  const result = db.toggleLike(id, req.user.id);
  res.json({ ok: true, ...result });
});

/** Удалить своё украшение. */
app.delete('/api/ornaments/:id', auth, (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'no user' });
  const id = Number(req.params.id);
  const row = db.ornamentById(id);
  if (!row || row.chat_id !== req.chatId) return res.status(404).json({ error: 'not found' });
  if (row.user_id !== req.user.id) return res.status(403).json({ error: 'not yours' });

  db.db.prepare('DELETE FROM ornaments WHERE id = ?').run(id);
  const abs = path.join(DATA_DIR, 'ornaments', path.basename(row.image_url));
  fs.promises.unlink(abs).catch(() => {});
  res.json({ ok: true });
});

/** PNG-рендер ёлки (для скачивания открытки). */
app.get('/api/tree.png', auth, async (req, res) => {
  try {
    const ornaments = db.ornamentsByChat(req.chatId);
    const { renderTreePng } = require('./render');
    const png = await renderTreePng(ornaments, { width: 900, height: 1100, title: 'Наша ёлка', subtitle: `${ornaments.length} украшений` });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', 'inline; filename="elka.png"');
    res.send(png);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* ---------- Публичный URL туннеля ---------- */

const urlFile = path.join(__dirname, 'tunnel-url.txt');

function checkTunnelUrl() {
  try {
    const v = fs.readFileSync(urlFile, 'utf8').trim();
    if (/^https:\/\//.test(v)) botModule.setAppUrl(v);
  } catch {}
}

/* ---------- Старт ---------- */

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] http://localhost:${PORT}`);
});

checkTunnelUrl();
setInterval(checkTunnelUrl, 3000);

botModule
  .initBot()
  .catch((e) => {
    console.error('[bot] старт не удался:', e.message);
  });

process.once('SIGINT', () => {
  try { botModule.bot.stop('SIGINT'); } catch {}
  server.close();
});
process.once('SIGTERM', () => {
  try { botModule.bot.stop('SIGTERM'); } catch {}
  server.close();
});
