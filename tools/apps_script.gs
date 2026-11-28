/**
 * «Подиум»: бот @podium_zayavki_bot + приём заявок с сайта podium-pro.ru.
 * Всё бесплатно, работает на Google Apps Script.
 * Токен бота — в «Свойствах скрипта» (BOT_TOKEN), в коде его нет.
 * Куда слать заявки — свойство CHAT_ID (ставится функцией connect()).
 */

const SERVICES = [
  ['leads', 'Больше заявок: маркетинг, СММ, видео'],
  ['crm', 'CRM для автобизнеса'],
  ['edu', 'Обучение отдела продаж и РОПа'],
  ['auto', 'Авто из Китая, Кореи, Японии'],
  ['start', 'Открыть автобизнес'],
  ['club', 'Подиум Клуб'],
  ['other', 'Другое']
];
const SERVICE_NAME = Object.fromEntries(SERVICES);

const TXT = {
  hello:
    'Здравствуйте! Это «Подиум» — маркетинг, CRM и отдел продаж для автобизнеса.\n\n' +
    'Расскажите, что вам интересно, и основатель «Подиума» лично свяжется с вами, ' +
    'задаст пару вопросов и предложит план. Первые клиенты получают особые условия.\n\n' +
    'Что вас интересует?',
  askContact: s =>
    'Отлично: «' + s + '».\n\n' +
    'Оставьте номер телефона кнопкой ниже или просто напишите, как с вами удобнее связаться. ' +
    'Можно сразу коротко описать задачу.',
  thanks:
    'Спасибо! Заявка у нас. Ответим в рабочее время Владивостока.\n\n' +
    'Пока ждёте, загляните в наш канал: https://t.me/podium_vl',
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
  notifyOwner_(
    '🔥 Заявка с сайта\n\n' +
    'Имя: ' + cut(p.name, 100) + '\n' +
    'Контакт: ' + cut(p.contact, 100) + '\n' +
    'Нужно: ' + cut(p.need, 100) + '\n' +
    (p.msg ? 'Задача: ' + cut(p.msg, 1000) + '\n' : '') +
    '\nСтраница: ' + cut(p.page, 120) + '\n' + cut(p.url, 200));
}

/* ---------- бот ---------- */
function handleUpdate_(u) {
  const cache = CacheService.getScriptCache();
  if (cache.get('u' + u.update_id)) return;              // Telegram иногда присылает повтор
  cache.put('u' + u.update_id, '1', 21600);
  const owner = prop_('CHAT_ID');

  if (u.callback_query) {
    const q = u.callback_query, chat = q.message.chat.id, key = q.data;
    api_('answerCallbackQuery', { callback_query_id: q.id });
    cache.put('svc' + chat, key, 21600);
    askContact_(chat, SERVICE_NAME[key] || 'Другое');
    return;
  }
  const m = u.message;
  if (!m || !m.chat || m.chat.type !== 'private') return;
  const chat = m.chat.id;
  if (String(chat) === String(owner) && !(m.text || '').startsWith('/start')) return; // свои сообщения не пересылаем

  if (m.text && m.text.startsWith('/start')) {
    const param = m.text.split(' ')[1] || '';
    if (SERVICE_NAME[param]) { cache.put('svc' + chat, param, 21600); askContact_(chat, SERVICE_NAME[param]); return; }
    send_(chat, TXT.hello, { inline_keyboard: SERVICES.map(([k, t]) => [{ text: t, callback_data: k }]) });
    return;
  }

  const svc = SERVICE_NAME[cache.get('svc' + chat)] || 'не выбрано';
  const who = [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') + (m.from.username ? ' (@' + m.from.username + ')' : '');
  if (m.contact) {
    notifyOwner_('🔥 Заявка из бота\n\nКто: ' + who + '\nТелефон: ' + m.contact.phone_number + '\nНужно: ' + svc);
    send_(chat, TXT.thanks, { remove_keyboard: true });
    return;
  }
  if (m.text) {
    notifyOwner_('💬 Сообщение в боте\n\nКто: ' + who + '\nНужно: ' + svc + '\n\n' + m.text.slice(0, 2000) +
      (m.from.username ? '' : '\n\n(ника нет — ответить можно только через бота или по контакту из текста)'));
    send_(chat, cache.get('asked' + chat) ? TXT.thanks : TXT.forwarded, { remove_keyboard: true });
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
  api_('sendMessage', p);
}
function notifyOwner_(text) { const o = prop_('CHAT_ID'); if (o) send_(o, text); }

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
  api_('setMyDescription', { description: 'Маркетинг, CRM и отдел продаж для автобизнеса. Нажмите «Старт», выберите, что интересно, и основатель «Подиума» свяжется с вами.' });
  api_('setMyShortDescription', { short_description: 'Заявки «Подиума»: маркетинг, CRM, обучение продаж, авто из Китая' });
  send_(prop_('CHAT_ID'), '✅ Бот включён. Сюда будут приходить заявки с сайта podium-pro.ru и из бота.');
}

/** Проверка: присылает тестовую заявку владельцу. */
function test() {
  handleSiteForm_({ name: 'Тест', contact: '+7 900 000-00-00', need: 'Проверка', msg: 'Тестовая заявка', page: 'Проверка', url: 'https://podium-pro.ru/' });
}
