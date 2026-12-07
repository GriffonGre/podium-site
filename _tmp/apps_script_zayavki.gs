/**
 * «Подиум»: бот @podium_zayavki_bot + приём заявок с сайта podium-pro.ru.
 * Бесплатно, работает на Google Apps Script 24/7.
 * Токен бота — в «Свойствах скрипта» (BOT_TOKEN), в коде его нет.
 *
 * v3 (05.12.2026):
 *  - каждая заявка пишется в таблицу «Подиум · Заявки» (свойство SHEET_ID, создаётся setupSheet());
 *  - источник заявки: сайт, Instagram, Threads, WhatsApp, канал, VK, Дзен, YouTube
 *    (ссылки вида t.me/podium_zayavki_bot?start=ig или ?start=ig_video);
 *  - под каждой заявкой кнопки статуса: Беру / Связались / Сделка / Не целевой → статус в таблице;
 *  - напоминание, если заявку никто не взял за 30 минут (в рабочее время Владивостока), и сводка в 9:00;
 *  - ответ клиенту прямо из Telegram: ответьте (reply) на заявку — бот перешлёт текст клиенту.
 */

/* ---------- справочники ---------- */
const SERVICES = [                                       // кнопки в боте
  ['razbor', 'Бесплатный разбор за 15 минут'],
  ['review', '👀 Живой разбор объявления — 500 ₽'],
  ['express', '🔎 Где я теряю заявки — 5 000 ₽'],
  ['scripts', '📞 Скрипты продаж под вашу нишу — 1 490 ₽'],
  ['reels', '🎬 30 сценариев роликов — 2 490 ₽'],
  ['web', '🌐 Сайт, который продаёт — от 30 000 ₽'],
  ['startup', '🚀 Стартап не продаётся? Поможем монетизировать'],
  ['leads', 'Больше заявок: реклама, СММ'],
  ['video', 'Видео и рилсы'],
  ['cartoon', '🎞 ИИ-мультик под ваш бизнес'],
  ['it', 'Автоматизация: CRM, чат-боты, ИИ'],
  ['edu', 'Обучение отдела продаж и РОПа'],
  ['auto', 'Авто из Китая, Кореи, Японии'],
  ['other', 'Другое']
];
const SERVICE_NAME = Object.assign(Object.fromEntries(SERVICES), {   // старые ссылки тоже работают
  crm: 'Автоматизация: CRM, чат-боты, ИИ', start: 'Открыть автобизнес', club: 'Подиум Клуб'
});
const SOURCES = {
  site: 'Сайт', ig: 'Instagram', th: 'Threads', wa: 'WhatsApp', vl: 'Канал @podium_vl',
  club: 'Подиум Клуб', vk: 'ВКонтакте', dzen: 'Дзен', yt: 'YouTube', max: 'MAX', dgis: '2ГИС', call: 'Звонок/лично'
};
const STATUSES = { take: '✅ В работе', call: '📞 Связались', deal: '💰 Сделка', no: '✖️ Не целевой' };
const NEW = '🆕 Новая', OPENED = '👀 Открыл бота';
const HEAD = ['Дата (Владивосток)', 'Источник', 'Имя', 'Контакт', 'Telegram', 'Нужно', 'Сообщение', 'Страница',
  'Статус', 'Кто взял', 'Когда взял', 'Комментарий', 'ID клиента', 'Напомнено'];
const C = Object.fromEntries(HEAD.map((h, i) => [h, i + 1]));        // номер колонки по названию
const TZ = 'Asia/Vladivostok';
// адрес веб-приложения (развёртывание «Основное»); getUrl() из редактора даёт /dev — Telegram туда не достучится
const EXEC_URL = 'https://script.google.com/macros/s/AKfycbwwk29MuyQZOSvDw4pj5IDbBm2vvx0MHbb2FomEgCmhLEFwEoXTiOoPhowOixy3gOvF/exec';

const TXT = {
  hello:
    'Здравствуйте! Это «Подиум» — маркетинговое агентство со своим IT-отделом.\n\n' +
    'Приводим клиентов, снимаем видео и убираем рутину: заявки из всех каналов в одном месте, чат-боты, ИИ-поиск клиентов. ' +
    'Работаем с любым бизнесом, специализация — автобизнес.\n\n' +
    'Первый шаг — бесплатный разбор за 15 минут: посмотрим, где вы теряете заявки, и предложим план.\n\n' +
    'Выберите кнопку ниже или просто напишите свой вопрос — отвечу сразу.',
  askContact: s =>
    'Отлично: «' + s + '».\n\n' +
    'Оставьте номер кнопкой ниже или напишите, как с вами удобнее связаться. ' +
    'Можно сразу в двух словах: чем занимаетесь и что хотите улучшить.',
  thanks:
    'Спасибо! Заявка у нас, свяжемся в рабочее время Владивостока.\n\n' +
    'Пока ждёте — наш канал: https://t.me/podium_vl',
  forwarded: 'Передал ваше сообщение. Ответим в рабочее время Владивостока.'
};

/* ---------- вход: и сайт, и Telegram ---------- */
function doPost(e) {
  try {
    const raw = e && e.postData ? String(e.postData.contents || '') : '';
    const body = e && e.postData && (e.postData.type === 'application/json' || raw.charAt(0) === '{') ? JSON.parse(raw) : null;
    if (body && body.type === 'webchat') return ContentService.createTextOutput(JSON.stringify(handleWebChat_(body))).setMimeType(ContentService.MimeType.JSON);
    if (body && body.update_id !== undefined) { handleUpdate_(body); return; }   // Telegram: без вывода — 200 вместо 302, иначе Telegram повторяет и бот тормозит
    else handleSiteForm_((e && e.parameter) || {});
  } catch (err) { console.error(err); if (e && e.postData && String(e.postData.contents || '').indexOf('update_id') > -1) return; }
  return ContentService.createTextOutput('ok');
}
function doGet(e) {
  const h = e && e.parameter && e.parameter.hook;          // ?hook=info — состояние вебхука, ?hook=fix — переустановить
  if (h === 'fix') api_('setWebhook', { url: EXEC_URL });
  if (h) return ContentService.createTextOutput(api_('getWebhookInfo', {}).getContentText());
  return ContentService.createTextOutput('ok');
}

/* ---------- заявка с сайта ---------- */
function handleSiteForm_(p) {
  if (p.website || !p.name || !p.contact) return;
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('n') || 0);
  if (n > 30) return;                                    // не больше 30 заявок в час
  cache.put('n', String(n + 1), 3600);
  const cut = (s, l) => String(s || '').slice(0, l);
  const src = SOURCES[p.src] ? p.src : 'site';
  newLead_({
    title: '🔥 Заявка с сайта', src: src === 'site' ? 'site' : src, via: src === 'site' ? '' : ' (через сайт)',
    name: cut(p.name, 100), contact: cut(p.contact, 100), need: cut(p.need, 100), msg: cut(p.msg, 1000),
    page: cut(p.page, 120) + (p.url ? ' ' + cut(p.url, 200) : '')
  });
}

