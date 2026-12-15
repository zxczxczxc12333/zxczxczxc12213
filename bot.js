'use strict';

const https = require('node:https');
const path = require('node:path');
const fs = require('node:fs');
const { Telegraf, Markup } = require('telegraf');
const db = require('./db');
const { renderTreePng } = require('./render');

const { signChatId, verifyChatId } = require('./auth');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) throw new Error('BOT_TOKEN is required. Copy .env.example to .env and set the bot token.');

// Свежие TLS-соединения на каждый запрос: переиспользованные keep-alive
// соединения к api.telegram.org на этой сети рвутся (bad record mac).
const tgAgent = new https.Agent({ keepAlive: false, maxSockets: 8 });

const bot = new Telegraf(BOT_TOKEN, {
  telegram: { apiTimeout: 20000, agent: tgAgent }
});

const state = {
  appUrl: process.env.APP_URL || null,
  botUsername: null,
  botId: null,
  defaultGroupId: Number(process.env.DEFAULT_GROUP_ID || 0) || null
};

/** Группа по умолчанию: из .env или первая зарегистрированная. */
function defaultGroupId() {
  if (state.defaultGroupId) return state.defaultGroupId;
  try {
    const row = db.db.prepare('SELECT tg_chat_id FROM groups ORDER BY created_at ASC LIMIT 1').get();
    if (row) {
      state.defaultGroupId = row.tg_chat_id;
      return state.defaultGroupId;
    }
  } catch {}
  return null;
}

/* ---------- Ссылки на Mini App ---------- */

/** Прямая ссылка в приложение: работает из любого чата (в группе web_app-кнопки запрещены). */
function directAppLink(chatId) {
  if (state.appUrl) {
    const sep = state.appUrl.includes('?') ? '&' : '?';
    return `${state.appUrl}${sep}chat=${chatId}`;
  }
  return null;
}

/** Кнопка в группе ведёт в ЛС бота: /start привяжет группу и выдаст WebApp-кнопку. */
function startAppLink(chatId) {
  if (!state.botUsername) return null;
  const signed = signChatId(chatId, BOT_TOKEN);
  return `https://t.me/${state.botUsername}?start=chat_${chatId}_${signed}`;
}

function appKeyboard(chatId, { privateChat, groupChatId = 0 }) {
  if (privateChat) {
    if (!state.appUrl) return undefined;
    const groupId = groupChatId || defaultGroupId();
    if (!groupId) return undefined;
    const appUrl = new URL(state.appUrl);
    appUrl.searchParams.set('group', String(groupId));
    appUrl.searchParams.set('sig', signChatId(groupId, BOT_TOKEN));
    return Markup.inlineKeyboard([[Markup.button.webApp('🎄 Открыть ёлку', appUrl.toString())]]);
  }
  const link = startAppLink(chatId);
  if (!link) return undefined;
  return Markup.inlineKeyboard([[Markup.button.url('🎄 Открыть ёлку', link)]]);
}

function isGroup(chat) {
  return chat?.type === 'group' || chat?.type === 'supergroup';
}

function groupStartMessage(chatId, count) {
  const link = startAppLink(chatId);
  if (!link) return null;
  const text = `🎄 Укрась ёлку этого чата!\nСейчас на ветках ${count} ${plural(count, 'украшение', 'украшения', 'украшений')}.`;
  return { text, keyboard: Markup.inlineKeyboard([[Markup.button.url('🎄 Открыть ёлку', link)]]) };
}

/* ---------- Сетевые повторы ---------- */

const isNetworkError = (e) =>
  /SSL|TLS|socket|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|bad record|network|timed out|timeout/i.test(String(e?.message || e));

async function withRetry(fn, attempts = 3, baseDelayMs = 700) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isNetworkError(e) || i === attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, baseDelayMs * (i + 1)));
    }
  }
  throw lastErr;
}

/**
 * Прямая отправка фото через node:https (свежее соединение на запрос).
 * Штатный fetch Telegraf на этой сети рвёт TLS на больших payload.
 */
