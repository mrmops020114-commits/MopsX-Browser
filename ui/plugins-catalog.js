(() => {
  window.MOPSX_PLUGIN_CATALOG = [
    {
      id: "cat-hide-cookies",
      name: "Cookie-Щит Pro",
      author: "MopsX Security",
      category: "Приватность",
      rating: "4.9",
      users: "18.4K",
      recommended: true,
      colorA: "#22c55e",
      colorB: "#10b981",
      desc: "Автоматически скрывает всплывающие баннеры cookie и окна GDPR-согласия.",
      matches: "*",
      css: "[id*='cookie' i],[class*='cookie-banner' i],[class*='cookie-consent' i],[class*='gdpr' i],#onetrust-banner-sdk,.cc-window,.fc-consent-root{display:none!important;}",
      js: ""
    },
    {
      id: "cat-pip-video",
      name: "Картинка в картинке+",
      author: "MopsX Media",
      category: "YouTube и Видео",
      rating: "4.9",
      users: "15.2K",
      recommended: true,
      colorA: "#6366f1",
      colorB: "#a855f7",
      desc: "Добавляет плавающую кнопку PiP поверх любого видеоплеера на сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxPipInit){window.__mopsxPipInit=true;const btn=document.createElement('button');btn.id='mopsx-pip-btn';btn.textContent='PiP';btn.style.cssText='position:fixed;right:18px;bottom:72px;z-index:2147483641;height:32px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(16,20,34,0.72);backdrop-filter:blur(12px);color:#fff;font:600 11.5px system-ui,sans-serif;cursor:pointer;display:none;box-shadow:0 8px 22px rgba(0,0,0,0.4)';btn.onclick=async()=>{const v=[...document.querySelectorAll('video')].find(x=>x.readyState>0&&x.offsetWidth>120);if(!v)return;try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture();}catch{}};document.documentElement.appendChild(btn);setInterval(()=>{const hasV=[...document.querySelectorAll('video')].some(x=>x.readyState>0&&x.offsetWidth>160);btn.style.display=hasV?'inline-flex':'none';btn.style.alignItems='center';},1600);}"
    },
    {
      id: "cat-vid-speed",
      name: "Турбо-скорость видео [ / ]",
      author: "MopsX Media",
      category: "YouTube и Видео",
      rating: "4.8",
      users: "12.9K",
      recommended: true,
      colorA: "#f43f5e",
      colorB: "#fb923c",
      desc: "Клавиши ] и [ ускоряют или замедляют любое видео до 4x, а \\ сбрасывает в 1x.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxVidSpd){window.__mopsxVidSpd=1;const show=(t)=>{let o=document.getElementById('mopsx-spd-osd');if(!o){o=document.createElement('div');o.id='mopsx-spd-osd';o.style.cssText='position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.82);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.2);transition:opacity 200ms';document.documentElement.appendChild(o);}o.textContent=t;o.style.opacity='1';clearTimeout(o._t);o._t=setTimeout(()=>{o.style.opacity='0';},1100);};window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;if(e.key===']'||e.key==='['||e.key==='\\\\'){const d=e.key===']'?0.25:(e.key==='['?-0.25:0);window.__mopsxVidSpd=e.key==='\\\\'?1:Math.min(4,Math.max(0.25,window.__mopsxVidSpd+d));document.querySelectorAll('video').forEach(v=>{v.playbackRate=window.__mopsxVidSpd;});show('Скорость: '+window.__mopsxVidSpd.toFixed(2)+'x');}});}"
    },
    {
      id: "cat-audio-boost",
      name: "Усилитель громкости x3",
      author: "MopsX Sound",
      category: "YouTube и Видео",
      rating: "4.9",
      users: "11.1K",
      recommended: true,
      colorA: "#0ea5e9",
      colorB: "#38bdf8",
      desc: "Клавиши Alt + ↑ / ↓ усиливают тихий звук видео и стримов до 300%.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxGainInit){window.__mopsxGainInit=true;window.__mopsxGainVal=1;const ctx=new(window.AudioContext||window.webkitAudioContext)();const wired=new WeakSet();const hook=()=>{document.querySelectorAll('video,audio').forEach(m=>{if(wired.has(m))return;try{const s=ctx.createMediaElementSource(m);const g=ctx.createGain();g.gain.value=window.__mopsxGainVal;s.connect(g);g.connect(ctx.destination);m.__mxGain=g;wired.add(m);}catch{}});};window.addEventListener('keydown',e=>{if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;e.preventDefault();if(ctx.state==='suspended')ctx.resume();hook();window.__mopsxGainVal=Math.min(3,Math.max(0.5,window.__mopsxGainVal+(e.key==='ArrowUp'?0.25:-0.25)));document.querySelectorAll('video,audio').forEach(m=>{if(m.__mxGain)m.__mxGain.gain.value=window.__mopsxGainVal;});});}"
    },
    {
      id: "cat-code-copy",
      name: "Копировать код в 1 клик",
      author: "DevTools Lab",
      category: "Удобство",
      rating: "4.9",
      users: "9.8K",
      recommended: true,
      colorA: "#14b8a6",
      colorB: "#06b6d4",
      desc: "Добавляет аккуратную кнопку копирования ко всем блокам <pre> на документациях и форумах.",
      matches: "*",
      css: "pre{position:relative!important;}",
      js: "if(!window.__mopsxPreCopy){window.__mopsxPreCopy=true;const add=()=>{document.querySelectorAll('pre').forEach(p=>{if(p.dataset.mxCp)return;p.dataset.mxCp='1';const b=document.createElement('button');b.textContent='Copy';b.style.cssText='position:absolute;top:7px;right:7px;z-index:5;padding:3px 8px;border-radius:7px;border:1px solid rgba(255,255,255,0.22);background:rgba(15,23,42,0.72);color:#e2e8f0;font:600 10.5px system-ui,sans-serif;cursor:pointer';b.onclick=(e)=>{e.stopPropagation();navigator.clipboard?.writeText(p.innerText);b.textContent='OK!';setTimeout(()=>b.textContent='Copy',1200);};p.appendChild(b);});};add();setInterval(add,2200);}"
    },
    {
      id: "cat-focus-read",
      name: "Дзен-режим чтения",
      author: "MopsX Reader",
      category: "Удобство",
      rating: "4.8",
      users: "8.4K",
      recommended: true,
      colorA: "#f59e0b",
      colorB: "#eab308",
      desc: "Делает статьи на Wikipedia и Habr чище, центрирует колонку и улучшает читаемость.",
      matches: "wikipedia.org, habr.com",
      css: "body{line-height:1.7!important;}#content,.tm-article-presenter{max-width:960px!important;margin-left:auto!important;margin-right:auto!important;}",
      js: ""
    },
    {
      id: "cat-link-preview",
      name: "Антифишинг: превью домена",
      author: "MopsX Security",
      category: "Приватность",
      rating: "4.8",
      users: "7.6K",
      recommended: false,
      colorA: "#ec4899",
      colorB: "#8b5cf6",
      desc: "При наведении на ссылку показывает реальный домен в яркой плашке перед кликом.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLinkPrev){window.__mopsxLinkPrev=true;const p=document.createElement('div');p.style.cssText='position:fixed;left:14px;bottom:14px;z-index:2147483645;padding:4px 10px;border-radius:8px;background:rgba(12,16,28,0.88);color:#e2e8f0;font:600 11px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.16);pointer-events:none;opacity:0;transition:opacity 120ms';document.documentElement.appendChild(p);document.addEventListener('mouseover',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||!a.href){p.style.opacity='0';return;}try{const u=new URL(a.href);if(u.protocol.startsWith('http')){p.textContent=u.hostname+u.pathname.slice(0,28);p.style.opacity='1';}else p.style.opacity='0';}catch{p.style.opacity='0';}},true);}"
    },
    {
      id: "cat-stop-autoplay",
      name: "Стоп-Автоплей",
      author: "MopsX Security",
      category: "Приватность",
      rating: "4.7",
      users: "6.5K",
      recommended: false,
      colorA: "#ef4444",
      colorB: "#dc2626",
      desc: "Отключает внезапное автовоспроизведение рекламных роликов на новостных сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxNoAutoPlay){window.__mopsxNoAutoPlay=true;setInterval(()=>{document.querySelectorAll('video').forEach(v=>{if(!v.dataset.mxPlay && !v.paused && v.muted){v.pause();}});},900);window.addEventListener('click',e=>{const v=e.target&&e.target.closest?e.target.closest('video'):null;if(v)v.dataset.mxPlay='1';},true);}"
    },
    {
      id: "cat-sleek-scroll",
      name: "Тонкий скроллбар",
      author: "MopsX Design",
      category: "Оформление",
      rating: "4.7",
      users: "14.0K",
      recommended: false,
      colorA: "#818cf8",
      colorB: "#38bdf8",
      desc: "Тонкая стильная полупрозрачная полоса прокрутки для всех сайтов.",
      matches: "*",
      css: "::-webkit-scrollbar{width:7px;height:7px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:rgba(124,140,255,0.42);border-radius:99px}::-webkit-scrollbar-thumb:hover{background:rgba(124,140,255,0.75)}",
      js: ""
    },
    {
      id: "cat-warm-night",
      name: "Ночной тёплый фильтр",
      author: "MopsX Design",
      category: "Оформление",
      rating: "4.8",
      users: "9.1K",
      recommended: false,
      colorA: "#f97316",
      colorB: "#fbbf24",
      desc: "Мягко снижает яркий синий свет экрана вечером для защиты глаз.",
      matches: "*",
      css: "html{filter:sepia(0.16) brightness(0.95) contrast(0.98)!important;}",
      js: ""
    },
    {
      id: "cat-unlock-scroll",
      name: "Разблокировка скролла",
      author: "Community",
      category: "Удобство",
      rating: "4.6",
      users: "5.7K",
      recommended: false,
      colorA: "#06b6d4",
      colorB: "#3b82f6",
      desc: "Возвращает прокрутку страниц, если сайт заблокировал скролл всплывающим окном.",
      matches: "*",
      css: "html,body{overflow:auto!important;overflow-y:auto!important;}",
      js: ""
    },
    {
      id: "cat-yt-ambient",
      name: "YouTube: Чистый кинозал",
      author: "MopsX Media",
      category: "YouTube и Видео",
      rating: "4.8",
      users: "10.3K",
      recommended: false,
      colorA: "#e11d48",
      colorB: "#be123c",
      desc: "Скрывает боковые отвлекающие промо-блоки и скругляет плеер на YouTube.",
      matches: "youtube.com, youtu.be",
      css: "ytd-merch-shelf-renderer,ytd-enforcement-message-view-model,#clarify-box{display:none!important;}#movie_player video,.html5-video-player{border-radius:14px!important;}",
      js: ""
    }
  ];

  window.mopsxPlugIconSvg = function mopsxPlugIconSvg(pl) {
    const id = (pl && pl.id) || "";
    if (id.includes("clean")) return `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
    if (id.includes("dark") || id.includes("night")) return `<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    if (id.includes("copy")) return `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
    if (id.includes("yt") || id.includes("vid") || id.includes("pip") || id.includes("autoplay")) return `<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
    if (id.includes("audio")) return `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
    if (id.includes("scroll")) return `<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/><line x1="12" y1="9" x2="12" y2="21"/></svg>`;
    if (id.includes("zoom") || id.includes("link")) return `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;
    if (id.includes("cookie")) return `<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    if (id.includes("read")) return `<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`;
    return `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  };
})();
