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
  ['leads', 'Больше заявок: реклама, СММ'],
  ['video', 'Видео, рилсы, нейромультики'],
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
  club: 'Подиум Клуб', vk: 'ВКонтакте', dzen: 'Дзен', yt: 'YouTube', max: 'MAX', call: 'Звонок/лично'
};
const STATUSES = { take: '✅ В работе', call: '📞 Связались', deal: '💰 Сделка', no: '✖️ Не целевой' };
const NEW = '🆕 Новая', OPENED = '👀 Открыл бота';
const HEAD = ['Дата (Владивосток)', 'Источник', 'Имя', 'Контакт', 'Telegram', 'Нужно', 'Сообщение', 'Страница',
  'Статус', 'Кто взял', 'Когда взял', 'Комментарий', 'ID клиента', 'Напомнено'];
const C = Object.fromEntries(HEAD.map((h, i) => [h, i + 1]));        // номер колонки по названию
const TZ = 'Asia/Vladivostok';

const TXT = {
  hello:
    'Здравствуйте! Это «Подиум» — маркетинговое агентство со своим IT-отделом.\n\n' +
    'Приводим клиентов, снимаем видео и убираем рутину: заявки из всех каналов в одном месте, чат-боты, ИИ-поиск клиентов. ' +
    'Работаем с любым бизнесом, специализация — автобизнес.\n\n' +
    'Первый шаг — бесплатный разбор за 15 минут: посмотрим, где вы теряете заявки, и предложим план.\n\n' +
    'Что вас интересует?',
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
    const body = e && e.postData && e.postData.type === 'application/json' ? JSON.parse(e.postData.contents) : null;
    if (body && body.update_id !== undefined) handleUpdate_(body);
    else handleSiteForm_((e && e.parameter) || {});
  } catch (err) { console.error(err); }
  return ContentService.createTextOutput('ok');
}
function doGet() { return ContentService.createTextOutput('ok'); }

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

  if (u.callback_query) {
    const q = u.callback_query, chat = q.message.chat.id, key = q.data || '';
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
  const isTeam = String(m.chat.id) === String(owner) || String(m.chat.id) === String(group);
  if (isTeam && m.reply_to_message && replyToClient_(m)) return;     // ответ клиенту через бота
  if (String(m.chat.id) === String(group)) { handleGroup_(m); return; }
  if (m.chat.type !== 'private') return;
  const chat = m.chat.id;
  if (String(chat) === String(owner) && !(m.text || '').startsWith('/start')) return; // свои сообщения не пересылаем

  const who = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  const tg = m.from.username ? '@' + m.from.username : '';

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
    if (svc) { cache.put('svc' + chat, svc, 21600); askContact_(chat, SERVICE_NAME[svc]); return; }
    send_(chat, TXT.hello, { inline_keyboard: SERVICES.map(([k, t]) => [{ text: t, callback_data: k }]) });
    return;
  }

  const svc = SERVICE_NAME[cache.get('svc' + chat)] || 'не выбрано';
  const src = cache.get('src' + chat) || 'tg';
  const row = Number(cache.get('row' + chat) || 0);
  if (m.contact) {
    newLead_({ title: '🔥 Заявка из бота', src: src, name: who, contact: m.contact.phone_number, tg: tg, need: svc, id: chat, row: row });
    cache.remove('row' + chat);
    send_(chat, TXT.thanks, { remove_keyboard: true });
    return;
  }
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
  const text = m.text || m.caption;
  if (!text) return false;
  const r = JSON.parse(api_('sendMessage', { chat_id: id, text: text.slice(0, 4000), disable_web_page_preview: true }).getContentText());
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
      L.page || '', L.status || NEW, '', '', '', L.id ? String(L.id) : '', '']);
    return sh.getLastRow();
  } catch (e) { console.error(e); return 0; } finally { lock.releaseLock(); }
}
function updateRow_(row, obj) {
  const sh = sheet_();
  if (!sh || !row) return;
  Object.keys(obj).forEach(k => { if (C[k] && obj[k] !== undefined) sh.getRange(row, C[k]).setValue(obj[k]); });
}
function now_() { return Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy HH:mm'); }
function srcName_(s) { return SOURCES[s] || (s === 'tg' ? 'Telegram' : s || 'Telegram'); }
function phoneIn_(t) { const x = String(t).match(/(\+?\d[\d\s()\-]{8,}\d)/); return x ? x[1] : ''; }

/* ---------- напоминания и сводка ---------- */
function remindNew() {                                   // триггер раз в 15 минут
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
  if (list.length) notifyOwner_('⏰ Заявки ждут больше 30 минут, никто не взял:\n\n' + list.join('\n') +
    '\n\nНажмите «Беру» под заявкой. Таблица: ' + sheetUrl_());
}
function dailyDigest() {                                 // триггер каждый день в 9:00 Владивостока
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
  const w = [130, 120, 140, 150, 120, 200, 300, 200, 120, 120, 120, 200, 110, 120];
  w.forEach((px, i) => sh.setColumnWidth(i + 1, px));
  const rule = SpreadsheetApp.newDataValidation().requireValueInList([NEW, OPENED].concat(Object.values(STATUSES)), true).build();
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
  const url = ScriptApp.getService().getUrl();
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
