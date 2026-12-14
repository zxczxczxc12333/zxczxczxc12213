'use strict';

const { Telegraf } = require('telegraf');
const https = require('https');
const db = require('./db');
const { renderTreePng } = require('./render');

const BOT_TOKEN = process.env.BOT_TOKEN;
const APP_URL = process.env.APP_URL || 'https://dabbdabbdabb.bothost.tech';

if (!BOT_TOKEN) {
  console.error('[bot] Ошибка: BOT_TOKEN не задан в переменных окружения!');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

const tgAgent = new https.Agent({
  keepAlive: false,
  timeout: 30000
});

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

function tgSendPhoto(chatId, buffer, caption, replyMarkup, threadId) {
  return new Promise((resolve, reject) => {
    const boundary = `----elka${Date.now().toString(16)}${Math.random().toString(16).slice(2, 8)}`;
    const fields = [['chat_id', String(chatId)]];
    if (caption) fields.push(['caption', caption]);
    if (replyMarkup) fields.push(['reply_markup', JSON.stringify(replyMarkup)]);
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
          else reject(new Error(`Telegram API error: ${json.description || data}`));
        } catch (err) {
          reject(new Error(`Invalid Telegram response: ${data.slice(0, 100)}`));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('Telegram request timed out')); });
    req.write(body);
    req.end();
  });
}

function isGroup(chat) {
  return chat && (chat.type === 'group' || chat.type === 'supergroup');
}

function appKeyboard(chatId, opts = {}) {
  const url = new URL(APP_URL);
  if (chatId) url.searchParams.set('group', String(chatId));

  return {
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: '🎄 Открыть ёлку',
            web_app: { url: url.toString() }
          }
        ]
      ]
    }
  };
}

function groupStartMessage(chatId, count) {
  const text = `🎄 Ёлка нашего чата\n\nУкрашений на ветках: ${count}\nНажми кнопку ниже, чтобы открыть Mini App, нарисовать игрушку и повесить её на ёлку!`;
  return { text, ...appKeyboard(chatId) };
}

function plural(n, one, few, many) {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

async function sendTreeToChat(telegram, chatId, caption, threadId) {
  const ornaments = db.ornamentsByChat(chatId);
  const totalLikes = ornaments.reduce((a, o) => a + (o.likes ?? 0), 0);

  const png = await renderTreePng(ornaments, {
    width: 900,
    height: 1100,
    title: 'Ёлка чата',
    subtitle: `Украшений: ${ornaments.length}   ·   Лайков: ${totalLikes}`
  });

  const photo = await withRetry(() =>
    tgSendPhoto(chatId, png, caption ?? `🎄 На ёлке ${ornaments.length} ${plural(ornaments.length, 'игрушка', 'игрушки', 'игрушек')}`, null, threadId)
  );

  try {
    db.upsertGroup(chatId, null);
  } catch {}

  return photo;
}

async function notifyNewOrnament(chatId, guestName, count, ornament, likes, threadId) {
  try {
    const ornaments = db.ornamentsByChat(chatId);
    const totalLikes = ornaments.reduce((a, o) => a + (o.likes ?? 0), 0);

    const png = await renderTreePng(ornaments, {
      width: 900,
      height: 1100,
      title: 'Ёлка чата',
      subtitle: `Украшений: ${count}   ·   Лайков: ${totalLikes}`
    });

    const text = `🎄 ${guestName} повесил(а) новую игрушку!\nТеперь на ёлке ${count} ${plural(count, 'украшение', 'украшения', 'украшений')}.`;
    const keyboard = appKeyboard(0, { privateChat: false, groupChatId: chatId });

    await withRetry(() =>
      tgSendPhoto(chatId, png, text, keyboard ? keyboard.reply_markup : null, threadId)
    );
  } catch (e) {
    console.error('[bot] Ошибка уведомления:', e.message);
  }
}

const WELCOME = (name) =>
  `Привет, ${name}! 🎄\n\n` +
  'Это ёлка нашего чата. Открой Mini App, нарисуй свою игрушку — и она появится на ветке.\n\n' +
  '• /elka — открыть ёлку и нарисовать украшение\n' +
  '• /tree — прислать картинку ёлки в чат';

bot.start(async (ctx) => {
  const name = ctx.from?.first_name || 'друг';
  const chatId = ctx.chat?.id ?? 0;

  if (isGroup(ctx.chat)) {
    const threadId = ctx.message?.message_thread_id;
    if (threadId) { try { db.setGroupThread(chatId, threadId); } catch {} }
    const data = groupStartMessage(chatId, db.countByChat(chatId));
    if (data) {
      return threadId
        ? ctx.reply(data.text, { ...data.keyboard, message_thread_id: threadId })
        : ctx.reply(data.text, data.keyboard);
    }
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

bot.command('id', (ctx) => ctx.reply(`Чат: \`${ctx.chat.id}\`\nТы: \`${ctx.from.id}\``, { parse_mode: 'Markdown' }));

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

bot.catch((err, ctx) => {
  console.error('[bot] ошибка:', err.message);
});

// Запуск polling с защитой от тайм-аутов сети
bot.launch().then(() => {
  console.log('[bot] Telegram бот успешно запущен');
}).catch((err) => {
  console.error('[bot] Ошибка запуска бота:', err);
});

// Корректное завершение
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

module.exports = {
  notifyNewOrnament,
  sendTreeToChat
};