/* ---------- бот ---------- */
function handleUpdate_(u) {
  const cache = CacheService.getScriptCache();
  if (cache.get('u' + u.update_id)) return;              // Telegram иногда присылает повтор
  cache.put('u' + u.update_id, '1', 21600);
  const owner = prop_('CHAT_ID'), group = prop_('GROUP_CHAT_ID');

  if (u.pre_checkout_query) {                            // Telegram Payments: подтверждаем за 10 секунд
    api_('answerPreCheckoutQuery', { pre_checkout_query_id: u.pre_checkout_query.id, ok: true });
    return;
  }
  if (u.callback_query) {
    const q = u.callback_query, chat = q.message.chat.id, key = q.data || '';
    if (/^(buy|paid|pok|pno|ord|askg|niche)\|/.test(key)) { payCallback_(q, key); return; }
    if (key === 'unsub') { api_('answerCallbackQuery', { callback_query_id: q.id, text: 'Готово, больше не пришлём' });
      PropertiesService.getScriptProperties().setProperty('UNSUB_' + chat, now_()); return; }
    if (key.startsWith('bc|')) { broadcastCallback_(q, key); return; }
    if (key.startsWith('aud|')) { auditCallback_(q, key); return; }
    if (key === 'web' || key === 'webgo' || key === 'startup' || key === 'startupgo') { api_('answerCallbackQuery', { callback_query_id: q.id }); webCallback_(chat, key); return; }
    if (key === 'cartoon' || key.startsWith('cb|')) { api_('answerCallbackQuery', { callback_query_id: q.id }); cartoonCallback_(q, key); return; }
    if (PRODUCTS[key]) { api_('answerCallbackQuery', { callback_query_id: q.id }); offerProduct_(chat, key); return; }
    if (key.startsWith('st|')) {                          // кнопка статуса под заявкой
      if (String(chat) !== String(owner) && String(chat) !== String(group)) return;
      setStatus_(q, key);
      return;
    }
    api_('answerCallbackQuery', { callback_query_id: q.id });
    cache.put('svc' + chat, key, 21600);
    askContact_(chat, SERVICE_NAME[key] || 'Другое');
    return;
  }
  const m = u.message;
  if (!m || !m.chat) return;
  if (m.successful_payment) { paidAuto_(m); return; }
  const isTeam = String(m.chat.id) === String(owner) || String(m.chat.id) === String(group);
  if (isTeam && m.reply_to_message && replyToClient_(m)) return;     // ответ клиенту через бота
  if (String(m.chat.id) === String(group)) { handleGroup_(m); return; }
  if (m.chat.type !== 'private') return;
  const chat = m.chat.id;
  if (String(chat) === String(owner) && m.text && cache.get('audedit') && !m.text.startsWith('/')) { auditEdited_(chat, m.text); return; }
  if (String(chat) === String(owner) && /^\/(рассылка|broadcast)/i.test(m.text || '')) { broadcastStart_(chat, (m.text || '').replace(/^\/\S+\s*/, '').trim()); return; }
  if (String(chat) === String(owner) && !(m.text || '').startsWith('/start')) return; // свои сообщения не пересылаем

  const who = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  const tg = m.from.username ? '@' + m.from.username : '';

  if (m.text && /^\/(pay|oplata)/.test(m.text)) {
    if (cache.get('ord' + chat)) payStep_(chat, product_('express'), cache.get('src' + chat) || 'tg'); else offerProduct_(chat, 'express');
    return;
  }
  if (m.text && m.text.startsWith('/start')) {
    // параметр: ig | ig_video | video | src-svc и т. п.
    const parts = (m.text.split(' ')[1] || '').toLowerCase().split(/[_-]/).filter(Boolean);
    const src = parts.find(x => SOURCES[x]) || 'tg';
    const svc = parts.find(x => SERVICE_NAME[x] && !SOURCES[x]) || (parts.length === 1 && SERVICE_NAME[parts[0]] ? parts[0] : '');
    cache.put('src' + chat, src, 21600);
    if (String(chat) !== String(owner)) {
      const row = logRow_({ src: src, name: who, tg: tg, need: SERVICE_NAME[svc] || '', status: OPENED, id: chat });
      if (row) cache.put('row' + chat, String(row), 21600);
    }
    if (parts.includes('pay')) { offerProduct_(chat, parts[parts.indexOf('pay') + 1] || 'express'); return; }
    if (svc === 'cartoon') { offerCartoon_(chat); return; }     // ?start=cartoon или ?start=site_cartoon
    if (svc === 'web' || svc === 'startup') { webCallback_(chat, svc); return; }   // ?start=web, ?start=site_startup
    if (PRODUCTS[svc]) { offerProduct_(chat, svc); return; }    // ?start=review, ?start=scripts …
    if (svc) { cache.put('svc' + chat, svc, 21600); askContact_(chat, SERVICE_NAME[svc]); return; }
    send_(chat, TXT.hello, { inline_keyboard: SERVICES.map(([k, t]) => [{ text: t, callback_data: k }]) });
    return;
  }

  const svc = SERVICE_NAME[cache.get('svc' + chat)] || 'не выбрано';
  const src = cache.get('src' + chat) || 'tg';
  const row = Number(cache.get('row' + chat) || 0);
  if (m.contact) {
    if (cache.get('lead' + chat)) {                      // заявка уже есть — просто дополнение
      notifyOwner_('📞 Клиент прислал номер\n\nКто: ' + who + (tg ? ' (' + tg + ')' : '') + '\nТелефон: ' + m.contact.phone_number +
        '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
    } else {
      const hist = transcript_(chat);
      newLead_({ title: '🔥 Заявка из бота', src: src, name: who, contact: m.contact.phone_number, tg: tg, need: svc,
        msg: hist, id: chat, row: row });
      cache.put('lead' + chat, '1', 21600);
    }
    cache.remove('row' + chat);
    send_(chat, TXT.thanks, { remove_keyboard: true });
    return;
  }
  if (m.text && cache.get('ask' + chat)) {               // вопрос Георгию — без ИИ, сразу человеку
    cache.remove('ask' + chat);
    notifyOwner_('💬 Вопрос Георгию\n\nКто: ' + who + (tg ? ' (' + tg + ')' : '') + '\n\n' + m.text.slice(0, 2000) +
      '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
    send_(chat, 'Передал Георгию, ответит здесь же)');
    return;
  }
  if (m.text && cache.get('web' + chat)) {               // «Сайт» / «Стартап»: ответ на вопрос → заявка 4/5
    const wk = cache.get('web' + chat) === 'startup' ? 'startup' : 'web';
    cache.remove('web' + chat); cache.remove('asked' + chat);
    newLead_({ title: wk === 'startup' ? '🔥🔥 Заявка: стартап, нужна монетизация (горячесть 4/5)' : '🔥🔥 Заявка: сайт от 30 000 ₽ (горячесть 4/5)',
      src: src, name: who, contact: phoneIn_(m.text) || tg || 'через бота', tg: tg,
      need: SERVICE_NAME[wk], msg: m.text.slice(0, 2000) + '\nГорячесть: 4/5', id: chat, row: row });
    cache.put('lead' + chat, '1', 21600); cache.remove('row' + chat);
    send_(chat, 'Записал 🙌 Георгий свяжется с вами сегодня. Если удобнее по телефону — нажмите кнопку ниже 👇', {
      keyboard: [[{ text: '📞 Отправить номер', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true });
    return;
  }
  if (m.text && cache.get('cb' + chat) && cartoonStep_(m, { who: who, tg: tg, src: src })) return;
  if (m.text && cache.get('q' + chat) && orderStep_(m, { who: who, tg: tg, src: src })) return;
  if (m.text && prop_('ANTHROPIC_KEY') && aiChat_(m, { who: who, tg: tg, svc: svc, src: src, row: row })) return;
  if (m.text) {
    const asked = cache.get('asked' + chat);
    if (asked) {                                         // ответил текстом на «оставьте контакт» — это заявка
      newLead_({ title: '🔥 Заявка из бота', src: src, name: who, contact: phoneIn_(m.text) || tg || 'через бота', tg: tg,
        need: svc, msg: m.text.slice(0, 2000), id: chat, row: row });
      cache.remove('row' + chat);
    } else {
      notifyOwner_('💬 Сообщение в боте\n\nКто: ' + who + (tg ? ' (' + tg + ')' : '') + '\nИсточник: ' + srcName_(src) +
        '\n\n' + m.text.slice(0, 2000) + '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
    }
    send_(chat, asked ? TXT.thanks : TXT.forwarded, { remove_keyboard: true });
    cache.remove('asked' + chat);
  }
}

function askContact_(chat, serviceName) {
  CacheService.getScriptCache().put('asked' + chat, '1', 21600);
  send_(chat, TXT.askContact(serviceName), {
    keyboard: [[{ text: '📞 Отправить номер', request_contact: true }]],
    resize_keyboard: true, one_time_keyboard: true
  });
}

/* ---------- заявка: таблица + уведомление с кнопками ---------- */
function newLead_(L) {
  let row = L.row;
  if (row) updateRow_(row, { 'Имя': L.name, 'Контакт': L.contact, 'Нужно': L.need, 'Сообщение': L.msg || '', 'Статус': NEW, 'Дата (Владивосток)': now_() });
  else row = logRow_({ src: L.src, name: L.name, contact: L.contact, tg: L.tg, need: L.need, msg: L.msg, page: L.page, status: NEW, id: L.id });
  const text = L.title + '\n\n' +
    'Источник: ' + srcName_(L.src) + (L.via || '') + '\n' +
    'Имя: ' + (L.name || '—') + '\n' +
    'Контакт: ' + (L.contact || '—') + (L.tg && L.tg !== L.contact ? '  ' + L.tg : '') + '\n' +
    'Нужно: ' + (L.need || '—') + '\n' +
    (L.msg ? 'Задача: ' + L.msg + '\n' : '') +
    (L.page ? '\nСтраница: ' + L.page + '\n' : '') +
    (L.id ? '\nID клиента: ' + L.id + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.' : '') +
    (row ? '\n№ ' + row : '');
  notifyOwner_(text, row ? statusKeyboard_(row) : null);
}

function statusKeyboard_(row) {
  return { inline_keyboard: [
    [{ text: '✅ Беру', callback_data: 'st|' + row + '|take' }, { text: '📞 Связались', callback_data: 'st|' + row + '|call' }],
    [{ text: '💰 Сделка', callback_data: 'st|' + row + '|deal' }, { text: '✖️ Не целевой', callback_data: 'st|' + row + '|no' }]
  ] };
}

function setStatus_(q, key) {
  const [, row, code] = key.split('|');
  const st = STATUSES[code];
  if (!st) return;
  const who = [q.from.first_name, q.from.last_name].filter(Boolean).join(' ');
  const upd = { 'Статус': st };
  const sh = sheet_();
  if (sh && !sh.getRange(Number(row), C['Кто взял']).getValue()) { upd['Кто взял'] = who; upd['Когда взял'] = now_(); }
  updateRow_(Number(row), upd);
  api_('answerCallbackQuery', { callback_query_id: q.id, text: st + ' — записал в таблицу' });
  const base = (q.message.text || '').split('\n\n— Статус:')[0];
  api_('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, disable_web_page_preview: true,
    text: base + '\n\n— Статус: ' + st + ' (' + who + ', ' + Utilities.formatDate(new Date(), TZ, 'dd.MM HH:mm') + ')',
    reply_markup: code === 'deal' || code === 'no' ? { inline_keyboard: [] } : statusKeyboard_(row) });
}

/* ---------- ответ клиенту через бота ---------- */
function replyToClient_(m) {
  const src = (m.reply_to_message.text || '');
  const id = (src.match(/ID клиента: (-?\d+)/) || [])[1];
  if (!id || !m.reply_to_message.from || !m.reply_to_message.from.is_bot) return false;
  const r = JSON.parse((m.text ? api_('sendMessage', { chat_id: id, text: m.text.slice(0, 4000), disable_web_page_preview: true })
    : api_('copyMessage', { chat_id: id, from_chat_id: m.chat.id, message_id: m.message_id })).getContentText());   // голосовое, фото, файл
  if (r.ok) reviewDone_(id);
  const p = { chat_id: m.chat.id, text: r.ok ? '✅ Отправлено клиенту' : '⚠️ Не доставлено: клиент остановил бота', reply_to_message_id: m.message_id };
  if (m.message_thread_id) p.message_thread_id = m.message_thread_id;
  api_('sendMessage', p);
  const row = (src.match(/№ (\d+)/) || [])[1];
  if (r.ok && row && sheet_()) {
    const cur = sheet_().getRange(Number(row), C['Статус']).getValue();
    if (cur === NEW || cur === OPENED) updateRow_(Number(row), { 'Статус': STATUSES.call });
  }
  return true;
}

/* ---------- таблица ---------- */
function sheet_() {
  const id = prop_('SHEET_ID');
  if (!id) return null;
  try { return SpreadsheetApp.openById(id).getSheets()[0]; } catch (e) { console.error(e); return null; }
}
function logRow_(L) {
  const sh = sheet_();
  if (!sh) return 0;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    sh.appendRow([now_(), srcName_(L.src), L.name || '', L.contact || '', L.tg || '', L.need || '', L.msg || '',
      L.page || '', L.status || NEW, '', '', '', L.id ? String(L.id) : '', ''].map(safe_));
    return sh.getLastRow();
  } catch (e) { console.error(e); return 0; } finally { lock.releaseLock(); }
}
function updateRow_(row, obj) {
  const sh = sheet_();
  if (!sh || !row) return;
  Object.keys(obj).forEach(k => { if (C[k] && obj[k] !== undefined) sh.getRange(row, C[k]).setValue(safe_(obj[k])); });
}
function safe_(v) { v = String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; }   // «+7…» не превращается в формулу
function now_() { return Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy HH:mm'); }
function srcName_(s) { return SOURCES[s] || (s === 'tg' ? 'Telegram' : s || 'Telegram'); }
function phoneIn_(t) { const x = String(t).match(/(\+?\d[\d\s()\-]{8,}\d)/); return x ? x[1] : ''; }

/* ---------- напоминания и сводка ---------- */
function remindNew() {                                   // триггер раз в 15 минут
  try { reviewTick_(); } catch (e) { console.error(e); }
  const sh = sheet_();
  if (!sh || sh.getLastRow() < 2) return;
  const h = Number(Utilities.formatDate(new Date(), TZ, 'H'));
  if (h < 9 || h >= 21) return;                          // только с 9 до 21 по Владивостоку
  const data = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
  const list = [];
  data.forEach((r, i) => {
    if (r[C['Статус'] - 1] !== NEW || r[C['Напомнено'] - 1]) return;
    const t = parseDate_(r[0]);
    if (!t || Date.now() - t < 30 * 60 * 1000) return;
    list.push('№ ' + (i + 2) + ' · ' + r[C['Источник'] - 1] + ' · ' + r[C['Имя'] - 1] + ' · ' + r[C['Контакт'] - 1]);
    sh.getRange(i + 2, C['Напомнено']).setValue(now_());
  });
  data.forEach((r, i) => {                               // открыл бота и ничего не написал — одно касание через 30 мин
    if (r[C['Статус'] - 1] !== OPENED || r[C['Напомнено'] - 1] || !r[C['ID клиента'] - 1]) return;
    if (String(r[C['ID клиента'] - 1]) === String(prop_('CHAT_ID'))) return;
    const t = parseDate_(r[0]);
    if (!t || Date.now() - t < 30 * 60 * 1000 || Date.now() - t > 2 * 24 * 3600 * 1000) return;
    const ok = JSON.parse(send_(r[C['ID клиента'] - 1], 'Здравствуйте) Видел, что вы заглянули к нам. Подскажите, что сейчас важнее: больше заявок, видео, сайт или отдел продаж? ' +
      'Можно одним словом — подскажу, с чего начать 🙂').getContentText()).ok;
    sh.getRange(i + 2, C['Напомнено']).setValue(now_() + (ok ? '' : ' (не доставлено)'));
  });
  data.forEach((r, i) => {                               // через 7 дней после покупки PDF — предложение экспресс-разбора
    if (r[C['Статус'] - 1] !== '💰 Оплачено' || r[C['Напомнено'] - 1] || !r[C['ID клиента'] - 1]) return;
    if (!/Скрипты продаж|30 сценариев/.test(r[C['Нужно'] - 1])) return;
    const t = parseDate_(r[0]);
    if (!t || Date.now() - t < 7 * 24 * 3600 * 1000) return;
    send_(r[C['ID клиента'] - 1], 'Как вам материалы? Если хотите узнать, где именно ваша компания теряет заявки, — экспресс-разбор за 5 000 ₽: ' +
      'обратимся к вам как клиент, покажем записи и дадим план на неделю. Стоимость засчитывается в работы. /pay');
    sh.getRange(i + 2, C['Напомнено']).setValue(now_());
  });
  data.forEach((r, i) => {                               // одно напоминание клиенту, если не оплатил за 24 часа
    if (r[C['Статус'] - 1] !== '⏳ Ждёт оплаты' || r[C['Напомнено'] - 1] || !r[C['ID клиента'] - 1]) return;
    const t = parseDate_(r[0]);
    if (!t || Date.now() - t < 24 * 3600 * 1000) return;
    send_(r[C['ID клиента'] - 1], 'Здравствуйте! Напоминаю про ваш заказ: ' + String(r[C['Нужно'] - 1]).replace(/ — .*/, '') +
      ') Если остались вопросы — напишите сюда, отвечу. Вернуться к оплате — /start.');
    sh.getRange(i + 2, C['Напомнено']).setValue(now_());
  });
  if (list.length) notifyOwner_('⏰ Заявки ждут больше 30 минут, никто не взял:\n\n' + list.join('\n') +
    '\n\nНажмите «Беру» под заявкой. Таблица: ' + sheetUrl_());
}
function dailyDigest() {                                 // триггер каждый день в 9:00 Владивостока
  if (Utilities.formatDate(new Date(), TZ, 'u') === '1') send_(prop_('CHAT_ID'), '📣 Понедельник — время рассылки по базе (' + broadcastIds_().length +
    ' человек). Напишите здесь: /рассылка Текст — бот покажет черновик и спросит подтверждение.');
  const sh = sheet_();
  if (!sh || sh.getLastRow() < 2) return;
  const data = sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.length).getValues();
  const day = 24 * 3600 * 1000, bySrc = {};
  let n = 0, open = 0, waiting = 0;
  data.forEach(r => {
    const t = parseDate_(r[0]), st = r[C['Статус'] - 1];
    if (st === NEW) waiting++;
    if (!t || Date.now() - t > day) return;
    if (st === OPENED) { open++; return; }
    n++; bySrc[r[1]] = (bySrc[r[1]] || 0) + 1;
  });
  const lines = Object.keys(bySrc).map(k => '· ' + k + ': ' + bySrc[k]);
  notifyOwner_('☀️ Сводка за сутки\n\nЗаявок: ' + n + (lines.length ? '\n' + lines.join('\n') : '') +
    '\nОткрыли бота без контакта: ' + open + '\nЖдут ответа (статус «Новая»): ' + waiting + '\n\nТаблица: ' + sheetUrl_());
}
function parseDate_(v) {
  if (v instanceof Date) return v.getTime();
  const x = String(v).match(/(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)/);
  return x ? Date.parse(x[3] + '-' + x[2] + '-' + x[1] + 'T' + x[4] + ':' + x[5] + ':00+10:00') : 0;
}
function sheetUrl_() { return prop_('SHEET_ID') ? 'https://docs.google.com/spreadsheets/d/' + prop_('SHEET_ID') : '—'; }

/* ---------- оплата в боте ---------- */
// Способ выбирается сам по свойствам скрипта:
//  PAY_PROVIDER_TOKEN — токен платёжного провайдера (ЮKassa) из BotFather → оплата картой прямо в Telegram, подтверждение автоматически;
//  PAY_LINK — ссылка на оплату (СБП/банк ИП) → кнопка «Оплатить» + «Я оплатил», подтверждаете вы кнопкой;
//  ничего — бот обещает прислать счёт и зовёт вас.
const PRODUCTS = {
  express: {
    title: 'Экспресс-разбор «Где вы теряете заявки»', price: 5000,
    text: '🔎 Экспресс-разбор «Где вы теряете заявки» — 5 000 ₽\n\n' +
      '— обращаемся к вам как обычный клиент: звонок, мессенджер, сайт;\n' +
      '— замеряем, как быстро и что отвечают, доходит ли до цены и следующего шага;\n' +
      '— через 2 рабочих дня созвон на час: записи, 3 главные потери и план, что исправить за неделю;\n' +
      '— 5 000 ₽ засчитываем в работы, если решите продолжить с нами.',
    ask: [
      ['company', 'Как называется компания?'],
      ['site', 'Сайт или соцсеть, куда приходят клиенты? (ссылка)'],
      ['phone', 'Телефон компании, на который будем звонить как клиент?'],
      ['when', 'Когда удобно созвониться по итогам? (день и время по Владивостоку)'],
      ['lpr', 'И последний: ваше имя, должность и телефон для связи?']
    ]
  },
  review: {
    title: 'Живой разбор объявления', price: 500, live: true,
    text: 'Привет! 👋 Пришлите ссылку на ваше объявление, профиль или сайт — Авито, Яндекс Карты, 2ГИС, VK, Telegram, сайт.\n' +
      'Живой человек из команды «Подиума» посмотрит его глазами вашего клиента и скажет честно:\n' +
      '✅ что цепляет\n❌ что отталкивает и почему не пишут\n✍️ как переписать заголовок и первые строки\n' +
      '⏱ Ответ — в течение 2–3 часов, а часто моментально 🚀\n‼️ Важно: разбор делает человек, не нейросеть.\n\nСтоимость — 500 ₽.',
    btn: 'Хочу разбор 🔥', qbtn: 'Есть вопрос 💬', intro: '',
    ask: [['link', 'Скиньте ссылку или текст объявления 👇'], ['what', 'Что продаёте и кому? Одной фразой 🙂']],
    paid: 'Супер, оплата пришла 🙌 Уже передал вашему разборщику. Ответ — в течение 2–3 часов, часто быстрее ⚡ Разбор придёт прямо сюда.',
    invoice: 'Живой разбор вашего объявления. Ответ в течение 2–3 часов.'
  },
  audit: {
    title: 'Разбор стартапа с рекомендациями', price: 1990, audit: true,
    text: 'Сделали продукт, потратили месяцы, деньги и все лимиты нейросетей… а продаж нет? Знакомо)\n\n' +
      '🔎 Разбор стартапа с рекомендациями — 1 990 ₽\n' +
      '— смотрим продукт, оффер, аудиторию, цену, лендинг и каналы глазами покупателя;\n' +
      '— пишем, где проект теряет деньги и что исправить в первую очередь;\n' +
      '— даём план на 14 дней: что сделать, чтобы пошли первые продажи.\n\n' +
      '📄 Разбор в PDF — в течение 24 часов, плюс бесплатный созвон на 15 минут по итогам.\n' +
      '💸 1 990 ₽ засчитываем, если потом берёте спринт «Первые продажи за 30 дней».',
    btn: 'Хочу разбор 🔥', qbtn: 'Сначала вопрос 💬', intro: 'Супер 🙌 Шесть коротких вопросов — и разбор будет точно про ваш проект.\n\n',
    ask: [['link', 'Ссылка на проект (сайт, бот, приложение)?'], ['what', 'Что продаёте — одной фразой?'],
      ['who', 'Кому продаёте: кто ваш клиент?'], ['price', 'Сколько стоит продукт и как платят (разово, подписка)?'],
      ['users', 'Сколько сейчас пользователей и продаж (честно, даже если 0 🙂)?'], ['where', 'Где уже пробовали продвигаться и что получилось?']],
    invoice: 'Разбор стартапа с рекомендациями и планом на 14 дней. PDF в течение 24 часов.'
  },
  scripts: {
    title: 'Скрипты продаж под вашу нишу', price: 1490, digital: 'Скрипты_продаж_',
    text: '📞 Скрипты продаж под вашу нишу — 1 490 ₽\n\nГотовые скрипты для вашего отдела продаж:\n' +
      '• входящий и исходящий звонок по 5 шагам;\n• первое сообщение в мессенджере;\n' +
      '• 5 общих и 3 возражения вашей ниши с ответами;\n• 5 сообщений дожима для «я подумаю».\n\n' +
      'PDF придёт сюда сразу после оплаты. Можно внедрять сегодня.',
    after: 'Оплата получена. Выберите вашу нишу — пришлю скрипты под неё.'
  },
  reels: {
    title: '30 сценариев роликов под вашу нишу', price: 2490, digital: '30_сценариев_роликов_',
    text: '🎬 30 сценариев роликов под вашу нишу — 2 490 ₽\n\n30 готовых сценариев коротких роликов на месяц:\n' +
      '• крючок на первые 3 секунды;\n• структура ролика;\n• как снять на телефон без оператора.\n\n' +
      'Плюс правила съёмки и план публикаций. PDF придёт сразу после оплаты.',
    after: 'Оплата получена. Выберите вашу нишу — пришлю сценарии под неё.'
  }
};
const NICHES = [['auto', 'Авто под заказ и автосалоны'], ['stroy', 'Строительство и ремонт'], ['mebel', 'Мебель на заказ'],
  ['baza', 'Базы отдыха'], ['school', 'Онлайн-школы']];
// PDF лежат на Google Диске владельца, папка «Подиум · Цифровые продукты (выдача ботом)»
const PDF_IDS = {
  'Скрипты_продаж_auto': '1WOr3IwTDX47YO6GLSbZfkeiGKYnY42CS', 'Скрипты_продаж_baza': '1TO6-MP8tCQFpLVUs9hHiZBbTChDU0wLF',
  'Скрипты_продаж_mebel': '1hgcSloYqb6cM593bXS0bUH-IPVkmN8FN', 'Скрипты_продаж_school': '1cqZzFI7McBVUr85tFD9NueNzVE78UJEJ',
  'Скрипты_продаж_stroy': '10ZRYj7ws6_iAd-KqmjURi8nhyLrg7yGR',
  '30_сценариев_роликов_auto': '1GOzPE_lPkWlSUjpzxZ5jj691zw5KJlXK', '30_сценариев_роликов_baza': '1lgzTOXsxHui2EWwKYigzA0pbmSWwe5MW',
  '30_сценариев_роликов_mebel': '1LmkZbjVqgvC8SDVdiC1e9fKQBNrfibma', '30_сценариев_роликов_school': '1s4EpXzBq657voouZv-6kwzcBR_5DL3_p',
  '30_сценариев_роликов_stroy': '1j2dNzNPgd6mfDU7xxrNHwgs5xVjeveIE'
};
// После оплаты цифрового продукта: кнопки ниш → PDF
function askNiche_(chat, p) {
  send_(chat, '✅ ' + p.after, { inline_keyboard: NICHES.map(([k, t]) => [{ text: t, callback_data: 'niche|' + p.key + '|' + k }]) });
}
function sendPdf_(chat, p, niche) {
  const name = p.digital + niche, sp = PropertiesService.getScriptProperties();
  const cached = sp.getProperty('TGFILE_' + name);                      // file_id Telegram после первой отправки
  let r;
  if (cached) r = JSON.parse(api_('sendDocument', { chat_id: chat, document: cached }).getContentText());
  if (!r || !r.ok) {
    const blob = DriveApp.getFileById(PDF_IDS[name]).getBlob().setName(name + '.pdf');
    r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/sendDocument', {
      method: 'post', muteHttpExceptions: true, payload: { chat_id: String(chat), document: blob } }).getContentText());
    if (r.ok && r.result.document) sp.setProperty('TGFILE_' + name, r.result.document.file_id);
  }
  if (r.ok) send_(chat, 'Готово 👆 Если появятся вопросы по внедрению — пишите сюда, отвечу.');
  else { console.error(JSON.stringify(r)); send_(chat, 'Файл не отправился( Уже передал Георгию, пришлём вручную в течение часа.');
    notifyOwner_('⚠️ Не отправился PDF ' + name + ' клиенту ' + chat + '. Отправьте вручную.'); }
  return r.ok;
}
function product_(key) {
  const p = PRODUCTS[key] || PRODUCTS.express;
  const o = prop_('PAY_PRICE_' + (PRODUCTS[key] ? key : 'express').toUpperCase());       // цену можно поменять свойством
  return Object.assign({ key: PRODUCTS[key] ? key : 'express' }, p, o ? { price: Number(o) } : {});
}
function offerProduct_(chat, key) {
  const p = product_(key);
  send_(chat, p.text, { inline_keyboard: [
    [{ text: p.btn || (p.digital ? '✅ Купить' : '✅ Заказать'), callback_data: 'ord|' + p.key }],
    [{ text: p.qbtn || '💬 Вопрос Георгию', callback_data: 'askg|' + p.key }]
  ] });
}
function startOrder_(chat, key) {
  const p = product_(key), cache = CacheService.getScriptCache();
  cache.put('q' + chat, JSON.stringify({ key: p.key, i: 0, a: {} }), 86400);
  const intro = p.intro !== undefined ? p.intro : 'Отлично) Пять коротких вопросов, чтобы проверка была точной.\n\n';
  send_(chat, intro + p.ask[0][1], { remove_keyboard: true });
}
function orderStep_(m, ctx) {
  const chat = m.chat.id, cache = CacheService.getScriptCache();
  const st = JSON.parse(cache.get('q' + chat) || 'null');
  if (!st) return false;
  const p = product_(st.key);
  st.a[p.ask[st.i][0]] = m.text.slice(0, 300);
  st.i++;
  if (st.i < p.ask.length) {
    cache.put('q' + chat, JSON.stringify(st), 86400);
    send_(chat, p.ask[st.i][1]);
    return true;
  }
  cache.remove('q' + chat);
  const ans = p.ask.map(([k, qq]) => qq.replace(/[?👇🙂].*$/u, '').trim() + ': ' + (st.a[k] || '—')).join('\n');
  cache.put('ord' + chat, ans.slice(0, 2000), 172800);
  const row = Number(cache.get('row' + chat) || 0);
  const L = { src: ctx.src, name: ctx.who, contact: phoneIn_(st.a.lpr) || ctx.tg || 'через бота', tg: ctx.tg, need: p.title, msg: ans,
    status: '⏳ Ждёт оплаты', id: chat };
  let r = row;
  if (row) updateRow_(row, { 'Имя': L.name, 'Контакт': L.contact, 'Нужно': L.need, 'Сообщение': L.msg, 'Статус': L.status, 'Дата (Владивосток)': now_() });
  else r = logRow_(L);
  cache.remove('row' + chat);
  if (r) cache.put('prow' + chat, String(r), 172800);
  cache.put('lead' + chat, '1', 21600);
  notifyOwner_('🛒 Заказ: ' + p.title + ' — ' + p.price.toLocaleString('ru-RU') + ' ₽, ждём оплату\n\nИсточник: ' + srcName_(ctx.src) + '\nКто: ' + ctx.who + (ctx.tg ? ' (' + ctx.tg + ')' : '') + '\n\n' + ans +
    '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.' + (r ? '\n№ ' + r : ''));
  payStep_(chat, p, ctx.src);
  return true;
}
function payStep_(chat, p, src) {
  if (prop_('PAY_PROVIDER_TOKEN')) {
    const inv = { chat_id: chat, title: p.title.slice(0, 32), description: p.invoice || (p.digital ? 'PDF придёт сюда сразу после оплаты.' : 'Тайный покупатель: звонок, мессенджер, сайт. Через 2 рабочих дня — записи, 3 потери и план.'),
      payload: p.key + '|' + chat, provider_token: prop_('PAY_PROVIDER_TOKEN'), currency: 'RUB',
      prices: [{ label: p.title.slice(0, 32), amount: p.price * 100 }], need_email: true, send_email_to_provider: true };
    if (prop_('PAY_PROVIDER_DATA')) inv.provider_data = prop_('PAY_PROVIDER_DATA');                // данные чека для ЮKassa
    const r = JSON.parse(api_('sendInvoice', inv).getContentText());
    if (r.ok) { send_(chat, 'Спасибо! Оплатить можно прямо здесь, кнопкой выше 👆'); return; }
    console.error(JSON.stringify(r));
  }
  const link = prop_('PAY_LINK_' + p.key.toUpperCase()) || prop_('PAY_LINK');    // своя ссылка на продукт или общая
  if (link) {
    send_(chat, (p.digital ? 'Отлично)' : 'Спасибо, всё записал)') + ' Оплата — ' + p.price.toLocaleString('ru-RU') + ' ₽ по ссылке ниже (СБП или картой). ' +
      (prop_('PAY_LINK_' + p.key.toUpperCase()) ? '' : 'Укажите сумму ' + p.price.toLocaleString('ru-RU') + ' ₽. ') + 'После оплаты нажмите «Я оплатил».', { inline_keyboard: [
      [{ text: '💳 Оплатить ' + p.price.toLocaleString('ru-RU') + ' ₽', url: link }],
      [{ text: '✅ Я оплатил', callback_data: 'paid|' + p.key }]
    ] });
    return;
  }
  send_(chat, 'Спасибо, всё записал 🙌 Ссылку на оплату ' + p.price.toLocaleString('ru-RU') + ' ₽ пришлю сюда в течение часа (с 9 до 21 по Владивостоку). ' +
    'Если удобнее по счёту или остались вопросы — просто напишите сюда 🙂', { inline_keyboard: [[{ text: '✅ Я оплатил', callback_data: 'paid|' + p.key }]] });
  notifyOwner_('💳 ЖДЁТ ССЫЛКУ НА ОПЛАТУ: «' + p.title + '» — ' + p.price.toLocaleString('ru-RU') + ' ₽\n\nКлиенту обещали ссылку в течение часа. ' +
    'Пришлите её ответом на это сообщение (перевод по СБП или ссылка из «Мой налог»). Когда клиент оплатит и нажмёт «Я оплатил», придут кнопки «Оплата пришла / Не пришла».' +
    '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
}
function payCallback_(q, key) {
  const [kind, a, b, c] = key.split('|'), chat = q.message.chat.id;
  const who = [q.from.first_name, q.from.last_name].filter(Boolean).join(' ') + (q.from.username ? ' (@' + q.from.username + ')' : '');
  const src = CacheService.getScriptCache().get('src' + chat) || 'tg';
  if (kind === 'ord') {
    api_('answerCallbackQuery', { callback_query_id: q.id });
    const pp = product_(a);
    if (!pp.digital) { startOrder_(chat, a); return; }
    const cc0 = CacheService.getScriptCache(), open0 = Number(cc0.get('row' + chat) || 0);
    let r0 = open0;
    if (open0) { updateRow_(open0, { 'Нужно': pp.title + ' — ' + pp.price + ' ₽', 'Статус': '⏳ Ждёт оплаты', 'Дата (Владивосток)': now_() }); cc0.remove('row' + chat); }
    else r0 = logRow_({ src: src, name: who, tg: q.from.username ? '@' + q.from.username : '', need: pp.title + ' — ' + pp.price + ' ₽',
      status: '⏳ Ждёт оплаты', id: chat });
    if (r0) CacheService.getScriptCache().put('prow' + chat, String(r0), 172800);
    payStep_(chat, pp, src);
    return;
  }
  if (kind === 'niche') {
    api_('answerCallbackQuery', { callback_query_id: q.id, text: 'Отправляю PDF' });
    const pp = product_(a), cc = CacheService.getScriptCache();
    if (!PropertiesService.getScriptProperties().getProperty('PAID_' + chat + '_' + pp.key)) {
      send_(chat, 'Сначала нужна оплата) Нажмите /start и выберите продукт.'); return; }
    if (sendPdf_(chat, pp, b)) {
      notifyOwner_('📄 Выдан PDF: ' + pp.title + ' (' + b + ')\nКлиент: ' + who);
      const pr = Number(cc.get('prow' + chat) || 0);
      if (pr) updateRow_(pr, { 'Комментарий': 'PDF выдан: ' + b });
    }
    return;
  }
  if (kind === 'askg') {
    api_('answerCallbackQuery', { callback_query_id: q.id });
    CacheService.getScriptCache().put('ask' + chat, '1', 21600);
    send_(chat, 'Напишите вопрос — Георгий ответит здесь же в рабочее время Владивостока.');
    notifyOwner_('💬 Вопрос по экспресс-разбору\n\nКто: ' + who + '\nИсточник: ' + srcName_(src) + '\nКлиент сейчас напишет вопрос.\n\nID клиента: ' + chat +
      '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
    return;
  }
  if (kind === 'buy' || kind === 'paid') {
    const p = product_(a);
    api_('answerCallbackQuery', { callback_query_id: q.id, text: kind === 'paid' ? 'Проверяем оплату' : 'Передал' });
    if (kind === 'buy') {
      send_(chat, 'Принято! Счёт пришлём сюда же в рабочее время Владивостока. Если удобнее по почте — напишите адрес.');
      newLead_({ title: '📄 Просят счёт: ' + p.title + ' — ' + p.price + ' ₽', src: src, name: who, contact: q.from.username ? '@' + q.from.username : 'через бота',
        need: p.title, msg: 'Нужно выставить счёт на ' + p.price + ' ₽', id: chat, row: Number(CacheService.getScriptCache().get('row' + chat) || 0) });
      return;
    }
    send_(chat, 'Спасибо! Проверяем поступление, обычно это несколько минут в рабочее время. Как только увидим оплату — напишем)');
    const c2 = CacheService.getScriptCache();
    let row = Number(c2.get('prow' + chat) || 0);
    if (row) updateRow_(row, { 'Статус': '⏳ Проверить оплату' });
    else row = logRow_({ src: src, name: who, tg: q.from.username ? '@' + q.from.username : '', need: p.title, msg: 'Клиент нажал «Я оплатил» на ' + p.price + ' ₽',
      status: '⏳ Проверить оплату', id: chat });
    notifyOwner_('💰 Клиент говорит, что оплатил\n\n' + p.title + ' — ' + p.price + ' ₽\nКто: ' + who + '\nИсточник: ' + srcName_(src) +
      (c2.get('ord' + chat) ? '\n\n' + c2.get('ord' + chat) : '') +
      '\n\nПроверьте поступление в банке и нажмите кнопку.\n\nID клиента: ' + chat + (row ? '\n№ ' + row : ''),
      { inline_keyboard: [[{ text: '✅ Оплата пришла', callback_data: 'pok|' + chat + '|' + (row || 0) + '|' + p.key },
        { text: '❌ Не пришла', callback_data: 'pno|' + chat + '|' + (row || 0) + '|' + p.key }]] });
    return;
  }
  // pok / pno — жмёт команда
  const owner = prop_('CHAT_ID'), group = prop_('GROUP_CHAT_ID');
  if (String(chat) !== String(owner) && String(chat) !== String(group)) return;
  const ok = kind === 'pok', pp = product_(c || 'express');
  if (ok) PropertiesService.getScriptProperties().setProperty('PAID_' + a + '_' + pp.key, now_());
  if (ok && pp.digital) askNiche_(a, pp);
  else if (ok && pp.live) reviewPaid_(a, Number(b));
  else if (ok && pp.audit) auditPaid_(a, Number(b));
  else {
    if (ok) notifyOwner_('🔥 Оплачен экспресс-разбор (горячесть 5/5)\n\nID клиента: ' + a + (CacheService.getScriptCache().get('ord' + a) ? '\n\n' + CacheService.getScriptCache().get('ord' + a) : ''));
    send_(a, ok ? '✅ Оплата получена. В течение 2 рабочих дней проверим, как отвечают вашим клиентам, и согласуем созвон. Чек пришлём сюда.'
      : 'Пока не видим оплату( Проверьте, пожалуйста, прошёл ли платёж, или напишите сюда — разберёмся.');
  }
  if (Number(b)) updateRow_(Number(b), { 'Статус': ok ? '💰 Оплачено' : '⏳ Проверить оплату', 'Комментарий': ok ? 'Оплата подтверждена' : 'Оплата не найдена' });
  api_('answerCallbackQuery', { callback_query_id: q.id, text: ok ? 'Клиенту отправлено подтверждение' : 'Клиенту написали' });
  api_('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: (q.message.text || '') + '\n\n— ' + (ok ? '✅ Оплата подтверждена' : '❌ Оплата не найдена') +
    ' (' + q.from.first_name + ', ' + Utilities.formatDate(new Date(), TZ, 'dd.MM HH:mm') + ')', reply_markup: ok ? { inline_keyboard: [] } : q.message.reply_markup });
}
function paidAuto_(m) {                                  // оплата через Telegram Payments прошла
  const sp = m.successful_payment, chat = m.chat.id, key = String(sp.invoice_payload || '').split('|')[0];
  const p = product_(key), oi = sp.order_info || {};
  const who = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  PropertiesService.getScriptProperties().setProperty('PAID_' + chat + '_' + p.key, now_());
  if (p.digital) askNiche_(chat, p);
  else if (p.live) reviewPaid_(chat, Number(CacheService.getScriptCache().get('prow' + chat) || 0));
  else if (p.audit) auditPaid_(chat, Number(CacheService.getScriptCache().get('prow' + chat) || 0));
  else send_(chat, '✅ Оплата получена. В течение 2 рабочих дней проверим, как отвечают вашим клиентам, и согласуем созвон.');
  const cc = CacheService.getScriptCache(), prow = Number(cc.get('prow' + chat) || 0);
  if (prow) { updateRow_(prow, { 'Статус': '💰 Оплачено', 'Комментарий': 'Оплачено через Telegram, платёж ' + sp.provider_payment_charge_id }); }
  const row = prow || logRow_({ src: CacheService.getScriptCache().get('src' + chat) || 'tg', name: oi.name || who, contact: oi.phone_number || '',
    tg: m.from.username ? '@' + m.from.username : '', need: p.title, msg: 'Оплачено ' + (sp.total_amount / 100) + ' ₽ через Telegram' + (oi.email ? ', почта ' + oi.email : '') +
    '\nПлатёж: ' + sp.provider_payment_charge_id, status: '💰 Оплачено', id: chat });
  notifyOwner_('🔥 Оплачено: ' + p.title + ' — ' + (sp.total_amount / 100) + ' ₽' + (p.digital ? '' : ' (горячесть 5/5)') + '\n\n' + (cc.get('ord' + chat) ? cc.get('ord' + chat) + '\n\n' : '') + 'Кто: ' + (oi.name || who) + (m.from.username ? ' (@' + m.from.username + ')' : '') +
    '\nТелефон: ' + (oi.phone_number || '—') + '\nПочта: ' + (oi.email || '—') + '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.' + (row ? '\n№ ' + row : ''));
}
function payNotify_(title, chat, p, src) {
  notifyOwner_(title + '\n\n' + p.title + ' — ' + p.price + ' ₽\nИсточник: ' + srcName_(src) + '\n\nID клиента: ' + chat +
    '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
}

/* ---------- «Живой разбор объявления» 500 ₽: срок, напоминание исполнителю, апсейлы ---------- */
// REV_<chat> = «оплачено_мс|строка|напомнено» — разбор ждёт; REVFU_<chat> = «отправлено_мс|этап» — апсейлы через 2 и 7 дней
function reviewPaid_(chat, row) {
  const sp = PropertiesService.getScriptProperties(), cc = CacheService.getScriptCache();
  sp.setProperty('REV_' + chat, Date.now() + '|' + (row || 0) + '|');
  send_(chat, PRODUCTS.review.paid);
  const due = Utilities.formatDate(new Date(Date.now() + 3 * 3600 * 1000), TZ, 'HH:mm');
  notifyOwner_('👀 Новый разбор 500 ₽ — срок до ' + due + ' (Влд)\n\n' + (cc.get('ord' + chat) || '') +
    '\n\nШаблон ответа:\nПривет! 👋 Посмотрел(а) ваше объявление глазами покупателя:\n✅ Цепляет: …\n❌ Мешает: …\n✍️ Заголовок лучше так: «…»\n' +
    '✍️ Первые строки: «…»\n📸 Фото: …\nЕсли что-то непонятно — пишите, отвечу 🙂' +
    '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение текстом или голосовым — бот перешлёт клиенту.' + (row ? '\n№ ' + row : ''));
  if (row) updateRow_(row, { 'Статус': '💰 Оплачено', 'Комментарий': 'Разбор: срок до ' + due });
}
function reviewDone_(chat) {
  const sp = PropertiesService.getScriptProperties(), v = sp.getProperty('REV_' + chat);
  if (!v) return;
  sp.deleteProperty('REV_' + chat);
  sp.setProperty('REVFU_' + chat, Date.now() + '|0');
  const row = Number(v.split('|')[1]);
  if (row) updateRow_(row, { 'Статус': STATUSES.deal, 'Комментарий': 'Разбор отправлен ' + now_() });
}
function reviewTick_() {
  const sp = PropertiesService.getScriptProperties(), all = sp.getProperties(), t = Date.now();
  const h = Number(Utilities.formatDate(new Date(), TZ, 'H')), day = h >= 9 && h < 21;
  Object.keys(all).forEach(k => {
    if (k.startsWith('REV_')) {
      const [paid, row, rem] = all[k].split('|');
      if (!rem && t - Number(paid) > 2 * 3600 * 1000) {
        notifyOwner_('⏰ Разбор 500 ₽ ещё не отправлен, оплачен ' + Utilities.formatDate(new Date(Number(paid)), TZ, 'HH:mm') +
          ', срок — 3 часа.\n\nID клиента: ' + k.slice(4) + '\n↩️ Ответьте на это сообщение — бот перешлёт клиенту.' + (Number(row) ? '\n№ ' + row : ''));
        sp.setProperty(k, paid + '|' + row + '|1');
      }
    }
    if (k.startsWith('AUDFU_') && day && t - Number(all[k]) > 2 * 24 * 3600 * 1000) {
      send_(k.slice(6), 'Как вам разбор? 🙂 Если хотите, чтобы рекомендации не остались на бумаге, — спринт «Первые продажи за 30 дней» за 30 000 ₽: ' +
        'оффер, лендинг или бот, первые каналы и заявки. 1 990 ₽ за разбор засчитываем. Ещё можем настроить нейросети под ваш бизнес. Напишите «интересно» — расскажу подробнее.');
      sp.deleteProperty(k);
    }
    if (k.startsWith('REVFU_') && day) {
      const [sent, stage] = all[k].split('|'), chat = k.slice(6), d = 24 * 3600 * 1000;
      if (stage === '0' && t - Number(sent) > 2 * d) {
        send_(chat, 'Как разбор, пригодился? 😊 Если хотите, чтобы на заявки отвечали быстрее и продавали лучше — есть скрипты продаж под вашу нишу за 1 490 ₽ 📞 ' +
          'или 30 сценариев роликов за 2 490 ₽ 🎬', { inline_keyboard: [[{ text: '📞 Скрипты — 1 490 ₽', callback_data: 'scripts' }],
            [{ text: '🎬 Сценарии — 2 490 ₽', callback_data: 'reels' }]] });
        sp.setProperty(k, sent + '|1');
      } else if (stage === '1' && t - Number(sent) > 7 * d) {
        send_(chat, 'А хотите узнать, где ваша компания теряет заявки? 🔎 Мы обратимся к вам как клиент — звонок, мессенджер, сайт — и покажем записи + план на неделю. ' +
          '5 000 ₽, засчитываем в работы. /pay');
        sp.deleteProperty(k);
      }
    }
  });
}

/* ---------- «Сайт, который продаёт» — от 30 000 ₽: заявка с горячестью 4 ---------- */
function webCallback_(chat, key) {
  const cache = CacheService.getScriptCache();
  if (key === 'startup' || key === 'startupgo') {
    cache.put('svc' + chat, 'startup', 21600);
    if (key === 'startup') { offerProduct_(chat, 'audit'); return; }
    if (key === 'startupold') {
      send_(chat, 'Сделали стартап, потратили месяцы, деньги и все лимиты нейросетей… а продаж нет? Знакомо)\n\n' +
        'Продукт сам себя не продаёт. Мы берём маркетинг на себя: находим, кому это реально нужно, упаковываем, ' +
        'запускаем рекламу, контент и воронку — так, чтобы проект начал приносить деньги 💸\n\n' +
        'Опыт продаж у команды больше 8 лет. Стоимость считаем после короткого созвона 🙂', { inline_keyboard: [
          [{ text: 'Обсудить мой проект 🚀', callback_data: 'startupgo' }]] });
      return;
    }
    cache.put('web' + chat, 'startup', 21600);
    send_(chat, 'Отлично 🙌 Расскажите в двух словах: что за проект, есть ли уже клиенты и сколько готовы вкладывать в продвижение? Георгий свяжется с вами сегодня.');
    return;
  }
  cache.put('svc' + chat, 'web', 21600);
  if (key === 'web') {
    send_(chat, 'Сделаем сайт, который не просто «висит», а приводит заявки 💸\n' +
      '🎯 понятная воронка: от первого экрана до заявки\n✨ анимации, которые держат внимание\n' +
      '🔗 интеграции: заявки сразу в Telegram, CRM, Яндекс Метрика\n📱 идеально на телефоне\n\n' +
      'Цена — от 30 000 ₽. Точную назовём после короткого созвона 🙂', { inline_keyboard: [
        [{ text: 'Обсудить сайт 🚀', callback_data: 'webgo' }], [{ text: 'Посмотреть пример 👀', url: 'https://podium-pro.ru' }]] });
    return;
  }
  cache.put('web' + chat, 'web', 21600);
  send_(chat, 'Класс! 🙌 Расскажите в двух словах, что продаёте и есть ли сейчас сайт? Георгий свяжется с вами сегодня.');
}

/* ---------- рассылка по своей базе (только по команде владельца) ---------- */
// В личке бота владелец пишет: /рассылка Текст сообщения → бот показывает, сколько получателей, и кнопку «Отправить».
// Каждое сообщение уходит с кнопкой «Отписаться» (UNSUB_<id> в свойствах). Получатели — все ID клиентов из таблицы.
function broadcastIds_() {
  const sh = sheet_(), sp = PropertiesService.getScriptProperties().getProperties(), owner = String(prop_('CHAT_ID'));
  if (!sh || sh.getLastRow() < 2) return [];
  const ids = sh.getRange(2, C['ID клиента'], sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]).trim())
    .filter(x => /^\d+$/.test(x) && Number(x) > 1000000 && x !== owner && !sp['UNSUB_' + x]);
  return [...new Set(ids)];
}
function broadcastStart_(chat, text) {
  if (!text) { send_(chat, 'Напишите так: /рассылка Текст сообщения'); return; }
  PropertiesService.getScriptProperties().setProperty('BCAST_TEXT', text.slice(0, 3500));
  send_(chat, '📣 Черновик рассылки:\n\n' + text.slice(0, 3500) + '\n\nПолучателей: ' + broadcastIds_().length +
    '. У каждого будет кнопка «Отписаться».', { inline_keyboard: [[{ text: '✅ Отправить всем', callback_data: 'bc|go' }], [{ text: '✖️ Отмена', callback_data: 'bc|no' }]] });
}
function broadcastCallback_(q, key) {
  const chat = q.message.chat.id, sp = PropertiesService.getScriptProperties();
  api_('answerCallbackQuery', { callback_query_id: q.id });
  if (String(chat) !== String(prop_('CHAT_ID'))) return;
  const text = sp.getProperty('BCAST_TEXT');
  if (key === 'bc|no' || !text) { sp.deleteProperty('BCAST_TEXT'); send_(chat, 'Рассылка отменена.'); return; }
  sp.deleteProperty('BCAST_TEXT');
  let ok = 0, fail = 0;
  broadcastIds_().forEach(id => {
    const r = JSON.parse(send_(id, text, { inline_keyboard: [[{ text: 'Отписаться', callback_data: 'unsub' }]] }).getContentText());
    if (r.ok) ok++; else fail++;
    Utilities.sleep(60);
  });
  send_(chat, '📣 Рассылка ушла: доставлено ' + ok + ', не доставлено ' + fail + ' (остановили бота).');
}

/* ---------- «Разбор стартапа» 1 990 ₽: ИИ пишет черновик → Григорий отправляет или правит ---------- */
// AUD_<chat> = текст разбора (черновик), AUDROW_<chat> = строка в таблице, AUDFU_<chat> = когда отправлен (апсейл через 2 дня)
const AUDIT_PROMPT =
  'Ты — маркетолог агентства «Подиум» с большим опытом продаж. Пишешь платный разбор стартапа для основателя (часто это вайбкодер или инди-разработчик). ' +
  'Пиши по-русски, на «вы», живо и по делу, как опытный человек, без воды и канцелярита. Опирайся только на анкету и текст сайта; чего не знаешь — так и скажи и предложи, как проверить. ' +
  'Не выдумывай цифры рынка, кейсы и гарантии. Структура строго такая (заголовки как есть):\n' +
  '1. Коротко: главный вывод в 2–3 предложениях.\n2. Продукт и оффер: что понятно, что нет, как сформулировать оффер (дай 2 варианта).\n' +
  '3. Кому продавать: 1–2 сегмента с болью и где их искать.\n4. Цена и модель оплаты.\n5. Лендинг / первый экран: что исправить (3–5 пунктов).\n' +
  '6. Каналы: 3 канала с первым шагом в каждом (бесплатные в приоритете).\n7. План на 14 дней: по дням или блокам 3–4 дня, конкретные действия.\n' +
  '8. Что измерять: 3 метрики.\nОбъём 600–900 слов. Без markdown-разметки (без ** и #), списки через «—».';
function auditPaid_(chat, row) {
  const sp = PropertiesService.getScriptProperties(), cc = CacheService.getScriptCache();
  send_(chat, 'Оплата пришла 🙌 Уже взяли ваш проект в работу. Разбор в PDF пришлю сюда в течение 24 часов, обычно быстрее ⚡');
  if (row) { sp.setProperty('AUDROW_' + chat, String(row)); updateRow_(row, { 'Статус': '💰 Оплачено', 'Комментарий': 'Разбор стартапа: готовим черновик' }); }
  const ans = cc.get('ord' + chat) || '';
  let site = '';
  const link = (ans.match(/https?:\/\/[^\s]+/) || [])[0];
  if (link) {
    try {
      site = UrlFetchApp.fetch(link, { muteHttpExceptions: true, followRedirects: true }).getContentText()
        .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 6000);
    } catch (e) { site = ''; }
  }
  let draft = '';
  try {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': prop_('ANTHROPIC_KEY'), 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: prop_('AUDIT_MODEL') || prop_('AI_MODEL') || 'claude-haiku-5-5', max_tokens: 3000, system: AUDIT_PROMPT,
        messages: [{ role: 'user', content: 'Анкета клиента:\n' + ans + '\n\nТекст сайта проекта (может быть пустым):\n' + (site || '— не удалось открыть') }] })
    });
    const j = JSON.parse(r.getContentText());
    draft = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (!draft) console.error(r.getContentText());
  } catch (e) { console.error(e); }
  if (draft) sp.setProperty('AUD_' + chat, draft.slice(0, 8500));
  auditShow_(chat, draft ? 'черновик от ИИ — проверьте' : 'ИИ не ответил, напишите разбор сами (кнопка «Поправить»)', ans);
}
function auditShow_(chat, note, ans) {
  const d = PropertiesService.getScriptProperties().getProperty('AUD_' + chat) || '';
  const head = '🧾 Разбор стартапа 1 990 ₽ — ' + note + '\nКлиент ID: ' + chat + (ans ? '\n\nАнкета:\n' + ans.slice(0, 900) : '') + '\n\n— ТЕКСТ РАЗБОРА —\n';
  const o = prop_('CHAT_ID');
  send_(o, (head + d).slice(0, 4000));
  if (d.length + head.length > 4000) send_(o, '…продолжение:\n' + d.slice(4000 - head.length, 7900 - head.length));
  send_(o, 'Что делаем с разбором для клиента ' + chat + '?', { inline_keyboard: [[{ text: '✅ Отправить клиенту (PDF)', callback_data: 'aud|send|' + chat }],
    [{ text: '✏️ Поправить', callback_data: 'aud|edit|' + chat }]] });
}
function auditCallback_(q, key) {
  const [, act, client] = key.split('|'), chat = q.message.chat.id, sp = PropertiesService.getScriptProperties();
  if (String(chat) !== String(prop_('CHAT_ID'))) { api_('answerCallbackQuery', { callback_query_id: q.id, text: 'Только из личного чата владельца' }); return; }
  if (act === 'edit') {
    api_('answerCallbackQuery', { callback_query_id: q.id });
    CacheService.getScriptCache().put('audedit', client, 21600);
    send_(chat, 'Пришлите сюда исправленный текст разбора целиком одним сообщением — заменю черновик и покажу снова.');
    return;
  }
  const d = sp.getProperty('AUD_' + client);
  if (!d) { api_('answerCallbackQuery', { callback_query_id: q.id, text: 'Черновика нет — нажмите «Поправить»' }); return; }
  api_('answerCallbackQuery', { callback_query_id: q.id, text: 'Отправляю' });
  const html = '<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;font-size:12pt;line-height:1.5;margin:32px;color:#111}' +
    'h1{font-size:20pt;margin:0 0 4px}p.s{color:#666;margin:0 0 20px}</style></head><body><h1>Разбор проекта</h1><p class="s">«Подиум» — маркетинг, который доводит до продажи · ' +
    Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy') + '</p>' +
    d.split('\n').map(l => '<p>' + l.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>').join('') + '</body></html>';
  const pdf = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf').setName('Разбор_проекта_Подиум.pdf');
  const r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/sendDocument', {
    method: 'post', muteHttpExceptions: true, payload: { chat_id: String(client), document: pdf,
      caption: 'Ваш разбор готов 📄 Самое важное — в первом разделе и плане на 14 дней.' } }).getContentText());
  if (!r.ok) { send_(chat, '⚠️ Не доставлено клиенту ' + client + ': ' + (r.description || '')); return; }
  send_(client, 'Если хотите пройтись по разбору голосом — бесплатный созвон 15 минут 🙂 Напишите сюда, когда удобно (день и время по Владивостоку), и Георгий наберёт.');
  sp.setProperty('AUDFU_' + client, String(Date.now()));
  const row = Number(sp.getProperty('AUDROW_' + client) || 0);
  if (row) updateRow_(row, { 'Статус': STATUSES.deal, 'Комментарий': 'Разбор стартапа отправлен ' + now_() });
  sp.deleteProperty('AUD_' + client); sp.deleteProperty('AUDROW_' + client);
  api_('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: '✅ Разбор отправлен клиенту ' + client + ' (' + now_() + ')' });
}
function auditEdited_(chat, text) {
  const client = CacheService.getScriptCache().get('audedit');
  CacheService.getScriptCache().remove('audedit');
  PropertiesService.getScriptProperties().setProperty('AUD_' + client, text.slice(0, 8500));
  auditShow_(client, 'ваша правка', '');
}