function tgSendPhoto(chatId, buffer, caption, replyMarkup, threadId) {
  return new Promise((resolve, reject) => {
    const boundary = `----elka${Date.now().toString(16)}${Math.random().toString(16).slice(2, 8)}`;
    const fields = [['chat_id', String(chatId)]];
    if (caption) fields.push(['caption', caption]);
    if (replyMarkup) fields.push(['reply_markup', JSON.stringify(replyMarkup)]);
    // Тема форума: Telegram требует message_thread_id для отправки в топик.
    if (threadId) fields.push(['message_thread_id', String(threadId)]);

    const parts = [];
    for (const [k, v] of fields) {
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    }
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="elka.png"\r\nContent-Type: image/png\r\n\r\n`
    ));
    parts.push(buffer);
    parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
    const body = Buffer.concat(parts);

    const req = https.request({
      host: 'api.telegram.org',
      path: `/bot${BOT_TOKEN}/sendPhoto`,
      method: 'POST',
      agent: tgAgent,
      timeout: 25000,
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length
      }
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.ok) resolve(json.result);
          else reject(new Error(json.description || 'telegram error'));
        } catch (e) {
          reject(new Error(`bad telegram response: ${String(data).slice(0, 120)}`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('ETIMEDOUT sendPhoto')));
    req.on('error', reject);
    req.end(body);
  });
}

/* ---------- Рендер и отправка в чат ---------- */

/**
 * Отправка фото: если задан threadId — пишем в конкретную тему форума.
 */
async function sendTreeToChat(telegram, chatId, caption, threadId) {
  const ornaments = db.ornamentsByChat(chatId);

  const png = await renderTreePng(ornaments, {
    width: 900,
    height: 1100,
    title: 'Наша ёлка',
    subtitle: `украшений ${ornaments.length} · лайков ${ornaments.reduce((a, o) => a + (o.likes ?? 0), 0)}`
  });

  const photo = await withRetry(() =>
    tgSendPhoto(chatId, png, caption ?? `🎄 На ёлке ${ornaments.length} украшений`, null, threadId)
  );

  try {
    db.upsertGroup(chatId, null);
  } catch {}

  return photo;
}

async function notifyNewOrnament(chatId, guestName, count, ornament, likes, threadId) {
  try {
    const png = await renderTreePng(db.ornamentsByChat(chatId), {
      width: 900,
      height: 1100,
      title: 'Наша ёлка',
      subtitle: `${count} украшений`
    });

    const text = `🎄 ${guestName} повесил(а) новую игрушку!\nТеперь на ёлке ${count} ${plural(count, 'украшение', 'украшения', 'украшений')}.`;
    const keyboard = appKeyboard(0, { privateChat: false, groupChatId: chatId });

    await withRetry(() =>
      tgSendPhoto(chatId, png, text, keyboard ? keyboard.reply_markup : null, threadId)
    );
  } catch (e) {
    console.error('[bot] не удалось отправить рендер:', e.message);
    try {
      await bot.telegram.sendMessage(chatId, `🎄 Игрушка сохранена, но открытку не удалось отправить: ${e.message}. Повтори /tree.`);
    } catch {}
  }
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

/* ---------- Команды ---------- */

const WELCOME = (name) =>
  `Привет, ${name}! 🎄\n\n` +
  'Это ёлка нашего чата. Открой Mini App, нарисуй свою игрушку — и она появится на ветке.\n\n' +
  '• /elka — открыть ёлку и нарисовать украшение\n' +
  '• /tree — прислать картинку ёлки в чат\n\n' +
  'Внутри: редактор с кистью, формы (шар, звезда, снежинка, колокольчик), галерея и топ по лайкам.';

bot.start(async (ctx) => {
  const name = ctx.from?.first_name || 'друг';
  const chatId = ctx.chat?.id ?? 0;
  const payload = ctx.startPayload || '';
  const groupMatch = /^chat_(-\d+)_([a-f0-9]{24})$/i.exec(payload);

  if (isGroup(ctx.chat)) {
    // Если бот запущен в теме форума — отвечаем в той же теме и запоминаем её.
    const threadId = ctx.message?.message_thread_id;
    if (threadId) { try { db.setGroupThread(chatId, threadId); } catch {} }
    const data = groupStartMessage(chatId, db.countByChat(chatId));
    if (data) {
      return threadId
        ? ctx.reply(data.text, { ...data.keyboard, message_thread_id: threadId })
        : ctx.reply(data.text, data.keyboard);
    }
  }

  if (groupMatch && verifyChatId(groupMatch[1], groupMatch[2], BOT_TOKEN)) {
    const groupId = Number(groupMatch[1]);
    if (!state.defaultGroupId) state.defaultGroupId = groupId;
    try {
      const chat = await ctx.telegram.getChat(groupId);
      db.upsertGroup(groupId, chat.title || null);
      const text = `🎄 Ёлка чата «${chat.title || 'группа'}». Открой Mini App, чтобы рисовать и голосовать.`;
      return ctx.reply(text, appKeyboard(ctx.chat.id, { privateChat: true, groupChatId: groupId }));
    } catch {
      return ctx.reply('Не удалось открыть группу. Проверь, что бот добавлен туда и может читать участников.');
    }
  }

  if (payload === 'home') {
    return ctx.reply(`Привет, ${name}! 🎄 Добавь меня в группу и напиши там /elka.`, appKeyboard(chatId, { privateChat: true }));
  }

  await ctx.reply(WELCOME(name), appKeyboard(chatId, { privateChat: true }));
});

bot.command('elka', async (ctx) => {
  const chatId = ctx.chat?.id ?? 0;
  const threadId = ctx.message?.message_thread_id;
  if (threadId) { try { db.setGroupThread(chatId, threadId); } catch {} }
  if (!isGroup(ctx.chat)) {
    return ctx.reply('Сначала напиши /start в личном чате с ботом, затем повтори /elka в группе.');
  }

  const data = groupStartMessage(chatId, db.countByChat(chatId));
  if (data) {
    await (threadId
      ? ctx.reply(data.text, { ...data.keyboard, message_thread_id: threadId })
      : ctx.reply(data.text, data.keyboard));
  } else {
    await ctx.reply('Бот ещё подключается. Повтори команду через несколько секунд.');
  }
});

bot.command('tree', async (ctx) => {
  const chatId = ctx.chat?.id ?? 0;
  const threadId = ctx.message?.message_thread_id;
  if (threadId) { try { db.setGroupThread(chatId, threadId); } catch {} }
  if (!isGroup(ctx.chat)) return ctx.reply('Команда /tree работает только в группе.');

  try {
    const member = await ctx.telegram.getChatMember(chatId, ctx.from.id);
    if (!['creator', 'administrator'].includes(member.status)) {
      return ctx.reply('Эту команду может вызвать только администратор чата.');
    }
  } catch {
    return ctx.reply('Не удалось проверить права администратора. Убедись, что бот добавлен в чат.');
  }

  await ctx.reply('🌲 Собираю ёлку…', threadId ? { message_thread_id: threadId } : undefined);
  try {
    await sendTreeToChat(ctx.telegram, chatId, undefined, threadId);
  } catch (e) {
    console.error('[bot] /tree не отправился:', e.message);
    await ctx.reply('Не удалось отправить ёлку: сбой сети Telegram. Повтори /tree через минуту.');
  }
});

bot.command('id', (ctx) => ctx.reply(`Чат: \`${ctx.chat.id}\`\nТы: \`${ctx.from.id}\`\nТема: \`${ctx.message?.message_thread_id ?? '—'}\``, { parse_mode: 'Markdown' }));

bot.hears(/^(?:ёлка|елка)$/i, async (ctx) => {
  if (!isGroup(ctx.chat)) return;
  const threadId = ctx.message?.message_thread_id;
  if (threadId) { try { db.setGroupThread(ctx.chat.id, threadId); } catch {} }
  const data = groupStartMessage(ctx.chat.id, db.countByChat(ctx.chat.id));
  if (data) {
    await (threadId
      ? ctx.reply(data.text, { ...data.keyboard, message_thread_id: threadId })
      : ctx.reply(data.text, data.keyboard));
  }
});

bot.on('web_app_data', async (ctx) => {
  await ctx.reply('Получил данные из приложения 🎄');
});

bot.catch((err, ctx) => {
  console.error('[bot] ошибка:', err.message, 'update:', ctx.updateType);
});

/* ---------- Запуск ---------- */

let launchPromise = null;
let retryTimer = null;

async function initBot() {
  if (launchPromise) return launchPromise;

  launchPromise = (async () => {
    try {
      const me = await bot.telegram.getMe();
      state.botUsername = me.username;
      state.botId = me.id;
      console.log(`[bot] @${me.username} авторизован`);

      bot.launch({ dropPendingUpdates: true });
      console.log('[bot] polling запущен');
      await syncMenuButton();
    } catch (e) {
      launchPromise = null;
      console.error('[bot] старт не удался:', e.message, '— повтор через 5 с');
      retryTimer = setTimeout(() => { initBot().catch(() => {}); }, 5000);
      retryTimer.unref?.();
      throw e;
    }
  })();

  return launchPromise;
}

async function syncMenuButton() {
  if (!state.appUrl) return;
  try {
    await bot.telegram.setChatMenuButton({
      menuButton: { type: 'web_app', text: 'Ёлка', web_app: { url: state.appUrl } }
    });
    console.log('[bot] кнопка меню ->', state.appUrl);
  } catch (e) {
    console.error('[bot] меню:', e.message);
  }
}

function setAppUrl(url) {
  if (!url || url === state.appUrl) return;
  state.appUrl = url;
  console.log('[bot] APP_URL =', url);
  syncMenuButton();
}

module.exports = {
  bot,
  state,
  initBot,
  setAppUrl,
  sendTreeToChat,
  notifyNewOrnament,
  appKeyboard,
  groupStartMessage,
  isGroup,
  plural,
  directAppLink,
  startAppLink
};