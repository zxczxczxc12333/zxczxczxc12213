'use strict';

const crypto = require('node:crypto');

/**
 * Проверка подписи Telegram WebApp initData.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
function validateInitData(initData, botToken, maxAgeSec = 86400) {
  if (!initData || typeof initData !== 'string' || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;

  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .map(([k, v]) => [k, v])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computed = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');

  let ok = false;
  try {
    ok = crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return null;
  }
  if (!ok) return null;

  const authDate = Number(params.get('auth_date') ?? 0);
  const age = Date.now() / 1000 - authDate;
  if (!Number.isSafeInteger(authDate) || age < -300 || age > maxAgeSec) return null;

  let user = null;
  try {
    user = JSON.parse(params.get('user') ?? 'null');
  } catch {
    return null;
  }
  if (!user || !user.id) return null;

  const startParam = params.get('start_param') || null;
  let chatId = 0;
  if (startParam) {
    const match = /^chat_(-\d+)_([a-f0-9]{24})$/i.exec(startParam);
    if (match && verifyChatId(match[1], match[2], botToken)) chatId = Number(match[1]);
  }

  // Запуск из группы (inline web_app-кнопка / attachment menu):
  // поле chat подписано HMAC вместе со всем initData, ему можно доверять.
  let chat = null;
  if (!chatId) {
    try {
      chat = JSON.parse(params.get('chat') ?? 'null');
    } catch {
      chat = null;
    }
    if (chat && typeof chat.id === 'number' && chat.id < 0) chatId = chat.id;
  }

  return { user, authDate, startParam, chatId, chat };
}

function signChatId(chatId, botToken, bytes = 12) {
  const value = String(chatId);
  return crypto.createHmac('sha256', botToken).update(`elka-chat:${value}`).digest('hex').slice(0, bytes * 2);
}

function verifyChatId(chatId, signature, botToken) {
  if (!Number.isSafeInteger(Number(chatId)) || Number(chatId) >= 0 || !/^[a-f0-9]{24}$/i.test(String(signature || ''))) return false;
  const expected = Buffer.from(signChatId(chatId, botToken), 'hex');
  const actual = Buffer.from(signature, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

module.exports = { validateInitData, signChatId, verifyChatId };