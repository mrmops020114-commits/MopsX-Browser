(() => {
  window.MOPSX_PLUGIN_CATALOG = [
    {
      id: "cat-hide-cookies",
      name: "Cookie-Щит",
      category: "Приватность",
      recommended: true,
      colorA: "#16a34a",
      colorB: "#10b981",
      desc: "Скрывает всплывающие баннеры cookie и окна GDPR-согласия.",
      matches: "*",
      css: "[id*='cookie' i],[class*='cookie-banner' i],[class*='cookie-consent' i],[class*='gdpr' i],#onetrust-banner-sdk,.cc-window,.fc-consent-root{display:none!important;}",
      js: ""
    },
    {
      id: "cat-pip-video",
      name: "Картинка в картинке+",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#6366f1",
      colorB: "#8b5cf6",
      desc: "Добавляет плавающую кнопку PiP поверх видеоплееров на любых сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxPipInit){window.__mopsxPipInit=true;const btn=document.createElement('button');btn.id='mopsx-pip-btn';btn.textContent='PiP';btn.style.cssText='position:fixed;right:18px;bottom:72px;z-index:2147483641;height:32px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(16,20,34,0.72);backdrop-filter:blur(12px);color:#fff;font:600 11.5px system-ui,sans-serif;cursor:pointer;display:none;box-shadow:0 8px 22px rgba(0,0,0,0.4)';btn.onclick=async()=>{const v=[...document.querySelectorAll('video')].find(x=>x.readyState>0&&x.offsetWidth>120);if(!v)return;try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture();}catch{}};document.documentElement.appendChild(btn);setInterval(()=>{const hasV=[...document.querySelectorAll('video')].some(x=>x.readyState>0&&x.offsetWidth>160);btn.style.display=hasV?'inline-flex':'none';btn.style.alignItems='center';},1600);}"
    },
    {
      id: "cat-vid-speed",
      name: "Турбо-скорость видео [ / ]",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#f43f5e",
      colorB: "#fb923c",
      desc: "Клавиши ] и [ меняют скорость видео до 4x, а \\ сбрасывает в 1x.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxVidSpd){window.__mopsxVidSpd=1;const show=(t)=>{let o=document.getElementById('mopsx-spd-osd');if(!o){o=document.createElement('div');o.id='mopsx-spd-osd';o.style.cssText='position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.82);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.2);transition:opacity 200ms';document.documentElement.appendChild(o);}o.textContent=t;o.style.opacity='1';clearTimeout(o._t);o._t=setTimeout(()=>{o.style.opacity='0';},1100);};window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;if(e.key===']'||e.key==='['||e.key==='\\\\'){const d=e.key===']'?0.25:(e.key==='['?-0.25:0);window.__mopsxVidSpd=e.key==='\\\\'?1:Math.min(4,Math.max(0.25,window.__mopsxVidSpd+d));document.querySelectorAll('video').forEach(v=>{v.playbackRate=window.__mopsxVidSpd;});show('Скорость: '+window.__mopsxVidSpd.toFixed(2)+'x');}});}"
    },
    {
      id: "cat-audio-boost",
      name: "Усилитель громкости x3",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#0284c7",
      colorB: "#38bdf8",
      desc: "Клавиши Alt + ↑ / ↓ усиливают тихий звук видео и стримов до 300%.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxGainInit){window.__mopsxGainInit=true;window.__mopsxGainVal=1;const ctx=new(window.AudioContext||window.webkitAudioContext)();const wired=new WeakSet();const hook=()=>{document.querySelectorAll('video,audio').forEach(m=>{if(wired.has(m))return;try{const s=ctx.createMediaElementSource(m);const g=ctx.createGain();g.gain.value=window.__mopsxGainVal;s.connect(g);g.connect(ctx.destination);m.__mxGain=g;wired.add(m);}catch{}});};window.addEventListener('keydown',e=>{if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;e.preventDefault();if(ctx.state==='suspended')ctx.resume();hook();window.__mopsxGainVal=Math.min(3,Math.max(0.5,window.__mopsxGainVal+(e.key==='ArrowUp'?0.25:-0.25)));document.querySelectorAll('video,audio').forEach(m=>{if(m.__mxGain)m.__mxGain.gain.value=window.__mopsxGainVal;});});}"
    },
    {
      id: "cat-yt-ambient",
      name: "YouTube: Чистый кинозал",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#e11d48",
      colorB: "#be123c",
      desc: "Убирает отвлекающие мерч-полки и скругляет углы видеоплеера на YouTube.",
      matches: "youtube.com, youtu.be",
      css: "ytd-merch-shelf-renderer,ytd-enforcement-message-view-model,#clarify-box{display:none!important;}#movie_player video,.html5-video-player{border-radius:14px!important;}",
      js: ""
    },
    {
      id: "cat-yt-shorts-hide",
      name: "YouTube: Скрыть Shorts",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#dc2626",
      colorB: "#f97316",
      desc: "Скрывает ленты Shorts на главной и в боковом меню YouTube.",
      matches: "youtube.com",
      css: "ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-guide-entry-renderer a[title='Shorts'],ytd-mini-guide-entry-renderer[aria-label='Shorts']{display:none!important;}",
      js: ""
    },
    {
      id: "cat-auto-pause-tab",
      name: "Авто-пауза фонового видео",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#7c3aed",
      colorB: "#6366f1",
      desc: "Ставит воспроизводимое видео на паузу при переключении вкладки и возвращает при возврате.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxAutoPause){window.__mopsxAutoPause=true;const pausedSet=new WeakSet();document.addEventListener('visibilitychange',()=>{document.querySelectorAll('video').forEach(v=>{if(document.hidden){if(!v.paused&&!v.ended){pausedSet.add(v);v.pause();}}else if(pausedSet.has(v)){pausedSet.delete(v);v.play().catch(()=>{});}});});}"
    },
    {
      id: "cat-link-preview",
      name: "Превью домена при наведении",
      category: "Приватность",
      recommended: true,
      colorA: "#db2777",
      colorB: "#8b5cf6",
      desc: "Показывает реальный адрес ссылки внизу экрана до нажатия для защиты от подмены.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLinkPrev){window.__mopsxLinkPrev=true;const p=document.createElement('div');p.style.cssText='position:fixed;left:14px;bottom:14px;z-index:2147483645;padding:4px 10px;border-radius:8px;background:rgba(12,16,28,0.88);color:#e2e8f0;font:600 11px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.16);pointer-events:none;opacity:0;transition:opacity 120ms';document.documentElement.appendChild(p);document.addEventListener('mouseover',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||!a.href){p.style.opacity='0';return;}try{const u=new URL(a.href);if(u.protocol.startsWith('http')){p.textContent=u.hostname+u.pathname.slice(0,28);p.style.opacity='1';}else p.style.opacity='0';}catch{p.style.opacity='0';}},true);}"
    },
    {
      id: "cat-stop-autoplay",
      name: "Стоп-Автоплей",
      category: "Приватность",
      recommended: false,
      colorA: "#ef4444",
      colorB: "#b91c1c",
      desc: "Останавливает беззвучное автовоспроизведение роликов на новостных сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxNoAutoPlay){window.__mopsxNoAutoPlay=true;setInterval(()=>{document.querySelectorAll('video').forEach(v=>{if(!v.dataset.mxPlay && !v.paused && v.muted){v.pause();}});},900);window.addEventListener('click',e=>{const v=e.target&&e.target.closest?e.target.closest('video'):null;if(v)v.dataset.mxPlay='1';},true);}"
    },
    {
      id: "cat-referrer-clean",
      name: "Очистка UTM-хвостов в ссылках",
      category: "Приватность",
      recommended: false,
      colorA: "#059669",
      colorB: "#14b8a6",
      desc: "Удаляет параметры отслеживания (utm_*, fbclid, yclid, gclid) при наведении на ссылки.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLinkScrub){window.__mopsxLinkScrub=true;const bad=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','gclid','yclid','_openstat'];document.addEventListener('mouseover',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||!a.href||!a.href.includes('?'))return;try{const u=new URL(a.href);let ch=false;bad.forEach(k=>{if(u.searchParams.has(k)){u.searchParams.delete(k);ch=true;}});if(ch)a.href=u.toString();}catch{}},true);}"
    },
    {
      id: "cat-hide-chats",
      name: "Скрыть виджеты чатов",
      category: "Приватность",
      recommended: false,
      colorA: "#9333ea",
      colorB: "#c084fc",
      desc: "Прячет навязчивые всплывающие пузыри онлайн-консультантов в углу страниц.",
      matches: "*",
      css: "#jivo-iframe-container,.jivo-btn,.intercom-lightweight-app,.intercom-launcher,#hubspot-messages-iframe-container,.crisp-client,#carrotquest-messenger-collapsed-container{display:none!important;}",
      js: ""
    },
    {
      id: "cat-code-copy",
      name: "Копировать код в 1 клик",
      category: "Удобство",
      recommended: true,
      colorA: "#0d9488",
      colorB: "#06b6d4",
      desc: "Добавляет кнопку Copy на блоки <pre> на документациях, GitHub и форумах.",
      matches: "*",
      css: "pre{position:relative!important;}",
      js: "if(!window.__mopsxPreCopy){window.__mopsxPreCopy=true;const add=()=>{document.querySelectorAll('pre').forEach(p=>{if(p.dataset.mxCp)return;p.dataset.mxCp='1';const b=document.createElement('button');b.textContent='Copy';b.style.cssText='position:absolute;top:7px;right:7px;z-index:5;padding:3px 8px;border-radius:7px;border:1px solid rgba(255,255,255,0.22);background:rgba(15,23,42,0.72);color:#e2e8f0;font:600 10.5px system-ui,sans-serif;cursor:pointer';b.onclick=(e)=>{e.stopPropagation();navigator.clipboard?.writeText(p.innerText);b.textContent='OK!';setTimeout(()=>b.textContent='Copy',1200);};p.appendChild(b);});};add();setInterval(add,2200);}"
    },
    {
      id: "cat-focus-read",
      name: "Дзен-режим чтения",
      category: "Удобство",
      recommended: true,
      colorA: "#d97706",
      colorB: "#fbbf24",
      desc: "Центрирует колонки статей на Wikipedia и Habr и увеличивает межстрочный интервал.",
      matches: "wikipedia.org, habr.com",
      css: "body{line-height:1.7!important;}#content,.tm-article-presenter{max-width:960px!important;margin-left:auto!important;margin-right:auto!important;}",
      js: ""
    },
    {
      id: "cat-word-highlight",
      name: "Подсветка совпадений слова",
      category: "Удобство",
      recommended: false,
      colorA: "#eab308",
      colorB: "#f97316",
      desc: "Выдели любое слово мышью — все его копии на странице аккуратно подсветятся.",
      matches: "*",
      css: "::highlight(mopsx-word-hi){background-color:rgba(250,204,21,0.42);color:inherit;}",
      js: "if(!window.__mopsxHiInit && window.CSS && CSS.highlights){window.__mopsxHiInit=true;document.addEventListener('mouseup',()=>{const q=(window.getSelection()?.toString()||'').trim();if(q.length<3||q.length>40||/\\s/.test(q)){CSS.highlights.delete('mopsx-word-hi');return;}const low=q.toLowerCase();const ranges=[];const w=document.createTreeWalker(document.body||document.documentElement,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())&&ranges.length<80){const t=n.nodeValue;if(!t||t.length<low.length)continue;const lt=t.toLowerCase();let i=0;while((i=lt.indexOf(low,i))!==-1&&ranges.length<80){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+low.length);ranges.push(r);i+=low.length;}}if(ranges.length>1)CSS.highlights.set('mopsx-word-hi',new Highlight(...ranges));else CSS.highlights.delete('mopsx-word-hi');});}"
    },
    {
      id: "cat-form-draft",
      name: "Автосохранение черновиков",
      category: "Удобство",
      recommended: false,
      colorA: "#2563eb",
      colorB: "#38bdf8",
      desc: "Сохраняет набранный текст в полях textarea на случай случайной перезагрузки вкладки.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxDraftInit){window.__mopsxDraftInit=true;const key=(el)=>'mx_dr:'+location.pathname+':'+(el.id||el.name||el.placeholder||'ta');document.querySelectorAll('textarea').forEach(el=>{try{const v=sessionStorage.getItem(key(el));if(v&&!el.value)el.value=v;}catch{}});document.addEventListener('input',e=>{const el=e.target;if(el&&el.tagName==='TEXTAREA'){try{sessionStorage.setItem(key(el),el.value);}catch{}}});}"
    },
    {
      id: "cat-unlock-scroll",
      name: "Разблокировка скролла",
      category: "Удобство",
      recommended: false,
      colorA: "#0891b2",
      colorB: "#3b82f6",
      desc: "Возвращает прокрутку страницы, если сайт заблокировал скролл модальным окном.",
      matches: "*",
      css: "html,body{overflow:auto!important;overflow-y:auto!important;}",
      js: ""
    },
    {
      id: "cat-sleek-scroll",
      name: "Тонкий скроллбар",
      category: "Оформление",
      recommended: false,
      colorA: "#6366f1",
      colorB: "#38bdf8",
      desc: "Тонкая полупрозрачная полоса прокрутки вместо громоздкой стандартной.",
      matches: "*",
      css: "::-webkit-scrollbar{width:7px;height:7px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:rgba(124,140,255,0.42);border-radius:99px}::-webkit-scrollbar-thumb:hover{background:rgba(124,140,255,0.75)}",
      js: ""
    },
    {
      id: "cat-warm-night",
      name: "Ночной тёплый фильтр",
      category: "Оформление",
      recommended: false,
      colorA: "#ea580c",
      colorB: "#f59e0b",
      desc: "Мягко смягчает резкий синий спектр экрана вечером для снижения нагрузки на глаза.",
      matches: "*",
      css: "html{filter:sepia(0.16) brightness(0.95) contrast(0.98)!important;}",
      js: ""
    },
    {
      id: "cat-input-glow",
      name: "Подсветка полей ввода",
      category: "Оформление",
      recommended: false,
      colorA: "#4f46e5",
      colorB: "#06b6d4",
      desc: "Добавляет аккуратное неоновое свечение рамке активного поля ввода или поиска.",
      matches: "*",
      css: "input:not([type='checkbox']):not([type='radio']):focus,textarea:focus{outline:none!important;box-shadow:0 0 0 2px rgba(99,102,241,0.55),0 0 14px rgba(56,189,248,0.28)!important;transition:box-shadow 140ms ease!important;}",
      js: ""
    },
    {
      id: "cat-cinema-dim",
      name: "Ночное затемнение картинок",
      category: "Оформление",
      recommended: false,
      colorA: "#334155",
      colorB: "#6366f1",
      desc: "Приглушает слишком яркие изображения на страницах до 82% яркости, а при наведении возвращает 100%.",
      matches: "*",
      css: "img{filter:brightness(0.82)!important;transition:filter 160ms ease!important;}img:hover{filter:brightness(1)!important;}",
      js: ""
    }
  ];

  window.mopsxPlugIconSvg = function mopsxPlugIconSvg(pl) {
    const id = (pl && pl.id) || "";
    if (id.includes("cookie")) {
      return `<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" fill="currentColor" fill-opacity="0.18"/><circle cx="8.5" cy="11.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.5" cy="16.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="9.5" cy="7.5" r="1" fill="currentColor" stroke="none"/></svg>`;
    }
    if (id.includes("pip")) {
      return `<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="15" rx="3" fill="currentColor" fill-opacity="0.12"/><rect x="11.5" y="10.5" width="8.5" height="6" rx="1.6" fill="currentColor" fill-opacity="0.45"/><path d="M6 8l4 4m0-3v3H7"/></svg>`;
    }
    if (id.includes("speed") || id.includes("vid")) {
      return `<svg viewBox="0 0 24 24"><path d="M4.5 16.5a8.5 8.5 0 1 1 15 0" fill="currentColor" fill-opacity="0.16"/><path d="M12 13l4.2-4.2"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/><path d="M7 18.5h10"/></svg>`;
    }
    if (id.includes("audio")) {
      return `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.28"/><path d="M14.8 9.2a4 4 0 0 1 0 5.6"/><path d="M18 6.4a8 8 0 0 1 0 11.2"/></svg>`;
    }
    if (id.includes("shorts")) {
      return `<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="3" fill="currentColor" fill-opacity="0.16"/><polygon points="10.5 9.5 15 12 10.5 14.5 10.5 9.5" fill="currentColor"/><line x1="4" y1="4" x2="20" y2="20"/></svg>`;
    }
    if (id.includes("auto-pause")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" fill="currentColor" fill-opacity="0.16"/><line x1="10" y1="9" x2="10" y2="15" stroke-width="2.4"/><line x1="14" y1="9" x2="14" y2="15" stroke-width="2.4"/></svg>`;
    }
    if (id.includes("yt")) {
      return `<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4" fill="currentColor" fill-opacity="0.22"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"/></svg>`;
    }
    if (id.includes("link")) {
      return `<svg viewBox="0 0 24 24"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.35"/></svg>`;
    }
    if (id.includes("autoplay")) {
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16"/><line x1="10" y1="9" x2="10" y2="15"/><line x1="14" y1="9" x2="14" y2="15"/><line x1="5" y1="5" x2="19" y2="19"/></svg>`;
    }
    if (id.includes("referrer") || id.includes("clean")) {
      return `<svg viewBox="0 0 24 24"><path d="M10 13a4.5 4.5 0 0 0 6.5.5l2.5-2.5a4.5 4.5 0 0 0-6.4-6.4L11 6.2"/><path d="M14 11a4.5 4.5 0 0 0-6.5-.5L5 13a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5"/><path d="M17 17l4 4m0-4l-4 4"/></svg>`;
    }
    if (id.includes("chat")) {
      return `<svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8A2.5 2.5 0 0 1 17.5 16H9l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8z" fill="currentColor" fill-opacity="0.16"/><line x1="4" y1="4" x2="20" y2="20"/></svg>`;
    }
    if (id.includes("copy")) {
      return `<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5" fill="currentColor" fill-opacity="0.24"/><path d="M5.5 15.5h-1A2 2 0 0 1 2.5 13.5v-9a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><polyline points="12 14.5 14 16.5 18 12.5"/></svg>`;
    }
    if (id.includes("read")) {
      return `<svg viewBox="0 0 24 24"><path d="M2 4h6.5a3.5 3.5 0 0 1 3.5 3.5V20a2.5 2.5 0 0 0-2.5-2.5H2z" fill="currentColor" fill-opacity="0.2"/><path d="M22 4h-6.5A3.5 3.5 0 0 0 12 7.5V20a2.5 2.5 0 0 1 2.5-2.5H22z" fill="currentColor" fill-opacity="0.12"/><line x1="5" y1="9" x2="9" y2="9"/><line x1="15" y1="9" x2="19" y2="9"/></svg>`;
    }
    if (id.includes("highlight")) {
      return `<svg viewBox="0 0 24 24"><path d="M14.5 3.5l6 6L9 21H3v-6L14.5 3.5z" fill="currentColor" fill-opacity="0.24"/><path d="M11.5 6.5l6 6"/><line x1="3" y1="21" x2="21" y2="21"/></svg>`;
    }
    if (id.includes("draft")) {
      return `<svg viewBox="0 0 24 24"><path d="M14 2.5H6.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.5z" fill="currentColor" fill-opacity="0.18"/><polyline points="14 2.5 14 8.5 20 8.5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
    }
    if (id.includes("unlock")) {
      return `<svg viewBox="0 0 24 24"><rect x="4.5" y="11" width="15" height="10" rx="2.5" fill="currentColor" fill-opacity="0.22"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/><polyline points="12 14 12 18"/></svg>`;
    }
    if (id.includes("scroll")) {
      return `<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="5" fill="currentColor" fill-opacity="0.15"/><rect x="10.2" y="6.5" width="3.6" height="6" rx="1.8" fill="currentColor"/><polyline points="9.5 16.5 12 19 14.5 16.5"/></svg>`;
    }
    if (id.includes("night") || id.includes("warm") || id.includes("dark")) {
      return `<svg viewBox="0 0 24 24"><path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.8 6.8 0 0 0 10 10z" fill="currentColor" fill-opacity="0.26"/><path d="M17.5 4.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor" stroke="none"/></svg>`;
    }
    if (id.includes("input")) {
      return `<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="3.5" fill="currentColor" fill-opacity="0.18"/><line x1="8" y1="9.5" x2="8" y2="14.5" stroke-width="2.2"/><line x1="11" y1="12" x2="17" y2="12"/></svg>`;
    }
    if (id.includes("cinema") || id.includes("dim")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.16"/><circle cx="8.5" cy="9.5" r="1.7" fill="currentColor"/><path d="M4 17l5-5 3.5 3.5 3-3L20 17"/></svg>`;
    }
    if (id.includes("zoom")) {
      return `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="currentColor" fill-opacity="0.18"/><line x1="21" y1="21" x2="16.5" y2="16.5"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.22"/></svg>`;
  };
})();