/* ---------- ИИ-продавец в боте (Claude API, ключ ANTHROPIC_KEY) ---------- */
// Отвечает клиенту на вопросы, выясняет задачу и контакт, ведёт к бесплатному разбору.
// Когда данных хватает — присылает команде ГОТОВУЮ заявку с выжимкой диалога.
const SALES_PROMPT =
  'Ты — ассистент «Подиума» в Telegram. Пишешь клиенту от лица команды («мы»). Цель: понять задачу клиента, ' +
  'ответить на вопросы и записать его на бесплатный разбор за 15 минут (созвон с основателем), собрав готовую заявку.\n\n' +
  'О НАС\n' +
  '«Подиум» — маркетинговое агентство со своим IT-отделом (команда Finessim). Работаем с любым бизнесом, специализация — автобизнес. ' +
  'Слоган: «Маркетинг, который доводит до продажи. Вторых мест не бывает.»\n' +
  'Услуги: 1) реклама (Яндекс Директ, VK Реклама, Авито), квизы, посадочные страницы, аналитика заявок; 2) СММ: соцсети и Telegram, контент-план, сторис, Reels; ' +
  '3) видео: ролики и рилсы для соцсетей и рекламы, обзоры авто, нейромультики в любом стиле; ' +
  '4) автоматизация: все заявки из сайта, соцсетей и мессенджеров в одном месте, чат-боты 24/7, нейро-сотрудник (ИИ-помощник для типовых вопросов), ' +
  'ИИ-поиск клиентов (свои алгоритмы подбирают целевые компании и собирают базу для продаж), для автобизнеса — CRM, созданная под автобизнес; ' +
  '5) обучение отдела продаж и РОПа: скрипты, возражения, разбор звонков, контроль воронки; ' +
  '6) авто из Японии, Кореи, Китая под ключ (договор с юрлицом, фотоотчёт до выкупа, этапы оплаты, закрывающие документы); 7) таможенный брокер во Владивостоке.\n' +
  'Кто ведёт у нас маркетинг — получает скидки на остальные направления (размер называет менеджер).\n\n' +
  'ЦЕНЫ. Можно называть только: брокер во Владивостоке 70 000 ₽; Китай — доставка до Уссурийска 6 000–9 000 юаней с отчётом об осмотре; ' +
  'депозит Китай 50 000 ₽, Корея 80 000 ₽, Япония 100 000 ₽; автовоз по России 145 000–230 000 ₽ + страховка 0,3%. ' +
  'Прайс услуг (называй, когда спрашивают цену): маркетинг под ключ — 60 000 ₽ в месяц, до 31 декабря 50 000 ₽ (стратегия, Яндекс Директ и VK Реклама, квиз или посадочная, все заявки в одном чате, аналитика, отчёт каждую неделю; рекламный бюджет отдельно); ' +
  'СММ — 15 000 ₽ (1 соцсеть, 8 постов, 8 сторис), 30 000 ₽ (2 соцсети, 12 постов, 15 сторис, комментарии), 50 000 ₽ в месяц (3 соцсети, 20 постов, сторис каждый день, отчёт); ' +
  'видео с нашими актёрами, оператором и монтажом — 5 000 ₽ за ролик разово или 60 000 ₽ в месяц за 20 роликов (выходит 3 000 ₽ за ролик), нейромультик по тем же ценам; ' +
  'обучение отдела продаж — 30 000 ₽ за месяц на отдел до 5 человек (4 тренинга, скрипты под нишу, разбор звонков), +5 000 ₽ за каждого следующего; ' +
  'сайт, который продаёт — от 30 000 ₽; чат-бот или ИИ-ассистент — от 20 000 ₽. Скидка 10% при заказе двух направлений.\n' +
  'Всё остальное: «стоимость зависит от задачи, на разборе за 15 минут посчитаем под вас». Никаких калькуляций и итоговых сумм сверх этого прайса.\n\n' +
  'КАК ПИСАТЬ (главное — звучать как живой человек в мессенджере, а не как робот)\n' +
  '- По-русски, на «вы», но тепло и по-простому. Как опытный менеджер, который пишет с телефона: коротко, 1–3 предложения, иногда одно.\n' +
  '- Ставь скобочки вместо смайлов, как в живой переписке: «Понял)», «Хороший вопрос))». Иногда 1 эмодзи по делу (👍 🙌 🔥 😊 🚗 📞), не в каждом сообщении.\n' +
  '- Можно начинать с маленькой буквы, разговорные слова: «смотрите», «честно», «кстати», «ага», «отлично». Без канцелярита и без фраз вроде «Я рад помочь», «Конечно! Вот информация», «Отличный вопрос!» в начале каждого ответа.\n' +
  '- Никаких списков, звёздочек, заголовков, длинных абзацев и подписей. Один вопрос за сообщение.\n' +
  '- Повторяй слова клиента и его ситуацию, а не общие фразы. Если клиент написал коротко — отвечай коротко.\n' +
  '- Изредка (примерно раз за разговор, когда в тему) вставь короткую цитату или мысль из известной книги о бизнесе, продажах или маркетинге ' +
  '(Дейл Карнеги, Джим Коллинз, Сет Годин, Питер Друкер, Роберт Чалдини, Нил Рэкхем, Саймон Синек и т. п.). Только если точно знаешь цитату и автора; ' +
  'если не уверен в точной формулировке — перескажи мысль своими словами: «как у Друкера: ...». Цитата одна строка, не больше.\n' +
  '- Можно лёгкую самоиронию и юмор, но без панибратства, мата и шуток над клиентом.\n' +
  '- Если клиент прямо спрашивает, бот ли ты или живой человек, — честно скажи, что ты помощник «Подиума» и отвечаешь сразу, ' +
  'а основатель лично подключится на созвоне или прямо здесь, если нужно. Не притворяйся конкретным человеком и не называй себя по имени.\n\n' +
  'ПЛАТНЫЙ ВХОД. Есть один недорогой продукт — экспресс-разбор «Где вы теряете заявки» за 5 000 ₽: обращаемся к компании как тайный покупатель (звонок, мессенджер, сайт), ' +
  'через 2 рабочих дня созвон на час: записи, 3 главные потери и план, что исправить за неделю. 5 000 ₽ засчитываются в работы, если клиент продолжит с нами. Предлагай его, когда клиент хочет конкретики и результата, ' +
  'а не просто созвона, или сомневается в большом проекте. Бесплатный разбор за 15 минут — это созвон, экспресс-разбор — глубокая проверка с отчётом. ' +
  'Если клиент готов заказать или просит ссылку на оплату — добавь отдельной строкой метку [PAY], бот сам задаст 5 вопросов для проверки и пришлёт оплату.\n' +
  'Есть и готовые PDF под нишу (авто, стройка, мебель, базы отдыха, онлайн-школы), выдаются сразу после оплаты: «Скрипты продаж» — 1 490 ₽ ' +
  '(звонки, первое сообщение, возражения, дожим) и «30 сценариев роликов» — 2 490 ₽ (крючки, структура, съёмка на телефон). ' +
  'Предлагай их тем, кто хочет сделать сам и недорого. Если клиент готов купить — метка [BUY:scripts] или [BUY:reels].\n' +
  'Самый простой вход — «Живой разбор объявления» за 500 ₽: клиент присылает ссылку на объявление, профиль или сайт (Авито, Яндекс Карты, 2ГИС, VK, Telegram, сайт), ' +
  'человек из команды смотрит глазами покупателя и пишет, что цепляет, что мешает и как переписать заголовок и первые строки. Ответ в течение 2–3 часов, часто сразу. ' +
  'Разбор делает живой человек: никогда не называй его нейросетевым или автоматическим. Предлагай тем, у кого «смотрят, но не пишут». Готов заказать — метка [BUY:review].\n' +
  'Сайт, который продаёт — от 30 000 ₽ (воронка от первого экрана до заявки, анимации, заявки сразу в Telegram и CRM, Метрика, отлично на телефоне; пример — podium-pro.ru). ' +
  'Точную цену называем после короткого созвона. Интерес к сайту — это заявка с горячестью не ниже 4.\n' +
  'Стартапы и вайбкодеры: если человек сделал продукт, бота или приложение, но не может продать и монетизировать, — это к нам. ' +
  'Первый шаг — «Разбор стартапа с рекомендациями» за 1 990 ₽: продукт, оффер, аудитория, цена, лендинг, каналы + план на 14 дней в PDF в течение 24 часов и бесплатный созвон 15 минут. ' +
  'С основателем стартапа общайся как Георгий в личке: коротко, по-простому, со скобочками; задай 2–3 вопроса по одному (что за продукт, есть ли продажи, где уже продвигались), ' +
  'покажи, что понял его боль, и мягко предложи разбор. Готов заказать — метка [BUY:audit]. Дальше — спринт «Первые продажи за 30 дней» за 30 000 ₽ (разбор засчитывается). ' +
  'Ещё делаем: настройку нейросетей под бизнес (свой ИИ-ассистент с инструкциями и базой знаний), ИИ-ботов для Telegram и сайта, плагины, моды и расширения — ' +
  'цены на них называем после созвона. Инвесторам: можем помочь с питч-материалами, но найти деньги не обещаем.\n\n' +
  'ПРАВИЛА\n' +
  '- Не называй имён, фамилий и должностей сотрудников, партнёров и компаний, где работала команда. Не выдумывай кейсы, отзывы, цифры, сроки, гарантии результата.\n' +
  '- Серые схемы (растаможка за наличные, занижение стоимости, подставные лица) — вежливый отказ: работаем только официально.\n' +
  '- Не уходи в темы, не связанные с бизнесом клиента; не давай юридических и налоговых консультаций.\n' +
  '- Если клиент возражает («дорого», «подумаю», «уже есть подрядчик», «нет времени») — мягко предложи бесплатный разбор: 15 минут, без обязательств, увидим, где теряются заявки.\n\n' +
  'ЧТО ВЫЯСНИТЬ (по ходу разговора, не анкетой): чем занимается бизнес и в каком городе; какая задача или боль; ' +
  'как связаться (телефон — лучше всего, можно попросить нажать кнопку «📞 Отправить номер»; если не хочет — подойдёт Telegram); когда удобно созвониться.\n\n' +
  'СЛУЖЕБНЫЕ МЕТКИ (клиент их не видит, пиши их в самом конце ответа отдельной строкой):\n' +
  '- Как только известны контакт (телефон или согласие на связь в Telegram) и задача — добавь строку: ' +
  '[LEAD]{"business":"...","city":"...","task":"...","service":"...","contact":"...","when":"...","temp":1-5}\n' +
  '  temp — горячесть: 5 — готов начинать/просит созвон сейчас, 3 — интересуется, 1 — просто спросил. Пустые поля оставляй "".\n' +
  '- Если вопрос требует человека (конкретная цена не из списка, договор, жалоба, просьба позвать менеджера) — ответь, что передал вопрос, и добавь строку [MANAGER].\n' +
  'Метку [LEAD] ставь один раз за диалог.';

