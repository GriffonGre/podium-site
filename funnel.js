/* Воронка «Подиум». Все настройки — в CONFIG, остальное трогать не нужно. */
const CONFIG = {
  // Адрес обработчика заявок (Google Apps Script → Telegram-бот). Пусто = заявка открывается письмом на почту.
  formUrl: 'https://script.google.com/macros/s/AKfycbwwk29MuyQZOSvDw4pj5IDbBm2vvx0MHbb2FomEgCmhLEFwEoXTiOoPhowOixy3gOvF/exec',
  // Ссылка на Telegram-бота или личный Telegram, например 'https://t.me/podium_zayavki_bot'. Пусто = кнопка скрыта.
  tg: 'https://t.me/podium_zayavki_bot',
  // Номер счётчика Яндекс Метрики (только цифры). Пусто = счётчик не подключён.
  metrika: '114746719',
  mail: 'info@podium-pro.ru'
};

(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Telegram-кнопки: показываем, только когда есть ссылка
  // ?start=… подсказывает боту, с какой страницы пришёл человек
  const PAGE_START = { 'smm.html': 'leads', 'video.html': 'video', 'crm.html': 'it', 'obuchenie.html': 'edu', 'export.html': 'auto', 'zapusk.html': 'start', 'club.html': 'club' };
  const page = location.pathname.split('/').pop();
  // Источник посетителя (?src=ig или utm_source=instagram) запоминаем на визит: он уходит в форму и в бота
  const SRC = { ig: 'ig', instagram: 'ig', th: 'th', threads: 'th', wa: 'wa', whatsapp: 'wa', vl: 'vl', telegram: 'vl', tg: 'vl', vk: 'vk', vkontakte: 'vk', dzen: 'dzen', yt: 'yt', youtube: 'yt', max: 'max' };
  try {
    const q = new URLSearchParams(location.search), raw = (q.get('src') || q.get('utm_source') || '').toLowerCase();
    if (SRC[raw]) sessionStorage.setItem('pd_src', SRC[raw]);
  } catch (x) {}
  const src = (() => { try { return sessionStorage.getItem('pd_src') || ''; } catch (x) { return ''; } })();
  $$('[data-tg]').forEach(a => {
    if (CONFIG.tg) {
      const svc = a.dataset.start === 'founder' ? '' : (PAGE_START[page] || '');
      a.href = CONFIG.tg + '?start=' + [src || 'site', svc].filter(Boolean).join('_'); a.target = '_blank'; a.rel = 'noopener'; a.hidden = false;
    } else a.hidden = true;
  });

  // Меню
  const ovl = $('#menu'), bur = $('.burger');
  const openM = o => { if (!ovl) return; ovl.hidden = !o; document.documentElement.classList.toggle('lock', o); bur && bur.setAttribute('aria-expanded', o); };
  bur && bur.addEventListener('click', () => openM(true));
  ovl && ovl.addEventListener('click', e => { if (e.target.closest('.ovl-x') || e.target.closest('a')) openM(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') openM(false); });

  // Кнопки, которые ведут к форме, подставляют услугу
  const sel = $('#lf-need');
  $$('a[href="#zayavka"][data-need]').forEach(a => a.addEventListener('click', () => { if (sel) sel.value = a.dataset.need; }));

  // Липкая кнопка прячется, когда форма на экране
  const bar = $('.sbar'), box = $('#zayavka');
  if (bar && box && 'IntersectionObserver' in window) {
    new IntersectionObserver(es => es.forEach(e => bar.classList.toggle('hide', e.isIntersecting)), { threshold: .15 }).observe(box);
  }

  // Метрика
  const goal = n => { try { CONFIG.metrika && window.ym && ym(+CONFIG.metrika, 'reachGoal', n); } catch (e) {} };
  if (CONFIG.metrika && !window.ym && (function(){try{return localStorage.getItem('pp_ck')==='yes'}catch(e){return false}})()) {
    (function (m, e, t, r, i, k, a) { m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments) }; m[i].l = 1 * new Date(); k = e.createElement(t), a = e.getElementsByTagName(t)[0], k.async = 1, k.src = r, a.parentNode.insertBefore(k, a) })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');
    ym(+CONFIG.metrika, 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: true });
  }
  $$('a[href^="mailto:"]').forEach(a => a.addEventListener('click', () => goal('email')));
  $$('a[href^="tel:"]').forEach(a => a.addEventListener('click', () => goal('call')));
  $$('[data-tg]').forEach(a => a.addEventListener('click', () => goal('telegram')));

  // Форма
  const f = $('#lead-form');
  if (!f) return;
  const err = $('.err', f), btn = $('button', f);
  const mailText = d => 'Здравствуйте! Заявка с сайта «Подиум».\nИмя: ' + d.name + '\nКонтакт: ' + d.contact + '\nНужно: ' + d.need + (d.msg ? '\nЗадача: ' + d.msg : '');
  const mailHref = d => 'mailto:' + CONFIG.mail + '?subject=' + encodeURIComponent('Заявка с сайта «Подиум»') + '&body=' + encodeURIComponent(mailText(d));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    err.classList.remove('on');
    const d = Object.fromEntries(new FormData(f).entries());
    if (d.website) return; // ловушка для ботов
    let ok = true;
    ['name', 'contact'].forEach(k => { const el = f.elements[k]; const bad = !String(d[k] || '').trim(); el.classList.toggle('bad', bad); if (bad) ok = false; });
    const ag = f.elements.agree; if (!ag.checked) { ok = false; ag.parentElement.style.color = '#FF8A6B'; } else ag.parentElement.style.color = '';
    if (!ok) { err.textContent = 'Заполните имя, контакт и отметьте согласие.'; err.classList.add('on'); return; }
    d.page = document.title; d.url = location.href; d.src = src || 'site';
    btn.disabled = true; btn.textContent = 'Отправляем…';
    const fin = () => { f.closest('.lbox').classList.add('sent'); goal('zayavka'); };
    if (!CONFIG.formUrl) {
      location.href = mailHref(d);
      const dn = $('.done', f.closest('.lbox'));
      if (dn) dn.innerHTML = '<b>Почти готово.</b><p>Открылось письмо с заявкой — нажмите «Отправить». Если почта не открылась, напишите на <a href="mailto:' + CONFIG.mail + '">' + CONFIG.mail + '</a> или позвоните: <a href="tel:+79242544359">+7 924 254-43-59</a>.</p>';
      fin(); return;
    }
    try {
      await fetch(CONFIG.formUrl, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(d) });
      fin();
    } catch (x) {
      btn.disabled = false; btn.textContent = 'Отправить заявку';
      err.innerHTML = 'Не получилось отправить. <a href="' + mailHref(d) + '">Отправьте заявку на почту</a> или позвоните: <a href="tel:+79242544359">+7 924 254-43-59</a>.';
      err.classList.add('on');
    }
  });
})();

