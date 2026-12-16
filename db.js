'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'ornaments'), { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'elka.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_id       INTEGER NOT NULL UNIQUE,
    username    TEXT,
    first_name  TEXT,
    last_name   TEXT,
    photo_url   TEXT,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ornaments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chat_id     INTEGER NOT NULL DEFAULT 0,
    image_url   TEXT NOT NULL,
    shape       TEXT NOT NULL DEFAULT 'ball',
    position_x  REAL NOT NULL,
    position_y  REAL NOT NULL,
    slot        INTEGER NOT NULL,
    rotation    REAL NOT NULL DEFAULT 0,
    size        REAL NOT NULL DEFAULT 1,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS likes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    ornament_id INTEGER NOT NULL REFERENCES ornaments(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL,
    UNIQUE (ornament_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS groups (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_chat_id  INTEGER NOT NULL UNIQUE,
    title       TEXT,
    tree_image  TEXT,
    created_at  INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_ornaments_chat ON ornaments(chat_id);
  CREATE INDEX IF NOT EXISTS idx_likes_ornament ON likes(ornament_id);
`);

/* ---------- Пользователи ---------- */

const upsertUserStmt = db.prepare(`
  INSERT INTO users (tg_id, username, first_name, last_name, created_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(tg_id) DO UPDATE SET
    username = excluded.username,
    first_name = excluded.first_name,
    last_name = excluded.last_name
  RETURNING *
`);

function upsertUser(from) {
  if (!from || !from.id) return null;
  return upsertUserStmt.get(
    from.id,
    from.username ?? null,
    from.first_name ?? null,
    from.last_name ?? null,
    Math.floor(Date.now() / 1000)
  );
}

const userByIdStmt = db.prepare('SELECT * FROM users WHERE id = ?');
const userByTgStmt = db.prepare('SELECT * FROM users WHERE tg_id = ?');

/* ---------- Украшения ---------- */

const insertOrnamentStmt = db.prepare(`
  INSERT INTO ornaments (user_id, chat_id, image_url, shape, position_x, position_y, slot, rotation, size, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  RETURNING *
`);

function createOrnament({ userId, chatId, imageUrl, shape, positionX, positionY, slot, rotation, size }) {
  return insertOrnamentStmt.get(
    userId,
    chatId,
    imageUrl,
    shape,
    positionX,
    positionY,
    slot,
    rotation,
    size,
    Math.floor(Date.now() / 1000)
  );
}

/** Reassign old records to unique visible slots, oldest ornaments first. */
function repairSlots(maxSlots = 35) {
  const capacity = Math.max(1, Math.floor(Number(maxSlots) || 35));
  db.exec('BEGIN IMMEDIATE');
  try {
    let repaired = 0;
    const overCapacity = [];

    for (const { chat_id: chatId } of chatIdsWithOrnamentsStmt.all()) {
      const rows = ornamentsForSlotRepairStmt.all(chatId);
      if (rows.length > capacity) overCapacity.push({ chatId, count: rows.length, capacity });

      rows.slice(0, capacity).forEach((row, slot) => {
        if (row.slot !== slot) {
          updateOrnamentSlotStmt.run(slot, row.id);
          repaired++;
        }
      });
    }

    db.exec('COMMIT');
    return { repaired, overCapacity };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Enforce per-user and per-tree limits and select a free slot atomically. */
function createOrnamentIfBelowLimit(data, limit, maxSlots = 35) {
  const capacity = Math.max(1, Math.floor(Number(maxSlots) || 35));
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = countByUserStmt.get(data.userId, data.chatId).n;
    if (existing >= limit) {
      db.exec('COMMIT');
      return null;
    }

    const usedSlots = new Set(ornamentSlotsByChatStmt.all(data.chatId).map((row) => Number(row.slot)));
    let slot = 0;
    while (slot < capacity && usedSlots.has(slot)) slot++;

    if (slot >= capacity) {
      db.exec('COMMIT');
      return { full: true };
    }

    const row = createOrnament({ ...data, slot });
    db.exec('COMMIT');
    return { row, slot };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const ornamentsByChatStmt = db.prepare(`
  SELECT o.*, u.first_name, u.last_name, u.username,
         (SELECT COUNT(*) FROM likes l WHERE l.ornament_id = o.id) AS likes
  FROM ornaments o
  JOIN users u ON u.id = o.user_id
  WHERE o.chat_id = ?
  ORDER BY o.created_at ASC
`);

const topOrnamentsStmt = db.prepare(`
  SELECT o.*, u.first_name, u.last_name, u.username,
         (SELECT COUNT(*) FROM likes l WHERE l.ornament_id = o.id) AS likes
  FROM ornaments o
  JOIN users u ON u.id = o.user_id
  WHERE o.chat_id = ?
  ORDER BY likes DESC, o.created_at ASC
  LIMIT ?
`);

const userOrnamentsStmt = db.prepare(`
  SELECT o.*, u.first_name, u.last_name, u.username,
         (SELECT COUNT(*) FROM likes l WHERE l.ornament_id = o.id) AS likes
  FROM ornaments o
  JOIN users u ON u.id = o.user_id
  WHERE o.user_id = ? AND o.chat_id = ?
  ORDER BY o.created_at DESC
`);

const ornamentByIdStmt = db.prepare(`
  SELECT o.*, u.first_name, u.last_name, u.username,
         (SELECT COUNT(*) FROM likes l WHERE l.ornament_id = o.id) AS likes
  FROM ornaments o
  JOIN users u ON u.id = o.user_id
  WHERE o.id = ?
`);

const countByUserStmt = db.prepare('SELECT COUNT(*) AS n FROM ornaments WHERE user_id = ? AND chat_id = ?');
const countByChatStmt = db.prepare('SELECT COUNT(*) AS n FROM ornaments WHERE chat_id = ?');
const ornamentSlotsByChatStmt = db.prepare('SELECT slot FROM ornaments WHERE chat_id = ?');
const chatIdsWithOrnamentsStmt = db.prepare('SELECT DISTINCT chat_id FROM ornaments');
const ornamentsForSlotRepairStmt = db.prepare('SELECT id, slot FROM ornaments WHERE chat_id = ? ORDER BY created_at ASC, id ASC');
const updateOrnamentSlotStmt = db.prepare('UPDATE ornaments SET slot = ? WHERE id = ?');

function totalLikesForUser(userId, chatId) {
  return db.prepare(`
    SELECT COUNT(*) AS n FROM likes l
    JOIN ornaments o ON o.id = l.ornament_id
    WHERE o.user_id = ? AND o.chat_id = ?
  `).get(userId, chatId).n;
}

/* ---------- Лайки ---------- */

const likeStmt = db.prepare('INSERT OR IGNORE INTO likes (ornament_id, user_id, created_at) VALUES (?, ?, ?)');
const unlikeStmt = db.prepare('DELETE FROM likes WHERE ornament_id = ? AND user_id = ?');
const hasLikeStmt = db.prepare('SELECT 1 AS yes FROM likes WHERE ornament_id = ? AND user_id = ?');
const likeCountStmt = db.prepare('SELECT COUNT(*) AS n FROM likes WHERE ornament_id = ?');

function toggleLike(ornamentId, userId) {
  const liked = Boolean(hasLikeStmt.get(ornamentId, userId));
  if (liked) unlikeStmt.run(ornamentId, userId);
  else likeStmt.run(ornamentId, userId, Math.floor(Date.now() / 1000));
  return { liked: !liked, likes: likeCountStmt.get(ornamentId).n };
}

/* ---------- Группы ---------- */

// Миграция: колонка для запоминания темы форума группы.
try {
  db.exec('ALTER TABLE groups ADD COLUMN thread_id INTEGER');
} catch {}

const upsertGroupStmt = db.prepare(`
  INSERT INTO groups (tg_chat_id, title, created_at)
  VALUES (?, ?, ?)
  ON CONFLICT(tg_chat_id) DO UPDATE SET title = excluded.title
  RETURNING *
`);

function upsertGroup(chatId, title) {
  return upsertGroupStmt.get(chatId, title ?? null, Math.floor(Date.now() / 1000));
}

const setThreadStmt = db.prepare('UPDATE groups SET thread_id = ? WHERE tg_chat_id = ?');
const getThreadStmt = db.prepare('SELECT thread_id FROM groups WHERE tg_chat_id = ?');

function setGroupThread(chatId, threadId) {
  if (!threadId) return;
  setThreadStmt.run(threadId, chatId);
}

function getGroupThread(chatId) {
  return getThreadStmt.get(chatId)?.thread_id ?? null;
}

module.exports = {
  db,
  DATA_DIR,
  upsertUser,
  userById: (id) => userByIdStmt.get(id),
  userByTg: (tgId) => userByTgStmt.get(tgId),
  createOrnament,
  createOrnamentIfBelowLimit,
  repairSlots,
  ornamentsByChat: (chatId) => ornamentsByChatStmt.all(chatId),
  topOrnaments: (chatId, limit = 20) => topOrnamentsStmt.all(chatId, limit),
  userOrnaments: (userId, chatId) => userOrnamentsStmt.all(userId, chatId),
  ornamentById: (id) => ornamentByIdStmt.get(id),
  countByUser: (userId, chatId) => countByUserStmt.get(userId, chatId).n,
  countByChat: (chatId) => countByChatStmt.get(chatId).n,
  totalLikesForUser: (userId, chatId) => totalLikesForUser(userId, chatId),
  toggleLike,
  setGroupThread,
  getGroupThread,
  upsertGroup
};