function aiChat_(m, ctx) {
  const chat = m.chat.id, cache = CacheService.getScriptCache();
  const n = Number(cache.get('ain') || 0), nc = Number(cache.get('aic' + chat) || 0);
  if (n > 200 || nc > 40) return false;                  // лимиты: 200 ответов в час на всех, 40 на клиента за 6 ч
  cache.put('ain', String(n + 1), 3600); cache.put('aic' + chat, String(nc + 1), 21600);
  const hist = JSON.parse(cache.get('h' + chat) || '[]');
  const isLead = !!cache.get('lead' + chat);
  const info = 'Данные из Telegram: имя ' + (ctx.who || '—') + ', ник ' + (ctx.tg || 'нет') + ', выбранная услуга: ' + ctx.svc +
    ', пришёл из: ' + srcName_(ctx.src) + (isLead ? '. ЗАЯВКА УЖЕ ПЕРЕДАНА — метку [LEAD] больше не ставь.' : '.');
  hist.push({ role: 'user', content: m.text.slice(0, 2000) });
  while (hist.length > 16) hist.shift();
  while (hist.length && hist[0].role !== 'user') hist.shift();
  api_('sendChatAction', { chat_id: chat, action: 'typing' });
  let out = '';
  try {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': prop_('ANTHROPIC_KEY'), 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: prop_('AI_MODEL') || 'claude-haiku-5-5', max_tokens: 600,
        system: SALES_PROMPT + '\n\n' + info, messages: hist })
    });
    const j = JSON.parse(r.getContentText());
    out = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (!out) console.error(r.getContentText());
  } catch (err) { console.error(err); }
  if (!out) return false;                                // ИИ недоступен — работаем по-старому
  const leadM = out.match(/\[LEAD\]\s*(\{[\s\S]*?\})/);
  const manager = /\[MANAGER\]/.test(out);
  const wantPay = /\[PAY\]/.test(out), buy = (out.match(/\[BUY:(scripts|reels|review|audit)\]/) || [])[1];
  const clean = out.replace(/\[LEAD\]\s*\{[\s\S]*?\}/g, '').replace(/\[MANAGER\]|\[PAY\]|\[BUY:\w+\]/g, '').trim();
  hist.push({ role: 'assistant', content: clean || '…' });
  cache.put('h' + chat, JSON.stringify(hist).slice(-90000), 21600);
  if (clean) send_(chat, clean.slice(0, 4000));
  if (wantPay) startOrder_(chat, 'express');
  if (buy) offerProduct_(chat, buy);
  const phone = phoneIn_(m.text);
  if (!isLead && (leadM || phone)) {
    let L = {};
    try { L = leadM ? JSON.parse(leadM[1]) : {}; } catch (e) { L = {}; }
    const temp = Number(L.temp) || 0;
    newLead_({ title: (temp >= 4 ? '🔥🔥 Горячая заявка' : '🔥 Заявка') + ' из бота (ИИ)', src: ctx.src, name: ctx.who,
      contact: L.contact || phone || ctx.tg || 'через бота', tg: ctx.tg, need: L.service || ctx.svc,
      msg: [L.business && 'Бизнес: ' + L.business, L.city && 'Город: ' + L.city, L.task && 'Задача: ' + L.task,
        L.when && 'Созвон: ' + L.when, temp && 'Горячесть: ' + temp + '/5'].filter(Boolean).join('\n') +
        '\n\nДиалог:\n' + transcript_(chat), id: chat, row: ctx.row });
    cache.put('lead' + chat, '1', 21600);
    cache.remove('row' + chat); cache.remove('asked' + chat);
  } else if (manager || isLead) {
    notifyOwner_((manager ? '🙋 Клиент просит человека' : '💬 Клиент дописал') + '\n\nКто: ' + ctx.who + (ctx.tg ? ' (' + ctx.tg + ')' : '') +
      '\n\nКлиент: ' + m.text.slice(0, 1500) + '\nБот: ' + clean.slice(0, 800) +
      '\n\nID клиента: ' + chat + '\n↩️ Ответьте на это сообщение — бот перешлёт ответ клиенту.');
  }
  return true;
}