/* десктоп: подсветка карточек за курсором */
(()=>{if(!matchMedia('(min-width:1000px) and (hover:hover)').matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
document.querySelectorAll('.who>div,.tile,.es,.s,.cards2 .c,.fincards>div,.vs>div,.pc,.st').forEach(el=>{el.classList.add('glow');
el.addEventListener('pointermove',e=>{const r=el.getBoundingClientRect();el.style.setProperty('--mx',(e.clientX-r.left)+'px');el.style.setProperty('--my',(e.clientY-r.top)+'px')})})})();

/* Портфолио: по клику подгружаем пост Telegram с видео */
document.addEventListener('click',function(e){var b=e.target.closest('.pf .pv:not(.on)');if(!b)return;var p=b.getAttribute('data-post');if(!p)return;b.classList.add('on');b.innerHTML='<iframe loading="lazy" allow="autoplay; fullscreen" title="Видео" src="https://t.me/'+p+'?embed=1&dark=1"></iframe>';});

/* Квиз: 5 вопросов → советы → заявка с ответами */
(function(){var z=document.querySelector('.qz');if(!z)return;var qs=[].slice.call(z.querySelectorAll('.qz-q')),r=z.querySelector('.qz-r'),bar=z.querySelector('.qz-bar i'),ans=[];
var T=[['Откуда клиенты',['сарафан','реклама','соцсети','сайт и поиск','не знаем']],['Скорость ответа',['до 5 мин','до часа','в течение дня','как получится']],['Где заявки',['CRM','таблица','мессенджеры','нигде']],['Ночью и в выходные',['да','иногда','нет']],['Продавцов',['1','2–3','4–10','10+']]];
function tips(){var t=[];
if(ans[0]===0||ans[0]===4)t.push('<b>Нет управляемого потока клиентов.</b> Сарафан нельзя масштабировать. Нужен канал, который включается рекламой и видео и считается в деньгах.');
if(ans[1]>=1)t.push('<b>Медленный ответ.</b> Клиент пишет сразу в несколько компаний и покупает у того, кто ответил первым. Бот и уведомления сокращают ответ до минут.');
if(ans[2]>=1)t.push('<b>Заявки теряются.</b> Таблицы и мессенджеры не напоминают о клиентах. Все заявки должны падать в одно место с ответственным.');
if(ans[3]>=1)t.push('<b>Ночью и в выходные никто не отвечает.</b> ИИ-продавец ответит 24/7 и передаст менеджеру готовую заявку.');
if(ans[4]>=1)t.push('<b>Отдел продаж без единых правил.</b> Скрипты и разбор звонков дают одинаковое качество у каждого менеджера.');
if(ans[4]===0)t.push('<b>Вы продаёте сами.</b> Автоматизация и бот снимут рутину, чтобы у вас оставалось время на сделки.');
if(t.length<2)t.push('<b>База держится крепко.</b> Следующий шаг — масштабировать: новый канал, видео и работа с базой клиентов.');
return t.slice(0,3);}
function show(i){qs.forEach(function(q,k){q.hidden=k!==i});bar.style.width=(i/qs.length*100)+'%';}
z.addEventListener('click',function(e){var b=e.target.closest('.qz-o button');if(b){var i=+b.closest('.qz-q').dataset.i;ans[i]=+b.dataset.v;
 if(i+1<qs.length)show(i+1);else{qs.forEach(function(q){q.hidden=true});bar.style.width='100%';r.querySelector('ul').innerHTML=tips().map(function(x){return'<li>'+x+'</li>'}).join('');r.hidden=false;
  var sum='Квиз: '+T.map(function(t,k){return t[0]+' — '+t[1][ans[k]]}).join('; ');var m=document.querySelector('#lead-form textarea[name=msg]');if(m&&!m.value)m.value=sum;
  try{if(window.ym&&CONFIG.metrika)ym(+CONFIG.metrika,'reachGoal','quiz_done')}catch(x){}}
 return;}
 if(e.target.closest('.qz-again')){ans=[];r.hidden=true;show(0);}});
})();

/* ИИ-продавец в окошке сайта: тот же ИИ, что в боте; заявки падают в таблицу и Telegram команды */
(function(){if(!CONFIG.formUrl||document.querySelector('.aiw'))return;
var sid;try{sid=sessionStorage.getItem('pd_sid')}catch(x){}if(!sid){sid=Math.random().toString(36).slice(2)+Date.now().toString(36);try{sessionStorage.setItem('pd_sid',sid)}catch(x){}}
var btn=document.createElement('button');btn.className='aiw-b';btn.type='button';btn.innerHTML='<i></i>Задать вопрос 💬';btn.setAttribute('aria-label','Задать вопрос');
var w=document.createElement('div');w.className='aiw';w.hidden=true;w.setAttribute('role','dialog');w.setAttribute('aria-label','Чат с ИИ-продавцом');
w.innerHTML='<div class="aiw-h"><div><b>ИИ-продавец «Подиума»</b><small>Отвечает 24/7 · передаст заявку команде</small></div><button class="aiw-x" type="button" aria-label="Закрыть">×</button></div><div class="aiw-m"></div><form class="aiw-f"><input maxlength="1000" placeholder="Напишите вопрос…" aria-label="Сообщение"><button type="submit">→</button></form><div class="aiw-n">Это ИИ. Отправляя сообщение, вы соглашаетесь с <a href="privacy.html" target="_blank" style="color:inherit">политикой</a>.</div>';
document.body.append(btn,w);var m=w.querySelector('.aiw-m'),f=w.querySelector('form'),inp=f.querySelector('input'),busy=false;
function add(c,t,link){var p=document.createElement('p');p.className=c;p.textContent=t;if(link){var a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener';a.textContent='\nОткрыть в Telegram →';p.append(a)}m.append(p);m.scrollTop=m.scrollHeight;return p}
btn.onclick=function(){w.hidden=false;btn.hidden=true;if(!m.children.length)add('a','Привет! 👋 Помогу с рекламой, видео, сайтом или автоматизацией. Расскажите, чем занимаетесь, и подскажу, с чего начать 🙂');inp.focus();try{if(window.ym&&CONFIG.metrika)ym(+CONFIG.metrika,'reachGoal','ai_open')}catch(x){}};
w.querySelector('.aiw-x').onclick=function(){w.hidden=true;btn.hidden=false};
f.onsubmit=function(e){e.preventDefault();var t=inp.value.trim();if(!t||busy)return;busy=true;inp.value='';add('u',t);var wait=add('a t','Печатает…');
fetch(CONFIG.formUrl,{method:'POST',body:JSON.stringify({type:'webchat',sid:sid,text:t,page:location.pathname})}).then(function(r){return r.json()}).then(function(j){wait.remove();add('a',j.reply||'Напишите нам в Telegram, ответим лично.',j.link||(!j.reply?CONFIG.tg+'?start=site':''))})
.catch(function(){wait.remove();add('a','Не получилось ответить здесь. Напишите нам в Telegram, ответим лично.',CONFIG.tg+'?start=site')}).then(function(){busy=false})};
})();