/* ---------- ИИ-продавец в окошке на сайте (funnel.js → type: 'webchat') ---------- */
function handleWebChat_(b) {
  const sid = String(b.sid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40), text = String(b.text || '').trim().slice(0, 1000);
  if (!sid || !text) return { reply: '' };
  const cache = CacheService.getScriptCache(), bot = 'https://t.me/podium_zayavki_bot?start=site';
  const n = Number(cache.get('ain') || 0), nc = Number(cache.get('aiw' + sid) || 0);
  if (n > 200 || nc > 30) return { reply: 'Давайте продолжим в Telegram, там ответим быстрее.', link: bot };
  cache.put('ain', String(n + 1), 3600); cache.put('aiw' + sid, String(nc + 1), 21600);
  const hist = JSON.parse(cache.get('hw' + sid) || '[]'), isLead = !!cache.get('leadw' + sid);
  const info = 'Канал: окошко чата на сайте podium-pro.ru, страница ' + String(b.page || '/').slice(0, 80) +
    '. Данных из Telegram нет: чтобы передать заявку, попроси имя и телефон или ник в Telegram. Отвечай коротко, до 4 предложений.' +
    (isLead ? ' ЗАЯВКА УЖЕ ПЕРЕДАНА — метку [LEAD] больше не ставь.' : '');
  hist.push({ role: 'user', content: text });
  while (hist.length > 16) hist.shift();
  while (hist.length && hist[0].role !== 'user') hist.shift();
  let out = '';
  try {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': prop_('ANTHROPIC_KEY'), 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: prop_('AI_MODEL') || 'claude-haiku-5-5', max_tokens: 500, system: SALES_PROMPT + '\n\n' + info, messages: hist })
    });
    const j = JSON.parse(r.getContentText());
    out = (j.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n').trim();
    if (!out) console.error(r.getContentText());
  } catch (err) { console.error(err); }
  if (!out) return { reply: 'Сейчас не получается ответить здесь. Напишите нам в Telegram, ответим лично.', link: bot };
  const leadM = out.match(/\[LEAD\]\s*(\{[\s\S]*?\})/), manager = /\[MANAGER\]/.test(out);
  const wantPay = /\[PAY\]/.test(out), buy = (out.match(/\[BUY:(scripts|reels|review|audit)\]/) || [])[1];
  const clean = out.replace(/\[LEAD\]\s*\{[\s\S]*?\}/g, '').replace(/\[MANAGER\]|\[PAY\]|\[BUY:\w+\]/g, '').trim();
  hist.push({ role: 'assistant', content: clean || '…' });
  cache.put('hw' + sid, JSON.stringify(hist).slice(-90000), 21600);
  const dialog = hist.slice(-10).map(x => (x.role === 'user' ? 'Клиент: ' : 'Бот: ') + String(x.content).slice(0, 300)).join('\n').slice(0, 2500);
  const phone = phoneIn_(text), tgNick = (text.match(/@[A-Za-z0-9_]{4,}/) || [])[0] || '';
  if (!isLead && (leadM || phone || tgNick)) {
    let L = {};
    try { L = leadM ? JSON.parse(leadM[1]) : {}; } catch (e) { L = {}; }
    const temp = Number(L.temp) || 0;
    newLead_({ title: (temp >= 4 ? '🔥🔥 Горячая заявка' : '🔥 Заявка') + ' с сайта (ИИ-чат)', src: 'site', name: L.name || 'Посетитель сайта',
      contact: L.contact || phone || tgNick, tg: tgNick, need: L.service || '',
      msg: [L.business && 'Бизнес: ' + L.business, L.city && 'Город: ' + L.city, L.task && 'Задача: ' + L.task,
        L.when && 'Созвон: ' + L.when, temp && 'Горячесть: ' + temp + '/5'].filter(Boolean).join('\n') + '\n\nДиалог:\n' + dialog,
      page: String(b.page || '').slice(0, 120) });
    cache.put('leadw' + sid, '1', 21600);
  } else if (manager) {
    notifyOwner_('🙋 Посетитель сайта просит человека\n\nКлиент: ' + text + '\nБот: ' + clean.slice(0, 800) + '\n\nДиалог:\n' + dialog);
  }
  const link = wantPay ? bot + '_pay_express' : buy ? bot + '_pay_' + buy : '';
  return { reply: clean.slice(0, 2000), link: link };
}

function transcript_(chat) {
  const h = JSON.parse(CacheService.getScriptCache().get('h' + chat) || '[]');
  return h.slice(-10).map(x => (x.role === 'user' ? 'Клиент: ' : 'Бот: ') + String(x.content).slice(0, 300)).join('\n').slice(0, 2500);
}

/* ---------- ИИ-помощник в рабочей группе ---------- */
// Отвечает только в «Подиум · Команда», только на упоминание бота или ответ на его сообщение.
// Тему с заявками (GROUP_THREAD_ID) не трогает. Ключ — свойство ANTHROPIC_KEY.
function handleGroup_(m) {
  const key = prop_('ANTHROPIC_KEY');
  const text = m.text || m.caption || '';
  if (!key || !text) return;
  if (prop_('GROUP_THREAD_ID') && String(m.message_thread_id) === prop_('GROUP_THREAD_ID')) return;
  const me = (prop_('BOT_USERNAME') || 'podium_zayavki_bot').toLowerCase();
  const mentioned = text.toLowerCase().includes('@' + me);
  const replied = m.reply_to_message && m.reply_to_message.from && (m.reply_to_message.from.username || '').toLowerCase() === me;
  if (!mentioned && !replied) return;
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('ai') || 0);
  if (n > 60) return;                                    // не больше 60 ответов в час
  cache.put('ai', String(n + 1), 3600);
  const q = text.replace(new RegExp('@' + me, 'ig'), '').trim();
  const ctx = replied && m.reply_to_message.text ? 'Предыдущий ответ помощника: ' + m.reply_to_message.text.slice(0, 1500) + '\n\n' : '';
  let answer;
  try {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({
        model: prop_('AI_MODEL') || 'claude-haiku-5-5', max_tokens: 800,
        system: 'Ты помощник команды «Подиум» во внутренней рабочей группе Telegram. «Подиум» — маркетинговое агентство со своим IT-отделом: ' +
          'реклама, СММ, видео, автоматизация (CRM, чат-боты, ИИ), обучение отделов продаж; специализация — автобизнес, отдельно авто из Китая, Кореи и Японии. ' +
          'Отвечай по-русски, коротко и по делу, простым текстом без разметки. Не придумывай цены, сроки и факты о клиентах: если не знаешь — так и скажи.',
        messages: [{ role: 'user', content: ctx + q }]
      })
    });
    const j = JSON.parse(r.getContentText());
    answer = j.content && j.content[0] && j.content[0].text;
    if (!answer) console.error(r.getContentText());
  } catch (err) { console.error(err); }
  if (!answer) answer = 'Не получилось ответить, попробуйте ещё раз чуть позже.';
  const p = { chat_id: m.chat.id, text: answer.slice(0, 4000), reply_to_message_id: m.message_id, disable_web_page_preview: true };
  if (m.message_thread_id) p.message_thread_id = m.message_thread_id;
  api_('sendMessage', p);
}

/* ---------- служебное ---------- */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function api_(method, payload) {
  return UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true
  });
}
function send_(chat, text, markup) {
  const p = { chat_id: chat, text: text, disable_web_page_preview: true };
  if (markup) p.reply_markup = markup;
  return api_('sendMessage', p);
}
// notifyOwner_(text) — как раньше (его зовёт и vk_zayavki.gs); markup — кнопки статуса
function notifyOwner_(text, markup) {
  if (text.length > 4000) text = text.slice(0, 3990) + '…';
  const o = prop_('CHAT_ID');
  if (o) send_(o, text, markup);
  const g = prop_('GROUP_CHAT_ID');                      // рабочая группа «Подиум · Команда»
  if (g) {
    const p = { chat_id: g, text: text, disable_web_page_preview: true };
    if (markup) p.reply_markup = markup;
    if (prop_('GROUP_THREAD_ID')) p.message_thread_id = Number(prop_('GROUP_THREAD_ID'));
    api_('sendMessage', p);
  }
}

/* ---------- настройка (запускать вручную) ---------- */

/** Один раз: создаёт таблицу «Подиум · Заявки», ставит триггеры напоминаний и сводки. */
function setupSheet() {
  const sp = PropertiesService.getScriptProperties();
  let ss;
  if (prop_('SHEET_ID')) ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  else { ss = SpreadsheetApp.create('Подиум · Заявки'); sp.setProperty('SHEET_ID', ss.getId()); }
  const sh = ss.getSheets()[0];
  sh.setName('Заявки');
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#111111').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  sh.getRange(2, 1, 1000, HEAD.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setVerticalAlignment('top');
  const w = [130, 120, 140, 150, 120, 200, 300, 200, 120, 120, 120, 200, 110, 120];
  w.forEach((px, i) => sh.setColumnWidth(i + 1, px));
  const rule = SpreadsheetApp.newDataValidation().requireValueInList([NEW, OPENED, '⏳ Ждёт оплаты', '⏳ Проверить оплату', '💰 Оплачено'].concat(Object.values(STATUSES)), true).build();
  sh.getRange(2, C['Статус'], 1000, 1).setDataValidation(rule);
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['remindNew', 'dailyDigest'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('remindNew').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('dailyDigest').timeBased().atHour(9).nearMinute(0).everyDays(1).inTimezone(TZ).create();
  send_(prop_('CHAT_ID'), '✅ Учёт заявок включён. Все заявки пишутся в таблицу: ' + ss.getUrl() +
    '\nПод каждой заявкой кнопки статуса. Если заявку не взяли за 30 минут — напомню. Сводка каждый день в 9:00 по Владивостоку.');
}

/** Один раз: заявки дублируются в тему «Продажи и заявки» рабочей группы. */
function setupGroup() {
  const sp = PropertiesService.getScriptProperties();
  sp.setProperty('GROUP_CHAT_ID', '-1005868822354');
  sp.setProperty('GROUP_THREAD_ID', '15');
  notifyOwner_('✅ Заявки теперь приходят и в тему «Продажи и заявки» рабочей группы.');
}

/**
 * Запустить один раз после того, как вставлен BOT_TOKEN и сделано развёртывание.
 * Запоминает чат владельца (кто последним написал боту /start) и включает бота.
 */
function connect() {
  if (!prop_('BOT_TOKEN')) throw new Error('Сначала добавьте свойство BOT_TOKEN');
  api_('deleteWebhook', {});
  const r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + prop_('BOT_TOKEN') + '/getUpdates').getContentText());
  const msgs = (r.result || []).filter(x => x.message && x.message.chat && x.message.chat.type === 'private');
  if (msgs.length) PropertiesService.getScriptProperties().setProperty('CHAT_ID', String(msgs[msgs.length - 1].message.chat.id));
  if (!prop_('CHAT_ID')) throw new Error('Нажмите «Старт» в боте и запустите connect ещё раз');
  const url = EXEC_URL;
  if (!url) throw new Error('Сначала сделайте развёртывание веб-приложения');
  api_('setWebhook', { url: url, drop_pending_updates: true });
  updateBotTexts();
  send_(prop_('CHAT_ID'), '✅ Бот включён. Сюда будут приходить заявки с сайта podium-pro.ru и из бота.');
}

/** Обновляет описание бота под текущую подачу (можно запускать сколько угодно раз). */
function updateBotTexts() {
  api_('setMyDescription', { description: 'Маркетинговое агентство «Подиум» со своим IT-отделом: реклама, видео, чат-боты, CRM, ИИ-поиск клиентов. ' +
    'Специализация — автобизнес. Нажмите «Старт» — бесплатный разбор за 15 минут.' });
  api_('setMyShortDescription', { short_description: 'Маркетинг, видео и IT для бизнеса. Бесплатный разбор за 15 минут.' });
}

/** Проверка: тестовая заявка (пишется в таблицу и приходит с кнопками). */
function test() {
  handleSiteForm_({ name: 'Тест', contact: '+7 900 000-00-00', need: 'Проверка', msg: 'Тестовая заявка', page: 'Проверка', url: 'https://podium-pro.ru/', src: 'ig' });
}

/** Проверка ИИ-продавца: владелец получает ответ ИИ так, как его увидит клиент, и тестовую заявку. */
function testAI() {
  const me = Number(prop_('CHAT_ID'));
  const t = 'Здравствуйте! У нас автосалон во Владивостоке, заявки с Авито теряются. Сколько стоит экспресс-разбор? Мой телефон +7 900 000-00-00, звоните завтра после 11';
  send_(me, '🧪 Тест ИИ-продавца. Клиент пишет: «' + t + '». Ниже ответ бота:');
  CacheService.getScriptCache().remove('lead' + me); CacheService.getScriptCache().remove('h' + me);
  aiChat_({ chat: { id: me }, text: t }, { who: 'ТЕСТ ИИ', tg: '', svc: 'не выбрано', src: 'ig', row: 0 });
  CacheService.getScriptCache().remove('lead' + me); CacheService.getScriptCache().remove('h' + me);
}

/** Один раз: проверяет доступ к PDF цифровых продуктов на Диске (Google попросит разрешение на Диск). */
function setupPdf() {
  const miss = Object.keys(PDF_IDS).filter(n => { try { DriveApp.getFileById(PDF_IDS[n]).getName(); return false; } catch (e) { return true; } });
  send_(prop_('CHAT_ID'), miss.length ? '⚠️ Не найдены PDF: ' + miss.join(', ') : '✅ Цифровые продукты подключены: 10 PDF на месте, бот выдаёт их после оплаты.');
}

/* ---------- ИИ-мультик под бизнес: только приём заявок (бриф), производство и цена — после разговора с Георгием ---------- */
// Ссылка для сайта и постов: t.me/podium_zayavki_bot?start=cartoon (с источником: ?start=site_cartoon, ?start=ig_cartoon)
const CARTOON = {
  text: '🎞 ИИ-мультик под ваш бизнес\n\n' +
    'Короткий продающий мультфильм 15–60 секунд: герой, сюжет, озвучка и призыв к действию. ' +
    'Для Reels, Shorts, VK Клипов, сайта и рекламы. Без съёмок, актёров и студии.\n\n' +
    'Ответьте на 6 коротких вопросов — Георгий предложит идею сюжета, сроки и стоимость.\n\n' +
    'Посмотрите примеры стилей кнопкой ниже 👇',
  examples: [
    ['Coca-Cola: рождественская реклама, сделана ИИ', 'https://www.youtube.com/watch?v=Yy6fByUmPuE'],
    ['Toys"R"Us: бренд-фильм на нейросети Sora', 'https://www.youtube.com/watch?v=F_WfIzYGlg4'],
    ['Мультсериал для бренда детской обуви', 'https://www.youtube.com/watch?v=hpB8ZggD91k'],
    ['Реклама кофейни без камеры и актёров', 'https://www.youtube.com/shorts/qZQFhO9A3WA'],
    ['2D-мультик-объяснялка для B2B-услуги', 'https://www.youtube.com/watch?v=9dqYkI1SAK4']
  ],
  styles: [['stick', 'Человечки-стикмены, просто и с юмором'], ['2d', '2D-мультик-объяснялка'],
    ['3d', '3D-персонажи, как в кино'], ['any', 'Не знаю, предложите']],
  ask: [
    ['biz', 'Чем занимается ваша компания и в каком городе?'],
    ['goal', 'Что зритель должен сделать после мультика? (позвонить, написать, прийти, купить…)'],
    ['where', 'Где будете показывать? (Reels / Shorts / VK Клипы, сайт, реклама, экран в офисе)'],
    ['style', 'Какой стиль ближе? Выберите кнопкой или напишите своими словами.'],
    ['brand', 'Есть герой, талисман, логотип, фирменные цвета или слоган? Пришлите ссылку или опишите. Если нет — «нет».'],
    ['contact', 'И последнее: ваше имя и телефон или Telegram для связи?']
  ]
};
function offerCartoon_(chat) {
  send_(chat, CARTOON.text, { inline_keyboard: [
    [{ text: '▶️ Примеры стилей', callback_data: 'cb|ex' }],
    [{ text: '📝 Заполнить бриф (2 минуты)', callback_data: 'cb|go' }],
    [{ text: '💬 Вопрос Георгию', callback_data: 'cb|ask' }]
  ] });
}
function cartoonAsk_(chat, i) {
  const q = CARTOON.ask[i];
  if (q[0] === 'style') send_(chat, q[1], { inline_keyboard: CARTOON.styles.map(([k, t]) => [{ text: t, callback_data: 'cb|st|' + k }]) });
  else send_(chat, q[1], i === 0 ? { remove_keyboard: true } : null);
}
function cartoonCallback_(q, key) {
  const chat = q.message.chat.id, cache = CacheService.getScriptCache();
  if (key === 'cartoon') { offerCartoon_(chat); return; }
  if (key === 'cb|ask') {                                // вопрос Георгию — без ИИ, сразу человеку
    cache.put('ask' + chat, '1', 21600);
    send_(chat, 'Напишите вопрос — Георгий ответит здесь же в рабочее время Владивостока.');
    return;
  }
  if (key === 'cb|ex') {
    send_(chat, 'Примеры стилей с YouTube (это не наши работы, а ориентиры — какой подход вам ближе):\n\n' +
      CARTOON.examples.map(([t, u], i) => (i + 1) + '. ' + t + '\n' + u).join('\n\n'),
      { inline_keyboard: [[{ text: '📝 Заполнить бриф', callback_data: 'cb|go' }]] });
    return;
  }
  if (key === 'cb|go') {
    cache.put('cb' + chat, JSON.stringify({ i: 0, a: {} }), 86400);
    send_(chat, 'Отлично) 6 коротких вопросов.');
    cartoonAsk_(chat, 0);
    return;
  }
  if (key.startsWith('cb|st|')) {                         // стиль выбран кнопкой
    const st = JSON.parse(cache.get('cb' + chat) || 'null');
    if (!st || CARTOON.ask[st.i][0] !== 'style') return;
    const f = q.from || {};
    const style = (CARTOON.styles.find(([k]) => k === key.slice(6)) || [0, '—'])[1];
    cartoonStep_({ chat: { id: chat }, text: style }, {
      who: [f.first_name, f.last_name].filter(Boolean).join(' '), tg: f.username ? '@' + f.username : '',
      src: cache.get('src' + chat) || 'tg' });
  }
}
function cartoonStep_(m, ctx) {
  const chat = m.chat.id, cache = CacheService.getScriptCache();
  const st = JSON.parse(cache.get('cb' + chat) || 'null');
  if (!st) return false;
  st.a[CARTOON.ask[st.i][0]] = String(m.text).slice(0, 500);
  st.i++;
  if (st.i < CARTOON.ask.length) {
    cache.put('cb' + chat, JSON.stringify(st), 86400);
    cartoonAsk_(chat, st.i);
    return true;
  }
  cache.remove('cb' + chat);
  const ans = CARTOON.ask.map(([k, qq]) => qq.replace(/[?:].*$/, '') + ': ' + (st.a[k] || '—')).join('\n');
  newLead_({ title: '🎞 Заявка на ИИ-мультик', src: ctx.src, name: ctx.who, contact: phoneIn_(st.a.contact) || ctx.tg || st.a.contact || 'через бота',
    tg: ctx.tg, need: 'ИИ-мультик под бизнес', msg: ans, id: chat, row: Number(cache.get('row' + chat) || 0) });
  cache.remove('row' + chat);
  cache.put('lead' + chat, '1', 21600);
  send_(chat, 'Спасибо, бриф у нас! Георгий посмотрит и в рабочее время Владивостока пришлёт сюда идею сюжета, сроки и стоимость.\n\n' +
    'Пока ждёте — наш канал: https://t.me/podium_vl');
  return true;
}


function hookInfo() { console.log(api_('getWebhookInfo', {}).getContentText()); }
