(() => {
  const NEWTAB_URL = "https://aether.local/newtab.html";

  const state = {
    tabs: [],
    activeId: -1,
    totalBlocked: 0,
    shieldEnabled: true,
    theme: "obsidian",
    verticalTabs: false,
    showBookmarksBar: true,
    searchEngine: "ddg",
    autoSleep: 5,
    prewarm: true,
    httpsOnly: false,
    clearOnExit: false,
    alwaysOnTop: false,
    autoUpdateOnLaunch: false,
    isIncognito: false,
    openPanel: null,
    quickView: "main",
    bmOpen: false,
    histOpen: false,
    histFilter: "all",
    dlOpen: false,
    volOpen: false,
    spdOpen: false,
    ytbarOpen: false,
    dlFilter: "all",
    dlSearch: "",
    transOpen: false,
    plugOpen: false,
    plugins: [],
    nativeExts: [],
    openExtPopupId: "",
    updateOpen: false,
    updateReleaseId: "",
    appVersion: "2.5.4",
    updateUrl: "",
    updDownloading: false,
    updPercent: 0,
    updLatest: null,
    dlStats: null,
    usageStats: null,
    findOpen: false,
    findMatchCase: false,
    ctxTabId: -1,
    bookmarks: [
      { title: "YouTube", url: "https://www.youtube.com" },
      { title: "GitHub", url: "https://github.com" },
      { title: "Reddit", url: "https://www.reddit.com" },
      { title: "Wikipedia", url: "https://ru.wikipedia.org" },
      { title: "DuckDuckGo", url: "https://duckduckgo.com" }
    ],
    history: [],
    downloads: []
  };

  const $ = (id) => document.getElementById(id);
  const appEl = $("app");
  const tabsH = $("tabs-horizontal");
  const tabsV = $("tabs-vertical");
  const sidebarTabs = $("sidebar-tabs");
  const omnibox = $("omnibox-input");
  const suggestEl = $("omnibox-suggest");
  const siteLock = $("site-lock");
  const shieldBtn = $("btn-shield");
  const shieldCount = $("shield-count");
  const zoomBadge = $("zoom-badge");
  const loadingBar = $("loading-bar");
  const bmBtn = $("btn-bookmark");
  const findBar = $("find-bar");
  const findInput = $("find-input");
  const findCount = $("find-count");
  const findCaseBtn = $("btn-find-case");
  const sidePanel = $("side-panel");
  const panelTitle = $("panel-title");
  const panelBody = $("panel-body");
  const bmPopover = $("bm-popover");
  const bmpBody = $("bmp-body");
  const histPopover = $("hist-popover");
  const histpBody = $("histp-body");
  const ffDlPanel = $("ff-dl-panel");
  const ffDlList = $("ff-dl-list");
  const transPopover = $("trans-popover");
  const plugPopover = $("plug-popover");
  const plugpBody = $("plugp-body");
  const plugpSub = $("plugp-sub");
  const plugpForm = $("plugp-form");
  const plugDot = $("plug-dot");
  const updateModal = $("update-modal");
  const cpPopover = $("cp-popover");
  const contentMount = $("content-mount");
  const ctxMenu = $("tab-ctx");
  const grpCtx = $("grp-ctx");
  const pageCtx = $("page-ctx");
  const grpModal = $("grp-modal");
  const grpModalTitle = $("grp-modal-title");
  const grpNameIn = $("grp-name-in");
  const grpColorsEl = $("grp-colors");
  const grpSaveBtn = $("grp-save");
  const grpCancelBtn = $("grp-cancel");
  const tabCtxGroups = $("tab-ctx-groups");
  const tabCtxUngroup = $("tab-ctx-ungroup");
  const toastEl = $("toast");

  function send(msg) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(msg);
    }
  }

  function saveState() {
    if (state.isIncognito) return;
    const payload = {
      theme: state.theme,
      verticalTabs: state.verticalTabs,
      showBookmarksBar: state.showBookmarksBar,
      searchEngine: state.searchEngine,
      autoSleep: state.autoSleep,
      prewarm: state.prewarm,
      bookmarks: state.bookmarks,
      history: state.history.slice(0, 1500)
    };
    send({ action: "state_save", data: JSON.stringify(payload) });
  }

  let uiRafId = 0;
  function scheduleUIUpdate() {
    if (uiRafId) return;
    uiRafId = requestAnimationFrame(() => {
      uiRafId = 0;
      renderTabs();
      updateToolbar();
    });
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 2000);
  }

  let lastPopKey = "";
  const popAnim = {
    el: null,
    raf: 0,
    active: false,
    open: false,
    dir: "down",
    rad: 15,
    endRight: 10,
    baseTransform: "",
    progress: 0,
    onClosed: null
  };

  function sendRawPopRect(x, y, w, h, r) {
    const key = `${x},${y},${w},${h},${r}`;
    if (key !== lastPopKey) {
      lastPopKey = key;
      send({ action: "popover_rect", x, y, w, h, r });
    }
  }

  function clearPopInline(el, dir, endRight) {
    if (!el) return;
    el.style.clipPath = "";
    el.style.transform = "";
    el.style.willChange = "";
    if (dir === "right") el.style.right = `${endRight}px`;
  }

  function popSlideInstantHide(el, dir, endRight) {
    if (!el) return;
    if (popAnim.el === el) {
      cancelAnimationFrame(popAnim.raf);
      popAnim.raf = 0;
      popAnim.active = false;
      popAnim.el = null;
      popAnim.onClosed = null;
      popAnim.progress = 0;
    }
    clearPopInline(el, dir, typeof endRight === "number" ? endRight : sideEndRight);
    el.classList.add("hidden");
  }

  function popSlide(el, open, opts) {
    if (!el) return;
    const dir = (opts && opts.dir) || "down";
    const rad = (opts && typeof opts.rad === "number") ? opts.rad : 15;
    const endRight = (opts && typeof opts.endRight === "number") ? opts.endRight : sideEndRight;
    const baseTransform = (opts && opts.baseTransform) || "";
    const dur = open
      ? ((opts && opts.durOpen) || (dir === "right" ? 260 : 215))
      : ((opts && opts.durClose) || (dir === "right" ? 175 : 145));
    const onClosed = (opts && opts.onClosed) || null;
    const onOpened = (opts && opts.onOpened) || null;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!open && el.classList.contains("hidden")) {
      if (typeof onClosed === "function") onClosed();
      return;
    }
    if (popAnim.active && popAnim.el === el && popAnim.open === open) return;

    if (reduce) {
      popSlideInstantHide(popAnim.el, popAnim.dir, popAnim.endRight);
      clearPopInline(el, dir, endRight);
      el.classList.toggle("hidden", !open);
      if (open) {
        reportPopover();
        if (typeof onOpened === "function") onOpened();
      } else {
        sendRawPopRect(0, 0, 0, 0, 18);
        if (typeof onClosed === "function") onClosed();
      }
      return;
    }

    let startP = open ? 0 : 1;
    if (popAnim.active && popAnim.el === el) {
      cancelAnimationFrame(popAnim.raf);
      popAnim.raf = 0;
      startP = Math.max(0, Math.min(1, popAnim.progress));
    } else if (popAnim.active && popAnim.el && popAnim.el !== el) {
      const prevEl = popAnim.el;
      const prevDir = popAnim.dir;
      const prevEndRight = popAnim.endRight;
      cancelAnimationFrame(popAnim.raf);
      popAnim.raf = 0;
      clearPopInline(prevEl, prevDir, prevEndRight);
      prevEl.classList.add("hidden");
    }

    el.classList.remove("hidden");
    el.style.clipPath = "";
    el.style.transform = baseTransform;
    el.style.willChange = dir === "right" ? "right" : "clip-path, transform";
    if (dir === "right") el.style.right = `${endRight}px`;

    const r0 = el.getBoundingClientRect();
    const x = Math.floor(r0.left);
    const y = Math.floor(r0.top);
    const w = Math.max(2, Math.ceil(r0.right) - x);
    const h = Math.max(2, Math.ceil(r0.bottom) - y);
    const rightSpan = Math.max(w, el.offsetWidth || 318, 220) + endRight + 8;

    const applyFrame = (p) => {
      popAnim.progress = p;
      if (dir === "right") {
        const curShift = rightSpan * (1 - p);
        el.style.right = `${Math.round(endRight - curShift)}px`;
        const rrNow = el.getBoundingClientRect();
        const vx = Math.max(0, Math.floor(rrNow.left));
        const vy = Math.max(0, Math.floor(rrNow.top));
        const vr = Math.min(window.innerWidth, Math.ceil(rrNow.right));
        const vb = Math.min(window.innerHeight, Math.ceil(rrNow.bottom));
        const vw = vr - vx;
        const vh = vb - vy;
        if (vw > 1 && vh > 1) {
          sendRawPopRect(vx, vy, vw, vh, Math.min(rad, Math.floor(Math.min(vw, vh) / 2)));
        } else if (open) {
          sendRawPopRect(0, 0, 0, 0, 18);
        }
      } else if (dir === "center") {
        const padY = Math.max(0, Math.round((h * (1 - p)) * 0.44));
        const padX = Math.max(0, Math.round((w * (1 - p)) * 0.04));
        const vw = Math.max(2, w - padX * 2);
        const vh = Math.max(2, h - padY * 2);
        const cr = Math.min(rad, Math.floor(Math.min(vw, vh) / 2));
        el.style.clipPath = `inset(${padY}px ${padX}px ${padY}px ${padX}px round ${cr}px)`;
        el.style.transform = baseTransform;
        sendRawPopRect(x + padX, y + padY, vw, vh, cr);
      } else {
        const vh = Math.max(2, Math.round(h * p));
        const shift = Math.max(0, h - vh);
        const cr = Math.min(rad, Math.floor(Math.min(w, vh) / 2));
        el.style.clipPath = `inset(${shift}px 0 0 0 round ${cr}px)`;
        el.style.transform = baseTransform
          ? `${baseTransform} translateY(${-shift}px)`
          : `translateY(${-shift}px)`;
        sendRawPopRect(x, y, w, vh, cr);
      }
    };

    const endP = open ? 1 : 0;
    const effDur = Math.max(40, Math.round(dur * Math.abs(endP - startP)));
    const t0 = performance.now();
    popAnim.el = el;
    popAnim.active = true;
    popAnim.open = open;
    popAnim.dir = dir;
    popAnim.rad = rad;
    popAnim.endRight = endRight;
    popAnim.baseTransform = baseTransform;
    popAnim.onClosed = onClosed;

    const step = (now) => {
      const u = Math.min(1, Math.max(0, (now - t0) / effDur));
      const e = open
        ? (1 - Math.pow(1 - u, 3.2))
        : (u * u * (2.2 - 1.2 * u));
      const p = startP + (endP - startP) * e;
      if (u < 1) {
        applyFrame(p);
        popAnim.raf = requestAnimationFrame(step);
      } else {
        popAnim.raf = 0;
        popAnim.active = false;
        popAnim.el = null;
        popAnim.progress = endP;
        const doneClose = popAnim.onClosed;
        popAnim.onClosed = null;
        clearPopInline(el, dir, endRight);
        if (!open) {
          el.classList.add("hidden");
          sendRawPopRect(0, 0, 0, 0, 18);
          if (typeof doneClose === "function") doneClose();
        } else {
          reportPopover();
          if (typeof onOpened === "function") onOpened();
        }
      }
    };

    applyFrame(startP);
    popAnim.raf = requestAnimationFrame(step);
  }

  function reportPopover() {
    if (popAnim.active) return;
    let activePop = null;
    let rad = 15;
    if (state.updateOpen && updateModal && !updateModal.classList.contains("hidden")) { activePop = updateModal; rad = 10; }
    else if (confirmModalEl && !confirmModalEl.classList.contains("hidden")) { activePop = confirmModalEl; rad = 16; }
    else if (feedbackModalEl && !feedbackModalEl.classList.contains("hidden")) { activePop = feedbackModalEl; rad = 16; }
    else if (grpModal && !grpModal.classList.contains("hidden")) { activePop = grpModal; rad = 14; }
    else if (ctxMenu && !ctxMenu.classList.contains("hidden")) { activePop = ctxMenu; rad = 12; }
    else if (grpCtx && !grpCtx.classList.contains("hidden")) { activePop = grpCtx; rad = 12; }
    else if (pageCtx && !pageCtx.classList.contains("hidden")) { activePop = pageCtx; rad = 12; }
    else if (state.bmOpen && bmPopover && !bmPopover.classList.contains("hidden")) activePop = bmPopover;
    else if (state.histOpen && histPopover && !histPopover.classList.contains("hidden")) activePop = histPopover;
    else if (state.dlOpen && ffDlPanel && !ffDlPanel.classList.contains("hidden")) { activePop = ffDlPanel; rad = 10; }
    else if (state.openPanel && sidePanel && !sidePanel.classList.contains("hidden")) { activePop = sidePanel; rad = 14; }
    else if (state.transOpen && transPopover && !transPopover.classList.contains("hidden")) activePop = transPopover;
    else if (state.plugOpen && plugPopover && !plugPopover.classList.contains("hidden")) activePop = plugPopover;
    else if (state.calcOpen && calcPopoverEl && !calcPopoverEl.classList.contains("hidden")) activePop = calcPopoverEl;
    else if (state.currOpen && currPopoverEl && !currPopoverEl.classList.contains("hidden")) activePop = currPopoverEl;
    else if (state.volOpen && volPopoverEl && !volPopoverEl.classList.contains("hidden")) activePop = volPopoverEl;
    else if (state.spdOpen && spdPopoverEl && !spdPopoverEl.classList.contains("hidden")) activePop = spdPopoverEl;
    else if (state.ytbarOpen && ytbarPopoverEl && !ytbarPopoverEl.classList.contains("hidden")) activePop = ytbarPopoverEl;
    else if (state.aiOpen && aiPopoverEl && !aiPopoverEl.classList.contains("hidden")) activePop = aiPopoverEl;
    else if (chessPopoverEl && state.chessOpen && !chessPopoverEl.classList.contains("hidden")) activePop = chessPopoverEl;
    else if (inboxPopoverEl && state.inboxOpen && !inboxPopoverEl.classList.contains("hidden")) activePop = inboxPopoverEl;
    else if (state.passgenOpen && $("passgen-popover") && !$("passgen-popover").classList.contains("hidden")) activePop = $("passgen-popover");
    else if (state.plugMoreOpen && plugMorePopoverEl && !plugMorePopoverEl.classList.contains("hidden")) activePop = plugMorePopoverEl;
    else if (state.findOpen && findBar && !findBar.classList.contains("hidden")) { activePop = findBar; rad = 8; }
    else if (suggestEl && !suggestEl.classList.contains("hidden")) { activePop = suggestEl; rad = 14; }
    if (!activePop) {
      if (lastPopKey !== "0,0,0,0,0") {
        lastPopKey = "0,0,0,0,0";
        send({ action: "popover_rect", x: 0, y: 0, w: 0, h: 0, r: 18 });
      }
      return;
    }
    const r = activePop.getBoundingClientRect();
    let x, y, w, h;
    if (activePop === updateModal) {
      w = activePop.offsetWidth || Math.round(r.width);
      h = activePop.offsetHeight || Math.round(r.height);
      x = Math.round((window.innerWidth - w) / 2);
      y = Math.round((window.innerHeight - h) / 2);
    } else {
      x = Math.floor(r.left);
      y = Math.floor(r.top);
      w = Math.ceil(r.right) - x;
      h = Math.ceil(r.bottom) - y;
    }
    const key = `${x},${y},${w},${h},${rad}`;
    if (key !== lastPopKey && w > 0 && h > 0) {
      lastPopKey = key;
      send({ action: "popover_rect", x, y, w, h, r: rad });
    }
  }

  let lastRectKey = "";
  function reportLayout() {
    const r = contentMount.getBoundingClientRect();
    const x = Math.round(r.left);
    const y = Math.round(r.top);
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    const key = `${x},${y},${w},${h}`;
    if (key !== lastRectKey && w > 0 && h > 0) {
      lastRectKey = key;
      send({ action: "layout_rect", x, y, w, h });
    }
  }

  const NT_LAYOUT_KEY = "mopsx_newtab_layout_v1";
  const CUSTOM_BG_KEY = "mopsx_custom_bg_v1";
  const DEFAULT_NT_LAYOUT = {
    preset: "center",
    clockStyle: "clean",
    dockStyle: "glass",
    clockColor: "auto",
    clockFont: "display",
    widgetGlassOpacity: 56,
    dynAccent: true,
    bgBlur: 0,
    bgDim: 0,
    bgLight: 100,
    liveWall: true,
    liveStyle: "auto",
    livePower: 100,
    iconGradMode: "auto",
    iconColorA: "#ff7b54",
    iconColorC: "#ffd166",
    customAutoA: "",
    customAutoC: "",
    clockScale: 100,
    mascotScale: 100,
    mascotStyle: "icon",
    showSeconds: false,
    clock24h: true,
    showGreeting: true,
    showMascot: true,
    showSearch: true,
    showDock: true,
    liquidGlass: false,
    quietUi: false,
    winterMode: false,
    widgetWeather: true,
    widgetNotes: false,
    widgetFocus: false,
    widgetStats: false,
    widgetMusic: true,
    weatherCity: "",
    greetingPos: { x: 50, y: 17 },
    mascotPos: { x: 38, y: 28 },
    clockPos: { x: 54, y: 28 },
    searchPos: { x: 50, y: 47 },
    dockPos: { x: 50, y: 84 },
    weatherPos: { x: 14, y: 22 },
    notesPos: { x: 86, y: 25 },
    focusPos: { x: 14, y: 66 },
    statsPos: { x: 86, y: 66 },
    musicPos: { x: 86, y: 22 }
  };

  function loadQuickNt() {
    try {
      const raw = localStorage.getItem(NT_LAYOUT_KEY);
      if (raw) return { ...DEFAULT_NT_LAYOUT, ...JSON.parse(raw) };
    } catch {}
    return { ...DEFAULT_NT_LAYOUT };
  }

  function applyCustomVisuals() {
    const nt = loadQuickNt();
    const st = document.documentElement.style;
    let customBg = "";
    try { customBg = localStorage.getItem(CUSTOM_BG_KEY) || ""; } catch {}
    if (customBg) st.setProperty("--wallpaper", `url("${customBg}")`);
    else st.removeProperty("--wallpaper");

    const lightPct = typeof nt.bgLight === "number"
      ? Math.max(45, Math.min(145, nt.bgLight))
      : Math.max(30, 100 - Number(nt.bgDim ?? 0));
    st.setProperty("--bg-bright", String(lightPct / 100));

    if (nt.iconGradMode === "custom" && nt.iconColorA && nt.iconColorC) {
      st.setProperty("--icon-a", nt.iconColorA);
      st.setProperty("--icon-b", nt.iconColorA);
      st.setProperty("--icon-c", nt.iconColorC);
      st.setProperty("--icon-glow", "transparent");
    } else if (customBg && nt.customAutoA && nt.customAutoC) {
      st.setProperty("--icon-a", nt.customAutoA);
      st.setProperty("--icon-b", nt.customAutoA);
      st.setProperty("--icon-c", nt.customAutoC);
      st.setProperty("--icon-glow", "transparent");
    } else {
      st.removeProperty("--icon-a");
      st.removeProperty("--icon-b");
      st.removeProperty("--icon-c");
      st.removeProperty("--icon-glow");
    }
    document.documentElement.setAttribute("data-mascot", nt.mascotStyle === "plush" ? "plush" : "icon");
    document.documentElement.classList.toggle("liquid-glass", !!nt.liquidGlass);
    document.documentElement.classList.toggle("quiet-ui", !!nt.quietUi);
    document.documentElement.classList.toggle("winter-mode", !!nt.winterMode);
    if (typeof syncGlobalSnow === "function") syncGlobalSnow();
  }

  const VALID_THEMES = new Set(["obsidian", "titanium", "eclipse", "kyoto", "glacial", "monolith", "nebula", "matcha"]);
  function applyTheme(theme, silent = false, clearCustomBg = false) {
    const valid = VALID_THEMES.has(theme) ? theme : "obsidian";
    if (clearCustomBg) {
      try { localStorage.removeItem(CUSTOM_BG_KEY); } catch {}
    }
    state.theme = valid;
    document.documentElement.setAttribute("data-theme", valid);
    try { localStorage.setItem("mopsx_theme_cache", valid); } catch {}
    applyCustomVisuals();
    if (typeof syncGlobalSnow === "function") syncGlobalSnow();
    if (!silent) send({ action: "set_theme", theme: valid });
  }

  function applyLayoutMode() {
    if (state.verticalTabs) {
      appEl.classList.remove("layout-horizontal");
      appEl.classList.add("layout-vertical");
      sidebarTabs.classList.remove("hidden");
    } else {
      appEl.classList.remove("layout-vertical");
      appEl.classList.add("layout-horizontal");
      sidebarTabs.classList.add("hidden");
    }
    renderTabs();
    requestAnimationFrame(reportLayout);
  }

  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeId) || null;
  }

  const tabNodeCache = new Map();

  function buildAudioBadge(t) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tab-audio-btn" + (t.muted ? " muted" : " is-eq");
    b.title = t.muted ? "Включить звук" : "Выключить звук";
    b.innerHTML = t.muted
      ? '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>'
      : '<span class="tab-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      send({ action: "tab_mute", id: t.id });
    });
    return b;
  }

  function makeTabEl(t) {
    const el = document.createElement("div");
    el.className = "tab is-new";
    el.dataset.id = String(t.id);
    setTimeout(() => el.classList.remove("is-new"), 240);

    const favSlot = document.createElement("span");
    favSlot.className = "tab-fav-slot";
    favSlot.style.cssText = "display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;";
    el.appendChild(favSlot);

    const title = document.createElement("span");
    title.className = "tab-title";
    el.appendChild(title);

    const badgeSlot = document.createElement("span");
    badgeSlot.className = "tab-badge-slot";
    badgeSlot.style.cssText = "display:inline-flex;align-items:center;flex-shrink:0;";
    el.appendChild(badgeSlot);

    const closeBtn = document.createElement("button");
    closeBtn.className = "tab-close";
    closeBtn.innerHTML = '<svg viewBox="0 0 12 12"><line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/><line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/></svg>';
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (el.dataset.closing === "1") return;
      el.dataset.closing = "1";
      el.classList.add("is-closing");
      setTimeout(() => send({ action: "tab_close", id: t.id }), 135);
    });
    el.appendChild(closeBtn);

    let suppressTabClick = false;
    el.addEventListener("mousedown", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        return;
      }
      if (e.button !== 0 || e.target.closest(".tab-close, .tab-audio-btn")) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      const onMove = (ev) => {
        const dist = state.verticalTabs ? Math.abs(ev.clientY - startY) : Math.abs(ev.clientX - startX);
        if (!dragging && dist > 6) {
          dragging = true;
          suppressTabClick = true;
          el.classList.add("is-reordering");
        }
        if (!dragging) return;
        const container = state.verticalTabs ? tabsV : tabsH;
        const target = document.elementFromPoint(ev.clientX, ev.clientY);
        const containerPills = container.querySelectorAll(".tab-group-pill.is-drop");
        containerPills.forEach((p) => p.classList.remove("is-drop"));
        const hoverPill = target?.closest(".tab-group-pill");
        if (hoverPill && !t.pinned && hoverPill.parentElement === container) {
          hoverPill.classList.add("is-drop");
          return;
        }
        const tabTarget = target?.closest(".tab");
        if (tabTarget && tabTarget !== el && tabTarget.parentElement === container) {
          const r = tabTarget.getBoundingClientRect();
          const after = state.verticalTabs
            ? ev.clientY > r.top + r.height / 2
            : ev.clientX > r.left + r.width / 2;
          container.insertBefore(el, after ? tabTarget.nextSibling : tabTarget);
        }
      };
      const onUp = (upEv) => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        if (!dragging) return;
        el.classList.remove("is-reordering");
        const container = state.verticalTabs ? tabsV : tabsH;
        container.querySelectorAll(".tab-group-pill.is-drop").forEach((p) => p.classList.remove("is-drop"));
        const dropPill = document.elementFromPoint(upEv.clientX, upEv.clientY)?.closest(".tab-group-pill");
        if (dropPill && !t.pinned && dropPill.dataset.gid) {
          assignTabToGroup(t.id, dropPill.dataset.gid);
        } else {
          const order = [...container.querySelectorAll(".tab")].map((n) => Number(n.dataset.id)).filter((n) => n > 0);
          if (order.length > 0) {
            const byId = new Map(state.tabs.map((tb) => [tb.id, tb]));
            state.tabs = order.map((id) => byId.get(id)).filter(Boolean);
            send({ action: "tab_reorder", order: order.join(",") });
          }
        }
        setTimeout(() => { suppressTabClick = false; }, 30);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
    el.addEventListener("click", () => {
      if (suppressTabClick) return;
      if (state.activeId !== t.id) {
        state.activeId = t.id;
        for (const [tid, node] of tabNodeCache.entries()) {
          node.classList.toggle("active", tid === t.id);
        }
        updateToolbar();
      }
      send({ action: "tab_switch", id: t.id });
    });
    el.addEventListener("auxclick", (e) => {
      if (e.button === 1) send({ action: "tab_close", id: t.id });
    });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openTabCtxMenu(e.clientX, e.clientY, t);
    });

    patchTabEl(el, t);
    return el;
  }

  function patchTabEl(el, t) {
    el.classList.toggle("active", t.id === state.activeId);
    el.classList.toggle("pinned", !!t.pinned);
    el.classList.toggle("suspended", !!t.suspended);

    const tip = t.title || t.url || "New Tab";
    if (el.title !== tip) el.title = tip;

    const titleText = (t.url === NEWTAB_URL || !t.title) ? "Новая вкладка" : t.title;
    const titleEl = el.querySelector(".tab-title");
    if (titleEl && titleEl.textContent !== titleText) titleEl.textContent = titleText;

    const favSrc = t.favicon || deriveTabFavicon(t.url);
    const favKey = t.loading ? "L" : (favSrc ? `F:${favSrc}` : "D");
    if (el.dataset.favKey !== favKey) {
      el.dataset.favKey = favKey;
      const favSlot = el.querySelector(".tab-fav-slot");
      favSlot.innerHTML = "";
      if (t.loading) {
        const sp = document.createElement("span");
        sp.className = "tab-spinner";
        favSlot.appendChild(sp);
      } else if (favSrc) {
        const img = document.createElement("img");
        img.className = "tab-fav";
        img.src = favSrc;
        img.onerror = () => {
          const ico = deriveTabFaviconIco(t.url);
          if (ico && img.src !== ico && !img.dataset.triedIco) {
            img.dataset.triedIco = "1";
            img.src = ico;
          } else {
            img.replaceWith(makeFallbackFav());
          }
        };
        favSlot.appendChild(img);
      } else {
        favSlot.appendChild(makeFallbackFav());
      }
    }

    const badgeKey = t.suspended ? "S" : ((t.audioPlaying || t.muted) ? (t.muted ? "M" : "A") : "");
    if (el.dataset.badgeKey !== badgeKey) {
      el.dataset.badgeKey = badgeKey;
      const badgeSlot = el.querySelector(".tab-badge-slot");
      badgeSlot.innerHTML = "";
      if (t.suspended) {
        const b = document.createElement("span");
        b.className = "tab-sleep-badge";
        b.title = "Вкладка спит (экономия ОЗУ)";
        b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/><path d="M17 4v3"/><path d="M15.5 5.5h3"/></svg>';
        badgeSlot.appendChild(b);
      } else if (t.audioPlaying || t.muted) {
        badgeSlot.appendChild(buildAudioBadge(t));
      }
    }
  }

  function deriveTabFavicon(rawUrl) {
    if (!rawUrl || (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) || rawUrl.startsWith("https://aether.local")) {
      return "";
    }
    try {
      const u = new URL(rawUrl);
      return `https://www.google.com/s2/favicons?sz=32&domain_url=${encodeURIComponent(u.origin)}`;
    } catch {
      return "";
    }
  }

  function deriveTabFaviconIco(rawUrl) {
    if (!rawUrl || (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) || rawUrl.startsWith("https://aether.local")) {
      return "";
    }
    try {
      return `${new URL(rawUrl).origin}/favicon.ico`;
    } catch {
      return "";
    }
  }

  function makeFallbackFav() {
    const f = document.createElement("span");
    f.className = "tab-fav-fallback";
    return f;
  }

  // Firefox-style Tab Groups (Разделы вкладок)
  const TAB_GROUPS_KEY = "mopsx_tab_groups_v1";
  const GRP_PALETTE = ["#5b8af0", "#2dd4bf", "#f59e0b", "#f472b6", "#a78bfa", "#4ade80", "#fb7185", "#94a3b8"];
  const tabGroupStore = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem(TAB_GROUPS_KEY) || "{}");
      return {
        groups: Array.isArray(raw.groups) ? raw.groups.filter((g) => g && g.id && g.name) : [],
        urlMap: (raw.urlMap && typeof raw.urlMap === "object") ? raw.urlMap : {}
      };
    } catch {
      return { groups: [], urlMap: {} };
    }
  })();
  const tabGroupById = new Map();
  const groupPillCache = new Map();
  let pendingGroupForNewTab = null;
  let ctxGroupId = null;
  let grpModalState = { mode: "new", tabId: -1, groupId: null, color: GRP_PALETTE[0] };

  function saveTabGroups() {
    if (state.isIncognito) return;
    try {
      const urlMap = {};
      for (const t of state.tabs) {
        const gid = tabGroupById.get(t.id);
        if (gid && t.url && t.url !== NEWTAB_URL) urlMap[t.url] = gid;
      }
      tabGroupStore.urlMap = urlMap;
      localStorage.setItem(TAB_GROUPS_KEY, JSON.stringify(tabGroupStore));
    } catch {}
  }

  function getGroupById(gid) {
    return gid ? tabGroupStore.groups.find((g) => g.id === gid) || null : null;
  }

  function assignTabToGroup(tabId, gid) {
    const t = state.tabs.find((x) => x.id === tabId);
    if (!t || t.pinned) return;
    if (gid && getGroupById(gid)) {
      tabGroupById.set(tabId, gid);
      const grp = getGroupById(gid);
      if (grp) grp.collapsed = false;
    } else {
      tabGroupById.delete(tabId);
    }
    saveTabGroups();
    renderTabs();
  }

  function closeAllCtxMenus(instant = false) {
    const items = [
      { el: ctxMenu, rad: 12, bt: "", durClose: 115 },
      { el: grpCtx, rad: 12, bt: "", durClose: 115 },
      { el: pageCtx, rad: 12, bt: "", durClose: 115 },
      { el: grpModal, rad: 14, bt: "translateX(-50%)", durClose: 135 }
    ];
    let animDone = false;
    for (const it of items) {
      if (!it.el || it.el.classList.contains("hidden")) continue;
      if (instant || animDone) {
        popSlideInstantHide(it.el, "down");
      } else {
        animDone = true;
        popSlide(it.el, false, { dir: "down", rad: it.rad, baseTransform: it.bt, durClose: it.durClose });
      }
    }
  }

  function placeFloatingMenu(el, x, y) {
    closeAllPopovers("__ctx__");
    clearPopInline(el, "down");
    el.style.left = "0px";
    el.style.top = "0px";
    el.classList.remove("hidden");
    const r = el.getBoundingClientRect();
    const w = Math.ceil(Math.max(r.width, el.offsetWidth || 224, 180));
    const h = Math.ceil(Math.max(r.height, el.offsetHeight || 160, 60));
    el.style.left = Math.max(6, Math.min(Math.round(x), window.innerWidth - w - 8)) + "px";
    el.style.top = Math.max(6, Math.min(Math.round(y), window.innerHeight - h - 8)) + "px";
    popSlide(el, true, { dir: "down", rad: 12, durOpen: 175 });
  }

  function openTabCtxMenu(x, y, tab) {
    closeAllCtxMenus(true);
    state.ctxTabId = tab.id;
    const pinBtn = ctxMenu.querySelector('button[data-ctx="pin"]');
    if (pinBtn) {
      const lbl = pinBtn.querySelector("span");
      if (lbl) lbl.textContent = tab.pinned ? "Открепить вкладку" : "Закрепить вкладку";
    }
    const muteBtn = ctxMenu.querySelector('button[data-ctx="mute"]');
    if (muteBtn) {
      const canMute = !!tab.audioPlaying || !!tab.muted;
      muteBtn.classList.toggle("hidden", !canMute);
      if (canMute) {
        const lbl = muteBtn.querySelector("span");
        if (lbl) lbl.textContent = tab.muted ? "Включить звук" : "Выключить звук";
        const ic = muteBtn.querySelector("svg");
        if (ic) {
          ic.innerHTML = tab.muted
            ? '<path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'
            : '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
        }
      }
    }
    const suspendBtn = ctxMenu.querySelector('button[data-ctx="suspend"]');
    if (suspendBtn) {
      const lbl = suspendBtn.querySelector("span");
      if (lbl) lbl.textContent = tab.suspended ? "Разбудить вкладку" : "Усыпить вкладку";
    }
    const curGid = tabGroupById.get(tab.id) || null;
    if (tabCtxGroups) {
      tabCtxGroups.innerHTML = "";
      if (tabGroupStore.groups.length === 0) {
        const hint = document.createElement("div");
        hint.className = "ctx-sec-lbl";
        hint.style.textTransform = "none";
        hint.style.fontWeight = "500";
        hint.style.opacity = "0.55";
        hint.textContent = "Пока нет разделов";
        tabCtxGroups.appendChild(hint);
      } else {
        for (const g of tabGroupStore.groups) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.innerHTML = `<span class="ctx-grp-dot" style="background:${g.color}"></span><span></span>${curGid === g.id ? '<kbd>✓</kbd>' : ''}`;
          btn.querySelector("span:nth-child(2)").textContent = g.name;
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            assignTabToGroup(tab.id, g.id);
            closeAllCtxMenus();
          });
          tabCtxGroups.appendChild(btn);
        }
      }
    }
    if (tabCtxUngroup) tabCtxUngroup.classList.toggle("hidden", !curGid);
    placeFloatingMenu(ctxMenu, x, y);
  }

  function openGroupCtxMenu(x, y, gid) {
    closeAllCtxMenus(true);
    ctxGroupId = gid;
    placeFloatingMenu(grpCtx, x, y);
  }

  function renderGrpPalette() {
    if (!grpColorsEl) return;
    grpColorsEl.innerHTML = "";
    for (const c of GRP_PALETTE) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "grp-color-btn" + (grpModalState.color === c ? " active" : "");
      b.style.background = c;
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        grpModalState.color = c;
        renderGrpPalette();
      });
      grpColorsEl.appendChild(b);
    }
  }

  function openGroupModal(opts) {
    closeAllCtxMenus(true);
    closeAllPopovers("__ctx__");
    const isRename = opts.mode === "rename";
    const existing = isRename ? getGroupById(opts.groupId) : null;
    grpModalState = {
      mode: isRename ? "rename" : "new",
      tabId: opts.tabId ?? -1,
      groupId: existing ? existing.id : null,
      color: existing ? existing.color : GRP_PALETTE[tabGroupStore.groups.length % GRP_PALETTE.length]
    };
    if (grpModalTitle) grpModalTitle.textContent = isRename ? "Изменить раздел" : "Новый раздел вкладок";
    if (grpNameIn) grpNameIn.value = existing ? existing.name : "";
    renderGrpPalette();
    if (grpModal) {
      popSlide(grpModal, true, { dir: "down", rad: 14, baseTransform: "translateX(-50%)", durOpen: 200 });
      grpNameIn?.focus();
      grpNameIn?.select();
    }
  }

  function commitGroupModal() {
    const name = (grpNameIn?.value || "").trim().slice(0, 24) || "Раздел";
    if (grpModalState.mode === "rename" && grpModalState.groupId) {
      const g = getGroupById(grpModalState.groupId);
      if (g) {
        g.name = name;
        g.color = grpModalState.color;
      }
    } else {
      const gid = "g_" + Date.now().toString(36) + "_" + Math.floor(Math.random() * 999);
      tabGroupStore.groups.push({ id: gid, name, color: grpModalState.color, collapsed: false });
      if (grpModalState.tabId >= 0) tabGroupById.set(grpModalState.tabId, gid);
    }
    saveTabGroups();
    closeAllCtxMenus();
    renderTabs();
  }

  grpSaveBtn?.addEventListener("click", (e) => { e.stopPropagation(); commitGroupModal(); });
  grpCancelBtn?.addEventListener("click", (e) => { e.stopPropagation(); closeAllCtxMenus(); });
  grpNameIn?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); commitGroupModal(); }
    else if (e.key === "Escape") { e.preventDefault(); closeAllCtxMenus(); }
  });
  grpModal?.addEventListener("click", (e) => e.stopPropagation());

  function makeGroupPillEl(grp) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "tab-group-pill";
    pill.dataset.gid = grp.id;
    pill.innerHTML = '<span class="tg-dot"></span><span class="tg-name"></span><span class="tg-cnt"></span>';
    pill.addEventListener("click", (e) => {
      e.stopPropagation();
      const cur = getGroupById(grp.id);
      if (!cur) return;
      cur.collapsed = !cur.collapsed;
      saveTabGroups();
      renderTabs();
    });
    pill.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openGroupCtxMenu(e.clientX, e.clientY, grp.id);
    });
    return pill;
  }

  function renderTabs() {
    const target = state.verticalTabs ? tabsV : tabsH;
    const other = state.verticalTabs ? tabsH : tabsV;
    if (other.childElementCount > 0) other.innerHTML = "";

    const aliveIds = new Set(state.tabs.map((t) => t.id));
    for (const [id, node] of tabNodeCache.entries()) {
      if (!aliveIds.has(id)) {
        node.remove();
        tabNodeCache.delete(id);
        tabGroupById.delete(id);
      }
    }

    // Prune dead groups that have 0 tabs
    const usedCounts = new Map();
    for (const t of state.tabs) {
      if (t.pinned) { tabGroupById.delete(t.id); continue; }
      const gid = tabGroupById.get(t.id);
      if (gid && getGroupById(gid)) usedCounts.set(gid, (usedCounts.get(gid) || 0) + 1);
      else if (gid) tabGroupById.delete(t.id);
    }
    const aliveGids = new Set(usedCounts.keys());
    for (const [gid, pNode] of groupPillCache.entries()) {
      if (!aliveGids.has(gid)) {
        pNode.remove();
        groupPillCache.delete(gid);
      }
    }

    // Build visual order: pinned first, then ungrouped/grouped blocks preserving first-seen order
    const pinned = state.tabs.filter((t) => t.pinned);
    const nonPinned = state.tabs.filter((t) => !t.pinned);
    const placedGids = new Set();
    const visualItems = [];
    for (const t of pinned) visualItems.push({ kind: "tab", tab: t, grp: null });
    for (const t of nonPinned) {
      const gid = tabGroupById.get(t.id);
      const grp = gid ? getGroupById(gid) : null;
      if (!grp) {
        visualItems.push({ kind: "tab", tab: t, grp: null });
      } else if (!placedGids.has(grp.id)) {
        placedGids.add(grp.id);
        visualItems.push({ kind: "pill", grp, count: usedCounts.get(grp.id) || 1 });
        for (const gt of nonPinned) {
          if (tabGroupById.get(gt.id) === grp.id) {
            visualItems.push({ kind: "tab", tab: gt, grp });
          }
        }
      }
    }

    visualItems.forEach((item, idx) => {
      let el;
      if (item.kind === "pill") {
        el = groupPillCache.get(item.grp.id);
        if (!el) {
          el = makeGroupPillEl(item.grp);
          groupPillCache.set(item.grp.id, el);
        }
        el.style.setProperty("--grp-c", item.grp.color);
        el.classList.toggle("is-collapsed", !!item.grp.collapsed);
        el.title = `${item.grp.name} (${item.count}) — клик: свернуть, ПКМ: управление`;
        const n = el.querySelector(".tg-name");
        const c = el.querySelector(".tg-cnt");
        if (n && n.textContent !== item.grp.name) n.textContent = item.grp.name;
        const cntTxt = String(item.count);
        if (c && c.textContent !== cntTxt) c.textContent = cntTxt;
      } else {
        const t = item.tab;
        el = tabNodeCache.get(t.id);
        if (!el) {
          el = makeTabEl(t);
          tabNodeCache.set(t.id, el);
        } else {
          patchTabEl(el, t);
        }
        if (item.grp) {
          el.classList.add("in-group");
          el.style.setProperty("--grp-c", item.grp.color);
          el.classList.toggle("is-grp-collapsed", !!item.grp.collapsed && t.id !== state.activeId);
        } else {
          el.classList.remove("in-group", "is-grp-collapsed");
          el.style.removeProperty("--grp-c");
        }
      }
      const currentAtIdx = target.children[idx];
      if (currentAtIdx !== el) {
        target.insertBefore(el, currentAtIdx || null);
      }
    });
    syncTabSlidingPill(target);
  }

  // #3 Sliding Active Tab Capsule
  let tabPillInitDone = false;
  function syncTabSlidingPill(target) {
    const container = target || (state.verticalTabs ? tabsV : tabsH);
    if (!container) return;
    let pill = container.querySelector(".tab-sliding-pill");
    if (!pill) {
      pill = document.createElement("div");
      pill.className = "tab-sliding-pill is-instant";
      pill.setAttribute("aria-hidden", "true");
      container.appendChild(pill);
      container.classList.add("has-pill");
      tabPillInitDone = false;
    }
    const activeEl = container.querySelector(".tab.active");
    if (!activeEl) {
      pill.classList.remove("is-ready");
      return;
    }
    const x = activeEl.offsetLeft;
    const y = activeEl.offsetTop;
    const w = activeEl.offsetWidth;
    const h = activeEl.offsetHeight;
    if (w <= 0 || h <= 0) return;
    if (!tabPillInitDone) {
      pill.classList.add("is-instant");
    }
    pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    pill.style.width = `${w}px`;
    pill.style.height = `${h}px`;
    pill.classList.add("is-ready");
    if (!tabPillInitDone) {
      void pill.offsetWidth;
      pill.classList.remove("is-instant");
      tabPillInitDone = true;
    }
  }
  window.addEventListener("resize", () => {
    const c = state.verticalTabs ? tabsV : tabsH;
    const p = c?.querySelector(".tab-sliding-pill");
    if (p) {
      p.classList.add("is-instant");
      syncTabSlidingPill(c);
      requestAnimationFrame(() => p.classList.remove("is-instant"));
    }
  }, { passive: true });
  tabsH?.addEventListener("scroll", () => { /* offsetLeft already stays relative to tabsH */ }, { passive: true });

  // #1 Adaptive Site Accent Color (smoothly tints top bar, active tab, omnibox)
  const SITE_COLOR_KEY = "mopsx_site_color";
  const SHAPE_KEY = "mopsx_ui_shape";
  const FONT_KEY = "mopsx_ui_font";
  const GLASS_OP_KEY = "mopsx_glass_opacity";
  const GLASS_BLUR_KEY = "mopsx_glass_blur";
  const VALID_SHAPES = new Set(["sharp", "soft", "pill"]);
  const VALID_FONTS = new Set(["default", "geo", "mono", "serif"]);
  const SITE_ACCENTS = [
    ["youtube.com", "#ff4f5e"], ["youtu.be", "#ff4f5e"],
    ["web.telegram.org", "#38bdf8"], ["telegram.org", "#38bdf8"], ["t.me", "#38bdf8"],
    ["spotify.com", "#22c55e"],
    ["steampowered.com", "#60a5fa"], ["steamcommunity.com", "#60a5fa"],
    ["discord.com", "#818cf8"], ["discordapp.com", "#818cf8"],
    ["twitch.tv", "#a855f7"],
    ["github.com", "#8b9cf6"],
    ["vkvideo.ru", "#3b82f6"], ["vk.com", "#3b82f6"],
    ["reddit.com", "#fb7138"],
    ["tiktok.com", "#f43f8e"],
    ["x.com", "#7dd3fc"], ["twitter.com", "#7dd3fc"],
    ["yandex.ru", "#f59e0b"], ["ya.ru", "#f59e0b"],
    ["pinterest.com", "#e11d48"],
    ["netflix.com", "#ef4444"],
    ["kick.com", "#4ade80"],
    ["ozon.ru", "#2563eb"],
    ["wildberries.ru", "#d946ef"],
    ["habr.com", "#38bdf8"],
    ["chatgpt.com", "#2dd4bf"], ["openai.com", "#2dd4bf"],
    ["gemini.google.com", "#818cf8"],
    ["google.com", "#60a5fa"]
  ];

  function isSiteColorEnabled() {
    try { return localStorage.getItem(SITE_COLOR_KEY) !== "0"; } catch { return true; }
  }
  function resolveSiteAccent(url) {
    if (!url || !isSiteColorEnabled()) return "";
    if (url.startsWith("https://aether.local/") || url.startsWith("about:") || url.startsWith("data:")) return "";
    try {
      const h = new URL(url).hostname.toLowerCase();
      for (const [dom, col] of SITE_ACCENTS) {
        if (h === dom || h.endsWith("." + dom)) return col;
      }
    } catch {}
    return "";
  }
  const DYN_ACCENT_KEY = "mopsx_dyn_accent_v1";
  function applySiteAccent(url) {
    let col = resolveSiteAccent(url);
    if (!col) {
      try {
        const dyn = localStorage.getItem(DYN_ACCENT_KEY) || "";
        if (/^#[0-9a-f]{6}$/i.test(dyn)) col = dyn;
      } catch {}
    }
    const root = document.documentElement;
    if (col) {
      root.style.setProperty("--site-accent", col);
      root.classList.add("has-site-accent");
    } else {
      root.style.removeProperty("--site-accent");
      root.classList.remove("has-site-accent");
    }
  }
  function applyUiShape(shape) {
    let s = shape;
    if (!s) {
      try { s = localStorage.getItem(SHAPE_KEY) || "soft"; } catch { s = "soft"; }
    }
    if (!VALID_SHAPES.has(s)) s = "soft";
    document.documentElement.setAttribute("data-shape", s);
    return s;
  }
  function applyUiFont(font) {
    let f = font;
    if (!f) {
      try { f = localStorage.getItem(FONT_KEY) || "default"; } catch { f = "default"; }
    }
    if (!VALID_FONTS.has(f)) f = "default";
    document.documentElement.setAttribute("data-font", f);
    return f;
  }
  function getGlassSettings() {
    let op = 52, blur = 22, custom = false;
    try {
      const rop = localStorage.getItem(GLASS_OP_KEY);
      const rbl = localStorage.getItem(GLASS_BLUR_KEY);
      if (rop !== null) { op = Math.max(8, Math.min(96, Number(rop))); custom = true; }
      if (rbl !== null) { blur = Math.max(0, Math.min(40, Number(rbl))); custom = true; }
    } catch {}
    return { op: Number.isFinite(op) ? op : 52, blur: Number.isFinite(blur) ? blur : 22, custom };
  }
  function applyGlassSettings(opOverride, blurOverride) {
    const cur = getGlassSettings();
    const op = typeof opOverride === "number" ? Math.max(8, Math.min(96, opOverride)) : cur.op;
    const blur = typeof blurOverride === "number" ? Math.max(0, Math.min(40, blurOverride)) : cur.blur;
    const isCustom = cur.custom || typeof opOverride === "number" || typeof blurOverride === "number";
    const root = document.documentElement;
    if (isCustom) {
      root.style.setProperty("--ui-glass-alpha", (op / 100).toFixed(2));
      root.style.setProperty("--ui-glass-blur", `${Math.round(blur)}px`);
      root.classList.add("has-custom-glass");
    } else {
      root.style.removeProperty("--ui-glass-alpha");
      root.style.removeProperty("--ui-glass-blur");
      root.classList.remove("has-custom-glass");
    }
    return { op, blur };
  }
  applyUiShape();
  applyUiFont();
  applyGlassSettings();

  function updateToolbar() {
    const t = getActiveTab();
    if (!t) return;
    applySiteAccent(t.url || "");
    $("btn-back").disabled = !t.canBack;
    $("btn-forward").disabled = !t.canForward;
    $("icon-reload").classList.toggle("hidden", !!t.loading);
    $("icon-stop").classList.toggle("hidden", !t.loading);
    loadingBar.classList.toggle("active", !!t.loading);

    if (document.activeElement !== omnibox) {
      omnibox.value = (t.url === NEWTAB_URL) ? "" : (t.url || "");
    }
    if (typeof syncOmniboxActions === "function") syncOmniboxActions();

    const isSecure = (t.url || "").startsWith("https://");
    siteLock.classList.toggle("insecure", !isSecure);

    shieldCount.textContent = String(t.blocked || 0);
    shieldBtn.classList.toggle("off", !state.shieldEnabled);

    const z = Math.round((t.zoom || 1) * 100);
    zoomBadge.textContent = `${z}%`;
    zoomBadge.classList.toggle("hidden", z === 100);

    const isBookmarked = state.bookmarks.some((b) => b.url === t.url);
    bmBtn.classList.toggle("saved", isBookmarked);
  }

  function renderBookmarksBar() {
    // Bookmarks bar removed; bookmarks remain accessible from the panel.
  }

  function updatePanelButtons() {
    $("btn-panel-settings")?.classList.toggle("active", state.openPanel === "settings");
    $("btn-panel-bookmarks")?.classList.toggle("active", state.bmOpen);
    $("btn-panel-history")?.classList.toggle("active", state.histOpen);
    $("btn-panel-downloads")?.classList.toggle("active", !!state.dlOpen);
    $("btn-panel-plugins")?.classList.toggle("active", state.plugOpen);
    $("btn-translate")?.classList.toggle("active", state.transOpen);
    $("btn-find-page")?.classList.toggle("active", state.findOpen);
  }

  function closeAllPopovers(except) {
    const instant = !!except;
    let animated = false;
    const hidePop = (flagKey, el, rad, durClose) => {
      if (!state[flagKey]) return;
      state[flagKey] = false;
      if (!el) return;
      if (instant || animated) {
        popSlideInstantHide(el, "down");
      } else {
        animated = true;
        popSlide(el, false, { dir: "down", rad, durClose });
      }
    };
    if (except !== "bm") hidePop("bmOpen", bmPopover, 15, 150);
    if (except !== "hist") hidePop("histOpen", histPopover, 15, 150);
    if (except !== "dl") hidePop("dlOpen", ffDlPanel, 10, 145);
    if (except !== "trans") hidePop("transOpen", transPopover, 15, 145);
    if (except !== "plug") hidePop("plugOpen", plugPopover, 15, 150);
    if (except !== "calc") hidePop("calcOpen", calcPopoverEl, 15, 140);
    if (except !== "curr") hidePop("currOpen", currPopoverEl, 15, 140);
    if (except !== "vol") hidePop("volOpen", volPopoverEl, 15, 140);
    if (except !== "spd") hidePop("spdOpen", spdPopoverEl, 15, 140);
    if (except !== "ytbar") hidePop("ytbarOpen", ytbarPopoverEl, 15, 140);
    if (except !== "ai") hidePop("aiOpen", aiPopoverEl, 15, 145);
    if (except !== "chess") hidePop("chessOpen", chessPopoverEl, 15, 145);
    if (except !== "inbox") hidePop("inboxOpen", inboxPopoverEl, 15, 145);
    if (except !== "passgen") hidePop("passgenOpen", $("passgen-popover"), 15, 140);
    if (except !== "plugMore") hidePop("plugMoreOpen", plugMorePopoverEl, 15, 140);
    if (except !== "find" && state.findOpen) {
      state.findOpen = false;
      send({ action: "find_clear" });
      if (instant || animated) {
        popSlideInstantHide(findBar, "down");
      } else {
        animated = true;
        popSlide(findBar, false, { dir: "down", rad: 8, durClose: 120 });
      }
    }
    if (except && except !== "side" && state.openPanel) {
      closeSidePanelAnimated(true);
    } else if (!except && !animated && state.openPanel) {
      animated = true;
      closeSidePanelAnimated(false);
    }
    if (except && except !== "__ctx__") {
      closeAllCtxMenus(true);
    }
    if (except && suggestEl && !suggestEl.classList.contains("hidden")) {
      popSlideInstantHide(suggestEl, "down");
    }
    if (cpPopover && !cpPopover.classList.contains("hidden")) {
      cpPopover.classList.add("hidden");
    }
  }

  function savePluginsList(list, toastMsg) {
    state.plugins = list;
    updatePlugBadge();
    send({ action: "plugins_save", pluginsJson: JSON.stringify(list) });
    if (toastMsg) showToast(toastMsg);
    if (state.plugOpen) renderPlugPopover();
    if (state.openPanel === "settings") renderPanel();
  }

  function updatePlugBadge() {
    const active = state.plugins.filter((p) => p && p.enabled).length +
      state.nativeExts.filter((e) => e && e.enabled).length;
    if (plugDot) {
      plugDot.textContent = String(active);
      plugDot.classList.toggle("hidden", active === 0);
    }
    if (typeof renderPlugToolbarButtons === "function") renderPlugToolbarButtons();
  }

  const PLUG_CATALOG = Array.isArray(window.MOPSX_PLUGIN_CATALOG) ? window.MOPSX_PLUGIN_CATALOG : [];

  let plugFilterTab = "all";
  let plugStoreCat = "Все";
  let plugSearchQ = "";
  let plugEditId = "";

  function getActiveHost() {
    const t = getActiveTab();
    if (!t || !t.url) return "";
    try { return (new URL(t.url)).hostname.toLowerCase(); } catch { return ""; }
  }

  function pluginMatchesHost(matchesStr, host) {
    const p = (matchesStr || "*").trim();
    if (!p || p === "*" || p === "<all_urls>") return true;
    if (!host) return false;
    return p.split(/[,\s;]+/).some((tok) => {
      const clean = tok.replace(/^\*+:\/\//, "").replace(/^\*\./, "").replace(/\/\*.*$/, "").trim().toLowerCase();
      return clean && (host === clean || host.endsWith("." + clean));
    });
  }

  function pluginIconSvg(pl) {
    if (typeof window.mopsxPlugIconSvg === "function") return window.mopsxPlugIconSvg(pl);
    const id = (pl && pl.id) || "";
    if (id.includes("clean")) return `<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
    if (id.includes("dark")) return `<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    if (id.includes("copy")) return `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
    if (id.includes("yt") || id.includes("vid")) return `<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
    if (id.includes("scroll")) return `<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/><line x1="12" y1="9" x2="12" y2="21"/></svg>`;
    if (id.includes("zoom")) return `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>`;
    if (id.includes("cookie")) return `<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    return `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  }

  function openPlugEditor(pl) {
    plugEditId = pl ? pl.id : "";
    if ($("plugf-mode-lbl")) $("plugf-mode-lbl").textContent = pl ? `Редактирование: ${pl.name}` : "Новый плагин";
    if ($("plugf-name")) $("plugf-name").value = pl ? (pl.name || "") : "";
    if ($("plugf-matches")) $("plugf-matches").value = pl ? (pl.matches || "*") : "";
    if ($("plugf-css")) $("plugf-css").value = pl ? (pl.css || "") : "";
    if ($("plugf-js")) $("plugf-js").value = pl ? (pl.js || "") : "";
    if ($("plugf-save")) $("plugf-save").textContent = pl ? "Обновить плагин" : "Сохранить плагин";
    plugpForm?.classList.remove("hidden");
    requestAnimationFrame(reportPopover);
  }

  function pluginCardColors(pl) {
    if (pl && pl.colorA && pl.colorB) return [pl.colorA, pl.colorB];
    const id = (pl && pl.id) || "";
    const cat = PLUG_CATALOG.find((c) => c && c.id === id);
    if (cat && cat.colorA && cat.colorB) return [cat.colorA, cat.colorB];
    if (id.includes("clean")) return ["#06b6d4", "#3b82f6"];
    if (id.includes("dark")) return ["#6366f1", "#a855f7"];
    if (id.includes("copy")) return ["#10b981", "#14b8a6"];
    if (id.includes("yt-progress")) return ["#ec4899", "#38bdf8"];
    if (id.includes("yt") || id.includes("vid")) return ["#ef4444", "#f97316"];
    if (id.includes("scroll")) return ["#3b82f6", "#6366f1"];
    if (id.includes("zoom")) return ["#ec4899", "#f43f5e"];
    if (id.includes("ai-assist") || id.includes("ai-")) return ["#8b5cf6", "#38bdf8"];
    if (id.includes("calculator") || id.includes("calc")) return ["#3b82f6", "#22d3ee"];
    if (id.includes("currency") || id.includes("fx")) return ["#10b981", "#34d399"];
    if (id.includes("pass-gen") || id.includes("passgen")) return ["#8b5cf6", "#ec4899"];
    if (id.includes("chess")) return ["#059669", "#22d3ee"];
    return ["#6366f1", "#22d3ee"];
  }

  const MANDATORY_PIN_EXT_ID = "ikkiomngodfmfdmeomohmjeobdgpholf";
  const HIDDEN_SYSTEM_EXT_IDS = new Set(["dgiklkfkllikcanfonkcabmbdfmgleag", "mhjfbmdgcfjbbpaeojofohoefgiehjai"]);
  const EXT_PINNED_STORE_KEY = "mopsx_ext_pinned_v1";
  let extPinnedCache = null;
  let knownPluginIds = null;
  const localConfirmCbs = new Map();
  let nextLocalConfirmId = -1000;

  function loadExtPinnedSet() {
    if (!extPinnedCache) {
      let arr = [];
      try {
        const raw = JSON.parse(localStorage.getItem(EXT_PINNED_STORE_KEY) || "[]");
        if (Array.isArray(raw)) arr = raw.filter((x) => typeof x === "string");
      } catch {}
      extPinnedCache = new Set(arr);
    }
    extPinnedCache.add(MANDATORY_PIN_EXT_ID);
    return extPinnedCache;
  }
  function setExtPinned(id, pinned) {
    if (!id) return;
    const s = loadExtPinnedSet();
    if (id === MANDATORY_PIN_EXT_ID) s.add(id);
    else if (pinned) s.add(id);
    else s.delete(id);
    try { localStorage.setItem(EXT_PINNED_STORE_KEY, JSON.stringify([...s])); } catch {}
    renderPlugToolbarButtons();
    if (state.plugOpen) renderPlugPopover();
  }
  function askLocalPinConfirm(title, body, okLabel, cancelLabel, onAnswer) {
    const cid = nextLocalConfirmId--;
    localConfirmCbs.set(cid, onAnswer);
    openGlassConfirm({ id: cid, kind: "perm", title, sub: "Панель плагинов", body, okLabel, cancelLabel });
  }
  function openExtPopupFromAnchor(extId, anchorEl) {
    if (anchorEl && typeof anchorEl.getBoundingClientRect === "function") {
      const r = anchorEl.getBoundingClientRect();
      send({
        action: "ext_open_popup",
        id: extId,
        anchorX: Math.round(r.left),
        anchorY: Math.round(r.top),
        anchorW: Math.round(r.width),
        anchorH: Math.round(r.height)
      });
    } else {
      send({ action: "ext_open_popup", id: extId });
    }
  }

  function renderPlugPopover() {
    if (!plugpBody) return;
    plugpBody.innerHTML = "";
    const host = getActiveHost();
    const totalCount = state.plugins.length + state.nativeExts.length;
    const active = state.plugins.filter((p) => p && p.enabled).length +
      state.nativeExts.filter((e) => e && e.enabled).length;
    const hereOn = host ? state.plugins.filter((p) => p && p.enabled && pluginMatchesHost(p.matches, host)).length : 0;
    if (plugpSub) {
      plugpSub.textContent = host
        ? `Вкл: ${active}/${totalCount} · На ${host}: ${hereOn}`
        : `Активно: ${active} из ${totalCount}`;
    }

    document.querySelectorAll("#plugp-tabs .plug-tab").forEach((tb) => {
      tb.classList.toggle("active", tb.dataset.ptab === plugFilterTab);
    });

    const q = plugSearchQ.trim().toLowerCase();
    if (plugFilterTab === "store") plugFilterTab = "all";

    let nativeList = state.nativeExts.filter((ext) => {
      if (!ext || !ext.id) return false;
      if (plugFilterTab === "on" && !ext.enabled) return false;
      if (q && !((ext.name || "") + " " + (ext.id || "") + " chrome extension").toLowerCase().includes(q)) return false;
      return true;
    });
    nativeList = [...nativeList].sort((a, b) => Number(!!b.enabled) - Number(!!a.enabled));

    let list = state.plugins.map((pl, idx) => ({ pl, idx, here: !!(host && pluginMatchesHost(pl.matches, host)) }));
    if (plugFilterTab === "on") list = list.filter((x) => x.pl && x.pl.enabled);
    if (plugFilterTab === "site") list = list.filter((x) => x.here);
    if (q) {
      list = list.filter((x) => ((x.pl.name || "") + " " + (x.pl.desc || "") + " " + (x.pl.matches || "")).toLowerCase().includes(q));
    }
    list.sort((a, b) => Number(b.here && b.pl.enabled) - Number(a.here && a.pl.enabled) || Number(b.pl.enabled) - Number(a.pl.enabled));

    if (!nativeList.length && !list.length) {
      const empty = document.createElement("div");
      empty.className = "bh-empty";
      const hasAny = totalCount > 0;
      empty.innerHTML = hasAny
        ? `<div>Ничего не найдено</div><span>Попробуйте другой фильтр или запрос</span>`
        : `<div>Установленных плагинов пока нет</div><span>Скачивайте нужные дополнения в магазине плагинов</span>`;
      if (!hasAny) {
        const cta = document.createElement("button");
        cta.type = "button";
        cta.className = "plug-empty-cta";
        cta.textContent = "Открыть магазин плагинов";
        cta.addEventListener("click", (e) => {
          e.stopPropagation();
          togglePlugPopover(false);
          send({ action: "open_settings_plugins" });
        });
        empty.appendChild(cta);
      }
      plugpBody.appendChild(empty);
      requestAnimationFrame(reportPopover);
      return;
    }

    nativeList.forEach((ext) => {
      const card = document.createElement("div");
      card.className = "plug-card plug-card-native" + (ext.enabled ? " is-on" : "");
      card.style.setProperty("--icon-a", "#ff5500");

      const ic = document.createElement("div");
      ic.className = "plug-card-ic";
      if (ext.icon && typeof ext.icon === "string" && ext.icon.startsWith("data:image/")) {
        const img = document.createElement("img");
        img.src = ext.icon;
        img.alt = "";
        ic.appendChild(img);
      } else {
        ic.style.background = ext.enabled ? "linear-gradient(145deg, #ff5500, #f97316)" : "rgba(255, 85, 0, 0.16)";
        ic.style.borderColor = ext.enabled ? "rgba(255,255,255,0.28)" : "rgba(255,85,0,0.36)";
        ic.style.color = ext.enabled ? "#fff" : "#ff7a33";
        ic.innerHTML = `<svg viewBox="0 0 24 24"><path d="M14.7 6.3a2 2 0 0 0-5.4 0H5a2 2 0 0 0-2 2v3.7a2 2 0 0 1 0 5.4V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3.7a2 2 0 0 1 0-5.4V8.3a2 2 0 0 0-2-2h-4.3z"/></svg>`;
      }

      const meta = document.createElement("div");
      meta.className = "plug-meta";
      const trow = document.createElement("div");
      trow.className = "plug-title-row";
      const nm = document.createElement("span");
      nm.className = "plug-name";
      nm.textContent = ext.name || ext.id;
      nm.title = nm.textContent;
      const tp = document.createElement("span");
      tp.className = "plug-type-pill";
      tp.textContent = "Chrome";
      trow.appendChild(nm);
      trow.appendChild(tp);
      if (ext.enabled) {
        const hp = document.createElement("span");
        hp.className = "plug-here-pill";
        hp.textContent = "Активен";
        trow.appendChild(hp);
      }
      const desc = document.createElement("div");
      desc.className = "plug-desc";
      desc.textContent = ext.popup ? "Меню доступно" : ext.id;
      meta.appendChild(trow);
      meta.appendChild(desc);

      const acts = document.createElement("div");
      acts.className = "plug-actions";
      if (ext.popup) {
        const isMand = ext.id === MANDATORY_PIN_EXT_ID;
        const isPinned = isMand || loadExtPinnedSet().has(ext.id);
        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = "icon-btn mini plug-pin-btn" + (isPinned ? " is-pinned" : "");
        pinBtn.title = isMand
          ? "Кнопка EXT закреплена на панели обязательно"
          : (isPinned ? "Убрать кнопку с панели" : "Закрепить кнопку на панели");
        pinBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;
        if (isMand) {
          pinBtn.disabled = true;
        } else {
          pinBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            setExtPinned(ext.id, !isPinned);
            showToast(!isPinned ? `${ext.name || "Расширение"}: закреплено на панели` : `${ext.name || "Расширение"}: убрано с панели`);
          });
        }
        acts.appendChild(pinBtn);

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "plug-open-btn";
        openBtn.title = "Открыть меню расширения";
        openBtn.textContent = "Открыть";
        openBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const tbBtn = document.getElementById("btn-ext-" + ext.id);
          togglePlugPopover(false);
          openExtPopupFromAnchor(ext.id, tbBtn || $("btn-panel-plugins"));
        });
        acts.appendChild(openBtn);
      }
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-btn mini";
      delBtn.title = "Удалить расширение";
      delBtn.innerHTML = `<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        send({ action: "ext_remove", id: ext.id });
      });
      acts.appendChild(delBtn);

      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "switch" + (ext.enabled ? " on" : "");
      sw.title = ext.enabled ? "Выключить" : "Включить";
      sw.addEventListener("click", (e) => {
        e.stopPropagation();
        send({ action: "ext_toggle", id: ext.id, enabled: !ext.enabled });
      });
      acts.appendChild(sw);

      card.appendChild(ic);
      card.appendChild(meta);
      card.appendChild(acts);
      plugpBody.appendChild(card);
    });

    list.forEach(({ pl, idx, here }) => {
      const card = document.createElement("div");
      card.className = "plug-card" + (pl.enabled ? " is-on" : "");
      const [cA, cB] = pluginCardColors(pl);
      const ic = document.createElement("div");
      ic.className = "plug-card-ic";
      ic.style.background = pl.enabled ? `linear-gradient(145deg, ${cA}, ${cB})` : `${cA}24`;
      ic.style.borderColor = pl.enabled ? "rgba(255,255,255,0.28)" : `${cA}44`;
      ic.style.color = pl.enabled ? "#fff" : cA;
      ic.style.boxShadow = pl.enabled ? "inset 0 1px 0 rgba(255,255,255,0.34)" : "none";
      ic.innerHTML = pluginIconSvg(pl);

      const meta = document.createElement("div");
      meta.className = "plug-meta";
      const trow = document.createElement("div");
      trow.className = "plug-title-row";
      const nm = document.createElement("span");
      nm.className = "plug-name";
      nm.textContent = pl.name || "Без названия";
      const sc = document.createElement("span");
      sc.className = "plug-scope";
      sc.textContent = (!pl.matches || pl.matches === "*") ? "Все сайты" : pl.matches;
      sc.title = sc.textContent;
      const tp = document.createElement("span");
      tp.className = "plug-type-pill";
      const hasJs = !!(pl.js && String(pl.js).trim());
      const hasCss = !!(pl.css && String(pl.css).trim());
      tp.textContent = hasJs && hasCss ? "JS+CSS" : hasJs ? "JS" : "CSS";
      trow.appendChild(nm);
      trow.appendChild(tp);
      trow.appendChild(sc);
      if (here && pl.enabled) {
        const hp = document.createElement("span");
        hp.className = "plug-here-pill";
        hp.textContent = "Активен";
        trow.appendChild(hp);
      }
      const desc = document.createElement("div");
      desc.className = "plug-desc";
      desc.textContent = pl.desc || (pl.js && pl.css ? "JS + CSS мод" : pl.css ? "CSS-тема" : "JS-скрипт");
      meta.appendChild(trow);
      meta.appendChild(desc);

      const acts = document.createElement("div");
      acts.className = "plug-actions";
      if (!pl.builtin) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "icon-btn mini";
        editBtn.title = "Редактировать плагин";
        editBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openPlugEditor(pl);
        });
        acts.appendChild(editBtn);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "icon-btn mini";
        delBtn.title = "Удалить плагин";
        delBtn.innerHTML = `<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const next = state.plugins.filter((item, i) => (pl && pl.id) ? (!item || item.id !== pl.id) : (i !== idx));
          savePluginsList(next, `Удалён: ${pl.name}`);
        });
        acts.appendChild(delBtn);
      }
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "switch" + (pl.enabled ? " on" : "");
      sw.title = pl.enabled ? "Выключить" : "Включить";
      sw.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = state.plugins.map((item, i) => i === idx ? { ...item, enabled: !item.enabled } : item);
        savePluginsList(next, `${pl.name}: ${!pl.enabled ? "включён" : "выключен"}`);
      });
      acts.appendChild(sw);
      card.appendChild(ic);
      card.appendChild(meta);
      card.appendChild(acts);
      plugpBody.appendChild(card);
    });
    requestAnimationFrame(reportPopover);
  }

  function togglePlugPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.plugOpen;
    state.plugOpen = next;
    if (plugPopover) {
      if (next) {
        closeAllPopovers("plug");
        const anchor = $("btn-panel-plugins");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 386, Math.round(window.innerWidth - r.right - 20)));
          plugPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        renderPlugPopover();
        popSlide(plugPopover, true, { dir: "down", rad: 15, durOpen: 220 });
        send({ action: "plugins_get" });
        send({ action: "ext_list" });
      } else {
        popSlide(plugPopover, false, { dir: "down", rad: 15, durClose: 150 });
      }
    }
    updatePanelButtons();
  }

  function toggleTranslatePopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.transOpen;
    state.transOpen = next;
    if (transPopover) {
      if (next) {
        closeAllPopovers("trans");
        const anchor = $("btn-translate");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.round(window.innerWidth - r.right - 12));
          transPopover.style.right = `${rightPx}px`;
        }
        syncTransUi();
        popSlide(transPopover, true, { dir: "down", rad: 15, durOpen: 215 });
      } else {
        popSlide(transPopover, false, { dir: "down", rad: 15, durClose: 145 });
      }
    }
    updatePanelButtons();
  }

  const DL_STORE_KEY = "mopsx_downloads_v1";
  const DL_DISMISSED_KEY = "mopsx_dl_dismissed_v1";
  function loadDismissedDlPaths() {
    try {
      const a = JSON.parse(localStorage.getItem(DL_DISMISSED_KEY) || "[]");
      return new Set(Array.isArray(a) ? a : []);
    } catch { return new Set(); }
  }
  function addDismissedDlPath(p) {
    if (!p || state.isIncognito) return;
    try {
      const s = loadDismissedDlPaths();
      s.add(p);
      localStorage.setItem(DL_DISMISSED_KEY, JSON.stringify([...s].slice(-40)));
    } catch {}
  }
  function saveDownloadsLocal() {
    if (state.isIncognito) return;
    try {
      const done = state.downloads
        .filter((d) => d && d.state === "completed" && d.path)
        .slice(0, 12)
        .map((d) => ({
          id: d.id,
          name: d.name,
          path: d.path,
          received: d.received || 0,
          total: typeof d.total === "number" ? d.total : (d.received || 0),
          speed: 0,
          state: "completed",
          persisted: true
        }));
      localStorage.setItem(DL_STORE_KEY, JSON.stringify(done));
    } catch {}
  }

  function loadDownloadsLocal() {
    if (state.isIncognito) {
      renderDownloadsShelf();
      return;
    }
    try {
      const dismissed = loadDismissedDlPaths();
      const raw = JSON.parse(localStorage.getItem(DL_STORE_KEY) || "[]");
      if (Array.isArray(raw)) {
        const existingPaths = new Set(state.downloads.map((d) => d.path).filter(Boolean));
        for (const item of raw.slice(0, 12)) {
          if (!item || !item.name || !item.path || existingPaths.has(item.path) || dismissed.has(item.path)) continue;
          state.downloads.push({
            id: typeof item.id === "number" ? -Math.abs(item.id || 1) : -Date.now(),
            name: String(item.name),
            path: String(item.path),
            received: Number(item.received) || 0,
            total: Number(item.total) || Number(item.received) || 0,
            speed: 0,
            state: "completed",
            persisted: true
          });
        }
      }
    } catch {}
    renderDownloadsShelf();
  }

  function mergeRecentDownloads(items) {
    if (state.isIncognito || !Array.isArray(items)) return;
    const dismissed = loadDismissedDlPaths();
    const existingPaths = new Set(state.downloads.map((d) => (d.path || "").toLowerCase()).filter(Boolean));
    let seq = -1000 - state.downloads.length;
    for (const it of items) {
      if (!it || !it.name || !it.path) continue;
      const key = String(it.path).toLowerCase();
      if (existingPaths.has(key) || dismissed.has(it.path)) continue;
      existingPaths.add(key);
      state.downloads.push({
        id: seq--,
        name: String(it.name),
        path: String(it.path),
        received: Number(it.size) || 0,
        total: Number(it.size) || 0,
        speed: 0,
        state: "completed",
        persisted: true
      });
    }
    if (state.downloads.length > 12) state.downloads = state.downloads.slice(0, 12);
    renderDownloadsShelf();
  }

  function syncDlToolbarProgress() {
    const wrap = $("dl-btn-prog");
    const fill = $("dl-btn-prog-fill");
    const live = state.downloads.filter((d) => d.state === "in_progress");
    if (!wrap || !fill) return;
    if (!live.length) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    let recv = 0, tot = 0;
    for (const d of live) {
      recv += Number(d.received) || 0;
      if (d.total > 0) tot += Number(d.total);
    }
    fill.style.width = tot > 0 ? `${Math.min(100, Math.round((recv / tot) * 100))}%` : "45%";
  }

  function patchFfDlRow(row, d) {
    const main = row.querySelector(".ff-dl-main");
    const nameEl = row.querySelector(".ff-dl-name");
    const prog = row.querySelector(".ff-dl-prog");
    const fill = row.querySelector(".ff-dl-prog-fill");
    const subEl = row.querySelector(".ff-dl-sub");
    const acts = row.querySelector(".ff-dl-acts");

    if (nameEl) nameEl.textContent = d.name || "Файл";
    if (main) {
      main.title = d.state === "completed" ? `Открыть: ${d.name || ""}` : (d.name || "");
      main.classList.toggle("is-openable", d.state === "completed");
      main.onclick = d.state === "completed"
        ? () => send({ action: "dl_open", id: d.persisted ? 0 : d.id, path: d.path || "" })
        : null;
    }

    const pct = (d.total > 0) ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
    if (d.state === "completed") {
      prog?.classList.add("hidden");
      if (subEl) subEl.textContent = `Завершено — ${d.total > 0 ? formatBytes(d.total) : formatBytes(d.received)}`;
    } else if (d.state === "paused") {
      prog?.classList.remove("hidden");
      prog?.classList.add("is-paused");
      if (fill) fill.style.width = `${pct}%`;
      const range = d.total > 0 ? `${formatBytes(d.received)} из ${formatBytes(d.total)}` : formatBytes(d.received);
      if (subEl) subEl.textContent = `Пауза — ${range}`;
    } else if (d.state === "cancelled") {
      prog?.classList.add("hidden");
      if (subEl) subEl.textContent = "Отменено";
    } else {
      prog?.classList.remove("hidden");
      prog?.classList.remove("is-paused");
      if (fill) fill.style.width = d.total > 0 ? `${pct}%` : "40%";
      const range = d.total > 0 ? `${formatBytes(d.received)} из ${formatBytes(d.total)}` : formatBytes(d.received);
      const spd = d.speed > 0 ? `${formatBytes(d.speed)}/с — ` : "";
      const eta = formatEta(d.received, d.total, d.speed).replace(" • ", " · ");
      if (subEl) subEl.textContent = `${spd}${range}${eta}`;
    }

    if (acts && acts.dataset.state !== d.state) {
      acts.dataset.state = d.state;
      acts.innerHTML = "";
      const addIc = (title, cls, svg, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ff-dl-btn" + (cls ? " " + cls : "");
        b.title = title;
        b.setAttribute("aria-label", title);
        b.innerHTML = svg;
        b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
        acts.appendChild(b);
      };
      const IC_FOLDER = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
      const IC_CLOSE = '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
      const IC_PAUSE = '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
      const IC_PLAY = '<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>';

      if (d.state === "in_progress") {
        addIc("Пауза", "", IC_PAUSE, () => send({ action: "dl_pause", id: d.id }));
        addIc("Отменить", "danger", IC_CLOSE, () => send({ action: "dl_cancel", id: d.id }));
      } else if (d.state === "paused") {
        addIc("Продолжить", "", IC_PLAY, () => send({ action: "dl_resume", id: d.id }));
        addIc("Отменить", "danger", IC_CLOSE, () => send({ action: "dl_cancel", id: d.id }));
      } else if (d.state === "completed") {
        addIc("Показать в папке", "", IC_FOLDER, () => send({ action: "dl_reveal", id: d.persisted ? 0 : d.id, path: d.path || "" }));
        addIc("Убрать из списка", "", IC_CLOSE, () => {
          addDismissedDlPath(d.path);
          state.downloads = state.downloads.filter((x) => x !== d && x.id !== d.id);
          if (!d.persisted) send({ action: "dl_remove", id: d.id });
          saveDownloadsLocal();
          renderDownloadsShelf();
        });
      } else {
        addIc("Убрать из списка", "", IC_CLOSE, () => {
          addDismissedDlPath(d.path);
          state.downloads = state.downloads.filter((x) => x !== d && x.id !== d.id);
          if (!d.persisted) send({ action: "dl_remove", id: d.id });
          saveDownloadsLocal();
          renderDownloadsShelf();
        });
      }
    }
  }

  function createFfDlRow(d) {
    const row = document.createElement("div");
    row.className = "ff-dl-row";
    row.dataset.dlId = String(d.id);
    const ex = downloadExtInfo(d.name);
    row.innerHTML = `
      <div class="ff-dl-main">
        <div class="ff-dl-ico ${ex.cls}">${ex.label}</div>
        <div class="ff-dl-info">
          <div class="ff-dl-name"></div>
          <div class="ff-dl-prog hidden"><div class="ff-dl-prog-fill"></div></div>
          <div class="ff-dl-sub"></div>
        </div>
      </div>
      <div class="ff-dl-acts"></div>
    `;
    patchFfDlRow(row, d);
    return row;
  }

  function renderDownloadsShelf() {
    syncDlToolbarProgress();
    updateDownloadDot();
    updatePanelButtons();
    if (!ffDlList) return;
    const clearBtn = $("ff-dl-clear");
    if (clearBtn) clearBtn.classList.toggle("hidden", !state.downloads.some((d) => d.state === "completed" || d.state === "cancelled"));
    ffDlList.innerHTML = "";
    if (state.downloads.length === 0) {
      const emp = document.createElement("div");
      emp.className = "ff-dl-empty";
      emp.textContent = "Пока нет загрузок";
      ffDlList.appendChild(emp);
    } else {
      for (const d of state.downloads) ffDlList.appendChild(createFfDlRow(d));
    }
    if (state.dlOpen) requestAnimationFrame(reportPopover);
  }

  function toggleFfDownloads(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.dlOpen;
    state.dlOpen = next;
    if (ffDlPanel) {
      if (next) {
        closeAllPopovers("dl");
        const anchor = $("btn-panel-downloads");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(10, Math.min(window.innerWidth - 404, Math.round(window.innerWidth - r.right - 6)));
          ffDlPanel.style.right = `${rightPx}px`;
          ffDlPanel.style.top = `${Math.round(r.bottom + 6)}px`;
        }
        renderDownloadsShelf();
        popSlide(ffDlPanel, true, { dir: "down", rad: 10, durOpen: 215 });
      } else {
        popSlide(ffDlPanel, false, { dir: "down", rad: 10, durClose: 145 });
      }
    }
    updatePanelButtons();
  }

  function handleDownloadsShortcut() {
    toggleFfDownloads();
  }

  function toggleBmPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.bmOpen;
    state.bmOpen = next;
    if (bmPopover) {
      if (next) {
        closeAllPopovers("bm");
        const anchor = $("btn-panel-bookmarks");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 416, Math.round(window.innerWidth - r.right - 20)));
          bmPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        renderBmPopover();
        popSlide(bmPopover, true, { dir: "down", rad: 15, durOpen: 220 });
      } else {
        popSlide(bmPopover, false, { dir: "down", rad: 15, durClose: 150 });
      }
    }
    updatePanelButtons();
  }

  function toggleHistPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.histOpen;
    state.histOpen = next;
    if (histPopover) {
      if (next) {
        closeAllPopovers("hist");
        const anchor = $("btn-panel-history");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 416, Math.round(window.innerWidth - r.right - 20)));
          histPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        renderHistPopover();
        popSlide(histPopover, true, { dir: "down", rad: 15, durOpen: 220 });
      } else {
        popSlide(histPopover, false, { dir: "down", rad: 15, durClose: 150 });
      }
    }
    updatePanelButtons();
  }

  let sideEndRight = 10;

  function closeSidePanelAnimated(instant = false) {
    if (!sidePanel || sidePanel.classList.contains("hidden")) {
      state.openPanel = null;
      updatePanelButtons();
      return;
    }
    if (!instant && state.openPanel === null && popAnim.active && popAnim.el === sidePanel && !popAnim.open) return;
    state.openPanel = null;
    updatePanelButtons();
    if (instant) {
      popSlideInstantHide(sidePanel, "right", sideEndRight);
      return;
    }
    popSlide(sidePanel, false, { dir: "right", rad: 14, endRight: sideEndRight, durClose: 175 });
  }

  function togglePanel(name) {
    if (name === "downloads") {
      handleDownloadsShortcut();
      return;
    }
    if (name === "bookmarks") {
      toggleBmPopover(true);
      return;
    }
    if (name === "history") {
      toggleHistPopover(true);
      return;
    }
    closeAllPopovers("side");
    if (state.openPanel === name) {
      closeSidePanelAnimated(false);
    } else {
      state.openPanel = name;
      state.panelFilter = "";
      if (name === "settings") state.quickView = "main";
      if (sidePanel) {
        const anchor = $("btn-panel-settings");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          sideEndRight = Math.max(8, Math.round(window.innerWidth - r.right - 2));
          sidePanel.style.top = `${Math.round(r.bottom + 6)}px`;
          sidePanel.style.maxHeight = `${Math.max(220, window.innerHeight - Math.round(r.bottom + 18))}px`;
        } else {
          sideEndRight = 10;
        }
        renderPanel();
        sidePanel.classList.remove("is-closing");
        updatePanelButtons();
        popSlide(sidePanel, true, { dir: "right", rad: 14, endRight: sideEndRight, durOpen: 260 });
      } else {
        renderPanel();
        updatePanelButtons();
      }
    }
  }

  function makeFaviconEl(rawUrl, title) {
    const wrap = document.createElement("span");
    wrap.className = "bh-fav";
    const ch = String(title || rawUrl || "?").replace(/^https?:\/\/(www\.)?/i, "").trim().charAt(0).toUpperCase() || "•";
    const span = document.createElement("span");
    span.className = "bh-fav-letter";
    span.textContent = ch;
    wrap.appendChild(span);
    try {
      const u = new URL(rawUrl);
      if (u.protocol === "http:" || u.protocol === "https:") {
        if (u.hostname !== "aether.local") {
          const img = document.createElement("img");
          img.alt = "";
          img.loading = "lazy";
          img.src = `https://www.google.com/s2/favicons?sz=32&domain_url=${encodeURIComponent(u.origin)}`;
          img.addEventListener("load", () => { span.style.display = "none"; img.style.display = "block"; });
          img.addEventListener("error", () => { img.remove(); });
          wrap.appendChild(img);
        }
      }
    } catch {}
    return wrap;
  }

  function shortUrlLabel(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.hostname === "aether.local") return u.pathname.replace(/^\//, "") || "mopsx";
      const host = u.hostname.replace(/^www\./i, "");
      const path = u.pathname === "/" ? "" : u.pathname;
      return (host + path).slice(0, 64);
    } catch {
      return String(rawUrl || "");
    }
  }

  function formatHistoryMeta(ts) {
    if (!ts) return { group: "Ранее", time: "" };
    const d = new Date(ts);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startItem = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startToday - startItem) / 86400000);
    let group = "Ранее";
    if (diffDays <= 0) group = "Сегодня";
    else if (diffDays === 1) group = "Вчера";
    else group = d.toLocaleDateString("ru-RU", { day: "2-digit", month: "short" });
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return { group, time: `${hh}:${mm}` };
  }

  function renderBmPopover() {
    if (!bmpBody) return;
    const sub = $("bmp-sub");
    if (sub) sub.textContent = `Сохранено: ${state.bookmarks.length}`;
    bmpBody.innerHTML = "";

    const top = document.createElement("div");
    top.className = "bh-sticky";
    const searchWrap = document.createElement("div");
    searchWrap.className = "bh-search-wrap";
    searchWrap.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/></svg><input type="search" class="bh-search" placeholder="Поиск по закладкам..." />`;
    const searchIn = searchWrap.querySelector("input");
    searchIn.value = state.panelFilter || "";
    top.appendChild(searchWrap);

    if (true) {
      const t = getActiveTab();
      const canAddCur = !!(t && t.url && !t.url.startsWith("https://aether.local/"));
      const curExists = canAddCur && state.bookmarks.some((b) => b.url === t.url);
      const bar = document.createElement("div");
      bar.className = "bh-toolbar";
      const curBtn = document.createElement("button");
      curBtn.type = "button";
      curBtn.className = "panel-btn bh-btn-accent";
      curBtn.textContent = !canAddCur ? "+ Текущий" : (curExists ? "Сохранено" : "+ Текущий");
      curBtn.title = !canAddCur ? "Откройте сайт, чтобы добавить его в закладки" : (curExists ? "Эта страница уже в закладках" : "Добавить текущую страницу");
      curBtn.disabled = !canAddCur || curExists;
      curBtn.addEventListener("click", () => {
        if (!canAddCur || state.bookmarks.some((b) => b.url === t.url)) return;
        state.bookmarks.unshift({ title: t.title || t.url, url: t.url });
        saveState();
        updateToolbar();
        renderBmPopover();
        showToast("Добавлено в закладки");
      });
      const addToggle = document.createElement("button");
      addToggle.type = "button";
      addToggle.className = "panel-btn";
      addToggle.textContent = "+ Вручную";
      const impFf = document.createElement("button");
      impFf.type = "button";
      impFf.className = "panel-btn";
      impFf.textContent = "Из Firefox";
      impFf.title = "Импортировать закладки и историю из Firefox";
      impFf.addEventListener("click", () => send({ action: "import_browser", source: "firefox" }));
      bar.appendChild(curBtn);
      bar.appendChild(addToggle);
      bar.appendChild(impFf);
      top.appendChild(bar);

      const addForm = document.createElement("div");
      addForm.className = "bh-form hidden";
      addForm.innerHTML = `
        <input type="text" class="bh-input" id="bh-new-title" placeholder="Название" />
        <input type="text" class="bh-input" id="bh-new-url" placeholder="https://example.com" />
        <div class="bh-form-actions">
          <button type="button" class="panel-btn bh-btn-accent" id="bh-new-save">Сохранить</button>
          <button type="button" class="panel-btn" id="bh-new-cancel">Отмена</button>
        </div>
      `;
      top.appendChild(addForm);
      addToggle.addEventListener("click", () => {
        addForm.classList.toggle("hidden");
        if (!addForm.classList.contains("hidden")) addForm.querySelector("#bh-new-title").focus();
        requestAnimationFrame(reportPopover);
      });
      addForm.querySelector("#bh-new-cancel").addEventListener("click", () => {
        addForm.classList.add("hidden");
        requestAnimationFrame(reportPopover);
      });
      addForm.querySelector("#bh-new-save").addEventListener("click", () => {
        const titleV = addForm.querySelector("#bh-new-title").value.trim();
        let urlV = addForm.querySelector("#bh-new-url").value.trim();
        if (!urlV) return;
        if (!/^https?:\/\//i.test(urlV)) urlV = "https://" + urlV;
        state.bookmarks.unshift({ title: titleV || shortUrlLabel(urlV), url: urlV });
        saveState();
        updateToolbar();
        renderBmPopover();
      });
      bmpBody.appendChild(top);

      const listEl = document.createElement("div");
      listEl.className = "bh-list";
      bmpBody.appendChild(listEl);

      let editingIdx = -1;
      const renderBmList = () => {
        listEl.innerHTML = "";
        const q = (searchIn.value || "").trim().toLowerCase();
        const filtered = state.bookmarks
          .map((bm, idx) => ({ bm, idx }))
          .filter(({ bm }) => !q || (bm.title || "").toLowerCase().includes(q) || (bm.url || "").toLowerCase().includes(q));
        if (filtered.length === 0) {
          listEl.innerHTML = `<div class="bh-empty">
            <div class="bh-empty-ic"><svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg></div>
            <div>${q ? "Ничего не найдено" : "Закладок пока нет"}</div>
            <span>${q ? "Попробуйте другой запрос" : "Нажмите Ctrl+D или + Текущую страницу"}</span>
          </div>`;
          requestAnimationFrame(reportPopover);
          return;
        }
        for (const { bm, idx } of filtered) {
          const row = document.createElement("div");
          row.className = "bh-item";
          if (editingIdx === idx) {
            row.classList.add("editing");
            row.innerHTML = `
              <div class="bh-form" style="width:100%">
                <input type="text" class="bh-input ed-t" placeholder="Название" />
                <input type="text" class="bh-input ed-u" placeholder="URL" />
                <div class="bh-form-actions">
                  <button type="button" class="panel-btn bh-btn-accent ed-s">Сохранить</button>
                  <button type="button" class="panel-btn ed-c">Отмена</button>
                </div>
              </div>`;
            row.querySelector(".ed-t").value = bm.title || "";
            row.querySelector(".ed-u").value = bm.url || "";
            row.querySelector(".ed-s").addEventListener("click", (e) => {
              e.stopPropagation();
              const nt = row.querySelector(".ed-t").value.trim();
              let nu = row.querySelector(".ed-u").value.trim();
              if (!nu) return;
              if (!/^https?:\/\//i.test(nu)) nu = "https://" + nu;
              state.bookmarks[idx] = { title: nt || shortUrlLabel(nu), url: nu };
              editingIdx = -1;
              saveState();
              updateToolbar();
              renderBmList();
            });
            row.querySelector(".ed-c").addEventListener("click", (e) => {
              e.stopPropagation();
              editingIdx = -1;
              renderBmList();
            });
            listEl.appendChild(row);
            continue;
          }
          row.appendChild(makeFaviconEl(bm.url, bm.title));
          const meta = document.createElement("div");
          meta.className = "list-meta";
          meta.innerHTML = `<div class="list-title"></div><div class="list-sub"></div>`;
          meta.querySelector(".list-title").textContent = bm.title || shortUrlLabel(bm.url);
          meta.querySelector(".list-sub").textContent = shortUrlLabel(bm.url);
          meta.title = bm.url;
          row.appendChild(meta);

          const acts = document.createElement("div");
          acts.className = "bh-actions";
          acts.innerHTML = `
            <button type="button" class="icon-btn mini" data-act="new" title="В новой вкладке">
              <svg viewBox="0 0 24 24"><path d="M14 3h7v7"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>
            </button>
            <button type="button" class="icon-btn mini" data-act="edit" title="Изменить">
              <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
            </button>
            <button type="button" class="icon-btn mini" data-act="del" title="Удалить">
              <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>`;
          acts.querySelector('[data-act="new"]').addEventListener("click", (e) => {
            e.stopPropagation();
            send({ action: "tab_new", url: bm.url });
          });
          acts.querySelector('[data-act="edit"]').addEventListener("click", (e) => {
            e.stopPropagation();
            editingIdx = idx;
            renderBmList();
          });
          acts.querySelector('[data-act="del"]').addEventListener("click", (e) => {
            e.stopPropagation();
            state.bookmarks.splice(idx, 1);
            saveState();
            updateToolbar();
            renderBmPopover();
          });
          row.appendChild(acts);
          row.addEventListener("click", () => {
            send({ action: "nav_go", url: bm.url });
            toggleBmPopover(false);
          });
          listEl.appendChild(row);
        }
        requestAnimationFrame(reportPopover);
      };
      searchIn.addEventListener("input", () => { state.panelFilter = searchIn.value; renderBmList(); });
      renderBmList();
    }
    requestAnimationFrame(reportPopover);
  }

  function renderHistPopover() {
    if (!histpBody) return;
    const sub = $("histp-sub");
    if (sub) sub.textContent = state.history.length > 0 ? `Записей: ${state.history.length}` : "История чиста";
    histpBody.innerHTML = "";

    const top = document.createElement("div");
    top.className = "bh-sticky";
    const searchWrap = document.createElement("div");
    searchWrap.className = "bh-search-wrap";
    searchWrap.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/></svg><input type="search" class="bh-search" placeholder="Поиск по истории..." />`;
    const searchIn = searchWrap.querySelector("input");
    searchIn.value = state.panelFilter || "";
    top.appendChild(searchWrap);

    {
      const chipRow = document.createElement("div");
      chipRow.className = "bh-toolbar bh-toolbar-split";
      const chips = document.createElement("div");
      chips.className = "bh-chips";
      [
        ["all", "Все"],
        ["today", "Сегодня"],
        ["yesterday", "Вчера"],
        ["saved", "В закладках"]
      ].forEach(([fid, flbl]) => {
        const c = document.createElement("button");
        c.type = "button";
        c.className = "bh-chip" + ((state.histFilter || "all") === fid ? " active" : "");
        c.textContent = flbl;
        c.addEventListener("click", () => { state.histFilter = fid; renderHistPopover(); });
        chips.appendChild(c);
      });
      chipRow.appendChild(chips);
      const resBtn = document.createElement("button");
      resBtn.type = "button";
      resBtn.className = "bh-chip";
      resBtn.title = "Восстановить вкладки из последней резервной копии сессии";
      resBtn.textContent = "Вернуть сессию";
      resBtn.addEventListener("click", () => {
        send({ action: "restore_backup_session" });
        toggleHistPopover(false);
      });
      chipRow.appendChild(resBtn);
      top.appendChild(chipRow);
      histpBody.appendChild(top);

      const listEl = document.createElement("div");
      listEl.className = "bh-list";
      histpBody.appendChild(listEl);

      const renderHistList = () => {
        listEl.innerHTML = "";
        const q = (searchIn.value || "").trim().toLowerCase();
        const hf = state.histFilter || "all";
        const filtered = state.history
          .map((h, idx) => ({ h, idx, meta: formatHistoryMeta(h.ts) }))
          .filter(({ h, meta }) => {
            if (hf === "today" && meta.group !== "Сегодня") return false;
            if (hf === "yesterday" && meta.group !== "Вчера") return false;
            if (hf === "saved" && !state.bookmarks.some((b) => b.url === h.url)) return false;
            if (q && !(h.title || "").toLowerCase().includes(q) && !(h.url || "").toLowerCase().includes(q)) return false;
            return true;
          })
          .slice(0, 120);
        if (filtered.length === 0) {
          listEl.innerHTML = `<div class="bh-empty">
            <div class="bh-empty-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg></div>
            <div>${q || hf !== "all" ? "Совпадений нет" : "История пока пуста"}</div>
            <span>${q || hf !== "all" ? "Измените фильтр или поисковый запрос" : "Посещённые страницы появятся здесь автоматически"}</span>
          </div>`;
          requestAnimationFrame(reportPopover);
          return;
        }
        let lastGroup = "";
        for (const { h, idx, meta: hm } of filtered) {
          if (hm.group !== lastGroup) {
            lastGroup = hm.group;
            const gl = document.createElement("div");
            gl.className = "bh-group-label";
            gl.textContent = hm.group;
            listEl.appendChild(gl);
          }
          const row = document.createElement("div");
          row.className = "bh-item";
          row.appendChild(makeFaviconEl(h.url, h.title));
          const metaEl = document.createElement("div");
          metaEl.className = "list-meta";
          metaEl.innerHTML = `<div class="list-title"></div><div class="list-sub"></div>`;
          metaEl.querySelector(".list-title").textContent = h.title || shortUrlLabel(h.url);
          metaEl.querySelector(".list-sub").textContent = hm.time ? `${shortUrlLabel(h.url)} · ${hm.time}` : shortUrlLabel(h.url);
          metaEl.title = h.url;
          row.appendChild(metaEl);

          const isSaved = state.bookmarks.some((b) => b.url === h.url);
          const acts = document.createElement("div");
          acts.className = "bh-actions";
          acts.innerHTML = `
            <button type="button" class="icon-btn mini" data-act="new" title="В новой вкладке">
              <svg viewBox="0 0 24 24"><path d="M14 3h7v7"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></svg>
            </button>
            <button type="button" class="icon-btn mini ${isSaved ? "active" : ""}" data-act="star" title="В закладки">
              <svg viewBox="0 0 24 24"><polygon points="12 2 15.1 8.6 22 9.3 16.8 14 18.4 21 12 17.3 5.6 21 7.2 14 2 9.3 8.9 8.6 12 2"/></svg>
            </button>
            <button type="button" class="icon-btn mini" data-act="del" title="Удалить запись">
              <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>`;
          acts.querySelector('[data-act="new"]').addEventListener("click", (e) => {
            e.stopPropagation();
            send({ action: "tab_new", url: h.url });
          });
          acts.querySelector('[data-act="star"]').addEventListener("click", (e) => {
            e.stopPropagation();
            const bIdx = state.bookmarks.findIndex((b) => b.url === h.url);
            if (bIdx >= 0) state.bookmarks.splice(bIdx, 1);
            else state.bookmarks.unshift({ title: h.title || shortUrlLabel(h.url), url: h.url });
            saveState();
            updateToolbar();
            renderHistPopover();
          });
          acts.querySelector('[data-act="del"]').addEventListener("click", (e) => {
            e.stopPropagation();
            state.history.splice(idx, 1);
            saveState();
            renderHistPopover();
          });
          row.appendChild(acts);
          row.addEventListener("click", () => {
            send({ action: "nav_go", url: h.url });
            toggleHistPopover(false);
          });
          listEl.appendChild(row);
        }
        requestAnimationFrame(reportPopover);
      };
      searchIn.addEventListener("input", () => { state.panelFilter = searchIn.value; renderHistList(); });
      renderHistList();
    }
    requestAnimationFrame(reportPopover);
  }

  function renderPanel() {
    if (!state.openPanel) return;
    panelBody.innerHTML = "";
    if (state.openPanel === "settings") {
      let nt = loadQuickNt();
      const saveQuickNt = (toastMsg) => {
        try { localStorage.setItem(NT_LAYOUT_KEY, JSON.stringify(nt)); } catch {}
        applyCustomVisuals();
        send({ action: "nt_layout_sync" });
        if (toastMsg) showToast(toastMsg);
      };

      const makeToggleRow = (title, desc, checked, onToggle) => {
        const row = document.createElement("div");
        row.className = "setting-row";
        row.innerHTML = `<div class="setting-info"><span class="setting-title"></span><span class="setting-desc"></span></div><button type="button" class="switch${checked ? " on" : ""}"></button>`;
        row.querySelector(".setting-title").textContent = title;
        row.querySelector(".setting-desc").textContent = desc;
        row.querySelector(".switch").addEventListener("click", onToggle);
        return row;
      };

      const makeRangeRow = (label, val, min, max, unit, onInput) => {
        const wrap = document.createElement("div");
        wrap.className = "setting-info";
        wrap.innerHTML = `<span class="setting-title">${label}</span><div class="mini-range-row"><input type="range" min="${min}" max="${max}" value="${val}" /><span class="mini-range-val">${val}${unit}</span></div>`;
        const inp = wrap.querySelector("input");
        const valSpan = wrap.querySelector(".mini-range-val");
        const syncPct = (v) => {
          const pct = ((Number(v) - min) / Math.max(1e-6, max - min)) * 100;
          inp.style.setProperty("--pct", `${Math.min(100, Math.max(0, pct)).toFixed(2)}%`);
        };
        const commitVal = (n) => {
          const clamped = Math.min(max, Math.max(min, Math.round(n)));
          if (Number(inp.value) !== clamped) inp.value = String(clamped);
          syncPct(clamped);
          valSpan.textContent = `${clamped}${unit}`;
          onInput(clamped);
        };
        syncPct(val);
        inp.addEventListener("input", () => commitVal(Number(inp.value)));
        const applyPointer = (e) => {
          const rect = inp.getBoundingClientRect();
          if (rect.width <= 0) return;
          const pad = 8;
          const ratio = Math.min(1, Math.max(0, (e.clientX - (rect.left + pad)) / Math.max(1, rect.width - pad * 2)));
          commitVal(min + ratio * (max - min));
        };
        let dragging = false;
        inp.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          dragging = true;
          try { inp.setPointerCapture(e.pointerId); } catch {}
          applyPointer(e);
          e.preventDefault();
        });
        inp.addEventListener("pointermove", (e) => {
          if (!dragging) return;
          applyPointer(e);
        });
        const endDrag = (e) => {
          if (!dragging) return;
          dragging = false;
          try { inp.releasePointerCapture(e.pointerId); } catch {}
        };
        inp.addEventListener("pointerup", endDrag);
        inp.addEventListener("pointercancel", endDrag);
        return wrap;
      };

      const makeScaleRow = (title, val, min, max, onDelta) => {
        const r = document.createElement("div");
        r.className = "setting-row";
        r.innerHTML = `<div class="setting-info"><span class="setting-title"></span></div><div class="zoom-stepper"><button type="button" data-d="-10">−</button><span>${val}%</span><button type="button" data-d="10">+</button></div>`;
        r.querySelector(".setting-title").textContent = title;
        r.querySelectorAll("button").forEach((b) => {
          b.addEventListener("click", () => {
            onDelta(Math.min(max, Math.max(min, val + Number(b.dataset.d))));
          });
        });
        return r;
      };

      const themes = [
        { id: "obsidian", name: "Obsidian Dark", img: "wallpapers/obsidian.jpg" },
        { id: "titanium", name: "Titanium Silk", img: "wallpapers/titanium.jpg" },
        { id: "eclipse", name: "Solar Eclipse", img: "wallpapers/eclipse.jpg" },
        { id: "kyoto", name: "Kyoto Rain", img: "wallpapers/kyoto.jpg" },
        { id: "glacial", name: "Glacial Abyss", img: "wallpapers/glacial.jpg" },
        { id: "monolith", name: "Basalt Coast", img: "wallpapers/monolith.jpg" },
        { id: "nebula", name: "Deep Violet", img: "wallpapers/nebula.jpg" },
        { id: "matcha", name: "Moss Shadow", img: "wallpapers/matcha.jpg" }
      ];

      const prevQv = window._mopsLastQuickView || "";
      window._mopsLastQuickView = state.quickView;
      if (sidePanel) sidePanel.classList.toggle("is-analytics", state.quickView === "analytics");
      if (prevQv && prevQv !== state.quickView && sidePanel && !sidePanel.classList.contains("hidden")) {
        panelBody.classList.remove("panel-subview-enter");
        void panelBody.offsetWidth;
        panelBody.classList.add("panel-subview-enter");
      } else {
        panelBody.classList.remove("panel-subview-enter");
      }

      if (state.quickView !== "main") {
        const backRow = document.createElement("div");
        backRow.className = "menu-back-row";
        const bBtn = document.createElement("button");
        bBtn.type = "button";
        bBtn.className = "menu-back-btn";
        bBtn.innerHTML = `<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg><span>Меню</span>`;
        bBtn.addEventListener("click", () => {
          state.quickView = "main";
          renderPanel();
        });
        const subLbl = document.createElement("span");
        subLbl.className = "menu-sub-title";
        subLbl.textContent =
          state.quickView === "themes" ? "Оформление" :
          state.quickView === "widgets" ? "Часы и макет" :
          state.quickView === "analytics" ? "Аналитика" :
          state.quickView === "updates" ? "Обновления" :
          state.quickView === "language" ? "Язык интерфейса" : "Функции";
        backRow.appendChild(bBtn);
        backRow.appendChild(subLbl);
        panelBody.appendChild(backRow);
      }

      const tUi = (k) => (window.mopsI18n ? window.mopsI18n.t(k) : k);
      const curLangObj = (window.mopsI18n ? window.mopsI18n.LANGS.find((l) => l.code === window.mopsI18n.getLang()) : null) || { code: "ru", native: "Русский", locale: "ru-RU" };

      const GH_REPO = "mrmops020114-commits/MopsX-Browser";
      const SHARE_SETUP_URL = window.mopsStats ? window.mopsStats.SHARE_URL : `https://github.com/${GH_REPO}/releases/latest/download/MopsX_Setup.exe`;
      const readCombinedCache = () => (window.mopsStats ? window.mopsStats.readCache() : null);

      function compareSemver(a, b) {
        const pa = String(a || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
        const pb = String(b || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
        for (let i = 0; i < 3; i++) {
          if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
        }
        return 0;
      }
      async function loadAnalyticsAndReleases(force = false) {
        try {
          if (!window.mopsStats) return;
          if (state.quickView === "analytics" && force) await window.mopsStats.report(true);
          const res = await window.mopsStats.loadAll(force);
          state.statsStale = res.stale;
          state.usageStats = res.usage;
          state.dlStats = res.gh;
          if (res.gh && res.gh.latestRelease) state.updLatest = res.gh.latestRelease;
        } catch {
          if (force) showToast(tUi("Не удалось обновить данные"));
        }
        if (state.openPanel === "settings") renderPanel();
      }

      if (state.quickView === "main") {
        panelTitle.textContent = "Меню";
        let customBg = "";
        try { customBg = localStorage.getItem(CUSTOM_BG_KEY) || ""; } catch {}
        const curTh = themes.find((x) => x.id === state.theme) || themes[0];
        // 1. Hero Theme Banner Card (like screenshot 3)
        const hero = document.createElement("button");
        hero.type = "button";
        hero.className = "menu-theme-hero";
        hero.style.backgroundImage = customBg ? `url("${customBg}")` : `url("${curTh.img}")`;
        hero.innerHTML = `
          <span class="menu-hero-meta">
            <span class="menu-hero-sub">Оформление и значок</span>
            <span class="menu-hero-name">${customBg ? "Свои обои" : curTh.name}</span>
          </span>
          <span class="menu-hero-orb" title="Выбрать тему">
            <svg viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-5.5-4.5-9.6-10-9.6z"/></svg>
          </span>
        `;
        hero.addEventListener("click", () => {
          state.quickView = "themes";
          renderPanel();
        });
        panelBody.appendChild(hero);

        // 2. 3-tile quick switcher (Bookmarks / History / Downloads) — calm frosted glass chips
        const qTiles = document.createElement("div");
        qTiles.className = "menu-quick-tiles";
        [
          ["bookmarks", "Закладки", `<svg viewBox="0 0 24 24"><path d="M6.5 4.8A1.8 1.8 0 0 1 8.3 3h7.4a1.8 1.8 0 0 1 1.8 1.8v15.4l-5.5-3.4-5.5 3.4V4.8z"/></svg>`],
          ["history", "История", `<svg viewBox="0 0 24 24"><path d="M4.2 12a7.8 7.8 0 1 0 2.1-5.3L4 8.8"/><path d="M4 4.2v4.6h4.6"/><path d="M12 7.8V12l3 2"/></svg>`],
          ["downloads", "Загрузки", `<svg viewBox="0 0 24 24"><path d="M12 4.2v10.3"/><path d="M7.8 10.6l4.2 4.2 4.2-4.2"/><path d="M4.8 17.6v1.2a1.7 1.7 0 0 0 1.7 1.7h11a1.7 1.7 0 0 0 1.7-1.7v-1.2"/></svg>`]
        ].forEach(([pid, plbl, psvg]) => {
          const t = document.createElement("button");
          t.type = "button";
          t.className = "menu-qtile";
          t.innerHTML = `<span class="menu-qt-ic">${psvg}</span><span>${plbl}</span>`;
          t.addEventListener("click", (e) => { e.stopPropagation(); togglePanel(pid); });
          qTiles.appendChild(t);
        });
        panelBody.appendChild(qTiles);

        const makeMenuGroup = (items) => {
          const g = document.createElement("div");
          g.className = "menu-group-card";
          items.forEach(({ label, icon, color, rightText, rightOn, isBadge, onClick }) => {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "menu-item-row";
            if (color) row.style.setProperty("--ic-c", color);
            const rightHtml = rightText
              ? (isBadge
                  ? `<span class="menu-pill${rightOn ? " on" : ""}">${rightText}</span>`
                  : `<span class="menu-kbd">${rightText}</span>`)
              : "";
            row.innerHTML = `<span class="menu-item-left"><span class="menu-item-ic">${icon}</span><span class="menu-item-lbl"></span></span>${rightHtml}`;
            row.querySelector(".menu-item-lbl").textContent = label;
            row.addEventListener("click", onClick);
            g.appendChild(row);
          });
          return g;
        };

        // 3. Tabs & Window actions group
        panelBody.appendChild(makeMenuGroup([
          {
            label: "Новая вкладка",
            color: "#60a5fa",
            icon: `<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
            rightText: "Ctrl+T",
            onClick: () => { togglePanel("settings"); send({ action: "tab_new" }); }
          },
          {
            label: "Вернуть вкладку",
            color: "#38bdf8",
            icon: `<svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`,
            rightText: "Ctrl+Shift+T",
            onClick: () => send({ action: "tab_reopen_closed" })
          },
          {
            label: "Окно Инкогнито",
            color: "#a78bfa",
            icon: `<svg viewBox="0 0 24 24"><path d="M3 12h18"/><path d="M6 12l2-6h8l2 6"/><circle cx="8.8" cy="16.8" r="2.4"/><circle cx="15.2" cy="16.8" r="2.4"/></svg>`,
            rightText: "Ctrl+Shift+N",
            onClick: () => { send({ action: "open_incognito" }); showToast("Запуск Инкогнито..."); }
          },
          {
            label: "На весь экран",
            color: "#94a3b8",
            icon: `<svg viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
            rightText: "F11",
            onClick: () => { togglePanel("settings"); send({ action: "win_fullscreen" }); }
          }
        ]));

        // 4. Widgets, Quick Toggles & Full Settings group
        panelBody.appendChild(makeMenuGroup([
          {
            label: "Жидкое стекло",
            color: "#38bdf8",
            icon: `<svg viewBox="0 0 24 24"><path d="M12 2.5C7 8 5 11.8 5 15a7 7 0 0 0 14 0c0-3.2-2-7-7-12.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/></svg>`,
            rightText: nt.liquidGlass ? "Включено" : "Выкл",
            isBadge: true,
            rightOn: !!nt.liquidGlass,
            onClick: () => {
              nt = loadQuickNt();
              nt.liquidGlass = !nt.liquidGlass;
              saveQuickNt(nt.liquidGlass ? "Жидкое стекло включено" : "Жидкое стекло выключено");
              renderPanel();
            }
          },
          {
            label: "Виджеты и часы",
            color: "#fbbf24",
            icon: `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><circle cx="17" cy="17" r="4"/></svg>`,
            rightText: "Настроить →",
            isBadge: true,
            rightOn: true,
            onClick: () => { state.quickView = "widgets"; renderPanel(); }
          },
          {
            label: "Плагины и моды",
            color: "#f472b6",
            icon: `<svg viewBox="0 0 24 24"><path d="M14.7 6.3a2 2 0 0 0-5.4 0H5a2 2 0 0 0-2 2v3.7a2 2 0 0 1 0 5.4V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3.7a2 2 0 0 1 0-5.4V8.3a2 2 0 0 0-2-2h-4.3z"/></svg>`,
            rightText: `${state.plugins.filter((p) => p && p.enabled).length} вкл`,
            isBadge: true,
            rightOn: state.plugins.some((p) => p && p.enabled),
            onClick: () => { togglePanel("settings"); togglePlugPopover(true); }
          },
          {
            label: "MopsX Shield",
            color: "#34d399",
            icon: `<svg viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>`,
            rightText: state.shieldEnabled ? "Включён" : "Выкл",
            isBadge: true,
            rightOn: state.shieldEnabled,
            onClick: () => send({ action: "shield_toggle" })
          },
          {
            label: "Найти на странице",
            color: "#94a3b8",
            icon: `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/></svg>`,
            rightText: "Ctrl+F",
            onClick: () => { togglePanel("settings"); toggleFindBar(true); }
          },
          {
            label: "Чтение и скриншот",
            color: "#c084fc",
            icon: `<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
            rightText: "Инструменты",
            isBadge: true,
            onClick: () => { state.quickView = "more"; renderPanel(); }
          },
          {
            label: "Аналитика и страны",
            color: "#22d3ee",
            icon: `<svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
            rightText: "Открыть",
            onClick: () => { state.quickView = "analytics"; renderPanel(); loadAnalyticsAndReleases(false); }
          },
          {
            label: "Язык / Language",
            color: "#60a5fa",
            icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
            rightText: curLangObj.native,
            isBadge: true,
            onClick: () => { state.quickView = "language"; renderPanel(); }
          },
          {
            label: "Обновления MopsX",
            color: "#4ade80",
            icon: `<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
            rightText: (state.updLatest && compareSemver(state.updLatest.tag, state.appVersion) > 0)
              ? `${state.updLatest.tag}!`
              : `v${state.appVersion}`,
            isBadge: true,
            rightOn: !!(state.updLatest && compareSemver(state.updLatest.tag, state.appVersion) > 0),
            onClick: () => { state.quickView = "updates"; renderPanel(); loadAnalyticsAndReleases(false); }
          },
          {
            label: "Конфиги и обмен",
            color: "#a78bfa",
            icon: `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><path d="M12.5 14.5h4M14.5 12.5v4"/></svg>`,
            rightText: "Код",
            onClick: () => { togglePanel("settings"); send({ action: "open_settings_section", section: "configs" }); }
          },
          {
            label: "Все настройки",
            color: "#cbd5e1",
            icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
            rightText: "Открыть →",
            onClick: () => { togglePanel("settings"); send({ action: "open_settings" }); }
          }
        ]));
      } else if (state.quickView === "themes") {
        panelTitle.textContent = "Оформление";
        const themeCard = document.createElement("div");
        themeCard.className = "setting-card";
        themeCard.innerHTML = `<div class="setting-label">Темы и свои обои</div><div class="theme-grid"></div>`;
        const grid = themeCard.querySelector(".theme-grid");
        let curCustomBg = "";
        try { curCustomBg = localStorage.getItem(CUSTOM_BG_KEY) || ""; } catch {}
        const hasCustomBg = !!curCustomBg;
        for (const th of themes) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "theme-card" + (!hasCustomBg && state.theme === th.id ? " active" : "");
          b.style.backgroundImage = `url('${th.img}')`;
          b.innerHTML = `<span class="theme-card-label">${th.name}</span>`;
          b.addEventListener("click", () => {
            try { localStorage.removeItem(CUSTOM_BG_KEY); } catch {}
            nt = loadQuickNt();
            nt.customAutoA = "";
            nt.customAutoC = "";
            saveQuickNt();
            applyTheme(th.id);
            saveState();
            renderPanel();
            showToast(`Тема: ${th.name}`);
          });
          grid.appendChild(b);
        }

        const extraLbl = document.createElement("div");
        extraLbl.className = "setting-label";
        extraLbl.style.marginTop = "12px";
        extraLbl.textContent = "Новые обои (6)";
        themeCard.appendChild(extraLbl);
        const extraGrid = document.createElement("div");
        extraGrid.className = "theme-grid";
        [
          { name: "Aurora Silk", path: "wallpapers/aurora-silk.jpg", a: "#60a5fa", c: "#c084fc" },
          { name: "Midnight Cosmos", path: "wallpapers/midnight-cosmos.jpg", a: "#2dd4bf", c: "#818cf8" },
          { name: "Obsidian Glass", path: "wallpapers/obsidian-glass.jpg", a: "#93c5fd", c: "#e2e8f0" },
          { name: "Ember Dusk", path: "wallpapers/ember-dusk.jpg", a: "#fb923c", c: "#f472b6" },
          { name: "Crimson Silk", path: "wallpapers/crimson-silk.jpg", a: "#f87171", c: "#dc2626" },
          { name: "Pearl Light", path: "wallpapers/pearl-light.jpg", a: "#38bdf8", c: "#818cf8" }
        ].forEach((wp) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "theme-card" + (curCustomBg === wp.path ? " active" : "");
          b.style.backgroundImage = `url('${wp.path}')`;
          b.innerHTML = `<span class="theme-card-label">${wp.name}</span>`;
          b.addEventListener("click", () => {
            try { localStorage.setItem(CUSTOM_BG_KEY, wp.path); } catch {}
            nt = loadQuickNt();
            nt.customAutoA = wp.a;
            nt.customAutoC = wp.c;
            saveQuickNt(`Обои: ${wp.name}`);
            applyCustomVisuals();
            send({ action: "nt_layout_sync" });
            renderPanel();
          });
          extraGrid.appendChild(b);
        });
        themeCard.appendChild(extraGrid);

        const bgAct = document.createElement("div");
        bgAct.className = "action-grid";
        const fileInp = document.createElement("input");
        fileInp.type = "file";
        fileInp.accept = "image/*";
        fileInp.className = "hidden";
        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "panel-btn";
        upBtn.textContent = "Свои обои";
        upBtn.addEventListener("click", () => fileInp.click());
        fileInp.addEventListener("change", () => {
          const file = fileInp.files && fileInp.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const scale = Math.min(1, 1920 / img.width, 1080 / img.height);
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const canvas = document.createElement("canvas");
              canvas.width = w; canvas.height = h;
              canvas.getContext("2d").drawImage(img, 0, 0, w, h);
              const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
              const sc = document.createElement("canvas");
              sc.width = 16; sc.height = 16;
              sc.getContext("2d").drawImage(img, 0, 0, 16, 16);
              const px = sc.getContext("2d").getImageData(0, 0, 16, 16).data;
              let bestA = [255, 123, 84], bestC = [96, 165, 250], maxSatA = -1, maxSatC = -1;
              for (let i = 0; i < px.length; i += 4) {
                const r = px[i], g = px[i + 1], b = px[i + 2];
                const mx = Math.max(r, g, b), mn = Math.min(r, g, b), lum = (mx + mn) / 2, sat = mx - mn;
                if (lum > 45 && lum < 235) {
                  if (i < px.length / 2 && sat > maxSatA) { maxSatA = sat; bestA = [Math.min(255, r + 24), Math.min(255, g + 24), Math.min(255, b + 24)]; }
                  if (i >= px.length / 2 && sat > maxSatC) { maxSatC = sat; bestC = [Math.min(255, r + 24), Math.min(255, g + 24), Math.min(255, b + 24)]; }
                }
              }
              const toHex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
              try {
                localStorage.setItem(CUSTOM_BG_KEY, dataUrl);
                nt = loadQuickNt();
                nt.customAutoA = toHex(bestA);
                nt.customAutoC = toHex(bestC);
                saveQuickNt("Свои обои установлены");
                renderPanel();
              } catch {
                showToast("Файл слишком большой");
              }
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
        });
        const rstBgBtn = document.createElement("button");
        rstBgBtn.type = "button";
        rstBgBtn.className = "panel-btn";
        rstBgBtn.textContent = "Сбросить";
        rstBgBtn.disabled = !hasCustomBg;
        rstBgBtn.addEventListener("click", () => {
          try { localStorage.removeItem(CUSTOM_BG_KEY); } catch {}
          nt = loadQuickNt();
          nt.customAutoA = "";
          nt.customAutoC = "";
          saveQuickNt("Возвращены обои темы");
          renderPanel();
        });
        bgAct.appendChild(upBtn);
        bgAct.appendChild(rstBgBtn);
        themeCard.appendChild(bgAct);
        themeCard.appendChild(fileInp);

        const winterCard = document.createElement("button");
        winterCard.type = "button";
        winterCard.className = "winter-card" + (nt.winterMode ? " is-on" : "");
        winterCard.innerHTML = `
          <span class="winter-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/></svg></span>
          <span class="winter-meta">
            <strong>Зимний режим</strong>
            <span>Новогодняя шапка на мопсе и живой снег по всему браузеру</span>
          </span>
          <span class="menu-pill${nt.winterMode ? " on" : ""}">${nt.winterMode ? "Вкл" : "Выкл"}</span>
        `;
        winterCard.addEventListener("click", () => {
          nt = loadQuickNt();
          nt.winterMode = !nt.winterMode;
          saveQuickNt(nt.winterMode ? "Зимний режим включён" : "Зимний режим выключен");
          send({ action: "set_winter_mode", enabled: !!nt.winterMode });
          renderPanel();
        });
        panelBody.appendChild(winterCard);

        const SOUND_ITEMS = [
          ["off", "Без звука", "Тихо"],
          ["glass", "Стекло", "Thock"],
          ["metal", "Металл", "Чёткий"],
          ["wood", "Дерево", "Тёплый"],
          ["bamboo", "Бамбук", "Капля"],
          ["crystal", "Кристалл", "Лёд"],
          ["stone", "Камень", "Глухой"],
          ["synth", "Синт", "Плак"],
          ["ceramic", "Керамика", "Тап"],
          ["porcelain", "Фарфор", "Тик"]
        ];
        const buildQuickSoundCard = (title, storageKey, isHover) => {
          const card = document.createElement("div");
          card.className = "setting-card";
          const cur = window.mopsUiSounds
            ? (isHover ? window.mopsUiSounds.getHoverPack() : window.mopsUiSounds.getClickPack())
            : (() => { try { return localStorage.getItem(storageKey) || "off"; } catch { return "off"; } })();
          const curLbl = window.mopsUiSounds
            ? window.mopsUiSounds.getPackLabel(cur)
            : (SOUND_ITEMS.find((x) => x[0] === cur)?.[1] || "Без звука");
          card.innerHTML = `<div class="setting-label" style="display:flex;align-items:center;justify-content:space-between;"><span>${title}</span><span class="menu-pill${cur !== "off" ? " on" : ""}">${curLbl}</span></div><div class="quick-sound-grid"></div>`;
          const sGrid = card.querySelector(".quick-sound-grid");
          for (const [id, name, sub] of SOUND_ITEMS) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "quick-sound-btn" + (cur === id ? " active" : "");
            btn.innerHTML = `<strong>${name}</strong><span>${sub}</span>`;
            btn.addEventListener("click", () => {
              if (window.mopsUiSounds) {
                if (isHover) {
                  window.mopsUiSounds.setHoverPack(id);
                  if (id !== "off") window.mopsUiSounds.previewHover(id);
                } else {
                  window.mopsUiSounds.setClickPack(id);
                  if (id !== "off") window.mopsUiSounds.previewClick(id);
                }
              } else {
                try { localStorage.setItem(storageKey, id); } catch {}
              }
              showToast(id === "off" ? `${title}: выкл` : `${title}: ${name}`);
              renderPanel();
            });
            sGrid.appendChild(btn);
          }
          return card;
        };
        panelBody.appendChild(buildQuickSoundCard("Звук нажатия", "mopsx_ui_sound_click", false));
        panelBody.appendChild(buildQuickSoundCard("Звук наведения", "mopsx_ui_sound_hover", true));

        // #7 Shape Preset picker (Острый / Мягкий / Круглый)
        const shapeCard = document.createElement("div");
        shapeCard.className = "setting-card";
        const curShape = applyUiShape();
        shapeCard.innerHTML = `<div class="setting-label">Форма кнопок и вкладок</div><div class="shape-seg"></div>`;
        const shSeg = shapeCard.querySelector(".shape-seg");
        for (const [shId, shName] of [["sharp", "Острый"], ["soft", "Мягкий"], ["pill", "Круглый"]]) {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "shape-seg-btn" + (curShape === shId ? " active" : "");
          sb.setAttribute("data-shape", shId);
          sb.innerHTML = `<span class="sh-prev"></span><span>${shName}</span>`;
          sb.addEventListener("click", () => {
            try { localStorage.setItem(SHAPE_KEY, shId); } catch {}
            applyUiShape(shId);
            const c = state.verticalTabs ? tabsV : tabsH;
            requestAnimationFrame(() => syncTabSlidingPill(c));
            showToast(`Форма: ${shName}`);
            renderPanel();
          });
          shSeg.appendChild(sb);
        }
        panelBody.appendChild(shapeCard);

        // #1 Adaptive site accent toggle
        const scOn = isSiteColorEnabled();
        const scCard = document.createElement("button");
        scCard.type = "button";
        scCard.className = "winter-card" + (scOn ? " is-on" : "");
        scCard.innerHTML = `
          <span class="winter-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18 2.6 2.6 0 0 0 2.6-2.6c0-.7-.3-1.3-.7-1.8-.4-.5-.7-1.1-.7-1.8a2.5 2.5 0 0 1 2.5-2.5H18a3 3 0 0 0 3-3c0-3.5-4-6.3-9-6.3z"/></svg></span>
          <span class="winter-meta">
            <strong>Цвет под сайт</strong>
            <span>Верх браузера подстраивается под цвет YouTube, Telegram, Steam и др.</span>
          </span>
          <span class="menu-pill${scOn ? " on" : ""}">${scOn ? "Вкл" : "Выкл"}</span>
        `;
        scCard.addEventListener("click", () => {
          const next = !isSiteColorEnabled();
          try { localStorage.setItem(SITE_COLOR_KEY, next ? "1" : "0"); } catch {}
          applySiteAccent(getActiveTab()?.url || "");
          showToast(next ? "Цвет под сайт включён" : "Цвет под сайт выключен");
          renderPanel();
        });
        panelBody.appendChild(scCard);

        // #5 Font Preset picker
        const fontCard = document.createElement("div");
        fontCard.className = "setting-card";
        const curFont = applyUiFont();
        fontCard.innerHTML = `<div class="setting-label">Шрифт интерфейса</div><div class="font-seg"></div>`;
        const fSeg = fontCard.querySelector(".font-seg");
        for (const [fId, fName] of [["default", "Обычный"], ["geo", "Стильный"], ["mono", "Код"], ["serif", "Классика"]]) {
          const fb = document.createElement("button");
          fb.type = "button";
          fb.className = "shape-seg-btn font-seg-btn" + (curFont === fId ? " active" : "");
          fb.setAttribute("data-font-opt", fId);
          fb.innerHTML = `<span class="fn-prev">Aa</span><span>${fName}</span>`;
          fb.addEventListener("click", () => {
            try { localStorage.setItem(FONT_KEY, fId); } catch {}
            applyUiFont(fId);
            showToast(`Шрифт: ${fName}`);
            renderPanel();
          });
          fSeg.appendChild(fb);
        }
        panelBody.appendChild(fontCard);

        // #6 Glass opacity & blur sliders
        const glassCard = document.createElement("div");
        glassCard.className = "setting-card";
        const gs = getGlassSettings();
        glassCard.innerHTML = `<div class="setting-label">Стекло и матовость</div>`;
        glassCard.appendChild(makeRangeRow("Плотность стекла", gs.op, 8, 96, "%", (v) => {
          try { localStorage.setItem(GLASS_OP_KEY, String(v)); } catch {}
          applyGlassSettings(v, undefined);
        }));
        glassCard.appendChild(makeRangeRow("Матовость (блюр)", gs.blur, 0, 40, " px", (v) => {
          try { localStorage.setItem(GLASS_BLUR_KEY, String(v)); } catch {}
          applyGlassSettings(undefined, v);
        }));
        panelBody.appendChild(glassCard);

        const curLight = typeof nt.bgLight === "number" ? nt.bgLight : Math.max(30, 100 - (nt.bgDim ?? 0));
        themeCard.appendChild(makeRangeRow("Яркость обоев (светлее / темнее)", curLight, 45, 145, "%", (v) => {
          nt = loadQuickNt(); nt.bgLight = v; nt.bgDim = Math.max(0, 100 - v); saveQuickNt();
        }));
        themeCard.appendChild(makeRangeRow("Размытие обоев", nt.bgBlur ?? 0, 0, 16, " px", (v) => {
          nt = loadQuickNt(); nt.bgBlur = v; saveQuickNt();
        }));
        themeCard.appendChild(makeRangeRow("Прозрачность виджетов", nt.widgetGlassOpacity ?? 56, 18, 90, "%", (v) => {
          nt = loadQuickNt(); nt.widgetGlassOpacity = v; saveQuickNt();
        }));
        themeCard.appendChild(makeToggleRow("Авто-цвет интерфейса", "Подстраивать цвет часов, поиска и панели под обои и обложку Spotify", nt.dynAccent !== false, () => {
          nt = loadQuickNt(); nt.dynAccent = nt.dynAccent === false;
          saveQuickNt(nt.dynAccent ? "Авто-цвет включён" : "Авто-цвет выключен");
          renderPanel();
        }));
        themeCard.appendChild(makeToggleRow("Живые обои", "Анимация автоматически подбирается к обоям", nt.liveWall !== false && nt.liveStyle !== "off", () => {
          nt = loadQuickNt();
          const currentlyOn = (nt.liveWall !== false && nt.liveStyle !== "off");
          nt.liveWall = !currentlyOn;
          nt.liveStyle = "auto";
          saveQuickNt(nt.liveWall ? "Живые обои включены" : "Живые обои выключены");
          renderPanel();
        }));
        themeCard.appendChild(makeRangeRow("Сила живых обоев", nt.livePower ?? 100, 30, 150, "%", (v) => {
          nt = loadQuickNt(); nt.livePower = v; saveQuickNt();
        }));
        themeCard.appendChild(makeToggleRow("Жидкое стекло", "Преломляющие 3D-линзы и блики поверх темы", !!nt.liquidGlass, () => {
          nt = loadQuickNt(); nt.liquidGlass = !nt.liquidGlass;
          saveQuickNt(nt.liquidGlass ? "Жидкое стекло включено" : "Жидкое стекло выключено");
          renderPanel();
        }));
        panelBody.appendChild(themeCard);

        const gradCard = document.createElement("div");
        gradCard.className = "setting-card";
        gradCard.innerHTML = `<div class="setting-label">Персонаж MopsX и значок</div>`;
        const mStyleRow = document.createElement("div");
        mStyleRow.className = "seg-row";
        [["icon", "Как на иконке"], ["plush", "Пушистый мопс"]].forEach(([msid, mslbl]) => {
          const mb = document.createElement("button");
          mb.type = "button";
          mb.className = "seg-btn" + ((nt.mascotStyle === "plush" ? "plush" : "icon") === msid ? " active" : "");
          mb.textContent = mslbl;
          mb.addEventListener("click", () => {
            nt = loadQuickNt(); nt.mascotStyle = msid;
            saveQuickNt(`Персонаж: ${mslbl}`);
            renderPanel();
          });
          mStyleRow.appendChild(mb);
        });
        gradCard.appendChild(mStyleRow);
        const modeRow = document.createElement("div");
        modeRow.className = "seg-row";
        [["auto", "Авто к обоям"], ["custom", "Свой градиент"]].forEach(([gid, glbl]) => {
          const mb = document.createElement("button");
          mb.type = "button";
          mb.className = "seg-btn" + ((nt.iconGradMode || "auto") === gid ? " active" : "");
          mb.textContent = glbl;
          mb.addEventListener("click", () => {
            nt = loadQuickNt(); nt.iconGradMode = gid;
            saveQuickNt(gid === "auto" ? "Градиент подобран к обоям" : "Включён свой градиент");
            renderPanel();
          });
          modeRow.appendChild(mb);
        });
        gradCard.appendChild(modeRow);

        const gRow = document.createElement("div");
        gRow.className = "grad-row";
        const pugPrev = document.createElement("div");
        pugPrev.className = "pug-mini-preview";
        pugPrev.innerHTML = `<svg viewBox="0 0 100 100" fill="none"><defs><linearGradient id="qsIconG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" style="stop-color:var(--icon-a)"/><stop offset="100%" style="stop-color:var(--icon-c)"/></linearGradient><mask id="qsIconM"><rect width="100" height="100" fill="#fff"/><ellipse cx="36" cy="51" rx="7.6" ry="9.2" fill="#000"/><ellipse cx="64" cy="51" rx="7.6" ry="9.2" fill="#000"/></mask></defs><path d="M27 25C16 26 9 36 8 52C7.4 61 14 66 21 60L25 41Z" fill="url(#qsIconG)" fill-opacity="0.86"/><path d="M73 25C84 26 91 36 92 52C92.6 61 86 66 79 60L75 41Z" fill="url(#qsIconG)" fill-opacity="0.86"/><path mask="url(#qsIconM)" d="M24 30C27 20 38 17 50 17C62 17 73 20 76 30C80 41 82 54 78 65C74 76 63 81 50 81C37 81 26 76 22 65C18 54 20 41 24 30Z" fill="url(#qsIconG)"/></svg>`;
        const pair = document.createElement("div");
        pair.className = "color-pick-pair";
        const colA = (nt.iconColorA || "#ff7b54").toUpperCase();
        const colC = (nt.iconColorC || "#ffd166").toUpperCase();
        pair.innerHTML = `
          <button type="button" class="cp-swatch-btn" id="qs-col-a"><span class="cp-dot" style="background:${colA}"></span><span>Цвет 1 • ${colA}</span></button>
          <button type="button" class="cp-swatch-btn" id="qs-col-c"><span class="cp-dot" style="background:${colC}"></span><span>Цвет 2 • ${colC}</span></button>
        `;
        pair.querySelector("#qs-col-a").addEventListener("click", (e) => {
          openCustomColorPicker(e.currentTarget, nt.iconColorA || "#ff7b54", (hex) => {
            nt = loadQuickNt(); nt.iconGradMode = "custom"; nt.iconColorA = hex; saveQuickNt();
            const btn = $("qs-col-a");
            if (btn) {
              btn.querySelector(".cp-dot").style.background = hex;
              btn.querySelector("span:last-child").textContent = `Цвет 1 • ${hex.toUpperCase()}`;
            }
          });
        });
        pair.querySelector("#qs-col-c").addEventListener("click", (e) => {
          openCustomColorPicker(e.currentTarget, nt.iconColorC || "#ffd166", (hex) => {
            nt = loadQuickNt(); nt.iconGradMode = "custom"; nt.iconColorC = hex; saveQuickNt();
            const btn = $("qs-col-c");
            if (btn) {
              btn.querySelector(".cp-dot").style.background = hex;
              btn.querySelector("span:last-child").textContent = `Цвет 2 • ${hex.toUpperCase()}`;
            }
          });
        });
        gRow.appendChild(pugPrev);
        gRow.appendChild(pair);
        gradCard.appendChild(gRow);

        const gPresets = document.createElement("div");
        gPresets.className = "grad-presets";
        [
          ["#ff2e93", "#00f0ff", "Кибер-неон"],
          ["#ff7b54", "#ffd166", "Закат"],
          ["#60a5fa", "#c084fc", "Космос"],
          ["#5eead4", "#818cf8", "Сияние"],
          ["#ff4d4d", "#fb923c", "Рубин"],
          ["#a3e635", "#06b6d4", "Лайм"]
        ].forEach(([ca, cc, title]) => {
          const d = document.createElement("button");
          d.type = "button";
          d.className = "grad-dot" + (nt.iconGradMode === "custom" && nt.iconColorA === ca && nt.iconColorC === cc ? " active" : "");
          d.title = title;
          d.style.background = `linear-gradient(135deg, ${ca}, ${cc})`;
          d.addEventListener("click", () => {
            nt = loadQuickNt(); nt.iconGradMode = "custom"; nt.iconColorA = ca; nt.iconColorC = cc;
            saveQuickNt(`Градиент: ${title}`); renderPanel();
          });
          gPresets.appendChild(d);
        });
        gradCard.appendChild(gPresets);
        panelBody.appendChild(gradCard);
      } else if (state.quickView === "widgets") {
        panelTitle.textContent = "Часы и макет";

        // 1. Clock Variations (8 refined designs)
        const clockCard = document.createElement("div");
        clockCard.className = "setting-card";
        clockCard.innerHTML = `<div class="setting-label">Вариации часов</div>`;

        const curStyle = nt.clockStyle === "minimal" ? "clean" : (nt.clockStyle || "clean");
        const now = new Date();
        const hh = String(nt.clock24h !== false ? now.getHours() : (now.getHours() % 12 || 12)).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");

        const csGrid = document.createElement("div");
        csGrid.className = "clock-style-grid";
        [
          ["glass", "Стекло", `<div class="cs-preview cs-prev-glass"><span class="cs-bar"></span><span>${hh}:${mm}</span></div>`],
          ["board", "Табло", `<div class="cs-preview cs-prev-board"><span class="cs-tile">${hh}</span><span>:</span><span class="cs-tile accent">${mm}</span></div>`],
          ["orbit", "Орбита", `<div class="cs-preview cs-prev-orbit"><span class="cs-dial"></span><span>${hh}:${mm}</span></div>`],
          ["contour", "Контур", `<div class="cs-preview cs-prev-contour"><span>${hh}:${mm}</span><div class="cs-ticks"><i></i><i></i><i></i><i></i><i></i></div></div>`],
          ["clean", "Чистый", `<div class="cs-preview cs-prev-clean">${hh}<em>:</em>${mm}</div>`],
          ["accent", "Градиент", `<div class="cs-preview cs-prev-accent">${hh}:${mm}</div>`],
          ["neon", "Неон", `<div class="cs-preview cs-prev-neon">${hh}:${mm}</div>`],
          ["bold", "Жирный", `<div class="cs-preview cs-prev-bold">${hh}:${mm}</div>`]
        ].forEach(([cid, lbl, prevHtml]) => {
          const card = document.createElement("button");
          card.type = "button";
          card.className = "cs-card" + (curStyle === cid ? " active" : "");
          card.innerHTML = `${prevHtml}<span class="cs-name">${lbl}</span>`;
          card.addEventListener("click", () => {
            nt = loadQuickNt(); nt.clockStyle = cid; saveQuickNt(`Часы: ${lbl}`); renderPanel();
          });
          csGrid.appendChild(card);
        });
        clockCard.appendChild(csGrid);

        const swatches = document.createElement("div");
        swatches.className = "color-swatches";
        [
          ["auto", "#ffffff", "Белый"],
          ["theme", "var(--icon-a)", "Цвет темы"],
          ["gold", "#fbbf24", "Золотой"],
          ["cyan", "#38bdf8", "Голубой"],
          ["rose", "#fb7185", "Розовый"],
          ["mint", "#34d399", "Изумрудный"]
        ].forEach(([cId, cBg, cTitle]) => {
          const sw = document.createElement("button");
          sw.type = "button"; sw.title = cTitle;
          sw.className = "swatch-btn" + ((nt.clockColor || "auto") === cId ? " active" : "");
          sw.style.background = cBg;
          sw.addEventListener("click", () => {
            nt = loadQuickNt(); nt.clockColor = cId; saveQuickNt(`Цвет часов: ${cTitle}`); renderPanel();
          });
          swatches.appendChild(sw);
        });
        clockCard.appendChild(swatches);

        const fontRow = document.createElement("div");
        fontRow.className = "seg-row";
        [["display", "Стандарт"], ["thin", "Тонкий"], ["mono", "Моно"], ["serif", "Классик"], ["rounded", "Мягкий"]].forEach(([fid, lbl]) => {
          const fb = document.createElement("button");
          fb.type = "button";
          fb.className = "seg-btn" + ((nt.clockFont || "display") === fid ? " active" : "");
          fb.textContent = lbl;
          fb.addEventListener("click", () => {
            nt = loadQuickNt(); nt.clockFont = fid; saveQuickNt(`Шрифт: ${lbl}`); renderPanel();
          });
          fontRow.appendChild(fb);
        });
        clockCard.appendChild(fontRow);

        clockCard.appendChild(makeScaleRow("Размер часов", nt.clockScale || 100, 65, 145, (v) => {
          nt = loadQuickNt(); nt.clockScale = v; saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeScaleRow("Размер мопса", nt.mascotScale || 100, 60, 160, (v) => {
          nt = loadQuickNt(); nt.mascotScale = v; saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("Секунды в часах", "Бегущие секунды", !!nt.showSeconds, () => {
          nt = loadQuickNt(); nt.showSeconds = !nt.showSeconds; saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("24-часовой формат", "Иначе AM/PM", nt.clock24h !== false, () => {
          nt = loadQuickNt(); nt.clock24h = !(nt.clock24h !== false); saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("Приветствие и дата", "Над часами", nt.showGreeting !== false, () => {
          nt = loadQuickNt(); nt.showGreeting = !(nt.showGreeting !== false); saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("Персонаж MopsX", "Маскот на главной", nt.showMascot !== false, () => {
          nt = loadQuickNt(); nt.showMascot = !(nt.showMascot !== false); saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("Поиск на новой вкладке", "Строка поиска", nt.showSearch !== false, () => {
          nt = loadQuickNt(); nt.showSearch = !(nt.showSearch !== false); saveQuickNt(); renderPanel();
        }));
        clockCard.appendChild(makeToggleRow("Панель ссылок", "Док ярлыков", nt.showDock !== false, () => {
          nt = loadQuickNt(); nt.showDock = !(nt.showDock !== false); saveQuickNt(); renderPanel();
        }));
        panelBody.appendChild(clockCard);

        const widgetCard = document.createElement("div");
        widgetCard.className = "setting-card";
        widgetCard.innerHTML = `<div class="setting-label">Виджеты на новой вкладке</div>`;
        widgetCard.appendChild(makeToggleRow("Погода", "Температура и условия для города", nt.widgetWeather !== false, () => {
          nt = loadQuickNt(); nt.widgetWeather = !(nt.widgetWeather !== false); saveQuickNt("Виджет погоды обновлён"); renderPanel();
        }));
        widgetCard.appendChild(makeToggleRow("Быстрые заметки", "Стеклянный блокнот с автосохранением", !!nt.widgetNotes, () => {
          nt = loadQuickNt(); nt.widgetNotes = !nt.widgetNotes; saveQuickNt("Виджет заметок обновлён"); renderPanel();
        }));
        widgetCard.appendChild(makeToggleRow("Фокус-таймер", "Pomodoro 25 / 15 / 5 мин", !!nt.widgetFocus, () => {
          nt = loadQuickNt(); nt.widgetFocus = !nt.widgetFocus; saveQuickNt("Виджет таймера обновлён"); renderPanel();
        }));
        widgetCard.appendChild(makeToggleRow("Статистика MopsX", "Счётчик Shield, вкладки и плагины", !!nt.widgetStats, () => {
          nt = loadQuickNt(); nt.widgetStats = !nt.widgetStats; saveQuickNt("Виджет статистики обновлён"); renderPanel();
        }));
        widgetCard.appendChild(makeToggleRow("Музыкальный плеер", "Трек, обложка, пауза и перемотка", nt.widgetMusic !== false, () => {
          nt = loadQuickNt(); nt.widgetMusic = !(nt.widgetMusic !== false); saveQuickNt("Виджет музыки обновлён"); renderPanel();
        }));
        panelBody.appendChild(widgetCard);

        // 2. Quick Links Dock Variations (6 designs)
        const dockCard = document.createElement("div");
        dockCard.className = "setting-card";
        dockCard.innerHTML = `<div class="setting-label">Вариации панели ссылок</div>`;
        const dockGrid = document.createElement("div");
        dockGrid.className = "clock-style-grid";
        const curDock = nt.dockStyle || "glass";
        [
          ["glass", "Стекло", `<div class="dock-prev"><div class="dk-tray"><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span></div></div>`],
          ["bare", "Без фона", `<div class="dock-prev"><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span></div>`],
          ["tiles", "Плитки", `<div class="dock-prev"><div class="dk-tiles"><span></span><span></span><span></span></div></div>`],
          ["pills", "Капсулы", `<div class="dock-prev"><div class="dk-pills"><span><i></i>YT</span><span><i></i>GH</span></div></div>`],
          ["compact", "Мини-док", `<div class="dock-prev"><div class="dk-tray compact"><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span></div></div>`],
          ["neon", "Неон-рамка", `<div class="dock-prev"><div class="dk-tray neon"><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span><span class="dk-ic"></span></div></div>`]
        ].forEach(([did, dlbl, dHtml]) => {
          const card = document.createElement("button");
          card.type = "button";
          card.className = "cs-card" + (curDock === did ? " active" : "");
          card.innerHTML = `${dHtml}<span class="cs-name">${dlbl}</span>`;
          card.addEventListener("click", () => {
            nt = loadQuickNt(); nt.dockStyle = did; nt.showDock = true;
            saveQuickNt(`Панель ссылок: ${dlbl}`); renderPanel();
          });
          dockGrid.appendChild(card);
        });
        dockCard.appendChild(dockGrid);
        panelBody.appendChild(dockCard);

        // 3. Suggested Layout Ideas ("Как можно сделать макет")
        const layoutCard = document.createElement("div");
        layoutCard.className = "setting-card";
        layoutCard.innerHTML = `<div class="setting-label">Идеи макета — как можно сделать</div>`;
        const ideaGrid = document.createElement("div");
        ideaGrid.className = "layout-ideas-grid";
        const layoutIdeas = [
          {
            id: "center", title: "Классика центр", sub: "Баланс по оси экрана",
            wf: `<span class="wf-el wf-clock" style="left:50%;top:28%;transform:translateX(-50%)"></span><span class="wf-el wf-search" style="left:50%;top:50%;transform:translateX(-50%)"></span><span class="wf-el wf-dock" style="left:50%;bottom:12%;transform:translateX(-50%)"></span>`,
            apply: (l) => ({ ...l, preset: "center", showGreeting: true, showMascot: true, showSearch: true, showDock: true })
          },
          {
            id: "left", title: "Журнальный слева", sub: "Справа открыты обои",
            wf: `<span class="wf-el wf-clock" style="left:12%;top:28%"></span><span class="wf-el wf-search" style="left:12%;top:48%;width:36px"></span><span class="wf-el wf-dock" style="left:12%;bottom:12%;width:30px"></span>`,
            apply: (l) => ({ ...l, preset: "left", showGreeting: true, showMascot: true, showSearch: true, showDock: true })
          },
          {
            id: "top", title: "Лёгкая шапка", sub: "Середина экрана чистая",
            wf: `<span class="wf-el wf-clock" style="left:50%;top:14%;transform:translateX(-50%)"></span><span class="wf-el wf-search" style="left:50%;top:32%;transform:translateX(-50%)"></span><span class="wf-el wf-dock" style="left:50%;bottom:10%;transform:translateX(-50%)"></span>`,
            apply: (l) => ({ ...l, preset: "top", showGreeting: false, showMascot: true, showSearch: true, showDock: true })
          },
          {
            id: "bottom", title: "Киноэкран снизу", sub: "Верхние 65% под арт",
            wf: `<span class="wf-el wf-clock" style="left:50%;bottom:44%;transform:translateX(-50%)"></span><span class="wf-el wf-search" style="left:50%;bottom:28%;transform:translateX(-50%)"></span><span class="wf-el wf-dock" style="left:50%;bottom:10%;transform:translateX(-50%)"></span>`,
            apply: (l) => ({ ...l, preset: "bottom", showGreeting: true, showMascot: true, showSearch: true, showDock: true })
          },
          {
            id: "corner", title: "Угловой дашборд", sub: "Часы в углу + поиск внизу",
            wf: `<span class="wf-el wf-clock" style="left:10%;top:14%;width:22px"></span><span class="wf-el wf-search" style="left:50%;bottom:24%;transform:translateX(-50%)"></span><span class="wf-el wf-dock" style="left:50%;bottom:9%;transform:translateX(-50%)"></span>`,
            apply: (l) => ({ ...l, preset: "corner", showGreeting: true, showMascot: true, showSearch: true, showDock: true })
          },
          {
            id: "zen", title: "Ультра-дзен", sub: "Только часы и ссылки",
            wf: `<span class="wf-el wf-clock" style="left:50%;top:36%;transform:translateX(-50%)"></span><span class="wf-el wf-dock" style="left:50%;bottom:14%;transform:translateX(-50%)"></span>`,
            apply: (l) => ({ ...l, preset: "center", showGreeting: false, showMascot: true, showSearch: false, showDock: true })
          }
        ];
        layoutIdeas.forEach((idea) => {
          const ic = document.createElement("button");
          ic.type = "button";
          ic.className = "idea-card" + ((nt.preset === idea.id) ? " active" : "");
          ic.innerHTML = `<div class="idea-wireframe">${idea.wf}</div><div class="idea-title">${idea.title}</div><div class="idea-sub">${idea.sub}</div>`;
          ic.addEventListener("click", () => {
            nt = idea.apply(loadQuickNt());
            saveQuickNt(`Применён макет: ${idea.title}`);
            renderPanel();
          });
          ideaGrid.appendChild(ic);
        });
        layoutCard.appendChild(ideaGrid);

        const layoutActions = document.createElement("div");
        layoutActions.className = "action-grid";
        const dragBtn = document.createElement("button");
        dragBtn.type = "button";
        dragBtn.className = "panel-btn";
        dragBtn.textContent = "Перетащить вручную";
        dragBtn.addEventListener("click", () => {
          try { localStorage.setItem("mopsx_open_edit_once", "1"); } catch {}
          togglePanel("settings");
          send({ action: "open_newtab_edit" });
        });
        const resetLayoutBtn = document.createElement("button");
        resetLayoutBtn.type = "button";
        resetLayoutBtn.className = "panel-btn";
        resetLayoutBtn.textContent = "Сбросить макет";
        resetLayoutBtn.addEventListener("click", () => {
          nt = {
            ...DEFAULT_NT_LAYOUT,
            greetingPos: { ...DEFAULT_NT_LAYOUT.greetingPos },
            mascotPos: { ...DEFAULT_NT_LAYOUT.mascotPos },
            clockPos: { ...DEFAULT_NT_LAYOUT.clockPos },
            searchPos: { ...DEFAULT_NT_LAYOUT.searchPos },
            dockPos: { ...DEFAULT_NT_LAYOUT.dockPos }
          };
          saveQuickNt("Макет сброшен");
          renderPanel();
        });
        layoutActions.appendChild(dragBtn);
        layoutActions.appendChild(resetLayoutBtn);
        layoutCard.appendChild(layoutActions);
        panelBody.appendChild(layoutCard);
      } else if (state.quickView === "analytics") {
        panelTitle.textContent = "Аналитика";
        const cAll = readCombinedCache();
        const uStats = state.usageStats || cAll?.usage || null;
        const ghStats = state.dlStats || cAll?.gh || null;
        const stats = window.mopsStats;
        const local = stats?.localActivity();
        const participation = stats?.participation();
        const activeTab = state.analyticsTab || "overview";

        const fmt = (v) => (v == null || !Number.isFinite(Number(v))) ? "—" : Number(v).toLocaleString("ru-RU");
        const fmtBytes = (b) => {
          const n = Number(b || 0);
          if (n <= 0) return "0 МБ";
          if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(1) + " ГБ";
          if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " МБ";
          return Math.max(1, Math.round(n / 1024)) + " КБ";
        };
        const plural = (n, one, few, many) => {
          const a = Math.abs(Math.trunc(Number(n) || 0));
          const m10 = a % 10, m100 = a % 100;
          if (m10 === 1 && m100 !== 11) return one;
          if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
          return many;
        };
        const shortRuDate = (iso) => {
          if (!iso) return "";
          const ms = Date.parse(iso.length === 10 ? iso + "T12:00:00Z" : iso);
          if (!Number.isFinite(ms)) return iso.slice(0, 10);
          return new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
        };
        const humanAge = (days) => {
          const d = Math.max(0, Number(days || 0));
          if (d === 0) return "сегодня";
          if (d === 1) return "вчера";
          return `${d} ${plural(d, "день", "дня", "дней")} назад`;
        };
        const flagEmoji = (code) => {
          if (!/^[A-Z]{2}$/.test(code)) return "🌍";
          return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
        };
        const mk = (tag, cls, text) => {
          const n = document.createElement(tag);
          if (cls) n.className = cls;
          if (text !== undefined) n.textContent = String(text);
          return n;
        };
        const addNote = (card, text) => card.appendChild(mk("div", "setting-desc", text));
        const addKpiGrid = (parent, items, gridCls = "stat-kpis stat-kpis-2") => {
          const grid = mk("div", gridCls);
          for (const [val, label, sub] of items) {
            const card = mk("div", "stat-kpi");
            card.appendChild(mk("div", "stat-kpi-val", val));
            card.appendChild(mk("div", "stat-kpi-lbl", label));
            if (sub) card.appendChild(mk("div", "stat-kpi-sub", sub));
            grid.appendChild(card);
          }
          parent.appendChild(grid);
        };
        const addChips = (parent, label, pairs) => {
          if (!pairs.length) return;
          if (label) parent.appendChild(mk("div", "stat-sec-head", label));
          const row = mk("div", "stat-chip-row");
          for (const [k, v] of pairs) {
            const chip = mk("span", "stat-chip");
            chip.appendChild(document.createTextNode(String(k) + " "));
            chip.appendChild(mk("strong", "", String(v)));
            row.appendChild(chip);
          }
          parent.appendChild(row);
        };
        const addBars = (parent, rows, opts = {}) => {
          const list = mk("div", "stat-bar-list" + (opts.scrollable ? " is-scrollable" : ""));
          const maxV = Math.max(1, ...rows.map((r) => Number(r.val || 0)));
          for (const r of rows) {
            const row = mk("div", "stat-bar-row");
            const head = mk("div", "stat-bar-head");
            const left = mk("span", "stat-bar-lbl", r.label);
            if (r.title) head.title = r.title;
            head.appendChild(left);
            const right = mk("strong", "", r.valueText != null ? r.valueText : fmt(r.val));
            if (r.badge) right.appendChild(mk("span", "stat-pct-chip" + (r.badgeCls ? " " + r.badgeCls : ""), r.badge));
            head.appendChild(right);
            const track = mk("div", "stat-bar-track");
            const fill = mk("div", "stat-bar-fill");
            fill.style.width = `${r.val > 0 ? Math.max(6, Math.round((Number(r.val) / maxV) * 100)) : 0}%`;
            track.appendChild(fill);
            row.append(head, track);
            list.appendChild(row);
          }
          parent.appendChild(list);
        };

        const computeLocal = () => {
          const domMap = new Map();
          const hours = new Array(24).fill(0);
          let timedCount = 0;
          const hist = Array.isArray(state.history) ? state.history : [];
          for (const h of hist) {
            if (!h || !h.url) continue;
            try {
              const u = new URL(h.url);
              if (u.protocol === "http:" || u.protocol === "https:") {
                if (u.hostname !== "aether.local") {
                  const host = u.hostname.toLowerCase().replace(/^www\./, "");
                  domMap.set(host, (domMap.get(host) || 0) + 1);
                }
              }
            } catch {}
            if (h.ts) {
              const ms = Number(h.ts) < 1e12 ? Number(h.ts) * 1000 : Number(h.ts);
              const d = new Date(ms);
              if (Number.isFinite(d.getTime())) {
                hours[d.getHours()]++;
                timedCount++;
              }
            }
          }
          const totalVisits = [...domMap.values()].reduce((s, n) => s + n, 0);
          const topSites = [...domMap.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([host, count]) => ({ host, count, share: totalVisits ? Math.round((count / totalVisits) * 100) : 0 }));
          let peakHour = 0;
          for (let i = 1; i < 24; i++) if (hours[i] > hours[peakHour]) peakHour = i;
          const parts = [
            ["Ночь", hours.slice(0, 6).reduce((s, n) => s + n, 0)],
            ["Утро", hours.slice(6, 12).reduce((s, n) => s + n, 0)],
            ["День", hours.slice(12, 18).reduce((s, n) => s + n, 0)],
            ["Вечер", hours.slice(18, 24).reduce((s, n) => s + n, 0)]
          ];
          const dls = Array.isArray(state.downloads) ? state.downloads : [];
          const extMap = new Map();
          let dlBytes = 0, dlActive = 0;
          for (const d of dls) {
            if (!d) continue;
            if (d.state === "in_progress") dlActive++;
            const sz = Number(d.total || d.received || 0);
            dlBytes += sz;
            const m = String(d.name || "").toLowerCase().match(/(\.[a-z0-9]{1,8})$/);
            const ext = m ? m[1] : "файл";
            const prev = extMap.get(ext) || { count: 0, bytes: 0 };
            extMap.set(ext, { count: prev.count + 1, bytes: prev.bytes + sz });
          }
          const topExts = [...extMap.entries()]
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 5)
            .map(([ext, info]) => ({ ext, count: info.count, bytes: info.bytes }));
          const tabs = Array.isArray(state.tabs) ? state.tabs : [];
          const sleepCnt = tabs.filter((t) => t.sleeping).length;
          const pinnedCnt = tabs.filter((t) => t.pinned).length;
          const audioCnt = tabs.filter((t) => t.audioPlaying && !t.muted).length;
          const plugs = Array.isArray(state.plugins) ? state.plugins : [];
          const bmDomains = new Set();
          for (const b of (Array.isArray(state.bookmarks) ? state.bookmarks : [])) {
            try { bmDomains.add(new URL(b.url).hostname.replace(/^www\./, "")); } catch {}
          }
          return {
            histCount: hist.length,
            uniqueDomains: domMap.size,
            totalVisits,
            topSites,
            hours,
            timedCount,
            peakHour,
            parts,
            dlCount: dls.length,
            dlActive,
            dlBytes,
            topExts,
            tabCount: tabs.length,
            sleepCnt,
            pinnedCnt,
            audioCnt,
            estSavedMb: sleepCnt * 85,
            groupCount: typeof tabGroupStore !== "undefined" && Array.isArray(tabGroupStore.groups) ? tabGroupStore.groups.length : 0,
            plugTotal: plugs.length,
            plugOn: plugs.filter((p) => p && p.enabled).length,
            bmCount: Array.isArray(state.bookmarks) ? state.bookmarks.length : 0,
            bmDomains: bmDomains.size
          };
        };
        const loc = computeLocal();

        const makeActionBar = () => {
          const dlAct = mk("div", "action-grid action-grid-3");
          const refBtn = mk("button", "panel-btn primary", "Обновить");
          refBtn.type = "button";
          refBtn.addEventListener("click", async () => {
            refBtn.disabled = true; refBtn.textContent = "…";
            await loadAnalyticsAndReleases(true);
          });
          const cpBtn = mk("button", "panel-btn", "Ссылка");
          cpBtn.type = "button";
          cpBtn.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(SHARE_SETUP_URL); showToast("Ссылка скопирована"); } catch {}
          });
          const expBtn = mk("button", "panel-btn", "JSON");
          expBtn.type = "button";
          expBtn.title = "Скопировать снимок аналитики в JSON";
          expBtn.addEventListener("click", async () => {
            try {
              const snapshot = {
                exportedAt: new Date().toISOString(),
                appVersion: state.appVersion,
                github: ghStats ? {
                  totalDownloads: ghStats.totalDownloads,
                  overallPerDay: ghStats.overallPerDay,
                  latestRelease: ghStats.latestRelease?.tag || null,
                  latestSharePct: ghStats.latestSharePct,
                  stars: ghStats.stars,
                  forks: ghStats.forks,
                  openIssues: ghStats.openIssues,
                  watchers: ghStats.watchers,
                  releases: (ghStats.releases || []).map((r) => ({ tag: r.tag, count: r.count, sharePct: r.sharePct, perDay: r.perDay, date: r.date }))
                } : null,
                usage: uStats ? {
                  legacy: !!uStats.legacy,
                  verified: uStats.verified ?? null,
                  installs: uStats.installs ?? null,
                  activeToday: uStats.activeToday ?? null,
                  week: uStats.week ?? null,
                  month: uStats.month ?? null,
                  returning: uStats.returning ?? null,
                  avgActiveDays: uStats.avgActiveDays ?? null,
                  retentionD7: uStats.retentionD7 ?? null,
                  history: uStats.history || [],
                  countries: uStats.countries || [],
                  versions: uStats.versions || [],
                  locales: uStats.locales || []
                } : null,
                local: { ...local, blocked: state.totalBlocked, topSites: loc.topSites, tabs: loc.tabCount, sleeping: loc.sleepCnt, bookmarks: loc.bmCount, pluginsEnabled: loc.plugOn }
              };
              await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
              showToast("JSON скопирован");
            } catch { showToast("Не удалось скопировать JSON"); }
          });
          dlAct.append(refBtn, cpBtn, expBtn);
          return dlAct;
        };

        // Top Segmented Tabs
        const tabBar = mk("div", "stat-tabs");
        const tabDefs = [
          ["overview", "Обзор"],
          ["local", "Мой ПК"],
          ["world", "Мир и GitHub"]
        ];
        for (const [id, lbl] of tabDefs) {
          const tb = mk("button", "stat-tab" + (activeTab === id ? " is-active" : ""), lbl);
          tb.type = "button";
          tb.addEventListener("click", () => {
            if (state.analyticsTab === id) return;
            state.analyticsTab = id;
            renderPanel();
          });
          tabBar.appendChild(tb);
        }
        panelBody.appendChild(tabBar);

        if (activeTab === "overview") {
          const hero = mk("div", "setting-card stat-hero");
          const statusCls = (!ghStats && !uStats) ? "is-off" : (uStats?.legacy ? "is-warn" : "is-ok");
          const statusText = (!ghStats && !uStats)
            ? "Только данные с этого ПК"
            : (stats?.configured && uStats && !uStats.legacy
              ? "Точный онлайн-счётчик подключён"
              : (uStats?.legacy ? "GitHub + примерный онлайн-счётчик" : "GitHub подключён"));
          const pill = mk("div", "stat-status-pill " + statusCls);
          pill.appendChild(mk("span", "stat-status-dot", ""));
          pill.appendChild(document.createTextNode(statusText));
          hero.appendChild(pill);

          // Plain-Russian headline summary
          const lines = [];
          if (ghStats) {
            lines.push(`MopsX скачали ${fmt(ghStats.totalDownloads)} ${plural(ghStats.totalDownloads, "раз", "раза", "раз")} (≈${ghStats.overallPerDay || 0} в день). На GitHub ${fmt(ghStats.stars)} ${plural(ghStats.stars, "звезда", "звезды", "звёзд")}.`);
            if (ghStats.latestRelease) {
              lines.push(`Последнюю версию ${ghStats.latestRelease.tag} выбрали ${ghStats.latestSharePct ?? 0}% скачивающих.`);
            }
          } else {
            lines.push("Сейчас нет связи с GitHub — показываю точную статистику твоего браузера на этом ПК.");
          }
          if (state.statsStale || cAll?.stale) lines.push("Часть онлайн-цифр взята из последнего сохранения.");
          hero.appendChild(mk("div", "stat-summary", lines.join(" ")));

          if (participation) {
            const pBox = mk("div", "stat-part-box");
            pBox.appendChild(mk("div", "setting-desc", participation.text));
            const action = mk("button", "panel-btn", participation.action === "join" ? "Подтвердить профиль" : "Отключить и удалить данные");
            action.type = "button";
            action.onclick = async () => {
              try {
                if (participation.action === "join") {
                  const url = await stats.join();
                  if (url) send({ action: "tab_new", url });
                } else {
                  await stats.leave();
                  await loadAnalyticsAndReleases(true);
                }
              } catch { showToast("Не удалось выполнить действие"); }
              renderPanel();
            };
            pBox.appendChild(action);
            if (participation.canLeave) {
              const stop = mk("button", "panel-btn", "Отменить участие");
              stop.type = "button";
              stop.onclick = async () => {
                try { await stats.leave(); } catch { showToast("Повторите при подключении к сети"); }
                renderPanel();
              };
              pBox.appendChild(stop);
            }
            hero.appendChild(pBox);
          }

          addKpiGrid(hero, [
            [fmt(ghStats?.totalDownloads), "Скачано с GitHub", "всего установок"],
            [fmt(ghStats?.stars), "Звёзды на GitHub", "оценки людей"],
            [fmt(uStats?.activeToday), uStats?.legacy ? "Запросов сегодня" : "Активны сегодня", uStats?.legacy ? "примерный счётчик" : "подтверждённые"],
            [fmt(state.totalBlocked), "Заблокировано", "реклама и трекеры"]
          ], "stat-kpis stat-kpis-4");

          if (uStats && Array.isArray(uStats.history) && uStats.history.length > 0) {
            const hist = uStats.history.slice(-14);
            const todayIso = new Date().toISOString().slice(0, 10);
            const maxD = Math.max(1, ...hist.map((h) => Number(h.hit_count || 0)));
            let peak = hist[0];
            for (const h of hist) if (Number(h.hit_count || 0) > Number(peak.hit_count || 0)) peak = h;
            const last = hist[hist.length - 1];
            hero.appendChild(mk("div", "stat-sec-head", uStats.legacy ? "Онлайн-активность за 14 дней (примерно)" : "Активные профили за 14 дней"));
            const sparkWrap = mk("div", "stat-spark-wrap");
            const spark = mk("div", "stat-spark");
            hist.forEach((h, idx) => {
              const cnt = Math.max(0, Number(h.hit_count || 0));
              const newCnt = Math.max(0, Number(h.new_count || 0));
              const isToday = h.hit_date === todayIso || (idx === hist.length - 1 && !hist.some((x) => x.hit_date === todayIso));
              const col = mk("div", "stat-spark-col");
              const bar = mk("div", "stat-spark-bar" + (isToday ? " is-today" : "") + (cnt === 0 ? " is-zero" : ""));
              bar.style.height = cnt > 0 ? `${Math.max(12, Math.round((cnt / maxD) * 100))}%` : "4px";
              col.title = `${shortRuDate(h.hit_date)}: ${cnt}${newCnt ? ` (новых: +${newCnt})` : ""}`;
              col.appendChild(bar);
              spark.appendChild(col);
            });
            sparkWrap.appendChild(spark);
            const axis = mk("div", "stat-spark-axis");
            const mid = hist[Math.floor((hist.length - 1) / 2)];
            axis.appendChild(mk("span", "", shortRuDate(hist[0].hit_date)));
            axis.appendChild(mk("span", "", mid ? shortRuDate(mid.hit_date) : ""));
            axis.appendChild(mk("span", "", shortRuDate(last.hit_date)));
            sparkWrap.appendChild(axis);
            sparkWrap.appendChild(mk("div", "stat-spark-cap", `Пик: ${shortRuDate(peak.hit_date)} — ${fmt(peak.hit_count)} · Последний день: ${fmt(last.hit_count)}`));
            hero.appendChild(sparkWrap);
          }

          hero.appendChild(makeActionBar());
          panelBody.appendChild(hero);

          // Quick snapshot of local browser linking straight to "Мой ПК"
          const quickPc = mk("div", "setting-card");
          quickPc.appendChild(mk("div", "setting-label", "Твой браузер сейчас"));
          addChips(quickPc, "", [
            ["Серия:", `${local ? local.streak : 0} дн.`],
            ["Вкладок:", `${loc.tabCount}${loc.sleepCnt ? ` (${loc.sleepCnt} спят)` : ""}`],
            ["Плагинов:", `${loc.plugOn} вкл`]
          ]);
          const moreBtn = mk("button", "panel-btn", "Открыть статистику моего ПК →");
          moreBtn.type = "button";
          moreBtn.addEventListener("click", () => { state.analyticsTab = "local"; renderPanel(); });
          quickPc.appendChild(moreBtn);
          panelBody.appendChild(quickPc);

          // Friendly collapsible glossary so every metric makes sense
          const helpCard = mk("details", "setting-card stat-help");
          helpCard.appendChild(mk("summary", "stat-help-sum", "Что значит каждая цифра?"));
          const ul = mk("div", "stat-help-list");
          for (const [k, d] of [
            ["Скачано с GitHub", "Сколько раз нажали скачать установщик на всех релизах."],
            ["Активны сегодня", uStats?.legacy ? "Сколько запросов пришло на старый счётчик. Один человек может засчитаться несколько раз." : "Сколько подтверждённых профилей открывали браузер сегодня."],
            ["Заблокировано", "Реклама и трекеры, которые остановил MopsX Shield на твоём ПК."],
            ["Серия подряд", "Сколько дней подряд ты запускал MopsX без перерыва."]
          ]) {
            const item = mk("div", "stat-help-item");
            item.appendChild(mk("strong", "", k + ": "));
            item.appendChild(document.createTextNode(d));
            ul.appendChild(item);
          }
          helpCard.appendChild(ul);
          panelBody.appendChild(helpCard);

        } else if (activeTab === "local") {
          const pcCard = mk("div", "setting-card");
          pcCard.appendChild(mk("div", "setting-label", "Твоя активность на этом ПК"));
          addNote(pcCard, "Считается только внутри браузера и никуда не отправляется.");
          if (local) {
            addKpiGrid(pcCard, [
              [fmt(local.today), "Запусков сегодня", "сколько раз открыл"],
              [`${fmt(local.streak)} дн.`, "Серия подряд", "без перерывов"],
              [`${fmt(local.month)} / 30`, "Активных дней", `за неделю: ${fmt(local.week)}`],
              [String(local.avgPerDay ?? "—"), "Запусков в день", `всего за 30 дн.: ${fmt(local.totalLaunches)}`]
            ], "stat-kpis stat-kpis-4");
          } else {
            addNote(pcCard, "В режиме инкогнито личная активность не записывается.");
          }
          panelBody.appendChild(pcCard);

          const perfCard = mk("div", "setting-card");
          perfCard.appendChild(mk("div", "setting-label", "Защита и экономия памяти"));
          addKpiGrid(perfCard, [
            [fmt(state.totalBlocked), "Заблокировано", state.shieldEnabled ? "Shield включён" : "Shield выключен"],
            [`${loc.sleepCnt} / ${loc.tabCount}`, "Спящие вкладки", loc.sleepCnt ? `≈ ${loc.estSavedMb} МБ экономии` : "все активны"],
            [fmt(loc.pinnedCnt), "Закреплено", `со звуком: ${fmt(loc.audioCnt)}`],
            [fmt(loc.groupCount), "Групп вкладок", `версия v${state.appVersion}`]
          ], "stat-kpis stat-kpis-4");
          addChips(perfCard, "Настройки защиты", [
            ["HTTPS:", state.httpsOnly ? "строгий" : "обычный"],
            ["Автосон:", state.autoSleep > 0 ? `${state.autoSleep} мин` : "выкл"],
            ["Очистка:", state.clearOnExit ? "при выходе" : "выкл"]
          ]);
          panelBody.appendChild(perfCard);

          const sitesCard = mk("div", "setting-card");
          sitesCard.appendChild(mk("div", "setting-label", "Топ сайтов (по истории)"));
          if (loc.topSites.length > 0) {
            addNote(sitesCard, `Всего записей в истории: ${fmt(loc.histCount)} · разных сайтов: ${fmt(loc.uniqueDomains)}.`);
            addBars(sitesCard, loc.topSites.map((s) => ({
              label: s.host,
              val: s.count,
              badge: `${s.share}%`,
              title: `${s.host}: ${s.count} ${plural(s.count, "визит", "визита", "визитов")}`
            })));
          } else {
            addNote(sitesCard, "История пока пуста — открой несколько сайтов, и здесь появится рейтинг.");
          }
          panelBody.appendChild(sitesCard);

          const timeCard = mk("div", "setting-card");
          timeCard.appendChild(mk("div", "setting-label", "Когда ты чаще в браузере"));
          if (loc.timedCount > 0) {
            const peakLbl = `${String(loc.peakHour).padStart(2, "0")}:00–${String((loc.peakHour + 1) % 24).padStart(2, "0")}:00`;
            addNote(timeCard, `Пик активности: ${peakLbl} (по последним ${fmt(loc.timedCount)} переходам).`);
            const maxH = Math.max(1, ...loc.hours);
            const sparkWrap = mk("div", "stat-spark-wrap");
            const spark = mk("div", "stat-spark stat-spark-24");
            loc.hours.forEach((cnt, hr) => {
              const col = mk("div", "stat-spark-col");
              const bar = mk("div", "stat-spark-bar" + (hr === loc.peakHour ? " is-today" : "") + (cnt === 0 ? " is-zero" : ""));
              bar.style.height = cnt > 0 ? `${Math.max(12, Math.round((cnt / maxH) * 100))}%` : "3px";
              col.title = `${String(hr).padStart(2, "0")}:00 — ${cnt} ${plural(cnt, "переход", "перехода", "переходов")}`;
              col.appendChild(bar);
              spark.appendChild(col);
            });
            sparkWrap.appendChild(spark);
            const axis = mk("div", "stat-spark-axis");
            axis.append(mk("span", "", "00:00"), mk("span", "", "06:00"), mk("span", "", "12:00"), mk("span", "", "18:00"), mk("span", "", "23:00"));
            sparkWrap.appendChild(axis);
            timeCard.appendChild(sparkWrap);
            addChips(timeCard, "По времени суток", loc.parts.map(([k, v]) => [k, fmt(v)]));
          } else {
            addNote(timeCard, "Пока недостаточно данных о времени посещений.");
          }
          panelBody.appendChild(timeCard);

          const libCard = mk("div", "setting-card");
          libCard.appendChild(mk("div", "setting-label", "Библиотека и загрузки"));
          addKpiGrid(libCard, [
            [fmt(loc.bmCount), "Закладок", `сайтов: ${fmt(loc.bmDomains)}`],
            [fmt(loc.uniqueDomains), "Разных сайтов", `записей: ${fmt(loc.histCount)}`],
            [fmt(loc.dlCount), "Загрузок", loc.dlBytes ? fmtBytes(loc.dlBytes) : "список пуст"],
            [`${loc.plugOn} / ${loc.plugTotal}`, "Плагинов вкл", loc.dlActive ? `качается: ${loc.dlActive}` : "готово"]
          ], "stat-kpis stat-kpis-4");
          if (loc.topExts.length > 0) {
            addChips(libCard, "Типы скачанных файлов", loc.topExts.map((e) => [e.ext, `${e.count} · ${fmtBytes(e.bytes)}`]));
          }
          panelBody.appendChild(libCard);

        } else {
          // "world" tab — GitHub + Countries + Audience retention
          if (ghStats) {
            const ghCard = mk("div", "setting-card");
            ghCard.appendChild(mk("div", "setting-label", "GitHub · Как качают MopsX"));
            if (ghStats.latestRelease) {
              addNote(ghCard, `Свежий релиз ${ghStats.latestRelease.tag} вышел ${humanAge(ghStats.daysSinceLatest)} и уже собрал ${ghStats.latestSharePct ?? 0}% всех загрузок.`);
            }
            addKpiGrid(ghCard, [
              [ghStats.overallPerDay != null ? String(ghStats.overallPerDay) : "—", "Загрузок в день", `свежий: ${ghStats.latestPerDay ?? "—"}/д`],
              [ghStats.latestSharePct != null ? `${ghStats.latestSharePct}%` : "—", "На свежей версии", ghStats.latestRelease ? ghStats.latestRelease.tag : "—"],
              [fmt(ghStats.forks), "Копий кода (форки)", `следят: ${fmt(ghStats.watchers)}`],
              [fmt(ghStats.openIssues), "Открытых задач", `релизов: ${(ghStats.releases || []).length}`]
            ], "stat-kpis stat-kpis-4");
            if (Array.isArray(ghStats.releases) && ghStats.releases.length > 0) {
              ghCard.appendChild(mk("div", "stat-sec-head", "Скачивания по версиям"));
              addBars(ghCard, ghStats.releases.map((r) => {
                const bits = [r.tag];
                if (r.date) bits.push(shortRuDate(r.date));
                if (r.perDay) bits.push(`${r.perDay}/д`);
                let badge = ghStats.totalDownloads > 0 && r.sharePct != null ? `${r.sharePct}%` : "";
                let badgeCls = "";
                if (r.deltaFromPrev != null && r.deltaFromPrev !== 0) {
                  badge = (r.deltaFromPrev > 0 ? `+${fmt(r.deltaFromPrev)}` : `−${fmt(Math.abs(r.deltaFromPrev))}`) + (badge ? ` · ${badge}` : "");
                  badgeCls = r.deltaFromPrev > 0 ? "is-pos" : "is-neg";
                }
                return {
                  label: bits.join(" · "),
                  val: Number(r.count || 0),
                  badge,
                  badgeCls,
                  title: `${r.tag}: ${fmt(r.count)} загрузок${r.sizeMb ? `, ${r.sizeMb} МБ` : ""}${r.date ? `, вышел ${humanAge(r.ageDays)}` : ""}`
                };
              }), { scrollable: true });
            }
            panelBody.appendChild(ghCard);
          } else {
            const noGh = mk("div", "setting-card");
            noGh.appendChild(mk("div", "setting-label", "GitHub недоступен"));
            addNote(noGh, "Не удалось получить релизы и звёзды. Нажми «Обновить» чуть позже.");
            panelBody.appendChild(noGh);
          }

          const geoCard = mk("div", "setting-card");
          geoCard.appendChild(mk("div", "setting-label", "Откуда пользователи"));
          addNote(geoCard, "Страна определяется по IP последнего захода. VPN меняет результат.");
          if (uStats?.partialCountries) addNote(geoCard, "Часть стран не успела загрузиться — список может быть неполным.");
          const cList = uStats && Array.isArray(uStats.countries) ? uStats.countries : [];
          if (cList.length > 0) {
            const dn = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames([curLangObj.code], { type: "region" }) : null;
            const totalCc = Math.max(1, cList.reduce((s, c) => s + Number(c.count || 0), 0));
            addBars(geoCard, cList.map((c) => {
              const code = /^[A-Z]{2}$/.test(c.code) ? c.code : "OTHER";
              let cName = code === "OTHER" ? "Другие" : code;
              if (code !== "OTHER" && dn) { try { cName = dn.of(code) || code; } catch {} }
              const cnt = Number(c.count || 0);
              const share = Math.round((cnt / totalCc) * 100);
              return { label: `${flagEmoji(code)} ${cName}`, val: cnt, badge: `${share}%` };
            }), { scrollable: true });
          } else {
            addNote(geoCard, uStats ? "Пока нет данных по странам." : "Загрузка стран...");
          }
          panelBody.appendChild(geoCard);

          if (uStats && !uStats.legacy) {
            const retCard = mk("div", "setting-card");
            retCard.appendChild(mk("div", "setting-label", "Как часто возвращаются"));
            const retNote = uStats.retentionD7 != null
              ? `Из тех, кто зашёл неделю назад (${fmt(uStats.retentionCohortSize)}), вернулись ${uStats.retentionD7}%. В среднем пользуются ${uStats.avgActiveDays ?? "—"} дн. в месяц.`
              : `В среднем подтверждённые профили заходят ${uStats.avgActiveDays ?? "—"} дн. в месяц.`;
            addNote(retCard, retNote);
            addKpiGrid(retCard, [
              [fmt(uStats.week), "За 7 дней", `новых: +${fmt(uStats.newWeek ?? 0)}`],
              [fmt(uStats.month), "За 30 дней", `ср. дней: ${uStats.avgActiveDays ?? "—"}`],
              [fmt(uStats.returning), "Заходят снова", "2+ дня за месяц"],
              [uStats.retentionD7 != null ? `${uStats.retentionD7}%` : "—", "Вернулись через 7 дн.", `из ${fmt(uStats.retentionCohortSize)} чел.`]
            ], "stat-kpis stat-kpis-4");
            if (Array.isArray(uStats.versions) && uStats.versions.length > 0) {
              addChips(retCard, "Версии браузера", uStats.versions.map((v) => [v.version, fmt(v.count)]));
            }
            if (Array.isArray(uStats.locales) && uStats.locales.length > 0) {
              addChips(retCard, "Языки интерфейса", uStats.locales.map((l) => [l.locale, fmt(l.count)]));
            }
            panelBody.appendChild(retCard);
          } else {
            const tipCard = mk("div", "setting-card");
            tipCard.appendChild(mk("div", "setting-label", "Точный онлайн-счётчик не подключён"));
            addNote(tipCard, "Сейчас онлайн-цифры берутся из примерного счётчика (могут повторяться). Когда задеплоишь папку analytics/ на Cloudflare, здесь появятся точные люди, возвраты через неделю, версии и языки.");
            panelBody.appendChild(tipCard);
          }

          const actCard = mk("div", "setting-card");
          actCard.appendChild(makeActionBar());
          panelBody.appendChild(actCard);
        }

        requestAnimationFrame(() => { if (typeof reportPopover === "function") reportPopover(); });
      } else if (state.quickView === "language") {
        panelTitle.textContent = "Язык интерфейса";
        const allLangs = window.mopsI18n ? window.mopsI18n.LANGS : [];
        const lCard = document.createElement("div");
        lCard.className = "setting-card";
        lCard.innerHTML = `<div class="setting-label">Выберите язык (${allLangs.length || 20})</div>`;
        const sWrap = document.createElement("div");
        sWrap.className = "lang-search-wrap";
        sWrap.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M19.5 19.5l-4-4"/></svg><input type="text" class="lang-search-in" placeholder="Поиск языка..." />`;
        const sIn = sWrap.querySelector("input");
        const lGrid = document.createElement("div");
        lGrid.className = "lang-grid";
        const drawLangs = (filter) => {
          lGrid.innerHTML = "";
          const f = String(filter || "").trim().toLowerCase();
          const list = f ? allLangs.filter((l) => (l.native + " " + l.code + " " + (l.name || "")).toLowerCase().includes(f)) : allLangs;
          list.forEach((l) => {
            const isAct = curLangObj.code === l.code;
            const b = document.createElement("button");
            b.type = "button";
            b.className = "lang-pill" + (isAct ? " active" : "");
            b.innerHTML = `<span class="lang-code">${l.code.toUpperCase()}</span><span class="lang-name">${l.native}</span>${isAct ? `<svg class="lang-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.2 4.2L19 7"/></svg>` : ""}`;
            b.addEventListener("click", () => {
              if (window.mopsI18n) {
                window.mopsI18n.setLang(l.code);
                window.mopsI18n.applyDom(document.body);
              }
              send({ action: "set_lang", lang: l.code });
              renderPanel();
              showToast(`${l.native}`);
            });
            lGrid.appendChild(b);
          });
        };
        sIn.addEventListener("input", () => drawLangs(sIn.value));
        drawLangs("");
        lCard.appendChild(sWrap);
        lCard.appendChild(lGrid);
        panelBody.appendChild(lCard);
      } else if (state.quickView === "updates") {
        panelTitle.textContent = "Обновления";
        const latest = state.updLatest || readCombinedCache()?.gh?.latestRelease || null;
        const hasNew = !!(latest && compareSemver(latest.tag, state.appVersion) > 0);
        const updCard = document.createElement("div");
        updCard.className = "setting-card";
        updCard.innerHTML = `<div class="setting-label">Статус обновлений MopsX</div>`;
        const statusBadge = document.createElement("div");
        statusBadge.className = "perf-badge";
        statusBadge.textContent = latest
          ? (hasNew ? `Доступно обновление ${latest.tag} (у вас v${state.appVersion})` : `Установлена актуальная v${state.appVersion} (GitHub: ${latest.tag})`)
          : `Текущая версия: v${state.appVersion} · Проверяем GitHub...`;
        updCard.appendChild(statusBadge);

        if (latest) {
          const meta = document.createElement("div");
          meta.className = "setting-desc";
          const dt = latest.date ? new Date(latest.date).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" }) : "";
          meta.textContent = `${dt ? "Релиз от " + dt : ""}${latest.sizeMb ? " · MopsX_Setup.exe (" + latest.sizeMb + " МБ)" : ""}`;
          updCard.appendChild(meta);
          if (latest.notes) {
            const notes = document.createElement("div");
            notes.className = "setting-desc";
            notes.style.whiteSpace = "pre-wrap";
            notes.textContent = latest.notes.slice(0, 260);
            updCard.appendChild(notes);
          }
        }

        const progWrap = document.createElement("div");
        progWrap.id = "mini-upd-prog-wrap";
        progWrap.className = "upd-mini-progress" + (state.updDownloading ? "" : " hidden");
        progWrap.innerHTML = `<div class="upd-mini-track"><div class="upd-mini-bar" id="mini-upd-prog-bar" style="width:${state.updPercent || 0}%"></div></div><span class="menu-kbd" id="mini-upd-prog-txt">${state.updPercent || 0}%</span>`;
        updCard.appendChild(progWrap);

        const actGrid = document.createElement("div");
        actGrid.className = "action-grid";
        const chkBtn = document.createElement("button");
        chkBtn.type = "button"; chkBtn.className = "panel-btn"; chkBtn.textContent = "Проверить";
        chkBtn.addEventListener("click", async () => {
          chkBtn.disabled = true; chkBtn.textContent = "Проверка...";
          send({ action: "update_check_now" });
          await loadAnalyticsAndReleases(true);
          showToast("Статус обновлений обновлён");
        });
        const dlBtn = document.createElement("button");
        dlBtn.type = "button"; dlBtn.id = "mini-upd-dl-btn";
        dlBtn.className = "panel-btn primary";
        dlBtn.disabled = state.updDownloading;
        dlBtn.textContent = state.updDownloading
          ? `Загрузка ${state.updPercent || 0}%`
          : (hasNew ? `Обновить до ${latest.tag}` : `Скачать и обновить`);
        dlBtn.addEventListener("click", () => {
          const targetUrl = (latest && latest.dlUrl) || SHARE_SETUP_URL;
          state.updDownloading = true;
          state.updPercent = 0;
          dlBtn.disabled = true;
          dlBtn.textContent = "Скачивание...";
          progWrap.classList.remove("hidden");
          send({ action: "update_download", url: targetUrl });
        });
        actGrid.appendChild(chkBtn);
        actGrid.appendChild(dlBtn);
        updCard.appendChild(actGrid);
        updCard.appendChild(makeToggleRow(
          "Автообновление при запуске",
          "Проверять и ставить обновление перед открытием окна",
          !!state.autoUpdateOnLaunch,
          () => {
            state.autoUpdateOnLaunch = !state.autoUpdateOnLaunch;
            send({ action: "set_auto_update", enabled: !!state.autoUpdateOnLaunch });
            renderPanel();
          }
        ));
        panelBody.appendChild(updCard);
      } else {
        panelTitle.textContent = "Функции";
        const uiCard = document.createElement("div");
        uiCard.className = "setting-card";
        uiCard.innerHTML = `<div class="setting-label">Интерфейс и защита</div>`;
        uiCard.appendChild(makeToggleRow(
          "Вертикальные вкладки",
          "Боковая панель (Ctrl+Shift+S)",
          state.verticalTabs,
          () => { state.verticalTabs = !state.verticalTabs; saveState(); applyLayoutMode(); renderPanel(); }
        ));
        uiCard.appendChild(makeToggleRow(
          "Окно поверх всех",
          "Закрепить браузер над окнами",
          state.alwaysOnTop,
          () => { state.alwaysOnTop = !state.alwaysOnTop; send({ action: "set_always_on_top", enabled: state.alwaysOnTop }); renderPanel(); }
        ));
        uiCard.appendChild(makeToggleRow(
          "MopsX Shield",
          "Блокировка рекламы и трекеров",
          state.shieldEnabled,
          () => send({ action: "shield_toggle" })
        ));
        uiCard.appendChild(makeToggleRow(
          "Тихий интерфейс",
          "Спокойный режим без лишних свечений и анимаций",
          !!loadQuickNt().quietUi,
          () => {
            const cur = loadQuickNt();
            cur.quietUi = !cur.quietUi;
            try { localStorage.setItem(NT_LAYOUT_KEY, JSON.stringify(cur)); } catch {}
            applyCustomVisuals();
            send({ action: "nt_layout_sync" });
            renderPanel();
          }
        ));
        uiCard.appendChild(makeToggleRow(
          "Режим HTTPS-Only",
          "Всегда шифровать http:// -> https://",
          state.httpsOnly,
          () => { state.httpsOnly = !state.httpsOnly; send({ action: "set_https_only", enabled: state.httpsOnly }); renderPanel(); }
        ));

        const activeTab = getActiveTab();
        const curZoom = Math.round(((activeTab && activeTab.zoom) || 1) * 100);
        const zoomRow = document.createElement("div");
        zoomRow.className = "setting-row";
        zoomRow.innerHTML = `<div class="setting-info"><span class="setting-title">Масштаб страницы</span><span class="setting-desc">Ctrl + / − / 0</span></div><div class="zoom-stepper"><button type="button" id="st-zm">−</button><span>${curZoom}%</span><button type="button" id="st-zp">+</button></div>`;
        zoomRow.querySelector("#st-zm").addEventListener("click", () => {
          send({ action: "zoom_set", zoom: ((activeTab && activeTab.zoom) || 1) - 0.1 });
          setTimeout(() => { if (state.openPanel === "settings") renderPanel(); }, 40);
        });
        zoomRow.querySelector("#st-zp").addEventListener("click", () => {
          send({ action: "zoom_set", zoom: ((activeTab && activeTab.zoom) || 1) + 0.1 });
          setTimeout(() => { if (state.openPanel === "settings") renderPanel(); }, 40);
        });
        uiCard.appendChild(zoomRow);
        panelBody.appendChild(uiCard);

        const perfCard = document.createElement("div");
        perfCard.className = "setting-card";
        perfCard.innerHTML = `<div class="setting-label">Скорость и память</div>`;
        const badge = document.createElement("div");
        badge.className = "perf-badge";
        badge.textContent = `GPU + QUIC • Заблокировано трекеров: ${state.totalBlocked}`;
        perfCard.appendChild(badge);
        perfCard.appendChild(makeToggleRow(
          "Турбо-вкладки (Pre-warm)",
          "Мгновенное открытие Ctrl+T (~10 ms)",
          state.prewarm,
          () => {
            state.prewarm = !state.prewarm;
            send({ action: "set_perf", autoSleep: state.autoSleep, prewarm: state.prewarm });
            saveState(); renderPanel();
          }
        ));
        const sleepTitle = document.createElement("div");
        sleepTitle.className = "setting-info";
        sleepTitle.innerHTML = `<span class="setting-title">Авто-сон неактивных вкладок</span><span class="setting-desc">Экономит RAM в фоне</span>`;
        perfCard.appendChild(sleepTitle);
        const seg = document.createElement("div");
        seg.className = "seg-row";
        [[0, "Выкл"], [1, "1 мин"], [5, "5 мин"], [15, "15 мин"]].forEach(([mins, lbl]) => {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "seg-btn" + (state.autoSleep === mins ? " active" : "");
          sb.textContent = lbl;
          sb.addEventListener("click", () => {
            state.autoSleep = mins;
            send({ action: "set_perf", autoSleep: state.autoSleep, prewarm: state.prewarm });
            saveState(); renderPanel();
          });
          seg.appendChild(sb);
        });
        perfCard.appendChild(seg);
        panelBody.appendChild(perfCard);

        const searchCard = document.createElement("div");
        searchCard.className = "setting-card";
        searchCard.innerHTML = `<div class="setting-label">Поиск по умолчанию</div>`;
        const engGrid = document.createElement("div");
        engGrid.className = "engine-chip-grid";
        [["google", "Google"], ["yandex", "Яндекс"], ["ddg", "DuckDuckGo"], ["brave", "Brave"], ["bing", "Bing"]].forEach(([val, label]) => {
          const eb = document.createElement("button");
          eb.type = "button";
          eb.className = "engine-chip-btn" + (state.searchEngine === val ? " active" : "");
          eb.textContent = label;
          eb.addEventListener("click", () => {
            state.searchEngine = val;
            send({ action: "set_search_engine", engine: val });
            saveState();
            renderPanel();
            showToast(`Поисковик: ${label}`);
          });
          engGrid.appendChild(eb);
        });
        searchCard.appendChild(engGrid);
        panelBody.appendChild(searchCard);

        const toolsCard = document.createElement("div");
        toolsCard.className = "setting-card";
        toolsCard.innerHTML = `<div class="setting-label">Действия со страницей и вкладками</div><div class="action-grid"></div>`;
        const ag = toolsCard.querySelector(".action-grid");
        const addToolBtn = (label, fn) => {
          const btn = document.createElement("button");
          btn.type = "button"; btn.className = "panel-btn"; btn.textContent = label;
          btn.addEventListener("click", fn); ag.appendChild(btn);
        };
        addToolBtn("Режим чтения", () => send({ action: "reader_mode" }));
        addToolBtn("Перевести (RU)", () => send({ action: "translate_page", lang: "ru" }));
        addToolBtn("Скриншот PNG", () => send({ action: "capture_screenshot" }));
        addToolBtn("Вернуть вкладку", () => send({ action: "tab_reopen_closed" }));
        addToolBtn("Печать / PDF", () => send({ action: "page_print" }));
        addToolBtn("Усыпить фон", () => send({ action: "tab_suspend_others" }));
        addToolBtn("Заглушить фон", () => send({ action: "mute_background" }));
        addToolBtn("Обновить все", () => send({ action: "reload_all" }));
        addToolBtn("DevTools (F12)", () => send({ action: "devtools_open" }));
        addToolBtn("Очистить кэш", () => send({ action: "clear_cache" }));
        addToolBtn("Очистить историю", () => {
          state.history = []; saveState(); showToast("История очищена");
        });
        panelBody.appendChild(toolsCard);
      }
      if (window.mopsI18n) {
        panelTitle.textContent = window.mopsI18n.t(panelTitle.textContent);
        window.mopsI18n.applyDom(panelBody);
      }
    }
  }

  let suggestSeq = 0;
  let suggestDebounce = 0;
  let suggestLastQuery = "";
  let suggestWebItems = [];
  let suggestRendered = [];
  let suggestSelIdx = -1;

  function hideSuggestAnimated(instant = false) {
    if (!suggestEl || suggestEl.classList.contains("hidden")) return;
    if (instant) {
      popSlideInstantHide(suggestEl, "down");
    } else {
      popSlide(suggestEl, false, { dir: "down", rad: 14, durClose: 120 });
    }
  }

  function renderSuggestions(skipNet) {
    const rawQ = omnibox.value.trim();
    const q = rawQ.toLowerCase();
    if (!q) {
      suggestWebItems = [];
      suggestRendered = [];
      suggestSelIdx = -1;
      hideSuggestAnimated(false);
      return;
    }
    if (!skipNet && rawQ !== suggestLastQuery) {
      suggestLastQuery = rawQ;
      clearTimeout(suggestDebounce);
      if (rawQ.length >= 2 && !rawQ.includes("://")) {
        const curSeq = ++suggestSeq;
        suggestDebounce = setTimeout(() => {
          send({ action: "omnibox_suggest", seq: curSeq, q: rawQ });
        }, 115);
      } else {
        suggestWebItems = [];
      }
    }
    const items = [];
    const seen = new Set();
    for (const b of state.bookmarks) {
      if ((b.title || "").toLowerCase().includes(q) || b.url.toLowerCase().includes(q)) {
        if (!seen.has(b.url)) { seen.add(b.url); items.push({ kind: "site", title: b.title || b.url, url: b.url }); }
      }
      if (items.length >= 3) break;
    }
    for (const h of state.history) {
      if ((h.title || "").toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) {
        if (!seen.has(h.url)) { seen.add(h.url); items.push({ kind: "site", title: h.title || h.url, url: h.url }); }
      }
      if (items.length >= 5) break;
    }
    for (const w of suggestWebItems) {
      const k = "q:" + w.toLowerCase();
      if (!seen.has(k)) { seen.add(k); items.push({ kind: "search", title: w, url: w }); }
      if (items.length >= 8) break;
    }
    suggestRendered = items;
    if (suggestSelIdx >= suggestRendered.length) suggestSelIdx = -1;
    if (items.length === 0) {
      hideSuggestAnimated(false);
      return;
    }
    const wasHidden = suggestEl.classList.contains("hidden");
    suggestEl.innerHTML = "";
    const icSearch = `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><line x1="20" y1="20" x2="15.8" y2="15.8"/></svg>`;
    const icGlobe = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`;
    items.forEach((it, idx) => {
      const row = document.createElement("div");
      row.className = "suggest-item" + (idx === suggestSelIdx ? " active" : "");
      if (it.kind === "search") {
        row.innerHTML = `<span class="suggest-ic">${icSearch}</span><span class="suggest-title"></span><span class="suggest-url">Поиск</span>`;
      } else {
        row.innerHTML = `<span class="suggest-ic">${icGlobe}</span><span class="suggest-title"></span><span class="suggest-url"></span>`;
      }
      row.querySelector(".suggest-title").textContent = it.title;
      if (it.kind !== "search") row.querySelector(".suggest-url").textContent = it.url;
      row.addEventListener("mousedown", (e) => {
        e.preventDefault();
        omnibox.value = it.url;
        hideSuggestAnimated(true);
        requestAnimationFrame(reportPopover);
        send({ action: "nav_go", url: it.url });
      });
      suggestEl.appendChild(row);
    });
    if (wasHidden) {
      popSlide(suggestEl, true, { dir: "down", rad: 14, durOpen: 185 });
    } else if (!popAnim.active) {
      requestAnimationFrame(reportPopover);
    }
  }

  // Event bindings
  $("btn-toggle-layout").addEventListener("click", () => {
    state.verticalTabs = !state.verticalTabs;
    saveState();
    applyLayoutMode();
  });
  $("btn-new-tab-top").addEventListener("click", () => send({ action: "tab_new" }));
  $("btn-new-tab-side").addEventListener("click", () => send({ action: "tab_new" }));
  $("btn-back").addEventListener("click", () => send({ action: "nav_back" }));
  $("btn-forward").addEventListener("click", () => send({ action: "nav_forward" }));
  $("btn-reload").addEventListener("click", () => {
    const t = getActiveTab();
    send({ action: (t && t.loading) ? "nav_stop" : "nav_reload" });
  });
  $("btn-home").addEventListener("click", () => send({ action: "nav_home" }));
  $("btn-shield").addEventListener("click", () => send({ action: "shield_toggle" }));
  $("btn-sleep-others").addEventListener("click", () => {
    send({ action: "tab_suspend_others" });
  });
  $("btn-bookmark").addEventListener("click", toggleBookmarkCurrent);
  $("zoom-badge").addEventListener("click", () => send({ action: "zoom_set", zoom: 1.0 }));

  $("btn-panel-bookmarks").addEventListener("click", (e) => { e.stopPropagation(); toggleBmPopover(); });
  $("btn-panel-history").addEventListener("click", (e) => { e.stopPropagation(); toggleHistPopover(); });
  function formatBytes(bytes) {
    if (!bytes || bytes < 0) return "0 Б";
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
  }

  function formatEta(recv, total, speed) {
    if (!speed || speed <= 0 || !total || total <= recv) return "";
    const sec = Math.ceil((total - recv) / speed);
    if (sec < 60) return ` • ~${sec} с`;
    const min = Math.ceil(sec / 60);
    return ` • ~${min} мин`;
  }

  function updateDownloadDot() {
    const dot = $("dl-dot");
    if (!dot) return;
    const active = state.downloads.some((d) => d.state === "in_progress");
    dot.classList.toggle("hidden", !active);
  }

  function downloadExtInfo(name) {
    const ext = String(name || "").split(".").pop().toLowerCase();
    if (!ext || ext.length > 5) return { label: "FILE", cls: "" };
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return { label: ext.toUpperCase(), cls: "zip" };
    if (["exe", "msi", "bat", "cmd"].includes(ext)) return { label: ext.toUpperCase(), cls: "exe" };
    if (["png", "jpg", "jpeg", "webp", "gif", "svg"].includes(ext)) return { label: ext.toUpperCase(), cls: "img" };
    if (["mp4", "mkv", "webm", "mov", "avi"].includes(ext)) return { label: ext.toUpperCase(), cls: "vid" };
    if (["pdf", "doc", "docx", "txt", "xlsx"].includes(ext)) return { label: ext.toUpperCase(), cls: "doc" };
    return { label: ext.toUpperCase(), cls: "" };
  }

  // Custom Dark Glass Color Picker helper
  const CP_PRESETS = ["#ff2e93","#ff7b54","#ffd166","#a3e635","#34d399","#06b6d4","#60a5fa","#818cf8","#c084fc","#f472b6","#ef4444","#f59e0b","#ffffff","#94a3b8"];
  function hexToRgb(hex) {
    const h = String(hex || "").replace("#", "");
    const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.padEnd(6, "0").slice(0, 6);
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [96, 165, 250];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = Math.round(h * 60);
      if (h < 0) h += 360;
    }
    return [h, max === 0 ? 0 : d / max, max];
  }
  function hsvToHex(h, s, v) {
    const f = (n, k = (n + h / 60) % 6) => v - v * s * Math.max(Math.min(k, 4 - k, 1), 0);
    return "#" + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
  }

  let cpOnPick = null;
  let cpState = { h: 215, s: 0.62, v: 0.98 };
  function syncCpUi(emit) {
    const hex = hsvToHex(cpState.h, cpState.s, cpState.v);
    const sv = $("cp-sv");
    const knob = $("cp-knob");
    const hue = $("cp-hue");
    const dot = $("cp-cur-dot");
    const inp = $("cp-hex");
    if (sv) sv.style.background = `hsl(${cpState.h}, 100%, 50%)`;
    if (knob) { knob.style.left = `${cpState.s * 100}%`; knob.style.top = `${(1 - cpState.v) * 100}%`; }
    if (hue) hue.value = String(cpState.h);
    if (dot) dot.style.background = hex;
    if (inp && document.activeElement !== inp) inp.value = hex.toUpperCase();
    if (emit && cpOnPick) cpOnPick(hex);
  }
  (function initColorPicker() {
    const sv = $("cp-sv");
    const hue = $("cp-hue");
    const hexIn = $("cp-hex");
    const presetsEl = $("cp-presets");
    if (presetsEl) {
      CP_PRESETS.forEach((pHex) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cp-preset-dot";
        b.style.background = pHex;
        b.addEventListener("click", () => {
          const [r, g, bl] = hexToRgb(pHex);
          const [h, s, v] = rgbToHsv(r, g, bl);
          cpState = { h, s, v };
          syncCpUi(true);
        });
        presetsEl.appendChild(b);
      });
    }
    const moveSv = (ev) => {
      if (!sv) return;
      const r = sv.getBoundingClientRect();
      cpState.s = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      cpState.v = Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height));
      syncCpUi(true);
    };
    sv?.addEventListener("mousedown", (e) => {
      moveSv(e);
      const onMv = (ev) => moveSv(ev);
      const onUp = () => { window.removeEventListener("mousemove", onMv); window.removeEventListener("mouseup", onUp); };
      window.addEventListener("mousemove", onMv);
      window.addEventListener("mouseup", onUp);
    });
    hue?.addEventListener("input", () => { cpState.h = Number(hue.value) || 0; syncCpUi(true); });
    hexIn?.addEventListener("input", () => {
      const val = hexIn.value.trim();
      if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
        const clean = val.startsWith("#") ? val : "#" + val;
        const [r, g, b] = hexToRgb(clean);
        const [h, s, v] = rgbToHsv(r, g, b);
        cpState = { h, s, v };
        syncCpUi(true);
      }
    });
    $("cp-done")?.addEventListener("click", () => cpPopover?.classList.add("hidden"));
  })();

  function openCustomColorPicker(anchor, initialHex, onPick) {
    if (!cpPopover || !anchor) return;
    cpOnPick = onPick;
    const [r, g, b] = hexToRgb(initialHex);
    const [h, s, v] = rgbToHsv(r, g, b);
    cpState = { h, s, v };
    cpPopover.classList.remove("hidden");
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 248, rect.left));
    const top = (rect.bottom + 260 < window.innerHeight) ? rect.bottom + 6 : Math.max(46, rect.top - 252);
    cpPopover.style.left = `${Math.round(left)}px`;
    cpPopover.style.top = `${Math.round(top)}px`;
    syncCpUi(false);
  }

  let selectedTransLang = "ru";
  try { selectedTransLang = localStorage.getItem("mopsx_trans_lang") || "ru"; } catch {}
  const AUTO_TRANS_KEY = "mopsx_auto_trans_hosts";
  function loadAutoTransHosts() {
    try { return JSON.parse(localStorage.getItem(AUTO_TRANS_KEY) || "{}"); } catch { return {}; }
  }
  function currentWebHost() {
    const t = getActiveTab();
    if (!t || !t.url || t.url.startsWith("https://aether.local/")) return "";
    try { return new URL(t.url).hostname; } catch { return ""; }
  }
  const syncTransUi = (statusText, badgeMode) => {
    const pills = document.querySelectorAll(".trp-pill");
    let activeName = "Русский";
    pills.forEach((p) => {
      const on = p.dataset.lang === selectedTransLang;
      p.classList.toggle("active", on);
      if (on) activeName = p.dataset.name || activeName;
    });
    const sub = $("trp-sub");
    if (sub) sub.textContent = statusText || `Авто → ${activeName}`;
    const flow = $("trp-flow-target");
    if (flow) flow.textContent = activeName;
    const badge = $("trp-badge");
    if (badge) {
      badge.className = "trp-status-pill" + (badgeMode ? " " + badgeMode : "");
      badge.textContent = badgeMode === "ok" ? "Переведено" : (badgeMode === "live" ? "Перевод..." : "Готов");
    }
    const host = currentWebHost();
    const autoHostEl = $("trp-auto-host");
    const autoChk = $("trp-auto-site");
    if (autoHostEl) autoHostEl.textContent = host ? `Домен: ${host}` : "Откройте веб-сайт";
    if (autoChk) {
      const map = loadAutoTransHosts();
      autoChk.disabled = !host;
      autoChk.checked = !!(host && map[host]);
    }
  };
  syncTransUi();

  $("trp-auto-site")?.addEventListener("change", (e) => {
    const host = currentWebHost();
    if (!host) return;
    const map = loadAutoTransHosts();
    if (e.target.checked) map[host] = selectedTransLang;
    else delete map[host];
    try { localStorage.setItem(AUTO_TRANS_KEY, JSON.stringify(map)); } catch {}
    showToast(e.target.checked ? `Автоперевод для ${host} включён` : `Автоперевод для ${host} выключен`);
  });

  $("btn-translate")?.addEventListener("click", (e) => { e.stopPropagation(); toggleTranslatePopover(); });
  $("trp-close")?.addEventListener("click", () => toggleTranslatePopover(false));
  document.querySelectorAll(".trp-pill").forEach((b) => {
    b.addEventListener("click", () => {
      selectedTransLang = b.dataset.lang || "ru";
      try { localStorage.setItem("mopsx_trans_lang", selectedTransLang); } catch {}
      const host = currentWebHost();
      const map = loadAutoTransHosts();
      if (host && map[host]) {
        map[host] = selectedTransLang;
        try { localStorage.setItem(AUTO_TRANS_KEY, JSON.stringify(map)); } catch {}
      }
      syncTransUi(null, "live");
      toggleTranslatePopover(false);
      send({ action: "translate_page", lang: selectedTransLang });
    });
  });
  $("trp-go")?.addEventListener("click", () => {
    syncTransUi("Выполняется...", "live");
    toggleTranslatePopover(false);
    send({ action: "translate_page", lang: selectedTransLang });
  });
  $("trp-orig")?.addEventListener("click", () => {
    toggleTranslatePopover(false);
    send({ action: "translate_page", lang: "orig" });
  });
  $("trp-proxy")?.addEventListener("click", () => {
    toggleTranslatePopover(false);
    send({ action: "translate_web", lang: selectedTransLang });
  });

  $("bmp-close")?.addEventListener("click", () => toggleBmPopover(false));
  $("histp-close")?.addEventListener("click", () => toggleHistPopover(false));
  $("histp-clear-top")?.addEventListener("click", () => {
    state.history = [];
    saveState();
    renderHistPopover();
    showToast("История очищена");
  });

  $("btn-panel-downloads").addEventListener("click", (e) => { e.stopPropagation(); toggleFfDownloads(); });
  $("ff-dl-all")?.addEventListener("click", () => {
    send({ action: "open_downloads_folder" });
    toggleFfDownloads(false);
  });
  $("ff-dl-clear")?.addEventListener("click", () => {
    state.downloads.forEach((d) => {
      if (d.state === "completed" || d.state === "cancelled") addDismissedDlPath(d.path);
    });
    state.downloads = state.downloads.filter((d) => d.state === "in_progress" || d.state === "paused");
    send({ action: "dl_clear_done" });
    saveDownloadsLocal();
    renderDownloadsShelf();
  });
  $("btn-panel-plugins")?.addEventListener("click", () => togglePlugPopover());
  $("plugp-close")?.addEventListener("click", () => togglePlugPopover(false));
  $("upd-later")?.addEventListener("click", () => {
    state.updateOpen = false;
    updateModal?.classList.add("hidden");
    send({ action: "update_dismiss", releaseId: state.updateReleaseId });
    requestAnimationFrame(reportPopover);
  });
  $("upd-install")?.addEventListener("click", () => {
    const btn = $("upd-install");
    const later = $("upd-later");
    if (btn) { btn.disabled = true; btn.textContent = "Скачивание..."; }
    if (later) later.disabled = true;
    $("upd-prog-wrap")?.classList.remove("hidden");
    requestAnimationFrame(reportPopover);
    send({ action: "update_download" });
  });
  const openPluginsStore = (e) => {
    if (e) e.stopPropagation();
    togglePlugPopover(false);
    send({ action: "open_settings_plugins" });
  };
  $("plugp-settings")?.addEventListener("click", openPluginsStore);
  $("plugp-open-store")?.addEventListener("click", openPluginsStore);
  $("plugp-add-btn")?.addEventListener("click", () => {
    if (!plugpForm?.classList.contains("hidden") && !plugEditId) {
      plugpForm.classList.add("hidden");
      requestAnimationFrame(reportPopover);
    } else {
      openPlugEditor(null);
    }
  });
  $("plugf-cancel")?.addEventListener("click", () => {
    plugEditId = "";
    plugpForm?.classList.add("hidden");
    requestAnimationFrame(reportPopover);
  });
  $("plugp-search")?.addEventListener("input", (e) => {
    plugSearchQ = e.target.value || "";
    renderPlugPopover();
  });
  $("plugp-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".plug-tab");
    if (!btn) return;
    plugFilterTab = btn.dataset.ptab || "all";
    renderPlugPopover();
  });
  $("plugf-snip-css")?.addEventListener("click", () => {
    const el = $("plugf-css");
    if (el && !el.value.trim()) el.value = "/* Скрыть или подкрасить элементы */\nbody { }";
  });
  $("plugf-snip-js")?.addEventListener("click", () => {
    const el = $("plugf-js");
    if (el && !el.value.trim()) el.value = "// Выполнится на выбранных сайтах\nconsole.log('MopsX plugin active');";
  });
  $("plugf-save")?.addEventListener("click", () => {
    const name = ($("plugf-name")?.value || "").trim();
    const matches = ($("plugf-matches")?.value || "*").trim() || "*";
    const css = $("plugf-css")?.value || "";
    const js = $("plugf-js")?.value || "";
    if (!name) { showToast("Введите название плагина"); return; }
    if (!css.trim() && !js.trim()) { showToast("Добавьте CSS или JS код"); return; }
    let next;
    let msgTxt;
    if (plugEditId) {
      next = state.plugins.map((item) => item && item.id === plugEditId ? { ...item, name, matches, css, js } : item);
      msgTxt = `Плагин «${name}» обновлён`;
    } else {
      const id = "usr-" + Date.now().toString(36);
      next = [...state.plugins, { id, name, desc: "Пользовательский плагин", matches, enabled: true, builtin: false, css, js }];
      msgTxt = `Плагин «${name}» установлен`;
    }
    plugEditId = "";
    if ($("plugf-name")) $("plugf-name").value = "";
    if ($("plugf-matches")) $("plugf-matches").value = "";
    if ($("plugf-css")) $("plugf-css").value = "";
    if ($("plugf-js")) $("plugf-js").value = "";
    plugpForm?.classList.add("hidden");
    savePluginsList(next, msgTxt);
  });

  function dismissAllTransientUi() {
    const anyCtx = [ctxMenu, grpCtx, pageCtx, grpModal].some((m) => m && !m.classList.contains("hidden"));
    const anyPop = state.bmOpen || state.histOpen || state.dlOpen || state.transOpen || state.plugOpen
      || state.calcOpen || state.currOpen || state.passgenOpen || state.volOpen || state.spdOpen || state.ytbarOpen || state.aiOpen || state.chessOpen || state.inboxOpen
      || state.plugMoreOpen || state.findOpen || !!state.openPanel;
    if (anyPop) {
      closeAllPopovers();
      if (anyCtx) closeAllCtxMenus(true);
      if (suggestEl && !suggestEl.classList.contains("hidden")) popSlideInstantHide(suggestEl, "down");
    } else if (anyCtx) {
      closeAllCtxMenus(false);
      if (suggestEl && !suggestEl.classList.contains("hidden")) popSlideInstantHide(suggestEl, "down");
    } else if (suggestEl && !suggestEl.classList.contains("hidden")) {
      hideSuggestAnimated(false);
    }
    if (cpPopover && !cpPopover.classList.contains("hidden")) cpPopover.classList.add("hidden");
    updatePanelButtons();
    syncToolBtnActive();
  }

  document.addEventListener("mousedown", (e) => {
    if (!e.target || !e.target.isConnected) return;
    if (e.target.closest(".menu-qtile")) return;
    if (state.bmOpen && bmPopover && !bmPopover.contains(e.target) && !e.target.closest("#btn-panel-bookmarks")) {
      toggleBmPopover(false);
    }
    if (state.histOpen && histPopover && !histPopover.classList.contains("hidden") && !histPopover.contains(e.target) && !e.target.closest("#btn-panel-history")) {
      toggleHistPopover(false);
    }
    if (state.dlOpen && ffDlPanel && !ffDlPanel.classList.contains("hidden") && !ffDlPanel.contains(e.target) && !e.target.closest("#btn-panel-downloads")) {
      toggleFfDownloads(false);
    }
    if (state.transOpen && transPopover && !transPopover.contains(e.target) && !e.target.closest("#btn-translate")) {
      toggleTranslatePopover(false);
    }
    if (state.plugOpen && plugPopover && !plugPopover.contains(e.target) && !e.target.closest("#btn-panel-plugins")) {
      togglePlugPopover(false);
    }
    if (state.openPanel && sidePanel && !sidePanel.classList.contains("hidden") && !sidePanel.contains(e.target) && !e.target.closest("#btn-panel-settings")) {
      closeSidePanelAnimated();
    }
    if (cpPopover && !cpPopover.classList.contains("hidden") && !cpPopover.contains(e.target) && !e.target.closest(".cp-swatch-btn")) {
      cpPopover.classList.add("hidden");
    }
    if (suggestEl && !suggestEl.classList.contains("hidden") && !suggestEl.contains(e.target) && !e.target.closest("#omnibox-wrap")) {
      hideSuggestAnimated(false);
    }
    if (state.passgenOpen && !$("passgen-popover")?.contains(e.target) && !e.target.closest("#btn-plug-passgen,#btn-plug-more")) {
      togglePassgenPopover(false);
    }
  });
  $("btn-incognito").addEventListener("click", () => {
    send({ action: "open_incognito" });
    showToast("Запуск окна Инкогнито...");
  });
  $("btn-panel-settings").addEventListener("click", () => togglePanel("settings"));

  // Default browser offer banner handlers
  const defBanner = $("default-banner");
  const hideDefaultBanner = () => {
    if (defBanner) {
      defBanner.classList.add("hidden");
      requestAnimationFrame(reportLayout);
    }
  };
  $("btn-make-default")?.addEventListener("click", () => {
    send({ action: "set_default_browser" });
    showToast("Открываем настройки Windows...");
  });
  $("btn-default-later")?.addEventListener("click", hideDefaultBanner);
  $("btn-default-never")?.addEventListener("click", () => {
    send({ action: "dismiss_default_prompt" });
    hideDefaultBanner();
  });

  // Top in-app live update banner handlers
  const updBanner = $("update-banner");
  const hideUpdateBanner = () => {
    if (updBanner) {
      updBanner.classList.add("hidden");
      requestAnimationFrame(reportLayout);
    }
  };
  $("btn-upd-install")?.addEventListener("click", () => {
    const btn = $("btn-upd-install");
    const later = $("btn-upd-later");
    if (btn) { btn.disabled = true; btn.textContent = "Скачивание..."; }
    if (later) later.disabled = true;
    $("upd-b-prog-wrap")?.classList.remove("hidden");
    requestAnimationFrame(reportLayout);
    send({ action: "update_download", url: state.updateUrlDl || "" });
  });
  const dismissUpdateBanner = () => {
    hideUpdateBanner();
    send({ action: "update_dismiss", releaseId: state.updateReleaseId || "" });
  };
  $("btn-upd-later")?.addEventListener("click", dismissUpdateBanner);
  $("btn-upd-close")?.addEventListener("click", dismissUpdateBanner);
  $("btn-panel-close").addEventListener("click", () => {
    closeSidePanelAnimated(false);
  });

  $("btn-win-min").addEventListener("click", () => send({ action: "win_min" }));
  $("btn-win-max").addEventListener("click", () => send({ action: "win_max" }));
  $("btn-win-close").addEventListener("click", () => send({ action: "win_close" }));

  // Drag window & Mops logo 10-click easter egg
  const dragBar = $("titlebar-drag");
  if (dragBar) {
    dragBar.addEventListener("mousedown", (e) => {
      if (e.button === 0) send({ action: "win_drag" });
    });
    dragBar.addEventListener("dblclick", () => send({ action: "win_max" }));
  }
  const dragBrand = $("drag-brand");
  if (dragBrand) {
    let brandClicks = 0;
    let brandTimer = 0;
    let brandDragged = false;
    dragBrand.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      brandDragged = false;
      const sx = e.clientX, sy = e.clientY;
      const onMv = (ev) => {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
          brandDragged = true;
          window.removeEventListener("mousemove", onMv);
          window.removeEventListener("mouseup", onUp);
          send({ action: "win_drag" });
        }
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMv);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMv);
      window.addEventListener("mouseup", onUp);
    });
    dragBrand.addEventListener("click", (ev) => {
      if (brandDragged) return;
      dragBrand.classList.remove("is-booped");
      void dragBrand.offsetWidth;
      dragBrand.classList.add("is-booped");
      clearTimeout(dragBrand._boopT);
      dragBrand._boopT = setTimeout(() => dragBrand.classList.remove("is-booped"), 540);
      const r = dragBrand.getBoundingClientRect();
      const glyphs = ["✦", "★", "♥", "✧"];
      for (let i = 0; i < 4; i++) {
        const sp = document.createElement("span");
        sp.className = "pug-spark";
        sp.textContent = glyphs[(brandClicks + i) % glyphs.length];
        sp.style.left = `${ev.clientX || (r.left + r.width * 0.5)}px`;
        sp.style.top = `${ev.clientY || (r.top + r.height * 0.5)}px`;
        const ang = (-135 + i * 70 + (Math.random() - 0.5) * 26) * (Math.PI / 180);
        const dist = 22 + Math.random() * 18;
        sp.style.setProperty("--sx", `${(Math.cos(ang) * dist).toFixed(1)}px`);
        sp.style.setProperty("--sy", `${(Math.sin(ang) * dist).toFixed(1)}px`);
        sp.style.setProperty("--sr", `${Math.round((Math.random() - 0.5) * 44)}deg`);
        document.body.appendChild(sp);
        setTimeout(() => sp.remove(), 700);
      }
      brandClicks++;
      clearTimeout(brandTimer);
      brandTimer = setTimeout(() => { brandClicks = 0; }, 1600);
      if (brandClicks >= 10) {
        brandClicks = 0;
        clearTimeout(brandTimer);
        send({ action: "tab_new", url: "https://www.youtube.com/watch?v=oHg5SJYRHA0", autoplay: true });
      }
    });
  }

  // Native frameless resize handles (all 8 edges & corners)
  document.querySelectorAll(".resize-grip").forEach((grip) => {
    grip.addEventListener("mousedown", (e) => {
      if (e.button === 0) {
        e.preventDefault();
        send({ action: "win_resize", edge: grip.dataset.edge });
      }
    });
  });

  // Omnibox
  const omniboxBox = omnibox.closest(".omnibox");
  const omniboxClearBtn = $("omnibox-clear");
  const omniboxGoBtn = $("omnibox-go");
  function syncOmniboxActions() {
    if (!omniboxBox) return;
    omniboxBox.classList.toggle("has-text", omnibox.value.trim().length > 0);
  }
  omnibox.addEventListener("focus", () => {
    omnibox.select();
    syncOmniboxActions();
    renderSuggestions(false);
  });
  omnibox.addEventListener("input", () => {
    syncOmniboxActions();
    renderSuggestions(false);
  });
  omnibox.addEventListener("blur", () => {
    syncOmniboxActions();
    setTimeout(() => {
      hideSuggestAnimated(false);
    }, 120);
  });
  if (omniboxClearBtn) {
    omniboxClearBtn.addEventListener("mousedown", (e) => e.preventDefault());
    omniboxClearBtn.addEventListener("click", () => {
      omnibox.value = "";
      syncOmniboxActions();
      renderSuggestions(false);
      omnibox.focus();
    });
  }
  if (omniboxGoBtn) {
    omniboxGoBtn.addEventListener("mousedown", (e) => e.preventDefault());
    omniboxGoBtn.addEventListener("click", () => {
      hideSuggestAnimated(true);
      requestAnimationFrame(reportPopover);
      send({ action: "nav_go", url: omnibox.value });
      omnibox.blur();
    });
  }
  omnibox.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && suggestRendered.length > 0 && !suggestEl.classList.contains("hidden")) {
      e.preventDefault();
      suggestSelIdx = (suggestSelIdx + 1) % suggestRendered.length;
      omnibox.value = suggestRendered[suggestSelIdx].url;
      syncOmniboxActions();
      renderSuggestions(true);
      return;
    }
    if (e.key === "ArrowUp" && suggestRendered.length > 0 && !suggestEl.classList.contains("hidden")) {
      e.preventDefault();
      suggestSelIdx = (suggestSelIdx - 1 + suggestRendered.length) % suggestRendered.length;
      omnibox.value = suggestRendered[suggestSelIdx].url;
      syncOmniboxActions();
      renderSuggestions(true);
      return;
    }
    if (e.key === "Enter") {
      hideSuggestAnimated(true);
      requestAnimationFrame(reportPopover);
      send({ action: "nav_go", url: omnibox.value });
      omnibox.blur();
    } else if (e.key === "Escape") {
      hideSuggestAnimated(false);
      omnibox.blur();
      updateToolbar();
    }
  });
  syncOmniboxActions();

  // Find in page (floating capsule)
  let findDebounce = 0;
  function runFind(backward, resetIdx) {
    const q = findInput.value;
    if (!q) {
      if (findCount) findCount.classList.add("hidden");
      send({ action: "find_clear" });
      return;
    }
    send({ action: "find_text", query: q, backward: !!backward, matchCase: !!state.findMatchCase, reset: !!resetIdx });
  }
  function toggleFindBar(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.findOpen;
    state.findOpen = next;
    if (next) {
      closeAllPopovers("find");
      popSlide(findBar, true, { dir: "down", rad: 8, durOpen: 175 });
      findInput.focus();
      findInput.select();
      if (findInput.value) runFind(false, true);
    } else {
      send({ action: "find_clear" });
      if (findCount) findCount.classList.add("hidden");
      popSlide(findBar, false, { dir: "down", rad: 8, durClose: 120 });
    }
    updatePanelButtons();
  }
  $("btn-find-page")?.addEventListener("click", () => toggleFindBar());
  findInput.addEventListener("input", () => {
    clearTimeout(findDebounce);
    findDebounce = setTimeout(() => runFind(false, true), 65);
  });
  findInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runFind(e.shiftKey, false);
    } else if (e.key === "Escape") {
      toggleFindBar(false);
    }
  });
  findCaseBtn?.addEventListener("click", () => {
    state.findMatchCase = !state.findMatchCase;
    findCaseBtn.classList.toggle("active", state.findMatchCase);
    if (findInput.value) runFind(false, true);
  });
  $("btn-find-next").addEventListener("click", () => runFind(false, false));
  $("btn-find-prev").addEventListener("click", () => runFind(true, false));
  $("btn-find-close").addEventListener("click", () => toggleFindBar(false));
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      toggleFindBar(true);
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      const a = document.activeElement;
      const tag = a ? (a.tagName || "").toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !(a && a.isContentEditable)) {
        e.preventDefault();
        send({ action: "tab_reopen_closed" });
      }
    }
  });

  // Tab strip wheel scroll & double-click empty space for New Tab
  tabsH.addEventListener("wheel", (e) => {
    if (e.deltaY !== 0) {
      tabsH.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
  tabsH.addEventListener("dblclick", (e) => {
    if (!e.target.closest(".tab, .tab-group-pill")) send({ action: "tab_new" });
  });

  // Context menus (Tab, Tab Group, Custom Website Menu)
  document.addEventListener("click", (e) => {
    if (ctxMenu && !ctxMenu.contains(e.target) && grpCtx && !grpCtx.contains(e.target) &&
        pageCtx && !pageCtx.contains(e.target) && grpModal && !grpModal.contains(e.target)) {
      closeAllCtxMenus();
    }
  });
  window.addEventListener("blur", () => closeAllCtxMenus(true));
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllCtxMenus();
  });

  ctxMenu.querySelectorAll("button[data-ctx]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const act = btn.dataset.ctx;
      if (act === "group_new") {
        openGroupModal({ mode: "new", tabId: state.ctxTabId });
        return;
      }
      if (act === "group_remove") {
        assignTabToGroup(state.ctxTabId, null);
        closeAllCtxMenus();
        return;
      }
      if (state.ctxTabId >= 0) {
        send({ action: `tab_${act}`, id: state.ctxTabId });
      }
      closeAllCtxMenus();
    });
  });

  grpCtx?.querySelectorAll("button[data-gctx]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const act = btn.dataset.gctx;
      const g = getGroupById(ctxGroupId);
      if (!g) { closeAllCtxMenus(); return; }
      if (act === "newtab") {
        pendingGroupForNewTab = g.id;
        g.collapsed = false;
        send({ action: "tab_new" });
        closeAllCtxMenus();
      } else if (act === "rename") {
        openGroupModal({ mode: "rename", groupId: g.id });
      } else if (act === "toggle") {
        g.collapsed = !g.collapsed;
        saveTabGroups();
        renderTabs();
        closeAllCtxMenus();
      } else if (act === "dissolve") {
        for (const [tid, gid] of tabGroupById.entries()) {
          if (gid === g.id) tabGroupById.delete(tid);
        }
        tabGroupStore.groups = tabGroupStore.groups.filter((x) => x.id !== g.id);
        saveTabGroups();
        renderTabs();
        closeAllCtxMenus();
      } else if (act === "close_all") {
        const ids = state.tabs.filter((t) => tabGroupById.get(t.id) === g.id).map((t) => t.id);
        tabGroupStore.groups = tabGroupStore.groups.filter((x) => x.id !== g.id);
        ids.forEach((id) => {
          tabGroupById.delete(id);
          send({ action: "tab_close", id });
        });
        saveTabGroups();
        closeAllCtxMenus();
      }
    });
  });

  const P_IC = {
    back: '<svg viewBox="0 0 24 24"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>',
    fwd: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>',
    reload: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5"/><path d="M20 4v4.5h-4.5"/></svg>',
    tab: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    bgTab: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="14" height="12" rx="2"/><path d="M7 19h12a2 2 0 0 0 2-2V9"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    cut: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>',
    paste: '<svg viewBox="0 0 24 24"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
    img: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 20h14"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    sel: '<svg viewBox="0 0 24 24"><path d="M4 7V4h3M20 7V4h-3M4 17v3h3M20 17v3h-3"/><rect x="8" y="8" width="8" height="8" rx="1"/></svg>',
    code: '<svg viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
  };

  function openPageCtxMenu(msg) {
    if (!pageCtx) return;
    closeAllCtxMenus(true);
    pageCtx.innerHTML = "";
    const addBtn = (svg, label, kbd, disabled, cmd, value) => {
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = !!disabled;
      b.innerHTML = `${svg}<span></span>${kbd ? `<kbd>${kbd}</kbd>` : ""}`;
      b.querySelector("span").textContent = label;
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeAllCtxMenus();
        send({ action: "page_ctx_cmd", cmd, value: value || "" });
      });
      pageCtx.appendChild(b);
    };
    const addSep = () => {
      if (!pageCtx.lastChild || pageCtx.lastChild.classList?.contains("ctx-sep")) return;
      const s = document.createElement("div");
      s.className = "ctx-sep";
      pageCtx.appendChild(s);
    };

    if (msg.linkUrl) {
      addBtn(P_IC.tab, "Открыть в новой вкладке", "", false, "open_new_tab", msg.linkUrl);
      addBtn(P_IC.bgTab, "Открыть в фоне", "", false, "open_bg_tab", msg.linkUrl);
      addBtn(P_IC.copy, "Копировать ссылку", "", false, "copy_text", msg.linkUrl);
      addSep();
    }
    if (msg.srcUrl && (msg.kind === "image" || msg.kind === "video" || msg.kind === "audio")) {
      const isImg = msg.kind === "image";
      addBtn(P_IC.img, isImg ? "Открыть изображение" : "Открыть медиафайл", "", false, "open_new_tab", msg.srcUrl);
      if (isImg) {
        addBtn(P_IC.copy, "Копировать изображение", "", false, "copy_image", msg.srcUrl);
        addBtn(P_IC.save, "Сохранить изображение…", "", false, "save_image", msg.srcUrl);
        addBtn(P_IC.save, "Сохранить как PNG…", "", false, "save_image_png", msg.srcUrl);
      }
      addBtn(P_IC.copy, isImg ? "Копировать адрес фото" : "Копировать ссылку медиа", "", false, "copy_text", msg.srcUrl);
      addSep();
    }
    if (msg.selection) {
      const short = msg.selection.trim().replace(/\s+/g, " ").slice(0, 20);
      addBtn(P_IC.copy, "Копировать", "Ctrl+C", false, "copy", msg.selection);
      if (short) addBtn(P_IC.search, `Найти «${short}»`, "", false, "search_text", msg.selection.trim());
      addSep();
    }
    if (msg.editable) {
      addBtn(P_IC.cut, "Вырезать", "Ctrl+X", false, "cut", "");
      if (!msg.selection) addBtn(P_IC.copy, "Копировать", "Ctrl+C", false, "copy", "");
      addBtn(P_IC.paste, "Вставить", "Ctrl+V", false, "paste", "");
      addBtn(P_IC.sel, "Выделить всё", "Ctrl+A", false, "select_all", "");
      addSep();
    }

    addBtn(P_IC.back, "Назад", "Alt+←", !msg.canBack, "back", "");
    addBtn(P_IC.fwd, "Вперёд", "Alt+→", !msg.canForward, "forward", "");
    addBtn(P_IC.reload, "Обновить", "Ctrl+R", false, "reload", "");
    addSep();
    addBtn(P_IC.save, "Сохранить страницу…", "Ctrl+S", false, "save_page", "");
    addBtn(P_IC.print, "Печать…", "Ctrl+P", false, "print", "");
    addBtn(P_IC.code, "Просмотреть код", "F12", false, "inspect", "");

    placeFloatingMenu(pageCtx, msg.x || 120, msg.y || 120);
  }

  function toggleBookmarkCurrent() {
    const t = getActiveTab();
    if (!t || !t.url || t.url === NEWTAB_URL) return;
    const idx = state.bookmarks.findIndex((b) => b.url === t.url);
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
      showToast("Удалено из закладок");
    } else {
      state.bookmarks.push({ title: t.title || t.url, url: t.url });
      showToast("Добавлено в закладки");
    }
    saveState();
    renderBookmarksBar();
    updateToolbar();
    if (state.bmOpen) renderBmPopover();
  }

  // Native host events
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener("message", (event) => {
      const msg = event.data;
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case "state_loaded":
          if (msg.data && typeof msg.data === "object") {
            if (msg.data.theme) applyTheme(msg.data.theme, true);
            if (typeof msg.data.verticalTabs === "boolean") state.verticalTabs = msg.data.verticalTabs;
            if (typeof msg.data.showBookmarksBar === "boolean") state.showBookmarksBar = msg.data.showBookmarksBar;
            if (msg.data.searchEngine) state.searchEngine = msg.data.searchEngine;
            if (typeof msg.data.autoSleep === "number") state.autoSleep = msg.data.autoSleep;
            if (typeof msg.data.prewarm === "boolean") state.prewarm = msg.data.prewarm;
            if (Array.isArray(msg.data.bookmarks) && msg.data.bookmarks.length > 0) state.bookmarks = msg.data.bookmarks;
            if (Array.isArray(msg.data.history)) state.history = msg.data.history;
          }
          if (msg.hostConfig && typeof msg.hostConfig === "object") {
            if (typeof msg.hostConfig.winterMode === "boolean") {
              const cur = loadQuickNt();
              if (!!cur.winterMode !== msg.hostConfig.winterMode) {
                cur.winterMode = msg.hostConfig.winterMode;
                try { localStorage.setItem(NT_LAYOUT_KEY, JSON.stringify(cur)); } catch {}
              }
            }
            if (msg.hostConfig.theme) applyTheme(msg.hostConfig.theme, true);
            if (msg.hostConfig.searchEngine) state.searchEngine = msg.hostConfig.searchEngine;
            if (typeof msg.hostConfig.shield === "boolean") {
              state.shieldEnabled = msg.hostConfig.shield;
              shieldBtn.classList.toggle("active", state.shieldEnabled);
            }
            if (typeof msg.hostConfig.autoSleep === "number") state.autoSleep = msg.hostConfig.autoSleep;
            if (typeof msg.hostConfig.prewarm === "boolean") state.prewarm = msg.hostConfig.prewarm;
            if (typeof msg.hostConfig.httpsOnly === "boolean") state.httpsOnly = msg.hostConfig.httpsOnly;
            if (typeof msg.hostConfig.clearOnExit === "boolean") state.clearOnExit = msg.hostConfig.clearOnExit;
            if (typeof msg.hostConfig.alwaysOnTop === "boolean") state.alwaysOnTop = msg.hostConfig.alwaysOnTop;
            if (typeof msg.hostConfig.autoUpdateOnLaunch === "boolean") state.autoUpdateOnLaunch = msg.hostConfig.autoUpdateOnLaunch;
            if (msg.hostConfig.appVersion) state.appVersion = msg.hostConfig.appVersion;
            if (msg.hostConfig.uiLang && window.mopsI18n) {
              window.mopsI18n.setLang(msg.hostConfig.uiLang);
              window.mopsI18n.applyDom(document.body);
            }
            if (typeof msg.hostConfig.updateUrl === "string") state.updateUrl = msg.hostConfig.updateUrl;
            if (msg.hostConfig.incognito === true) {
              state.isIncognito = true;
              document.documentElement.classList.add("incognito");
              const pill = $("incognito-badge");
              if (pill) pill.classList.remove("hidden");
            }
            if (!state.isIncognito && msg.hostConfig.isDefaultBrowser === false && !msg.hostConfig.defaultPromptDismissed && defBanner) {
              defBanner.classList.remove("hidden");
              requestAnimationFrame(reportLayout);
            }
          }
          window.mopsStats?.start(msg.hostConfig);
          renderBookmarksBar();
          applyLayoutMode();
          loadDownloadsLocal();
          break;
        case "default_browser_status":
          if (msg.isDefault) hideDefaultBanner();
          break;
        case "setting_sync":
          if (msg.key === "searchEngine" && typeof msg.value === "string") {
            state.searchEngine = msg.value;
            if (state.openPanel === "settings") renderPanel();
          }
          if (msg.key === "verticalTabs" && typeof msg.value === "boolean") {
            state.verticalTabs = msg.value;
            applyLayoutMode();
          }
          if (msg.key === "showBookmarksBar" && typeof msg.value === "boolean") {
            state.showBookmarksBar = msg.value;
            applyLayoutMode();
          }
          if (msg.key === "autoSleep" && typeof msg.value === "number") state.autoSleep = msg.value;
          if (msg.key === "prewarm" && typeof msg.value === "boolean") state.prewarm = msg.value;
          if (msg.key === "httpsOnly" && typeof msg.value === "boolean") state.httpsOnly = msg.value;
          if (msg.key === "clearOnExit" && typeof msg.value === "boolean") state.clearOnExit = msg.value;
          if (msg.key === "alwaysOnTop" && typeof msg.value === "boolean") state.alwaysOnTop = msg.value;
          if (msg.key === "autoUpdateOnLaunch" && typeof msg.value === "boolean") {
            state.autoUpdateOnLaunch = msg.value;
            if (state.openPanel === "settings" && state.quickView === "updates") renderPanel();
          }
          saveState();
          break;
        case "clear_history_cmd":
          state.history = [];
          saveState();
          if (state.histOpen) renderHistPopover();
          break;
        case "translate_state":
          $("btn-translate")?.classList.toggle("translated", !!msg.translated);
          if (msg.translated && msg.lang) {
            selectedTransLang = msg.lang;
            syncTransUi("Страница переведена", "ok");
          } else {
            syncTransUi(null, "");
          }
          break;
        case "find_result":
          if (findCount) {
            const total = msg.total || 0;
            const cur = msg.current || 0;
            findCount.classList.toggle("hidden", !findInput.value);
            findCount.className = "find-count" + (findInput.value ? (total > 0 ? " ok" : " none") : " hidden");
            findCount.textContent = `${cur} / ${total}`;
            requestAnimationFrame(reportPopover);
          }
          break;

        case "dismiss_popovers":
          dismissAllTransientUi();
          break;

        case "page_context_menu":
          openPageCtxMenu(msg);
          break;

        case "confirm_modal":
          if (typeof openGlassConfirm === "function") openGlassConfirm(msg);
          break;

        case "tab_created":
          if (!state.tabs.some((x) => x.id === msg.id)) {
            state.tabs.push({
              id: msg.id, url: msg.url, title: msg.title || "Новая вкладка", loading: true,
              canBack: false, canForward: false, pinned: false, muted: false,
              audioPlaying: false, suspended: false, blocked: 0, zoom: 1.0
            });
            if (pendingGroupForNewTab && getGroupById(pendingGroupForNewTab)) {
              tabGroupById.set(msg.id, pendingGroupForNewTab);
              pendingGroupForNewTab = null;
              saveTabGroups();
            } else if (msg.url && tabGroupStore.urlMap[msg.url] && getGroupById(tabGroupStore.urlMap[msg.url])) {
              tabGroupById.set(msg.id, tabGroupStore.urlMap[msg.url]);
            }
          }
          if (msg.active) state.activeId = msg.id;
          scheduleUIUpdate();
          break;

        case "tab_activated": {
          closeAllCtxMenus();
          const prevTabId = state.activeId;
          state.activeId = msg.id;
          if (state.chessOpen) syncChessPopoverUi();
          if (prevTabId !== msg.id && !document.documentElement.classList.contains("quiet-ui")) {
            const pIdx = state.tabs.findIndex((x) => x.id === prevTabId);
            const nIdx = state.tabs.findIndex((x) => x.id === msg.id);
            const cls = (nIdx >= pIdx) ? "is-tab-sw-r" : "is-tab-sw-l";
            if (omnibox && document.activeElement !== omnibox) {
              omnibox.classList.remove("is-tab-sw-r", "is-tab-sw-l");
              void omnibox.offsetWidth;
              omnibox.classList.add(cls);
            }
            const pill = (state.verticalTabs ? tabsV : tabsH)?.querySelector(".tab-sliding-pill");
            if (pill) {
              pill.classList.remove("is-sw-pulse");
              void pill.offsetWidth;
              pill.classList.add("is-sw-pulse");
            }
          }
          syncVolUi();
          syncSpdUi();
          scheduleUIUpdate();
          break;
        }

        case "tab_closed":
          closeAllCtxMenus();
          state.tabs = state.tabs.filter((t) => t.id !== msg.id);
          tabGroupById.delete(msg.id);
          tabVolumes.delete(msg.id);
          tabSpeeds.delete(msg.id);
          scheduleUIUpdate();
          break;

        case "tab_update": {
          const t = state.tabs.find((x) => x.id === msg.id);
          const wasLoading = t ? !!t.loading : false;
          if (t) {
            Object.assign(t, {
              url: msg.url, title: msg.title, favicon: msg.favicon,
              loading: msg.loading, canBack: msg.canBack, canForward: msg.canForward,
              pinned: msg.pinned, muted: msg.muted, audioPlaying: msg.audioPlaying,
              suspended: msg.suspended, blocked: msg.blocked, zoom: msg.zoom
            });
            if (wasLoading && !msg.loading && msg.id === state.activeId && msg.url && !msg.url.startsWith("https://aether.local/")) {
              try {
                const h = new URL(msg.url).hostname;
                const autoMap = loadAutoTransHosts();
                if (autoMap[h] && t._autoTransUrl !== msg.url) {
                  t._autoTransUrl = msg.url;
                  send({ action: "translate_page", lang: autoMap[h] });
                }
              } catch {}
              const savedPct = tabVolumes.get(msg.id);
              if (typeof savedPct === "number" && savedPct !== 100 && state.plugins.some((p) => p && p.enabled && p.id === "cat-audio-boost")) {
                send({ action: "plugin_volume", tabId: msg.id, percent: savedPct });
              }
              const savedSpd = tabSpeeds.get(msg.id);
              if (typeof savedSpd === "number" && Math.abs(savedSpd - 1) > 0.001 && state.plugins.some((p) => p && p.enabled && p.id === "cat-vid-speed")) {
                send({ action: "plugin_speed", tabId: msg.id, rate: savedSpd });
              }
            }
          }
          if (typeof msg.totalBlocked === "number") state.totalBlocked = msg.totalBlocked;
          scheduleUIUpdate();
          break;
        }

        case "history_add":
          if (!state.isIncognito && msg.url && (!state.history[0] || state.history[0].url !== msg.url)) {
            state.history.unshift({ url: msg.url, title: msg.title || msg.url, ts: Date.now() });
            state.history = state.history.slice(0, 200);
            saveState();
            if (state.histOpen) renderHistPopover();
          }
          break;

        case "downloads_recent":
          mergeRecentDownloads(msg.items);
          break;

        case "download_update": {
          let item = state.downloads.find((x) => !x.persisted && x.id === msg.id);
          const prevState = item ? item.state : null;
          if (!item) {
            item = {
              id: msg.id,
              name: msg.name || "Файл",
              path: msg.path || "",
              received: msg.received || 0,
              total: typeof msg.total === "number" ? msg.total : -1,
              speed: msg.speed || 0,
              state: msg.state || "in_progress",
              persisted: false
            };
            // Drop any old persisted duplicate with the exact same path
            if (item.path) state.downloads = state.downloads.filter((x) => !(x.persisted && x.path === item.path));
            state.downloads.unshift(item);
          } else {
            Object.assign(item, {
              name: msg.name || item.name,
              path: msg.path || item.path,
              received: msg.received ?? item.received,
              total: typeof msg.total === "number" ? msg.total : item.total,
              speed: msg.speed ?? item.speed,
              state: msg.state || item.state
            });
          }
          syncDlToolbarProgress();
          if (msg.isNew) {
            if (item.state !== "completed") showToast(`Скачивание: ${item.name}`);
            if (!state.dlOpen) toggleFfDownloads(true);
            else renderDownloadsShelf();
          } else if (state.dlOpen && ffDlList) {
            const row = ffDlList.querySelector(`.ff-dl-row[data-dl-id="${item.id}"]`);
            if (row) patchFfDlRow(row, item);
            else renderDownloadsShelf();
          }
          updateDownloadDot();
          if (item.state === "completed" && (msg.isNew || prevState !== "completed")) {
            saveDownloadsLocal();
            showToast(`Скачано: ${item.name}`);
            const dlBtn = $("btn-panel-downloads");
            if (dlBtn) {
              dlBtn.classList.remove("is-dl-done");
              void dlBtn.offsetWidth;
              dlBtn.classList.add("is-dl-done");
              clearTimeout(dlBtn._mopsDoneTid);
              dlBtn._mopsDoneTid = setTimeout(() => dlBtn.classList.remove("is-dl-done"), 2150);
            }
          }
          break;
        }

        case "shield_state":
          state.shieldEnabled = !!msg.enabled;
          state.totalBlocked = msg.totalBlocked || state.totalBlocked;
          updateToolbar();
          if (state.openPanel === "settings") renderPanel();
          showToast(state.shieldEnabled ? "MopsX Shield включён" : "MopsX Shield выключен");
          break;

        case "ext_popup_state":
          state.openExtPopupId = msg.openId || "";
          syncToolBtnActive();
          renderPlugToolbarButtons();
          break;

        case "ext_pin_set":
          if (msg.id) setExtPinned(String(msg.id), !!msg.pinned);
          break;

        case "native_ext_list":
          if (Array.isArray(msg.items)) {
            state.nativeExts = msg.items.filter((e) => e && e.id && !HIDDEN_SYSTEM_EXT_IDS.has(e.id));
            updatePlugBadge();
            if (state.plugOpen) renderPlugPopover();
          }
          break;

        case "plugins_state":
          if (Array.isArray(msg.plugins)) {
            let needsCatalogUpgrade = false;
            const catChess = PLUG_CATALOG.find((c) => c && c.id === "cat-chess-assist");
            const catAudio = PLUG_CATALOG.find((c) => c && c.id === "cat-audio-boost");
            const catYtBar = PLUG_CATALOG.find((c) => c && c.id === "cat-yt-progress");
            const ytbMarkRe = /\/\*MOPSX_YTBAR_CFG\*\/[\s\S]*?\/\*END_MOPSX_YTBAR_CFG\*\/\s*/;
            const synced = msg.plugins.map((pl) => {
              if (pl && pl.id === "cat-chess-assist" && catChess && pl.js !== catChess.js) {
                needsCatalogUpgrade = true;
                return { ...pl, js: catChess.js };
              }
              if (pl && pl.id === "cat-audio-boost" && catAudio && (pl.js !== catAudio.js || pl.name !== catAudio.name)) {
                needsCatalogUpgrade = true;
                return { ...pl, name: catAudio.name, desc: catAudio.desc, js: catAudio.js };
              }
              if (pl && pl.id === "cat-yt-progress" && catYtBar) {
                const curBody = String(pl.js || "").replace(ytbMarkRe, "");
                const catBody = String(catYtBar.js || "").replace(ytbMarkRe, "");
                if (curBody !== catBody) {
                  const hdrMatch = String(pl.js || "").match(ytbMarkRe);
                  const hdr = hdrMatch ? hdrMatch[0] : `/*MOPSX_YTBAR_CFG*/window.__mopsxYtBarCfg=${JSON.stringify(ytbarCfg)};/*END_MOPSX_YTBAR_CFG*/\n`;
                  needsCatalogUpgrade = true;
                  return { ...pl, desc: catYtBar.desc, js: hdr + catBody };
                }
              }
              return pl;
            });
            const prevIds = knownPluginIds;
            const nextIds = new Set(synced.map((p) => p && p.id).filter(Boolean));
            knownPluginIds = nextIds;
            const newlyAdded = prevIds
              ? synced.filter((p) => p && p.id && p.enabled && !prevIds.has(p.id) && PLUG_TOOLBAR_META.some((m) => m.id === p.id))
              : [];
            state.plugins = synced;
            if (needsCatalogUpgrade) {
              savePluginsList(synced);
            }
            updatePlugBadge();
            if (state.plugOpen) renderPlugPopover();
            if (state.chessOpen) syncChessPopoverUi();
            if (state.openPanel === "settings") renderPanel();
            if (newlyAdded.length && activeConfirmId === -1) {
              const np = newlyAdded[0];
              askLocalPinConfirm(
                "Закрепить на панели?",
                `Добавить кнопку «${np.name || np.id}» на верхнюю панель плагинов для быстрого запуска?`,
                "Закрепить",
                "В меню",
                (pin) => {
                  const curLayout = loadPlugTbLayout();
                  const curIds = Array.from(new Set([np.id, ...(curLayout.order || [])]));
                  const nextHidden = pin
                    ? curLayout.hidden.filter((id) => id !== np.id)
                    : Array.from(new Set([...curLayout.hidden, np.id]));
                  savePlugTbLayout({ order: pin ? curIds : curLayout.order, hidden: nextHidden });
                  renderPlugToolbarButtons();
                }
              );
            }
          }
          break;

        case "update_available": {
          state.updateOpen = false;
          state.updateReleaseId = msg.releaseId || msg.version || "";
          state.updateUrlDl = msg.url || "";
          const verTag = msg.version ? ("v" + String(msg.version).replace(/^v/i, "")) : "";
          const titleTxt = msg.title || (verTag ? `Доступно обновление MopsX ${verTag}` : "Доступно обновление MopsX");
          const rawNotes = String(msg.notes || "").replace(/[#*`>\r]+/g, " ").replace(/\s+/g, " ").trim();
          const notesTxt = rawNotes ? rawNotes.slice(0, 120) : "Установите прямо внутри браузера одним нажатием";
          if ($("upd-b-title")) $("upd-b-title").textContent = titleTxt;
          if ($("upd-b-notes")) $("upd-b-notes").textContent = notesTxt;
          $("upd-b-prog-wrap")?.classList.add("hidden");
          if ($("upd-b-bar")) $("upd-b-bar").style.width = "0%";
          if ($("upd-b-pct")) $("upd-b-pct").textContent = "0%";
          if ($("btn-upd-install")) { $("btn-upd-install").disabled = false; $("btn-upd-install").textContent = "Скачать и обновить"; }
          if ($("btn-upd-later")) $("btn-upd-later").disabled = false;
          $("update-banner")?.classList.remove("hidden");
          updateModal?.classList.add("hidden");
          requestAnimationFrame(reportLayout);
          break;
        }

        case "update_progress":
          state.updDownloading = !msg.done;
          if ($("upd-prog-wrap")) $("upd-prog-wrap").classList.remove("hidden");
          if ($("upd-b-prog-wrap") && !$("update-banner")?.classList.contains("hidden")) {
            $("upd-b-prog-wrap").classList.remove("hidden");
          }
          if ($("mini-upd-prog-wrap")) $("mini-upd-prog-wrap").classList.remove("hidden");
          if (typeof msg.percent === "number") {
            state.updPercent = msg.percent;
            if ($("upd-prog-bar")) $("upd-prog-bar").style.width = `${msg.percent}%`;
            if ($("upd-prog-txt")) $("upd-prog-txt").textContent = `${msg.percent}%`;
            if ($("upd-b-bar")) $("upd-b-bar").style.width = `${msg.percent}%`;
            if ($("upd-b-pct")) $("upd-b-pct").textContent = `${msg.percent}%`;
            if ($("btn-upd-install") && !msg.done) $("btn-upd-install").textContent = `Скачивание ${msg.percent}%`;
            if ($("mini-upd-prog-bar")) $("mini-upd-prog-bar").style.width = `${msg.percent}%`;
            if ($("mini-upd-prog-txt")) $("mini-upd-prog-txt").textContent = `${msg.percent}%`;
            if ($("mini-upd-dl-btn") && !msg.done) $("mini-upd-dl-btn").textContent = `Загрузка ${msg.percent}%`;
          }
          if (msg.done) {
            state.updDownloading = false;
            if (msg.ok) {
              if ($("upd-install")) $("upd-install").textContent = "Перезапуск...";
              if ($("btn-upd-install")) $("btn-upd-install").textContent = "Установка...";
              if ($("mini-upd-dl-btn")) $("mini-upd-dl-btn").textContent = "Перезапуск...";
            } else {
              if ($("upd-install")) { $("upd-install").disabled = false; $("upd-install").textContent = "Повторить"; }
              if ($("btn-upd-install")) { $("btn-upd-install").disabled = false; $("btn-upd-install").textContent = "Повторить"; }
              if ($("btn-upd-later")) $("btn-upd-later").disabled = false;
              if ($("mini-upd-dl-btn")) { $("mini-upd-dl-btn").disabled = false; $("mini-upd-dl-btn").textContent = "Повторить"; }
              if ($("upd-later")) $("upd-later").disabled = false;
              showToast(msg.error || "Ошибка обновления");
            }
          }
          requestAnimationFrame(reportPopover);
          break;

        case "omnibox_suggestions":
          if (msg.seq === suggestSeq && Array.isArray(msg.items) && document.activeElement === omnibox) {
            suggestWebItems = msg.items;
            renderSuggestions(true);
          }
          break;

        case "state_reloaded":
          if (msg.data && typeof msg.data === "object") {
            if (msg.data.theme) applyTheme(msg.data.theme, true);
            if (typeof msg.data.verticalTabs === "boolean") state.verticalTabs = msg.data.verticalTabs;
            if (typeof msg.data.showBookmarksBar === "boolean") state.showBookmarksBar = msg.data.showBookmarksBar;
            if (msg.data.searchEngine) state.searchEngine = msg.data.searchEngine;
            if (typeof msg.data.autoSleep === "number") state.autoSleep = msg.data.autoSleep;
            if (typeof msg.data.prewarm === "boolean") state.prewarm = msg.data.prewarm;
            if (Array.isArray(msg.data.bookmarks)) state.bookmarks = msg.data.bookmarks;
            if (Array.isArray(msg.data.history)) state.history = msg.data.history;
            applyLayoutMode();
            updateToolbar();
            if (state.bmOpen) renderBmPopover();
            if (state.histOpen) renderHistPopover();
            if (state.quickView === "analytics") renderPanel();
          }
          break;

        case "imported_data": {
          const seenBm = new Set(state.bookmarks.map((b) => b.url));
          let addBm = 0, addHist = 0, addTop = 0;
          if (Array.isArray(msg.bookmarks)) {
            for (const b of msg.bookmarks) {
              if (b && typeof b.url === "string" && /^https?:\/\//i.test(b.url) && !seenBm.has(b.url)) {
                seenBm.add(b.url);
                state.bookmarks.push({ title: b.title || b.url, url: b.url });
                addBm++;
              }
            }
          }
          const seenH = new Set(state.history.map((h) => h.url));
          if (Array.isArray(msg.history)) {
            for (const h of msg.history) {
              if (h && typeof h.url === "string" && /^https?:\/\//i.test(h.url) && !seenH.has(h.url)) {
                seenH.add(h.url);
                const ts = Number(h.ts) > 1000000000000 ? Number(h.ts) : Date.now();
                state.history.push({ title: h.title || h.url, url: h.url, ts });
                addHist++;
              }
            }
          }
          state.history.sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));
          if (state.history.length > 2500) state.history = state.history.slice(0, 2500);
          if (Array.isArray(msg.topSites) && msg.topSites.length > 0) {
            try {
              const cur = JSON.parse(localStorage.getItem("mopsx_shortcuts_v1") || "[]");
              const sc = Array.isArray(cur) ? cur : [];
              const seenSc = new Set(sc.map((x) => {
                try { return new URL(x.url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return String(x?.url || "").toLowerCase(); }
              }));
              for (const t of msg.topSites) {
                if (!t || typeof t.url !== "string" || !/^https?:\/\//i.test(t.url) || sc.length >= 24) continue;
                let hostKey = t.url.toLowerCase();
                let name = (t.title || "").trim();
                try {
                  const u = new URL(t.url);
                  hostKey = u.hostname.replace(/^www\./, "").toLowerCase();
                  if (!name) name = hostKey;
                } catch {}
                if (seenSc.has(hostKey)) continue;
                seenSc.add(hostKey);
                sc.push({ name: name.slice(0, 36), url: t.url });
                addTop++;
              }
              if (addTop > 0) {
                localStorage.setItem("mopsx_shortcuts_v1", JSON.stringify(sc));
                send({ action: "nt_layout_sync" });
              }
            } catch {}
          }
          saveState();
          updateToolbar();
          if (state.bmOpen) renderBmPopover();
          if (state.histOpen) renderHistPopover();
          if (state.quickView === "analytics") renderPanel();
          const pTxt = Number(msg.profiles) > 0 ? `, ${msg.profiles} проф.` : "";
          const srcName = msg.source === "all" ? "все браузеры" : (msg.source || "браузер");
          const parts = [];
          if (addBm) parts.push(`+${addBm} закладок`);
          if (addHist) parts.push(`+${addHist} истории`);
          if (addTop) parts.push(`+${addTop} ярлыков`);
          showToast(parts.length ? `Импорт (${srcName}${pTxt}): ${parts.join(", ")}` : `Импорт (${srcName}): всё уже перенесено`);
          break;
        }

        case "focus_omnibox":
          omnibox.focus();
          omnibox.select();
          break;

        case "toggle_find":
          toggleFindBar();
          break;

        case "toggle_bookmarks_bar":
          break;

        case "toggle_vertical_tabs":
          state.verticalTabs = !state.verticalTabs;
          saveState();
          applyLayoutMode();
          break;

        case "open_panel":
          togglePanel(msg.panel);
          break;

        case "bookmark_current":
          toggleBookmarkCurrent();
          break;

        case "toast":
          if (msg.text) showToast(msg.text);
          break;

        case "theme_changed": {
          const thLabels = {
            obsidian: "Obsidian Dark", titanium: "Titanium Silk", eclipse: "Solar Eclipse",
            kyoto: "Kyoto Rain", glacial: "Glacial Abyss", monolith: "Basalt Coast",
            nebula: "Deep Violet", matcha: "Moss Shadow"
          };
          const nextTh = msg.theme || "obsidian";
          applyTheme(nextTh, true, !!msg.clearCustomBg);
          saveState();
          if (state.openPanel === "settings") renderPanel();
          showToast(`Тема: ${thLabels[state.theme] || state.theme}`);
          break;
        }
        case "winter_mode_changed": {
          const cur = loadQuickNt();
          cur.winterMode = !!msg.enabled;
          try { localStorage.setItem(NT_LAYOUT_KEY, JSON.stringify(cur)); } catch {}
          applyCustomVisuals();
          if (state.openPanel === "settings") renderPanel();
          showToast(msg.enabled ? "Зимний режим включён" : "Зимний режим выключен");
          break;
        }
        case "nt_layout_changed":
          applyCustomVisuals();
          if (state.openPanel === "settings") renderPanel();
          break;
        case "lang_changed":
          if (msg.lang && window.mopsI18n) {
            window.mopsI18n.setLang(msg.lang);
            window.mopsI18n.applyDom(document.body);
            if (state.openPanel === "settings") renderPanel();
          }
          break;

        case "win_state": {
          const maxBtn = $("btn-win-max");
          if (maxBtn) {
            maxBtn.classList.toggle("is-maximized", !!msg.maximized);
            maxBtn.setAttribute("aria-label", msg.maximized ? "Восстановить" : "Развернуть");
            maxBtn.querySelector(".ic-max")?.classList.toggle("hidden", !!msg.maximized);
            maxBtn.querySelector(".ic-restore")?.classList.toggle("hidden", !msg.maximized);
          }
          document.querySelectorAll(".resize-grip").forEach((g) => {
            g.style.display = msg.maximized ? "none" : "block";
          });
          break;
        }
      }
    });
  }

  // Keep native content & popover bounds synced on resize.
  new ResizeObserver(reportLayout).observe(contentMount);
  const safeReportPop = () => { if (!popAnim.active) reportPopover(); };
  if (bmPopover) new ResizeObserver(safeReportPop).observe(bmPopover);
  if (histPopover) new ResizeObserver(safeReportPop).observe(histPopover);
  if (ffDlPanel) new ResizeObserver(() => { if (state.dlOpen && !popAnim.active) reportPopover(); }).observe(ffDlPanel);
  if (sidePanel) new ResizeObserver(() => { if (state.openPanel && !popAnim.active) reportPopover(); }).observe(sidePanel);
  if (transPopover) new ResizeObserver(safeReportPop).observe(transPopover);
  if (plugPopover) new ResizeObserver(safeReportPop).observe(plugPopover);
  if (updateModal) new ResizeObserver(safeReportPop).observe(updateModal);
  if (ctxMenu) new ResizeObserver(safeReportPop).observe(ctxMenu);
  if (grpCtx) new ResizeObserver(safeReportPop).observe(grpCtx);
  if (pageCtx) new ResizeObserver(safeReportPop).observe(pageCtx);
  if (grpModal) new ResizeObserver(safeReportPop).observe(grpModal);
  window.addEventListener("resize", () => {
    requestAnimationFrame(reportLayout);
    requestAnimationFrame(reportPopover);
  });
  function buildGlassLensMap(w, h, rad, bevel) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const hw = w * 0.5, hh = h * 0.5;
    const bx = Math.max(1, hw - rad), by = Math.max(1, hh - rad);
    const sdRect = (x, y) => {
      const px = Math.abs(x - hw) - bx;
      const py = Math.abs(y - hh) - by;
      return Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - rad;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sd = sdRect(x + 0.5, y + 0.5);
        let vx = 0, vy = 0;
        if (sd <= 0 && -sd < bevel) {
          const mag = Math.pow(1 - (-sd) / bevel, 2.0);
          const gx = sdRect(x + 1.5, y + 0.5) - sdRect(x - 0.5, y + 0.5);
          const gy = sdRect(x + 0.5, y + 1.5) - sdRect(x + 0.5, y - 0.5);
          const len = Math.hypot(gx, gy) || 1;
          vx = -(gx / len) * mag;
          vy = -(gy / len) * mag;
        }
        const idx = (y * w + x) * 4;
        d[idx] = Math.round(128 + vx * 127);
        d[idx + 1] = Math.round(128 + vy * 127);
        d[idx + 2] = 128;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL("image/png");
  }
  (() => {
    const specs = [
      ["img-lg-pill", 520, 40, 20, 12],
      ["img-lg-tab", 200, 34, 13, 10],
      ["img-lg-card", 340, 380, 22, 18],
      ["img-lg-chip", 84, 84, 22, 14]
    ];
    for (const [id, w, h, r, b] of specs) {
      const el = document.getElementById(id);
      if (el) el.setAttribute("href", buildGlassLensMap(w, h, r, b));
    }
  })();

  window.addEventListener("mousemove", (e) => {
    if (!document.documentElement.classList.contains("liquid-glass")) return;
    const st = document.documentElement.style;
    st.setProperty("--lg-mx", `${e.clientX}px`);
    st.setProperty("--lg-my", `${e.clientY}px`);
    const dx = (e.clientX / Math.max(1, window.innerWidth)) - 0.5;
    const dy = (e.clientY / Math.max(1, window.innerHeight)) - 0.5;
    st.setProperty("--lg-angle", `${(134 + dx * 28 - dy * 18).toFixed(1)}deg`);
  }, { passive: true });

  // Tactile pointer-tracked button spotlight & click flash (zero DOM nodes allocated)
  // Audio synthesis lives in ui-sounds.js (per-theme palettes, OFF by default)
  const TACTILE_SEL = [
    ".icon-btn", ".win-orb", ".shield-pill", ".omnibox-act-btn",
    ".menu-qtile", ".menu-item-row", ".ctx-menu button",
    ".dl-btn", ".panel-btn", ".def-btn-primary", ".def-btn-ghost",
    ".def-btn-close", ".side-new-tab", ".ff-case",
    ".trp-btn-main", ".trp-btn-ghost", ".plug-install-btn", ".plug-store-foot-btn"
  ].join(",");

  let lastTactile = null;
  let lastTactileRect = null;
  let pendingBx = 0, pendingBy = 0, tactileRaf = 0;
  const resetTactileRect = () => { lastTactileRect = null; };
  window.addEventListener("resize", resetTactileRect, { passive: true });
  window.addEventListener("scroll", resetTactileRect, { passive: true, capture: true });
  document.addEventListener("pointermove", (e) => {
    const el = e.target && e.target.closest ? e.target.closest(TACTILE_SEL) : null;
    if (!el || el.disabled) { lastTactile = null; lastTactileRect = null; return; }
    if (el !== lastTactile || !lastTactileRect) {
      lastTactile = el;
      lastTactileRect = el.getBoundingClientRect();
    }
    const r = lastTactileRect;
    if (r.width <= 0 || r.height <= 0) return;
    pendingBx = ((e.clientX - r.left) / r.width * 100);
    pendingBy = ((e.clientY - r.top) / r.height * 100);
    if (!tactileRaf) {
      tactileRaf = requestAnimationFrame(() => {
        tactileRaf = 0;
        if (lastTactile) {
          lastTactile.style.setProperty("--bx", `${pendingBx.toFixed(1)}%`);
          lastTactile.style.setProperty("--by", `${pendingBy.toFixed(1)}%`);
        }
      });
    }
  }, { passive: true });
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const el = e.target && e.target.closest ? e.target.closest(TACTILE_SEL) : null;
    if (!el || el.disabled) return;
    if (el !== lastTactile || !lastTactileRect) {
      lastTactile = el;
      lastTactileRect = el.getBoundingClientRect();
    }
    const r = lastTactileRect;
    if (r.width > 0 && r.height > 0) {
      el.style.setProperty("--bx", `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`);
      el.style.setProperty("--by", `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`);
    }
    el.classList.remove("is-clicked");
    void el.offsetWidth;
    el.classList.add("is-clicked");
    clearTimeout(el._mopsFlashTid);
    el._mopsFlashTid = setTimeout(() => { el.classList.remove("is-clicked"); }, 380);
  }, { passive: true });

  window.addEventListener("storage", (e) => {
    if (e.key === "mopsx_theme_cache" && e.newValue) {
      applyTheme(e.newValue, true, false);
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === CUSTOM_BG_KEY || e.key === NT_LAYOUT_KEY) {
      applyCustomVisuals();
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === SHAPE_KEY) {
      applyUiShape(e.newValue || "soft");
      requestAnimationFrame(() => syncTabSlidingPill(state.verticalTabs ? tabsV : tabsH));
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === SITE_COLOR_KEY || e.key === DYN_ACCENT_KEY) {
      applySiteAccent(getActiveTab()?.url || "");
      if (e.key === SITE_COLOR_KEY && state.openPanel === "settings") renderPanel();
    } else if (e.key === FONT_KEY) {
      applyUiFont(e.newValue || "default");
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === GLASS_OP_KEY || e.key === GLASS_BLUR_KEY) {
      applyGlassSettings();
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === "mopsx_trans_lang" && e.newValue) {
      selectedTransLang = e.newValue;
    } else if (e.key === "mopsx_ai_provider" && e.newValue) {
      if (typeof AI_PROVIDERS === "object" && AI_PROVIDERS[e.newValue]) {
        aiProvider = e.newValue;
        if (typeof syncAiProvBtns === "function") syncAiProvBtns();
      }
    } else if (e.key === "mopsx_fx_from" && e.newValue) {
      if (typeof FX_CODES !== "undefined" && FX_CODES.has(e.newValue)) {
        fxFrom = e.newValue;
        if (typeof updateCurrView === "function") updateCurrView();
      }
    } else if (e.key === "mopsx_fx_to" && e.newValue) {
      if (typeof FX_CODES !== "undefined" && FX_CODES.has(e.newValue)) {
        fxTo = e.newValue;
        if (typeof updateCurrView === "function") updateCurrView();
      }
    }
  });
  // Global Winter Mode snow across browser chrome
  var syncGlobalSnow = window.createMopsSnow
    ? window.createMopsSnow($("global-snow-canvas"), () => !!loadQuickNt().winterMode, { count: 78 })
    : () => {};

  // Custom Frosted Glass Confirm Modal (replaces white Windows MessageBoxW)
  const confirmModalEl = $("confirm-modal");
  if (confirmModalEl) new ResizeObserver(() => { if (!popAnim.active) reportPopover(); }).observe(confirmModalEl);
  const feedbackModalEl = $("feedback-modal");
  if (feedbackModalEl) new ResizeObserver(() => { if (!popAnim.active) reportPopover(); }).observe(feedbackModalEl);
  const calcPopoverEl = $("calc-popover");
  const currPopoverEl = $("curr-popover");
  const volPopoverEl = $("vol-popover");
  const spdPopoverEl = $("spd-popover");
  const ytbarPopoverEl = $("ytbar-popover");
  const aiPopoverEl = $("ai-popover");
  const chessPopoverEl = $("chess-popover");
  const inboxPopoverEl = $("inbox-popover");
  const plugMorePopoverEl = $("plug-more-popover");
  const plugToolbarSlot = $("plug-toolbar-slot");
  let activeConfirmId = -1;

  function resolveGlassConfirm(ok) {
    if (activeConfirmId === -1) return;
    const cid = activeConfirmId;
    activeConfirmId = -1;
    if (localConfirmCbs.has(cid)) {
      const fn = localConfirmCbs.get(cid);
      localConfirmCbs.delete(cid);
      popSlide(confirmModalEl, false, { dir: "center", rad: 16, baseTransform: "translate(-50%, -50%)", durClose: 145 });
      if (typeof fn === "function") fn(!!ok);
      return;
    }
    send({ action: "confirm_reply", id: cid, ok: !!ok });
    popSlide(confirmModalEl, false, { dir: "center", rad: 16, baseTransform: "translate(-50%, -50%)", durClose: 145 });
  }
  function openGlassConfirm(msg) {
    if (!confirmModalEl) {
      if (!localConfirmCbs.has(msg.id)) send({ action: "confirm_reply", id: msg.id, ok: false });
      return;
    }
    if (activeConfirmId !== -1) resolveGlassConfirm(false);
    activeConfirmId = Number(msg.id);
    const kind = msg.kind === "perm" ? "perm" : "warn";
    const ic = $("cfm-ic");
    if (ic) {
      ic.className = "cfm-ic " + kind;
      ic.innerHTML = kind === "perm"
        ? '<svg viewBox="0 0 24 24"><path d="M12 2.8l7.5 3.2v5.4c0 4.6-3.1 8.3-7.5 9.8-4.4-1.5-7.5-5.2-7.5-9.8V6L12 2.8z"/><path d="M9.3 12l1.9 1.9 3.6-3.8"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/></svg>';
    }
    confirmModalEl.classList.toggle("is-warn", kind === "warn");
    confirmModalEl.classList.toggle("is-perm", kind === "perm");
    if ($("cfm-title")) $("cfm-title").textContent = msg.title || "Подтверждение";
    if ($("cfm-tag")) $("cfm-tag").textContent = msg.sub || "MopsX";
    const fileRow = $("cfm-file");
    if (fileRow) {
      if (msg.file) {
        if ($("cfm-ext")) $("cfm-ext").textContent = (msg.ext || "FILE").slice(0, 6);
        const fnEl = $("cfm-fname");
        if (fnEl) {
          fnEl.textContent = msg.file;
          fnEl.title = msg.file;
        }
        fileRow.classList.remove("hidden");
      } else {
        fileRow.classList.add("hidden");
      }
    }
    const bodyEl = $("cfm-body");
    if (bodyEl) {
      const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      let raw = String(msg.body || "");
      let qLine = "";
      const qIdx = raw.lastIndexOf(". ");
      if (qIdx > 0 && raw.trim().endsWith("?")) {
        qLine = raw.slice(qIdx + 2).trim();
        raw = raw.slice(0, qIdx + 1).trim();
      }
      bodyEl.innerHTML = esc(raw) + (qLine ? `<span class="cfm-q">${esc(qLine)}</span>` : "");
    }
    if ($("cfm-ok")) $("cfm-ok").textContent = msg.okLabel || "Продолжить";
    if ($("cfm-cancel")) $("cfm-cancel").textContent = msg.cancelLabel || "Отмена";
    closeAllPopovers("__ctx__");
    closeAllCtxMenus(true);
    popSlide(confirmModalEl, true, { dir: "center", rad: 16, baseTransform: "translate(-50%, -50%)", durOpen: 220 });
    $("cfm-cancel")?.focus();
  }
  $("cfm-ok")?.addEventListener("click", () => resolveGlassConfirm(true));
  $("cfm-cancel")?.addEventListener("click", () => resolveGlassConfirm(false));
  $("cfm-x")?.addEventListener("click", () => resolveGlassConfirm(false));
  window.addEventListener("keydown", (e) => {
    if (activeConfirmId === -1) return;
    if (e.key === "Escape") { e.preventDefault(); resolveGlassConfirm(false); }
    else if (e.key === "Enter") { e.preventDefault(); resolveGlassConfirm(true); }
  });

  // Safe recursive-descent math evaluator (zero eval / Function)
  function evalMathExpr(raw) {
    const src = String(raw || "").replace(/\s+/g, "").replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
    if (!src || src.length > 120) return null;
    let i = 0;
    const parseExpr = () => {
      let v = parseTerm();
      while (i < src.length && (src[i] === "+" || src[i] === "-")) {
        const op = src[i++];
        const r = parseTerm();
        v = op === "+" ? v + r : v - r;
      }
      return v;
    };
    const parseTerm = () => {
      let v = parsePow();
      while (i < src.length && (src[i] === "*" || src[i] === "/" || src[i] === "%")) {
        const op = src[i++];
        const r = parsePow();
        if (op === "*") v *= r;
        else if (op === "/") v = r === 0 ? NaN : v / r;
        else v = r === 0 ? NaN : v % r;
      }
      return v;
    };
    const parsePow = () => {
      let base = parseUnary();
      if (i < src.length && src[i] === "^") {
        i++;
        base = Math.pow(base, parsePow());
      }
      return base;
    };
    const parseUnary = () => {
      if (src[i] === "+") { i++; return parseUnary(); }
      if (src[i] === "-") { i++; return -parseUnary(); }
      return parsePrimary();
    };
    const parsePrimary = () => {
      if (src[i] === "(") {
        i++;
        const v = parseExpr();
        if (src[i] === ")") i++;
        return v;
      }
      const start = i;
      while (i < src.length && ((src[i] >= "0" && src[i] <= "9") || src[i] === ".")) i++;
      if (i === start) return NaN;
      return Number(src.slice(start, i));
    };
    const val = parseExpr();
    if (i !== src.length || !Number.isFinite(val)) return null;
    return val;
  }
  function fmtNum(n) {
    if (!Number.isFinite(n)) return "Ошибка";
    const r = Math.abs(n) < 1e-12 ? 0 : n;
    return Number(r.toPrecision(12)).toString();
  }

  // Toolbar Plugin Shortcut Buttons (left of Extensions icon) + Calculator & Currency popovers
  function placeToolPopover(popEl, anchorBtn) {
    if (!popEl || !anchorBtn) return;
    const r = anchorBtn.getBoundingClientRect();
    const w = popEl.offsetWidth || 280;
    const leftPx = Math.max(12, Math.min(window.innerWidth - w - 12, Math.round(r.left)));
    popEl.style.left = `${leftPx}px`;
    popEl.style.right = "auto";
  }
  function toggleCalcPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.calcOpen;
    state.calcOpen = next;
    if (calcPopoverEl) {
      if (next) {
        closeAllPopovers("calc");
        calcPopoverEl.classList.remove("hidden");
        placeToolPopover(calcPopoverEl, $("btn-plug-calc") || $("btn-panel-plugins"));
        popSlide(calcPopoverEl, true, { dir: "down", rad: 15, durOpen: 210 });
        $("calc-expr")?.focus();
      } else {
        popSlide(calcPopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  function toggleCurrPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.currOpen;
    state.currOpen = next;
    if (currPopoverEl) {
      if (next) {
        closeAllPopovers("curr");
        currPopoverEl.classList.remove("hidden");
        placeToolPopover(currPopoverEl, $("btn-plug-curr") || $("btn-panel-plugins"));
        if (typeof ensureFxRates === "function") ensureFxRates(false);
        popSlide(currPopoverEl, true, { dir: "down", rad: 15, durOpen: 210 });
        $("curr-amt")?.focus();
      } else {
        popSlide(currPopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  const tabVolumes = new Map();
  let volLastNonZero = 100;
  function getActiveVolPct() {
    const t = getActiveTab();
    return (t && tabVolumes.has(t.id)) ? tabVolumes.get(t.id) : 100;
  }
  function syncVolBadge(btn) {
    if (!btn) btn = $("btn-plug-gain");
    if (!btn) return;
    const pct = getActiveVolPct();
    let dot = btn.querySelector(".ptb-vol-dot");
    if (pct === 100) {
      if (dot) dot.remove();
      return;
    }
    if (!dot) {
      dot = document.createElement("span");
      dot.className = "ptb-vol-dot";
      btn.appendChild(dot);
    }
    dot.textContent = pct === 0 ? "0" : (pct >= 100 && pct % 100 === 0 ? `${pct / 100}x` : `${pct}`);
  }
  function syncVolUi() {
    const pct = getActiveVolPct();
    const slider = $("vol-slider");
    const pill = $("vol-pct-pill");
    const hint = $("vol-hint");
    const icOn = $("vol-ic-on");
    const icOff = $("vol-ic-off");
    if (slider) {
      slider.value = String(pct);
      slider.style.setProperty("--vol-fill", `${(pct / 600) * 100}%`);
    }
    if (pill) {
      pill.textContent = `${pct}%`;
      pill.classList.toggle("is-muted", pct === 0);
      pill.classList.toggle("is-high", pct > 250 && pct < 500);
      pill.classList.toggle("is-max", pct >= 500);
    }
    if (hint) {
      hint.textContent = pct === 0
        ? "Звук вкладки заглушён"
        : pct > 100
          ? `Усиление ${(pct / 100).toFixed(pct % 100 === 0 ? 0 : 1)}x · лимитер активен`
          : "Нормальная громкость · Alt+↑ / ↓";
    }
    if (icOn && icOff) {
      icOn.classList.toggle("hidden", pct === 0);
      icOff.classList.toggle("hidden", pct !== 0);
    }
    document.querySelectorAll("#vol-presets .vol-preset").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.v) === pct);
    });
    syncVolBadge();
  }
  function setTabVolume(rawPct, sendNative = true) {
    const t = getActiveTab();
    if (!t) return;
    const pct = Math.max(0, Math.min(600, Math.round(Number(rawPct) || 0)));
    if (pct > 0) volLastNonZero = pct;
    tabVolumes.set(t.id, pct);
    syncVolUi();
    if (sendNative) {
      send({ action: "plugin_volume", tabId: t.id, percent: pct });
    }
  }
  function toggleVolPopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.volOpen;
    state.volOpen = next;
    if (volPopoverEl) {
      if (next) {
        closeAllPopovers("vol");
        syncVolUi();
        volPopoverEl.classList.remove("hidden");
        placeToolPopover(volPopoverEl, anchorBtn || $("btn-plug-gain") || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(volPopoverEl, true, { dir: "down", rad: 15, durOpen: 205 });
      } else {
        popSlide(volPopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  const tabSpeeds = new Map();
  function fmtSpd(r) {
    const n = Math.round(Number(r || 1) * 100) / 100;
    return `${n.toFixed(2).replace(/\.?0+$/, "")}x`;
  }
  function getActiveSpeed() {
    const t = getActiveTab();
    return (t && tabSpeeds.has(t.id)) ? tabSpeeds.get(t.id) : 1;
  }
  function syncSpdBadge(btn) {
    if (!btn) btn = $("btn-plug-spd");
    if (!btn) return;
    const rate = getActiveSpeed();
    let dot = btn.querySelector(".ptb-spd-dot");
    if (Math.abs(rate - 1) < 0.001) {
      if (dot) dot.remove();
      return;
    }
    if (!dot) {
      dot = document.createElement("span");
      dot.className = "ptb-spd-dot";
      btn.appendChild(dot);
    }
    dot.textContent = rate.toFixed(2).replace(/\.?0+$/, "");
  }
  function syncSpdUi() {
    const rate = getActiveSpeed();
    const slider = $("spd-slider");
    const pill = $("spd-val-pill");
    const hint = $("spd-hint");
    if (slider) {
      slider.value = String(rate);
      const pct = ((rate - 0.25) / (4 - 0.25)) * 100;
      slider.style.setProperty("--vol-fill", `${Math.max(0, Math.min(100, pct))}%`);
    }
    if (pill) {
      pill.textContent = fmtSpd(rate);
      pill.classList.toggle("is-slow", rate < 0.99);
      pill.classList.toggle("is-fast", rate > 1.01);
    }
    if (hint) {
      hint.textContent = Math.abs(rate - 1) < 0.001
        ? "Обычная скорость · клавиши [ / ] и \\"
        : rate < 1
          ? `Замедление ${fmtSpd(rate)} · сброс на \\`
          : `Ускорение ${fmtSpd(rate)} · сброс на \\`;
    }
    document.querySelectorAll("#spd-presets .vol-preset").forEach((b) => {
      b.classList.toggle("active", Math.abs(Number(b.dataset.s) - rate) < 0.01);
    });
    syncSpdBadge();
  }
  function setTabSpeed(rawRate, sendNative = true) {
    const t = getActiveTab();
    if (!t) return;
    const clamped = Math.max(0.25, Math.min(4, Math.round(Number(rawRate || 1) * 20) / 20));
    tabSpeeds.set(t.id, clamped);
    syncSpdUi();
    if (sendNative) {
      send({ action: "plugin_speed", tabId: t.id, rate: clamped });
    }
  }
  function toggleSpdPopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.spdOpen;
    state.spdOpen = next;
    if (spdPopoverEl) {
      if (next) {
        closeAllPopovers("spd");
        syncSpdUi();
        spdPopoverEl.classList.remove("hidden");
        placeToolPopover(spdPopoverEl, anchorBtn || $("btn-plug-spd") || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(spdPopoverEl, true, { dir: "down", rad: 15, durOpen: 205 });
      } else {
        popSlide(spdPopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  function toggleAiPopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.aiOpen;
    state.aiOpen = next;
    if (aiPopoverEl) {
      if (next) {
        closeAllPopovers("ai");
        aiPopoverEl.classList.remove("hidden");
        placeToolPopover(aiPopoverEl, anchorBtn || $("btn-plug-ai") || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(aiPopoverEl, true, { dir: "down", rad: 15, durOpen: 215 });
        $("ai-prompt")?.focus();
      } else {
        popSlide(aiPopoverEl, false, { dir: "down", rad: 15, durClose: 145 });
      }
    }
    syncToolBtnActive();
  }
  function syncChessPopoverUi() {
    const chk = $("chess-enabled-chk");
    const lbl = $("chess-status-lbl");
    const hudBtn = $("chess-toggle-hud");
    const desc = $("chess-pop-desc");
    const pl = state.plugins.find((p) => p && p.id === "cat-chess-assist");
    const isOn = !!(pl && pl.enabled);
    if (chk) {
      chk.checked = isOn;
      chk.closest(".switch")?.classList.toggle("on", isOn);
    }
    if (lbl) {
      lbl.textContent = isOn ? "Включён" : "Выключен";
      lbl.classList.toggle("on", isOn);
      lbl.classList.toggle("off", !isOn);
    }
    const h = getActiveHost();
    const onChess = h === "chess.com" || h.endsWith(".chess.com") || h === "lichess.org" || h.endsWith(".lichess.org");
    if (hudBtn) {
      hudBtn.disabled = !isOn || !onChess;
      hudBtn.textContent = onChess ? "Показать / скрыть панель на доске" : "Откройте Chess.com или Lichess";
    }
    if (desc) {
      desc.textContent = !isOn
        ? "Плагин выключен — включите переключатель выше, чтобы он заработал на chess.com и lichess.org."
        : onChess
          ? "Доска обнаружена — можно мгновенно скрыть или показать панель анализа."
          : "На chess.com и lichess.org управляет панелью анализа и стрелками поверх доски.";
    }
  }
  function toggleChessPopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.chessOpen;
    state.chessOpen = next;
    if (chessPopoverEl) {
      if (next) {
        closeAllPopovers("chess");
        syncChessPopoverUi();
        chessPopoverEl.classList.remove("hidden");
        placeToolPopover(chessPopoverEl, anchorBtn || $("btn-plug-chess") || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(chessPopoverEl, true, { dir: "down", rad: 15, durOpen: 215 });
      } else {
        popSlide(chessPopoverEl, false, { dir: "down", rad: 15, durClose: 145 });
      }
    }
    syncToolBtnActive();
  }
  function togglePlugMorePopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.plugMoreOpen;
    state.plugMoreOpen = next;
    if (plugMorePopoverEl) {
      if (next) {
        closeAllPopovers("plugMore");
        plugMorePopoverEl.classList.remove("hidden");
        placeToolPopover(plugMorePopoverEl, anchorBtn || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(plugMorePopoverEl, true, { dir: "down", rad: 15, durOpen: 205 });
      } else {
        popSlide(plugMorePopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  function syncToolBtnActive() {
    $("btn-plug-calc")?.classList.toggle("active", !!state.calcOpen);
    $("btn-plug-curr")?.classList.toggle("active", !!state.currOpen);
    $("btn-plug-passgen")?.classList.toggle("active", !!state.passgenOpen);
    $("btn-plug-gain")?.classList.toggle("active", !!state.volOpen);
    $("btn-plug-spd")?.classList.toggle("active", !!state.spdOpen);
    $("btn-plug-ytbar")?.classList.toggle("active", !!state.ytbarOpen);
    $("btn-plug-ai")?.classList.toggle("active", !!state.aiOpen);
    $("btn-plug-chess")?.classList.toggle("active", !!state.chessOpen);
    $("btn-panel-inbox")?.classList.toggle("active", !!state.inboxOpen);
    $("btn-plug-more")?.classList.toggle("active", !!state.plugMoreOpen);
  }
  const PLUG_TOOLBAR_META = [
    { id: "cat-audio-boost",   btnId: "btn-plug-gain",   title: "Усилитель звука (0–600%)", kind: "vol" },
    { id: "cat-ai-assist",     btnId: "btn-plug-ai",     title: "ИИ-Ассистент",        kind: "ai" },
    { id: "cat-chess-assist",  btnId: "btn-plug-chess",  title: "Chess Ассистент",     kind: "chess" },
    { id: "cat-calculator",    btnId: "btn-plug-calc",   title: "Калькулятор",         kind: "calc" },
    { id: "cat-currency",      btnId: "btn-plug-curr",   title: "Конвертер валют",     kind: "curr" },
    { id: "cat-pass-gen",      btnId: "btn-plug-passgen",title: "Генератор паролей",   kind: "passgen" },
    { id: "cat-pomodoro",      btnId: "btn-plug-pomo",   title: "Фокус-таймер 25 мин", kind: "trigger" },
    { id: "cat-pip-video",     btnId: "btn-plug-pip",    title: "Картинка в картинке", kind: "trigger" },
    { id: "cat-vid-speed",     btnId: "btn-plug-spd",    title: "Скорость видео",      kind: "spd" },
    { id: "cat-yt-progress",   btnId: "btn-plug-ytbar",  title: "Ползунок YouTube",    kind: "ytbar" },
    { id: "cat-yt-frame-shot", btnId: "btn-plug-shot",   title: "Скриншот кадра PNG",  kind: "trigger" },
    { id: "cat-media-loop",    btnId: "btn-plug-loop",   title: "Повтор отрезка A–B",  kind: "trigger" },
    { id: "cat-color-picker",  btnId: "btn-plug-pick",   title: "Пипетка цвета",       kind: "trigger" },
    { id: "cat-word-counter",  btnId: "btn-plug-words",  title: "Счётчик слов",        kind: "trigger" },
    { id: "cat-focus-read",    btnId: "btn-plug-read",   title: "Режим чтения",        kind: "trigger" },
    { id: "cat-clean-print",   btnId: "btn-plug-print",  title: "Чистая печать / PDF", kind: "trigger" },
    { id: "cat-unlock-scroll", btnId: "btn-plug-scroll", title: "Разблокировать скролл", kind: "trigger" }
  ];
  const PLUG_TB_LAYOUT_KEY = "mopsx_plug_tb_layout_v1";
  const PLUG_TB_MAX_INLINE = 10;
  let plugTbLayoutCache = null;
  let plugDragId = null;
  function loadPlugTbLayout() {
    if (plugTbLayoutCache) return plugTbLayoutCache;
    let order = [];
    let hidden = [];
    try {
      const raw = JSON.parse(localStorage.getItem(PLUG_TB_LAYOUT_KEY) || "null");
      if (raw && Array.isArray(raw.order)) order = raw.order.filter((x) => typeof x === "string");
      if (raw && Array.isArray(raw.hidden)) hidden = raw.hidden.filter((x) => typeof x === "string");
    } catch {}
    plugTbLayoutCache = { order, hidden };
    return plugTbLayoutCache;
  }
  function savePlugTbLayout(next) {
    plugTbLayoutCache = {
      order: Array.from(new Set(next.order || [])),
      hidden: Array.from(new Set(next.hidden || []))
    };
    try { localStorage.setItem(PLUG_TB_LAYOUT_KEY, JSON.stringify(plugTbLayoutCache)); } catch {}
  }
  function resetPlugTbLayout() {
    plugTbLayoutCache = { order: [], hidden: [] };
    try { localStorage.removeItem(PLUG_TB_LAYOUT_KEY); } catch {}
    renderPlugToolbarButtons();
    showToast("Порядок кнопок сброшен");
  }
  function getOrderedPlugItems(enabledSet) {
    const layout = loadPlugTbLayout();
    const enabled = PLUG_TOOLBAR_META.filter((m) => enabledSet.has(m.id));
    const idxMap = new Map();
    layout.order.forEach((id, i) => idxMap.set(id, i));
    enabled.sort((a, b) => {
      const ia = idxMap.has(a.id) ? idxMap.get(a.id) : 10000 + PLUG_TOOLBAR_META.indexOf(a);
      const ib = idxMap.has(b.id) ? idxMap.get(b.id) : 10000 + PLUG_TOOLBAR_META.indexOf(b);
      return ia - ib;
    });
    return enabled;
  }
  function commitPlugOrder(orderedEnabledIds, hiddenList) {
    const prev = loadPlugTbLayout();
    const keepRest = prev.order.filter((id) => !orderedEnabledIds.includes(id));
    savePlugTbLayout({
      order: [...orderedEnabledIds, ...keepRest],
      hidden: hiddenList !== undefined ? hiddenList : prev.hidden
    });
  }
  const pausedPlugTabs = new Set();
  function triggerPlugToolbarItem(meta, anchorEl) {
    if (!meta) return;
    if (meta.kind === "calc") { toggleCalcPopover(undefined); return; }
    if (meta.kind === "curr") { toggleCurrPopover(undefined); return; }
    if (meta.kind === "passgen") { togglePassgenPopover(undefined, anchorEl); return; }
    if (meta.kind === "vol") { toggleVolPopover(undefined, anchorEl); return; }
    if (meta.kind === "spd") { toggleSpdPopover(undefined, anchorEl); return; }
    if (meta.kind === "ytbar") { toggleYtbarPopover(undefined, anchorEl); return; }
    if (meta.kind === "ai") { toggleAiPopover(undefined, anchorEl); return; }
    if (meta.kind === "chess") {
      toggleChessPopover(undefined, anchorEl);
      return;
    }
    if (meta.kind === "css-toggle") {
      const t = getActiveTab();
      if (!t || !t.url || t.url.startsWith("https://aether.local/")) {
        showToast("Откройте сайт для работы плагина");
        return;
      }
      const pk = `${t.id}:${meta.id}`;
      const paused = !pausedPlugTabs.has(pk);
      if (paused) pausedPlugTabs.add(pk);
      else pausedPlugTabs.delete(pk);
      send({ action: "plugin_trigger", id: meta.id });
      renderPlugToolbarButtons();
      showToast(paused ? `${meta.title}: пауза на вкладке` : `${meta.title}: включён`);
      return;
    }
    send({ action: "plugin_trigger", id: meta.id });
  }
  function clearPlugDropClasses() {
    plugToolbarSlot?.querySelectorAll(".plug-tb-btn").forEach((el) => {
      el.classList.remove("is-drop-before", "is-drop-after", "is-dragging");
    });
  }
  function renderPlugToolbarButtons() {
    if (!plugToolbarSlot) return;
    const enabledSet = new Set(state.plugins.filter((p) => p && p.enabled && p.id).map((p) => p.id));
    const ordered = getOrderedPlugItems(enabledSet);
    const layout = loadPlugTbLayout();
    const hiddenSet = new Set(layout.hidden);
    if (!enabledSet.has("cat-calculator") && state.calcOpen) toggleCalcPopover(false);
    if (!enabledSet.has("cat-currency") && state.currOpen) toggleCurrPopover(false);
    if (!enabledSet.has("cat-pass-gen") && state.passgenOpen) togglePassgenPopover(false);
    if (!enabledSet.has("cat-audio-boost") && state.volOpen) toggleVolPopover(false);
    if (!enabledSet.has("cat-vid-speed") && state.spdOpen) toggleSpdPopover(false);
    if (!enabledSet.has("cat-yt-progress") && state.ytbarOpen) toggleYtbarPopover(false);
    if (!enabledSet.has("cat-ai-assist") && state.aiOpen) toggleAiPopover(false);
    if (!enabledSet.has("cat-chess-assist") && state.chessOpen) syncChessPopoverUi();
    const visibleCandidates = ordered.filter((m) => !hiddenSet.has(m.id));
    const inlineItems = visibleCandidates.slice(0, PLUG_TB_MAX_INLINE);
    const inlineIds = new Set(inlineItems.map((m) => m.id));
    const overflowItems = visibleCandidates.slice(PLUG_TB_MAX_INLINE);
    const unpinnedItems = ordered.filter((m) => hiddenSet.has(m.id));
    const menuItems = [...overflowItems, ...unpinnedItems];
    if (!ordered.length && state.plugMoreOpen) togglePlugMorePopover(false);
    const activeTab = getActiveTab();
    const tabId = activeTab ? activeTab.id : -1;
    plugToolbarSlot.innerHTML = "";
    // Always pin EXT (mandatory) + user-pinned native Chrome extensions with popups at the start of the pill.
    const pinnedExtsSet = loadExtPinnedSet();
    const pinnedNativeExts = state.nativeExts
      .filter((ext) => ext && ext.id && ext.enabled && ext.popup && (ext.id === MANDATORY_PIN_EXT_ID || pinnedExtsSet.has(ext.id)))
      .sort((a, b) => Number(b.id === MANDATORY_PIN_EXT_ID) - Number(a.id === MANDATORY_PIN_EXT_ID));
    pinnedNativeExts.forEach((ext) => {
      const b = document.createElement("button");
      b.id = "btn-ext-" + ext.id;
      b.type = "button";
      b.dataset.extId = ext.id;
      b.className = "icon-btn plug-tb-btn plug-tb-ext" + (state.openExtPopupId === ext.id ? " active" : "");
      b.title = ext.id === MANDATORY_PIN_EXT_ID
        ? `${ext.name || "EXT"} · открыть меню`
        : `${ext.name || ext.id} · открыть меню · ПКМ — меню`;
      b.style.setProperty("--ptb-col", "#ff5500");
      if (ext.icon && typeof ext.icon === "string" && ext.icon.startsWith("data:image/")) {
        const img = document.createElement("img");
        img.src = ext.icon;
        img.alt = "";
        b.appendChild(img);
      } else {
        b.innerHTML = `<svg viewBox="0 0 24 24"><path d="M14.7 6.3a2 2 0 0 0-5.4 0H5a2 2 0 0 0-2 2v3.7a2 2 0 0 1 0 5.4V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3.7a2 2 0 0 1 0-5.4V8.3a2 2 0 0 0-2-2h-4.3z"/></svg>`;
      }
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        openExtPopupFromAnchor(ext.id, b);
      });
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePlugMorePopover(true, b);
      });
      plugToolbarSlot.appendChild(b);
    });
    inlineItems.forEach((meta) => {
      const b = document.createElement("button");
      b.id = meta.btnId;
      b.type = "button";
      b.draggable = true;
      b.dataset.pid = meta.id;
      const isPaused = meta.kind === "css-toggle" && pausedPlugTabs.has(`${tabId}:${meta.id}`);
      const isActive =
        (meta.kind === "calc" && state.calcOpen) ||
        (meta.kind === "curr" && state.currOpen) ||
        (meta.kind === "passgen" && state.passgenOpen) ||
        (meta.kind === "vol" && state.volOpen) ||
        (meta.kind === "spd" && state.spdOpen) ||
        (meta.kind === "ytbar" && state.ytbarOpen) ||
        (meta.kind === "ai" && state.aiOpen) ||
        (meta.kind === "chess" && state.chessOpen);
      b.className = "icon-btn plug-tb-btn" + (isActive ? " active" : "") + (isPaused ? " is-paused" : "");
      b.title = isPaused ? `${meta.title} (пауза)` : `${meta.title} · тяните для порядка · ПКМ — меню`;
      const [cA] = pluginCardColors({ id: meta.id });
      b.style.setProperty("--ptb-col", cA);
      b.innerHTML = pluginIconSvg({ id: meta.id });
      if (meta.kind === "vol") syncVolBadge(b);
      if (meta.kind === "spd") syncSpdBadge(b);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerPlugToolbarItem(meta, b);
      });
      b.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePlugMorePopover(true, b);
      });
      b.addEventListener("dragstart", (e) => {
        plugDragId = meta.id;
        b.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          try { e.dataTransfer.setData("text/plain", meta.id); } catch {}
        }
      });
      b.addEventListener("dragover", (e) => {
        if (!plugDragId || plugDragId === meta.id) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        const r = b.getBoundingClientRect();
        const before = (e.clientX - r.left) < r.width / 2;
        clearPlugDropClasses();
        const draggingEl = plugToolbarSlot.querySelector(`.plug-tb-btn[data-pid="${plugDragId}"]`);
        if (draggingEl) draggingEl.classList.add("is-dragging");
        b.classList.add(before ? "is-drop-before" : "is-drop-after");
      });
      b.addEventListener("dragleave", () => {
        b.classList.remove("is-drop-before", "is-drop-after");
      });
      b.addEventListener("drop", (e) => {
        e.preventDefault();
        const srcId = plugDragId || e.dataTransfer?.getData("text/plain");
        const r = b.getBoundingClientRect();
        const before = (e.clientX - r.left) < r.width / 2;
        clearPlugDropClasses();
        plugDragId = null;
        if (!srcId || srcId === meta.id) return;
        const curIds = ordered.map((m) => m.id).filter((id) => id !== srcId);
        const targetIdx = curIds.indexOf(meta.id);
        if (targetIdx < 0) return;
        curIds.splice(before ? targetIdx : targetIdx + 1, 0, srcId);
        const nextHidden = loadPlugTbLayout().hidden.filter((id) => id !== srcId);
        commitPlugOrder(curIds, nextHidden);
        renderPlugToolbarButtons();
      });
      b.addEventListener("dragend", () => {
        plugDragId = null;
        clearPlugDropClasses();
      });
      plugToolbarSlot.appendChild(b);
    });
    if (ordered.length || pinnedNativeExts.length) {
      const moreBtn = document.createElement("button");
      moreBtn.id = "btn-plug-more";
      moreBtn.type = "button";
      moreBtn.className = "plug-tb-more" + (state.plugMoreOpen ? " active" : "");
      if (menuItems.length) {
        moreBtn.title = "Ещё кнопки и настройка панели";
        moreBtn.textContent = `+${menuItems.length}`;
      } else {
        moreBtn.title = "Закрепить или переставить кнопки плагинов";
        moreBtn.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>`;
      }
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePlugMorePopover(undefined, moreBtn);
      });
      plugToolbarSlot.appendChild(moreBtn);
    }
    const moreList = $("plug-more-list");
    if (moreList) {
      moreList.innerHTML = "";
      const pinSvg = `<svg viewBox="0 0 24 24"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;
      const upSvg = `<svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>`;
      const dnSvg = `<svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>`;
      const buildSection = (heading, list, isInlineSec) => {
        const sec = document.createElement("div");
        sec.className = "plug-more-sec";
        sec.textContent = heading;
        moreList.appendChild(sec);
        if (!list.length) {
          const empty = document.createElement("div");
          empty.className = "plug-more-empty";
          empty.textContent = isInlineSec ? "Закрепите плагины кнопкой ниже" : "Все кнопки на панели";
          moreList.appendChild(empty);
          return;
        }
        list.forEach((meta, idx) => {
          const row = document.createElement("div");
          row.className = "plug-more-row";
          const mainBtn = document.createElement("button");
          mainBtn.type = "button";
          const isPaused = meta.kind === "css-toggle" && pausedPlugTabs.has(`${tabId}:${meta.id}`);
          mainBtn.className = "plug-more-item" + (isPaused ? " is-paused" : "");
          const [cA] = pluginCardColors({ id: meta.id });
          mainBtn.style.setProperty("--ptb-col", cA);
          const ic = document.createElement("span");
          ic.className = "plug-more-ic";
          ic.innerHTML = pluginIconSvg({ id: meta.id });
          const lbl = document.createElement("span");
          lbl.textContent = isPaused ? `${meta.title} (пауза)` : meta.title;
          mainBtn.append(ic, lbl);
          mainBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            togglePlugMorePopover(false);
            triggerPlugToolbarItem(meta, $("btn-plug-more"));
          });

          const acts = document.createElement("div");
          acts.className = "plug-more-acts";
          const btnUp = document.createElement("button");
          btnUp.type = "button";
          btnUp.className = "pm-act";
          btnUp.title = isInlineSec ? "Левее на панели" : "Выше";
          btnUp.innerHTML = upSvg;
          btnUp.disabled = idx === 0;
          btnUp.addEventListener("click", (e) => {
            e.stopPropagation();
            const fullIds = ordered.map((m) => m.id);
            const curPos = fullIds.indexOf(meta.id);
            const prevPeer = list[idx - 1];
            const prevPos = prevPeer ? fullIds.indexOf(prevPeer.id) : -1;
            if (curPos >= 0 && prevPos >= 0) {
              [fullIds[curPos], fullIds[prevPos]] = [fullIds[prevPos], fullIds[curPos]];
              commitPlugOrder(fullIds);
              renderPlugToolbarButtons();
            }
          });
          const btnDn = document.createElement("button");
          btnDn.type = "button";
          btnDn.className = "pm-act";
          btnDn.title = isInlineSec ? "Правее на панели" : "Ниже";
          btnDn.innerHTML = dnSvg;
          btnDn.disabled = idx === list.length - 1;
          btnDn.addEventListener("click", (e) => {
            e.stopPropagation();
            const fullIds = ordered.map((m) => m.id);
            const curPos = fullIds.indexOf(meta.id);
            const nextPeer = list[idx + 1];
            const nextPos = nextPeer ? fullIds.indexOf(nextPeer.id) : -1;
            if (curPos >= 0 && nextPos >= 0) {
              [fullIds[curPos], fullIds[nextPos]] = [fullIds[nextPos], fullIds[curPos]];
              commitPlugOrder(fullIds);
              renderPlugToolbarButtons();
            }
          });
          const isPinned = inlineIds.has(meta.id);
          const btnPin = document.createElement("button");
          btnPin.type = "button";
          btnPin.className = "pm-act" + (isPinned ? " is-pinned" : "");
          btnPin.title = isPinned ? "Убрать в меню" : "Закрепить на панели";
          btnPin.innerHTML = pinSvg;
          btnPin.addEventListener("click", (e) => {
            e.stopPropagation();
            const curLayout = loadPlugTbLayout();
            const curIds = ordered.map((m) => m.id);
            let nextHidden;
            if (isPinned) {
              nextHidden = Array.from(new Set([...curLayout.hidden, meta.id]));
              commitPlugOrder(curIds, nextHidden);
              showToast(`${meta.title}: убрано в меню`);
            } else {
              nextHidden = curLayout.hidden.filter((id) => id !== meta.id);
              const visCount = curIds.filter((id) => !nextHidden.includes(id)).length;
              if (visCount > PLUG_TB_MAX_INLINE) {
                const without = curIds.filter((id) => id !== meta.id);
                without.splice(PLUG_TB_MAX_INLINE - 1, 0, meta.id);
                commitPlugOrder(without, nextHidden);
              } else {
                commitPlugOrder(curIds, nextHidden);
              }
              showToast(`${meta.title}: закреплено на панели`);
            }
            renderPlugToolbarButtons();
          });
          acts.append(btnUp, btnDn, btnPin);
          row.append(mainBtn, acts);
          moreList.appendChild(row);
        });
      };
      buildSection(`На панели (${inlineItems.length}/${PLUG_TB_MAX_INLINE})`, inlineItems, true);
      buildSection("В меню", menuItems, false);
    }
  }

  // Calculator interactions
  const calcExpr = $("calc-expr");
  const calcRes = $("calc-res");
  const calcHist = $("calc-hist");
  const calcHistory = [];
  let calcLastVal = "0";
  const updateCalcPreview = () => {
    if (!calcExpr || !calcRes) return;
    const raw = calcExpr.value.trim();
    if (!raw) { calcRes.textContent = "= 0"; calcLastVal = "0"; return; }
    const v = evalMathExpr(raw);
    if (v === null) { calcRes.textContent = "…"; return; }
    calcLastVal = fmtNum(v);
    calcRes.textContent = `= ${calcLastVal}`;
  };
  const commitCalc = () => {
    if (!calcExpr) return;
    const raw = calcExpr.value.trim();
    const v = evalMathExpr(raw);
    if (v === null) return;
    const out = fmtNum(v);
    calcHistory.unshift(`${raw} = ${out}`);
    if (calcHistory.length > 2) calcHistory.pop();
    if (calcHist) calcHist.innerHTML = calcHistory.map((h) => `<div>${h.replace(/</g, "&lt;")}</div>`).join("");
    calcExpr.value = out;
    calcLastVal = out;
    if (calcRes) calcRes.textContent = `= ${out}`;
    requestAnimationFrame(reportPopover);
  };
  calcExpr?.addEventListener("input", updateCalcPreview);
  calcExpr?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); commitCalc(); }
    else if (e.key === "Escape") { e.preventDefault(); toggleCalcPopover(false); }
  });
  $("calc-keys")?.addEventListener("click", (e) => {
    const k = e.target.closest(".calc-k")?.dataset.k;
    if (!k || !calcExpr) return;
    if (k === "C") { calcExpr.value = ""; updateCalcPreview(); }
    else if (k === "BS") { calcExpr.value = calcExpr.value.slice(0, -1); updateCalcPreview(); }
    else if (k === "=") { commitCalc(); }
    else { calcExpr.value += k; updateCalcPreview(); }
    calcExpr.focus();
  });
  $("calc-copy")?.addEventListener("click", () => {
    navigator.clipboard?.writeText(calcLastVal).then(() => showToast(`Скопировано: ${calcLastVal}`)).catch(() => {});
  });
  $("calc-close")?.addEventListener("click", () => toggleCalcPopover(false));

  // Currency Converter interactions (custom frosted glass dropdown)
  const FX_CACHE_KEY = "mopsx_fx_cache";
  const FX_LIST = [
    ["USD", "Доллар США"],
    ["EUR", "Евро"],
    ["RUB", "Российский рубль"],
    ["UAH", "Гривна"],
    ["KZT", "Тенге"],
    ["BYN", "Белорусский рубль"],
    ["GBP", "Фунт стерлингов"],
    ["JPY", "Японская иена"],
    ["CNY", "Китайский юань"],
    ["TRY", "Турецкая лира"],
    ["PLN", "Польский злотый"],
    ["CHF", "Швейцарский франк"],
    ["CAD", "Канадский доллар"]
  ];
  const FX_CODES = new Set(FX_LIST.map((x) => x[0]));
  const FX_FALLBACK = { USD: 1, EUR: 0.92, RUB: 92, UAH: 41.5, KZT: 495, BYN: 3.27, GBP: 0.79, JPY: 154, CNY: 7.25, TRY: 35, PLN: 4.02, CHF: 0.88, CAD: 1.40 };
  let fxRates = { ...FX_FALLBACK };
  let fxStatus = "Офлайн";
  let fxFrom = (() => { try { const v = localStorage.getItem("mopsx_fx_from"); return FX_CODES.has(v) ? v : "USD"; } catch { return "USD"; } })();
  let fxTo = (() => { try { const v = localStorage.getItem("mopsx_fx_to"); return FX_CODES.has(v) ? v : "RUB"; } catch { return "RUB"; } })();
  let fxPickTarget = null; // "from" | "to" | null

  const currAmt = $("curr-amt");
  const currFromBtn = $("curr-from-btn"), currFromCode = $("curr-from-code");
  const currToBtn = $("curr-to-btn"), currToCode = $("curr-to-code");
  const currPicker = $("curr-picker");
  const currOut = $("curr-out"), currRate = $("curr-rate"), currSt = $("curr-status");

  const closeCurrPicker = () => {
    fxPickTarget = null;
    currPicker?.classList.add("hidden");
    currFromBtn?.classList.remove("open");
    currToBtn?.classList.remove("open");
    currFromBtn?.setAttribute("aria-expanded", "false");
    currToBtn?.setAttribute("aria-expanded", "false");
    requestAnimationFrame(reportPopover);
  };
  const openCurrPicker = (which) => {
    if (!currPicker) return;
    if (fxPickTarget === which) { closeCurrPicker(); return; }
    fxPickTarget = which;
    const activeCode = which === "from" ? fxFrom : fxTo;
    currPicker.innerHTML = FX_LIST.map(([code, name]) =>
      `<button type="button" class="curr-opt${code === activeCode ? " active" : ""}" data-code="${code}" role="option" aria-selected="${code === activeCode}">`
      + `<span class="curr-opt-left"><span class="curr-opt-code">${code}</span><span class="curr-opt-name">${name}</span></span>`
      + `${code === activeCode ? '<span class="curr-opt-check">✓</span>' : ""}</button>`
    ).join("");
    currFromBtn?.classList.toggle("open", which === "from");
    currToBtn?.classList.toggle("open", which === "to");
    currFromBtn?.setAttribute("aria-expanded", String(which === "from"));
    currToBtn?.setAttribute("aria-expanded", String(which === "to"));
    currPicker.classList.remove("hidden");
    requestAnimationFrame(reportPopover);
  };
  const updateCurrView = () => {
    if (currFromCode) currFromCode.textContent = fxFrom;
    if (currToCode) currToCode.textContent = fxTo;
    if (!currAmt || !currOut) return;
    const val = parseFloat(String(currAmt.value).replace(",", ".").replace(/\s+/g, ""));
    const rf = fxRates[fxFrom] || 1, rt = fxRates[fxTo] || 1;
    const unit = rt / rf;
    if (currRate) currRate.textContent = `1 ${fxFrom} = ${unit >= 100 ? unit.toFixed(1) : unit.toFixed(3)} ${fxTo}`;
    if (currSt) currSt.textContent = fxStatus;
    if (!Number.isFinite(val)) { currOut.textContent = "0"; return; }
    const res = val * unit;
    currOut.textContent = res.toLocaleString("ru-RU", { maximumFractionDigits: res >= 100 ? 2 : 4 });
  };
  async function ensureFxRates(force) {
    try {
      const cached = JSON.parse(localStorage.getItem(FX_CACHE_KEY) || "null");
      if (cached && cached.rates && (!force && Date.now() - cached.ts < 6 * 3600 * 1000)) {
        fxRates = { ...FX_FALLBACK, ...cached.rates };
        fxStatus = "Кеш";
        updateCurrView();
        return;
      }
    } catch {}
    if (currSt) currSt.textContent = "…";
    try {
      const r = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        if (j && j.rates) {
          fxRates = { ...FX_FALLBACK, ...j.rates };
          fxStatus = "Онлайн";
          try { localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ ts: Date.now(), rates: j.rates })); } catch {}
          updateCurrView();
          return;
        }
      }
    } catch {}
    fxStatus = "Офлайн";
    updateCurrView();
  }
  currAmt?.addEventListener("input", updateCurrView);
  currFromBtn?.addEventListener("click", (e) => { e.stopPropagation(); openCurrPicker("from"); });
  currToBtn?.addEventListener("click", (e) => { e.stopPropagation(); openCurrPicker("to"); });
  currPicker?.addEventListener("click", (e) => {
    const opt = e.target.closest(".curr-opt[data-code]");
    if (!opt || !fxPickTarget) return;
    const code = opt.getAttribute("data-code");
    if (fxPickTarget === "from") {
      fxFrom = code;
      try { localStorage.setItem("mopsx_fx_from", fxFrom); } catch {}
    } else {
      fxTo = code;
      try { localStorage.setItem("mopsx_fx_to", fxTo); } catch {}
    }
    closeCurrPicker();
    updateCurrView();
  });
  $("curr-swap")?.addEventListener("click", () => {
    const tmp = fxFrom; fxFrom = fxTo; fxTo = tmp;
    try { localStorage.setItem("mopsx_fx_from", fxFrom); localStorage.setItem("mopsx_fx_to", fxTo); } catch {}
    closeCurrPicker();
    updateCurrView();
  });
  $("curr-copy")?.addEventListener("click", () => {
    const txt = currOut?.textContent || "";
    if (txt) navigator.clipboard?.writeText(txt).then(() => showToast(`Скопировано: ${txt}`)).catch(() => {});
  });
  $("curr-refresh")?.addEventListener("click", () => ensureFxRates(true));
  $("curr-close")?.addEventListener("click", () => { closeCurrPicker(); toggleCurrPopover(false); });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && fxPickTarget) closeCurrPicker();
  });
  // AI Assistant Popover interactions
  const AI_PROVIDERS = {
    chatgpt:    { name: "ChatGPT",    url: "https://chatgpt.com/?q=",               direct: true },
    perplexity: { name: "Perplexity", url: "https://www.perplexity.ai/search?q=",   direct: true },
    gemini:     { name: "Gemini",     url: "https://gemini.google.com/app",         direct: false },
    deepseek:   { name: "DeepSeek",   url: "https://chat.deepseek.com/",            direct: false },
    claude:     { name: "Claude",     url: "https://claude.ai/new",                 direct: false }
  };
  let aiProvider = "chatgpt";
  try {
    const saved = localStorage.getItem("mopsx_ai_provider");
    if (saved && AI_PROVIDERS[saved]) aiProvider = saved;
  } catch {}
  const syncAiProvBtns = () => {
    document.querySelectorAll("#ai-providers .ai-prov-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.prov === aiProvider);
    });
  };
  syncAiProvBtns();
  document.querySelectorAll("#ai-providers .ai-prov-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.prov;
      if (!AI_PROVIDERS[k]) return;
      aiProvider = k;
      try { localStorage.setItem("mopsx_ai_provider", k); } catch {}
      syncAiProvBtns();
    });
  });
  const aiPromptEl = $("ai-prompt");
  const buildAiPageCtx = () => {
    const t = getActiveTab();
    if (!t || !t.url || t.url.startsWith("https://aether.local/")) return "";
    return `${t.title ? `"${t.title}" ` : ""}(${t.url})`;
  };
  document.querySelectorAll("#ai-chips .ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (!aiPromptEl) return;
      const ctx = buildAiPageCtx();
      const tpl = chip.dataset.tpl;
      if (tpl === "summary") aiPromptEl.value = ctx ? `Кратко перескажи главное со страницы: ${ctx}` : "Кратко объясни тему: ";
      else if (tpl === "explain") aiPromptEl.value = ctx ? `Объясни простыми словами содержимое страницы: ${ctx}` : "Объясни простыми словами: ";
      else if (tpl === "proscons") aiPromptEl.value = ctx ? `Разбери плюсы и минусы материала на странице: ${ctx}` : "Разбери плюсы и минусы: ";
      aiPromptEl.focus();
    });
  });
  const sendAiPrompt = () => {
    const p = AI_PROVIDERS[aiProvider] || AI_PROVIDERS.chatgpt;
    const q = (aiPromptEl?.value || "").trim();
    if (!q) {
      send({ action: "tab_new", url: p.direct ? p.url.replace(/\?q=$/, "") : p.url });
      toggleAiPopover(false);
      return;
    }
    if (p.direct) {
      send({ action: "tab_new", url: p.url + encodeURIComponent(q) });
    } else {
      navigator.clipboard?.writeText(q).catch(() => {});
      send({ action: "tab_new", url: p.url });
      showToast(`Запрос скопирован — вставьте в ${p.name}`);
    }
    toggleAiPopover(false);
  };
  $("ai-send")?.addEventListener("click", sendAiPrompt);
  $("ai-copy")?.addEventListener("click", () => {
    const q = (aiPromptEl?.value || "").trim();
    if (!q) return;
    navigator.clipboard?.writeText(q).then(() => showToast("Запрос скопирован")).catch(() => {});
  });
  aiPromptEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendAiPrompt();
    }
  });
  $("ai-close")?.addEventListener("click", () => toggleAiPopover(false));
  $("chess-close")?.addEventListener("click", () => toggleChessPopover(false));
  $("chess-enabled-chk")?.addEventListener("change", (e) => {
    const on = !!e.target.checked;
    const next = state.plugins.map((p) => (p && p.id === "cat-chess-assist") ? { ...p, enabled: on } : p);
    savePluginsList(next, on ? "Chess Ассистент включён" : "Chess Ассистент выключен (вернуть можно в Расширениях)");
    syncChessPopoverUi();
  });
  $("chess-toggle-hud")?.addEventListener("click", () => {
    send({ action: "plugin_trigger", id: "cat-chess-assist" });
  });
  $("chess-open-com")?.addEventListener("click", () => { send({ action: "tab_new", url: "https://www.chess.com/play" }); toggleChessPopover(false); });
  $("chess-open-li")?.addEventListener("click", () => { send({ action: "tab_new", url: "https://lichess.org/" }); toggleChessPopover(false); });
  $("chess-open-puz")?.addEventListener("click", () => { send({ action: "tab_new", url: "https://lichess.org/training" }); toggleChessPopover(false); });
  $("chess-open-ana")?.addEventListener("click", () => { send({ action: "tab_new", url: "https://lichess.org/analysis" }); toggleChessPopover(false); });
  $("plug-more-close")?.addEventListener("click", () => togglePlugMorePopover(false));
  $("plug-more-reset")?.addEventListener("click", () => resetPlugTbLayout());


  // --- YouTube Progress Bar Customizer Popover ---
  const YTBAR_CFG_KEY = "mopsx_yt_bar_cfg_v1";
  const YTBAR_BARS = {
    nyan:    { label: "Nyan Cat", grad: "linear-gradient(180deg,#ff0000 0% 16.66%,#ff9900 16.66% 33.33%,#ffff00 33.33% 50%,#33ff00 50% 66.66%,#0099ff 66.66% 83.33%,#6633ff 83.33% 100%)", glow: "#ff66cc" },
    mopsx:   { label: "MopsX",    grad: "linear-gradient(90deg,#5b8af0 0%,#7484eb 50%,#c084fc 100%)", glow: "#818cf8" },
    neon:    { label: "Неон",     grad: "linear-gradient(90deg,#00f5ff 0%,#8b5cf6 50%,#ff2e93 100%)", glow: "#00f5ff" },
    fire:    { label: "Огонь",    grad: "linear-gradient(90deg,#ff2e00 0%,#ff8c00 50%,#ffe600 100%)", glow: "#ff7b00" },
    ice:     { label: "Лёд",      grad: "linear-gradient(90deg,#cffafe 0%,#38bdf8 55%,#2563eb 100%)", glow: "#38bdf8" },
    sakura:  { label: "Сакура",   grad: "linear-gradient(90deg,#fda4af 0%,#f472b6 50%,#c084fc 100%)", glow: "#f472b6" },
    emerald: { label: "Изумруд",  grad: "linear-gradient(90deg,#34d399 0%,#10b981 50%,#06b6d4 100%)", glow: "#10b981" },
    custom:  { label: "Свой",     grad: "", glow: "" }
  };
  const ytbSvgUri = (s) => "data:image/svg+xml;utf8," + encodeURIComponent(s);
  const YTBAR_KNOBS = {
    nyan:   { label: "Nyan Cat", url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 18" shape-rendering="crispEdges"><rect x="9" y="0" width="17" height="1" fill="#000000"/><rect x="8" y="1" width="1" height="1" fill="#000000"/><rect x="9" y="1" width="17" height="1" fill="#f7c88d"/><rect x="26" y="1" width="1" height="1" fill="#000000"/><rect x="7" y="2" width="1" height="1" fill="#000000"/><rect x="8" y="2" width="2" height="1" fill="#f7c88d"/><rect x="10" y="2" width="15" height="1" fill="#ff99ff"/><rect x="25" y="2" width="2" height="1" fill="#f7c88d"/><rect x="27" y="2" width="1" height="1" fill="#000000"/><rect x="7" y="3" width="1" height="1" fill="#000000"/><rect x="8" y="3" width="1" height="1" fill="#f7c88d"/><rect x="9" y="3" width="4" height="1" fill="#ff99ff"/><rect x="13" y="3" width="1" height="1" fill="#ff2e93"/><rect x="14" y="3" width="3" height="1" fill="#ff99ff"/><rect x="17" y="3" width="1" height="1" fill="#ff2e93"/><rect x="18" y="3" width="5" height="1" fill="#ff99ff"/><rect x="23" y="3" width="1" height="1" fill="#ff2e93"/><rect x="24" y="3" width="3" height="1" fill="#ff99ff"/><rect x="27" y="3" width="1" height="1" fill="#000000"/><rect x="7" y="4" width="1" height="1" fill="#000000"/><rect x="8" y="4" width="1" height="1" fill="#f7c88d"/><rect x="9" y="4" width="7" height="1" fill="#ff99ff"/><rect x="16" y="4" width="1" height="1" fill="#ff2e93"/><rect x="17" y="4" width="10" height="1" fill="#ff99ff"/><rect x="27" y="4" width="1" height="1" fill="#000000"/><rect x="7" y="5" width="1" height="1" fill="#000000"/><rect x="8" y="5" width="1" height="1" fill="#f7c88d"/><rect x="9" y="5" width="2" height="1" fill="#ff99ff"/><rect x="11" y="5" width="1" height="1" fill="#ff2e93"/><rect x="12" y="5" width="7" height="1" fill="#ff99ff"/><rect x="19" y="5" width="1" height="1" fill="#ff2e93"/><rect x="20" y="5" width="3" height="1" fill="#ff99ff"/><rect x="23" y="5" width="2" height="1" fill="#000000"/><rect x="27" y="5" width="2" height="1" fill="#000000"/><rect x="7" y="6" width="1" height="1" fill="#000000"/><rect x="8" y="6" width="1" height="1" fill="#f7c88d"/><rect x="9" y="6" width="13" height="1" fill="#ff99ff"/><rect x="22" y="6" width="1" height="1" fill="#000000"/><rect x="23" y="6" width="2" height="1" fill="#999999"/><rect x="25" y="6" width="2" height="1" fill="#000000"/><rect x="27" y="6" width="2" height="1" fill="#999999"/><rect x="29" y="6" width="1" height="1" fill="#000000"/><rect x="3" y="7" width="5" height="1" fill="#000000"/><rect x="8" y="7" width="1" height="1" fill="#f7c88d"/><rect x="9" y="7" width="4" height="1" fill="#ff99ff"/><rect x="13" y="7" width="1" height="1" fill="#ff2e93"/><rect x="14" y="7" width="7" height="1" fill="#ff99ff"/><rect x="21" y="7" width="1" height="1" fill="#000000"/><rect x="22" y="7" width="8" height="1" fill="#999999"/><rect x="30" y="7" width="1" height="1" fill="#000000"/><rect x="2" y="8" width="1" height="1" fill="#000000"/><rect x="3" y="8" width="4" height="1" fill="#999999"/><rect x="7" y="8" width="1" height="1" fill="#000000"/><rect x="8" y="8" width="1" height="1" fill="#f7c88d"/><rect x="9" y="8" width="8" height="1" fill="#ff99ff"/><rect x="17" y="8" width="1" height="1" fill="#ff2e93"/><rect x="18" y="8" width="3" height="1" fill="#ff99ff"/><rect x="21" y="8" width="1" height="1" fill="#000000"/><rect x="22" y="8" width="8" height="1" fill="#999999"/><rect x="30" y="8" width="1" height="1" fill="#000000"/><rect x="1" y="9" width="1" height="1" fill="#000000"/><rect x="2" y="9" width="5" height="1" fill="#999999"/><rect x="7" y="9" width="1" height="1" fill="#000000"/><rect x="8" y="9" width="1" height="1" fill="#f7c88d"/><rect x="9" y="9" width="11" height="1" fill="#ff99ff"/><rect x="20" y="9" width="1" height="1" fill="#000000"/><rect x="21" y="9" width="2" height="1" fill="#999999"/><rect x="23" y="9" width="1" height="1" fill="#ffffff"/><rect x="24" y="9" width="1" height="1" fill="#000000"/><rect x="25" y="9" width="3" height="1" fill="#999999"/><rect x="28" y="9" width="1" height="1" fill="#ffffff"/><rect x="29" y="9" width="2" height="1" fill="#999999"/><rect x="31" y="9" width="1" height="1" fill="#000000"/><rect x="1" y="10" width="1" height="1" fill="#000000"/><rect x="2" y="10" width="2" height="1" fill="#999999"/><rect x="4" y="10" width="2" height="1" fill="#000000"/><rect x="7" y="10" width="1" height="1" fill="#000000"/><rect x="8" y="10" width="1" height="1" fill="#f7c88d"/><rect x="9" y="10" width="2" height="1" fill="#ff99ff"/><rect x="11" y="10" width="1" height="1" fill="#ff2e93"/><rect x="12" y="10" width="8" height="1" fill="#ff99ff"/><rect x="20" y="10" width="1" height="1" fill="#000000"/><rect x="21" y="10" width="2" height="1" fill="#999999"/><rect x="23" y="10" width="2" height="1" fill="#000000"/><rect x="25" y="10" width="3" height="1" fill="#999999"/><rect x="28" y="10" width="2" height="1" fill="#000000"/><rect x="30" y="10" width="1" height="1" fill="#999999"/><rect x="31" y="10" width="1" height="1" fill="#000000"/><rect x="2" y="11" width="2" height="1" fill="#000000"/><rect x="7" y="11" width="1" height="1" fill="#000000"/><rect x="8" y="11" width="1" height="1" fill="#f7c88d"/><rect x="9" y="11" width="10" height="1" fill="#ff99ff"/><rect x="19" y="11" width="1" height="1" fill="#000000"/><rect x="20" y="11" width="2" height="1" fill="#999999"/><rect x="22" y="11" width="1" height="1" fill="#ff9999"/><rect x="23" y="11" width="1" height="1" fill="#000000"/><rect x="24" y="11" width="2" height="1" fill="#999999"/><rect x="26" y="11" width="1" height="1" fill="#000000"/><rect x="27" y="11" width="2" height="1" fill="#999999"/><rect x="29" y="11" width="1" height="1" fill="#ff9999"/><rect x="30" y="11" width="1" height="1" fill="#999999"/><rect x="31" y="11" width="1" height="1" fill="#000000"/><rect x="7" y="12" width="1" height="1" fill="#000000"/><rect x="8" y="12" width="1" height="1" fill="#f7c88d"/><rect x="9" y="12" width="4" height="1" fill="#ff99ff"/><rect x="13" y="12" width="1" height="1" fill="#ff2e93"/><rect x="14" y="12" width="5" height="1" fill="#ff99ff"/><rect x="19" y="12" width="1" height="1" fill="#000000"/><rect x="20" y="12" width="2" height="1" fill="#999999"/><rect x="22" y="12" width="1" height="1" fill="#ff9999"/><rect x="23" y="12" width="6" height="1" fill="#000000"/><rect x="29" y="12" width="1" height="1" fill="#ff9999"/><rect x="30" y="12" width="1" height="1" fill="#999999"/><rect x="31" y="12" width="1" height="1" fill="#000000"/><rect x="7" y="13" width="1" height="1" fill="#000000"/><rect x="8" y="13" width="1" height="1" fill="#f7c88d"/><rect x="9" y="13" width="11" height="1" fill="#ff99ff"/><rect x="20" y="13" width="1" height="1" fill="#000000"/><rect x="21" y="13" width="10" height="1" fill="#999999"/><rect x="31" y="13" width="1" height="1" fill="#000000"/><rect x="7" y="14" width="1" height="1" fill="#000000"/><rect x="8" y="14" width="2" height="1" fill="#f7c88d"/><rect x="10" y="14" width="10" height="1" fill="#ff99ff"/><rect x="20" y="14" width="2" height="1" fill="#000000"/><rect x="22" y="14" width="8" height="1" fill="#999999"/><rect x="30" y="14" width="2" height="1" fill="#000000"/><rect x="8" y="15" width="1" height="1" fill="#000000"/><rect x="9" y="15" width="11" height="1" fill="#f7c88d"/><rect x="22" y="15" width="8" height="1" fill="#000000"/><rect x="9" y="16" width="2" height="1" fill="#000000"/><rect x="11" y="16" width="2" height="1" fill="#999999"/><rect x="13" y="16" width="1" height="1" fill="#000000"/><rect x="16" y="16" width="1" height="1" fill="#000000"/><rect x="17" y="16" width="2" height="1" fill="#999999"/><rect x="19" y="16" width="1" height="1" fill="#000000"/><rect x="22" y="16" width="1" height="1" fill="#000000"/><rect x="23" y="16" width="2" height="1" fill="#999999"/><rect x="25" y="16" width="1" height="1" fill="#000000"/><rect x="28" y="16" width="1" height="1" fill="#000000"/><rect x="29" y="16" width="2" height="1" fill="#999999"/><rect x="31" y="16" width="1" height="1" fill="#000000"/><rect x="10" y="17" width="4" height="1" fill="#000000"/><rect x="16" y="17" width="4" height="1" fill="#000000"/><rect x="22" y="17" width="4" height="1" fill="#000000"/><rect x="28" y="17" width="4" height="1" fill="#000000"/></svg>') },
    mops:   { label: "МопсX",    url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 30"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b8af0"/><stop offset="0.5" stop-color="#7484eb"/><stop offset="1" stop-color="#c084fc"/></linearGradient></defs><path d="M9 9 C6 6 2 8 2 14 C2 19 4 21 6.5 21 C8.5 21 9 17 10 13Z" fill="url(#g)" stroke="#0f172a" stroke-width="1.5"/><path d="M27 9 C30 6 34 8 34 14 C34 19 32 21 29.5 21 C27.5 21 27 17 26 13Z" fill="url(#g)" stroke="#0f172a" stroke-width="1.5"/><path d="M18 4 C25 4 29 7 29.5 14 C30 21 27 27 18 27 C9 27 6 21 6.5 14 C7 7 11 4 18 4Z" fill="url(#g)" stroke="#0f172a" stroke-width="1.6"/><rect x="11" y="12.5" width="4.5" height="6.2" rx="2.2" fill="#0b0d14"/><rect x="20.5" y="12.5" width="4.5" height="6.2" rx="2.2" fill="#0b0d14"/><path d="M18 19.5 C19.8 19.5 21 20.4 20.6 21.4 C20 22.3 19 23.2 18 23.2 C17 23.2 16 22.3 15.4 21.4 C15 20.4 16.2 19.5 18 19.5Z" fill="#0b0d14"/></svg>') },
    orb:    { label: "Светяшка", url: "" },
    fire:   { label: "Огонь",    url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text x="16" y="25" text-anchor="middle" font-size="24">🔥</text></svg>') },
    bolt:   { label: "Молния",   url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text x="16" y="25" text-anchor="middle" font-size="24">⚡</text></svg>') },
    star:   { label: "Звезда",   url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text x="16" y="25" text-anchor="middle" font-size="24">⭐</text></svg>') },
    heart:  { label: "Сердце",   url: ytbSvgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text x="16" y="25" text-anchor="middle" font-size="24">💜</text></svg>') },
    none:   { label: "Без",      url: "" },
    custom: { label: "URL GIF",  url: "" }
  };
  const YTBAR_DEFAULT = { bar: "nyan", knob: "nyan", c1: "#ff2e93", c2: "#38bdf8", height: 5, knobSize: 30, glow: 8, bob: true, flow: true, customUrl: "" };
  function loadYtbarCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(YTBAR_CFG_KEY) || "null");
      return raw && typeof raw === "object" ? { ...YTBAR_DEFAULT, ...raw } : { ...YTBAR_DEFAULT };
    } catch { return { ...YTBAR_DEFAULT }; }
  }
  let ytbarCfg = loadYtbarCfg();
  let ytbarSaveTimer = null;
  function safeYtbUrl(u) {
    const s = String(u || "").trim();
    return (/^https?:\/\/[^\s"'()<>]+$/i.test(s) || /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(s)) ? s : "";
  }
  function pushYtbarCfg(immediate) {
    try { localStorage.setItem(YTBAR_CFG_KEY, JSON.stringify(ytbarCfg)); } catch {}
    const doPush = () => {
      const markerRe = /\/\*MOPSX_YTBAR_CFG\*\/[\s\S]*?\/\*END_MOPSX_YTBAR_CFG\*\/\s*/;
      const header = `/*MOPSX_YTBAR_CFG*/window.__mopsxYtBarCfg=${JSON.stringify(ytbarCfg)};/*END_MOPSX_YTBAR_CFG*/\n`;
      const catDef = PLUG_CATALOG.find((c) => c && c.id === "cat-yt-progress");
      let idx = state.plugins.findIndex((p) => p && p.id === "cat-yt-progress");
      if (idx < 0 && catDef) {
        const fresh = { ...catDef, enabled: true, builtin: false, js: header + String(catDef.js || "").replace(markerRe, "") };
        savePluginsList([...state.plugins, fresh]);
        return;
      }
      if (idx >= 0) {
        const next = state.plugins.map((p, i) => {
          if (i !== idx) return p;
          const base = String(catDef ? catDef.js : (p.js || "")).replace(markerRe, "");
          return { ...p, enabled: true, js: header + base };
        });
        savePluginsList(next);
      }
    };
    clearTimeout(ytbarSaveTimer);
    if (immediate) doPush();
    else ytbarSaveTimer = setTimeout(doPush, 180);
  }
  function syncYtbarUi() {
    const bp = YTBAR_BARS[ytbarCfg.bar] || YTBAR_BARS.nyan;
    const grad = ytbarCfg.bar === "custom" ? `linear-gradient(90deg,${ytbarCfg.c1},${ytbarCfg.c2})` : bp.grad;
    const glowCol = ytbarCfg.bar === "custom" ? ytbarCfg.c2 : bp.glow;
    if ($("ytb-active-pill")) $("ytb-active-pill").textContent = bp.label;
    const track = document.querySelector("#ytbar-popover .ytb-prev-track");
    const fill = $("ytb-prev-fill");
    const knob = $("ytb-prev-knob");
    const h = Math.max(3, Math.min(10, Number(ytbarCfg.height) || 5));
    const ks = Math.max(16, Math.min(44, Number(ytbarCfg.knobSize) || 30));
    const gl = Math.max(0, Math.min(20, Number(ytbarCfg.glow) || 0));
    if (track) track.style.height = `${h}px`;
    if (fill) {
      fill.style.background = grad;
      fill.style.boxShadow = gl > 0 ? `0 0 ${gl}px ${glowCol}` : "none";
      fill.classList.toggle("is-flow", !!ytbarCfg.flow);
    }
    if (knob) {
      const url = ytbarCfg.knob === "custom" ? safeYtbUrl(ytbarCfg.customUrl) : (YTBAR_KNOBS[ytbarCfg.knob]?.url || "");
      knob.classList.toggle("is-bob", !!ytbarCfg.bob && !!url && ytbarCfg.knob !== "none");
      if (ytbarCfg.knob === "none") {
        knob.style.cssText = `width:10px;height:10px;border-radius:999px;background:${glowCol};border:0;box-shadow:none;`;
      } else if (ytbarCfg.knob === "orb" || !url) {
        const os = Math.max(12, Math.min(24, Math.round(ks * 0.56)));
        knob.style.cssText = `width:${os}px;height:${os}px;border-radius:999px;background:${grad};border:2px solid #fff;box-shadow:0 0 ${Math.max(4, gl + 4)}px ${glowCol};`;
      } else {
        const kw = ytbarCfg.knob === "nyan" ? Math.round(ks * 1.88) : ks;
        const kh = ks;
        knob.style.cssText = `width:${kw}px;height:${kh}px;border-radius:0;background-color:transparent;border:0;filter:drop-shadow(0 0 ${Math.max(2, Math.round(gl * 0.7))}px ${glowCol});background-image:url("${url.replace(/"/g, "%22")}");background-position:center;background-size:contain;background-repeat:no-repeat;image-rendering:${ytbarCfg.knob === "nyan" ? "pixelated" : "auto"};`;
      }
    }
    const barGrid = $("ytb-bar-grid");
    if (barGrid && !barGrid.children.length) {
      Object.entries(YTBAR_BARS).forEach(([k, p]) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "ytb-chip"; b.dataset.bar = k;
        const sw = document.createElement("span"); sw.className = "ytb-sw";
        sw.style.background = k === "custom" ? `linear-gradient(90deg,${ytbarCfg.c1},${ytbarCfg.c2})` : p.grad;
        b.append(sw, document.createTextNode(p.label));
        b.addEventListener("click", () => { ytbarCfg.bar = k; syncYtbarUi(); pushYtbarCfg(true); });
        barGrid.appendChild(b);
      });
    }
    barGrid?.querySelectorAll(".ytb-chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.bar === ytbarCfg.bar);
      if (b.dataset.bar === "custom") {
        const sw = b.querySelector(".ytb-sw");
        if (sw) sw.style.background = `linear-gradient(90deg,${ytbarCfg.c1},${ytbarCfg.c2})`;
      }
    });
    const knobGrid = $("ytb-knob-grid");
    if (knobGrid && !knobGrid.children.length) {
      Object.entries(YTBAR_KNOBS).forEach(([k, p]) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "ytb-chip"; b.dataset.knob = k; b.textContent = p.label;
        b.addEventListener("click", () => { ytbarCfg.knob = k; syncYtbarUi(); pushYtbarCfg(true); });
        knobGrid.appendChild(b);
      });
    }
    knobGrid?.querySelectorAll(".ytb-chip").forEach((b) => b.classList.toggle("active", b.dataset.knob === ytbarCfg.knob));
    $("ytb-custom-colors")?.classList.toggle("hidden", ytbarCfg.bar !== "custom");
    $("ytb-custom-url")?.classList.toggle("hidden", ytbarCfg.knob !== "custom");
    if ($("ytb-c1")) $("ytb-c1").value = ytbarCfg.c1;
    if ($("ytb-c2")) $("ytb-c2").value = ytbarCfg.c2;
    if ($("ytb-custom-url") && document.activeElement !== $("ytb-custom-url")) $("ytb-custom-url").value = ytbarCfg.customUrl || "";
    if ($("ytb-height")) $("ytb-height").value = String(h);
    if ($("ytb-height-val")) $("ytb-height-val").textContent = `${h}px`;
    if ($("ytb-size")) $("ytb-size").value = String(ks);
    if ($("ytb-size-val")) $("ytb-size-val").textContent = `${ks}px`;
    if ($("ytb-glow")) $("ytb-glow").value = String(gl);
    if ($("ytb-glow-val")) $("ytb-glow-val").textContent = `${gl}px`;
    if ($("ytb-bob")) $("ytb-bob").checked = !!ytbarCfg.bob;
    if ($("ytb-flow")) $("ytb-flow").checked = !!ytbarCfg.flow;
  }
  function toggleYtbarPopover(forceState, anchorBtn) {
    const next = typeof forceState === "boolean" ? forceState : !state.ytbarOpen;
    state.ytbarOpen = next;
    if (ytbarPopoverEl) {
      if (next) {
        closeAllPopovers("ytbar");
        syncYtbarUi();
        ytbarPopoverEl.classList.remove("hidden");
        placeToolPopover(ytbarPopoverEl, anchorBtn || $("btn-plug-ytbar") || $("btn-plug-more") || $("btn-panel-plugins"));
        popSlide(ytbarPopoverEl, true, { dir: "down", rad: 15, durOpen: 210 });
      } else {
        popSlide(ytbarPopoverEl, false, { dir: "down", rad: 15, durClose: 140 });
      }
    }
    syncToolBtnActive();
  }
  $("ytb-close")?.addEventListener("click", () => toggleYtbarPopover(false));
  $("ytb-reset")?.addEventListener("click", () => { ytbarCfg = { ...YTBAR_DEFAULT }; syncYtbarUi(); pushYtbarCfg(true); showToast("Ползунок YouTube: Nyan Cat"); });
  $("ytb-c1")?.addEventListener("input", (e) => { ytbarCfg.c1 = e.target.value; syncYtbarUi(); pushYtbarCfg(false); });
  $("ytb-c2")?.addEventListener("input", (e) => { ytbarCfg.c2 = e.target.value; syncYtbarUi(); pushYtbarCfg(false); });
  $("ytb-custom-url")?.addEventListener("change", (e) => { ytbarCfg.customUrl = e.target.value.trim(); syncYtbarUi(); pushYtbarCfg(true); });
  $("ytb-height")?.addEventListener("input", (e) => { ytbarCfg.height = Number(e.target.value); syncYtbarUi(); pushYtbarCfg(false); });
  $("ytb-size")?.addEventListener("input", (e) => { ytbarCfg.knobSize = Number(e.target.value); syncYtbarUi(); pushYtbarCfg(false); });
  $("ytb-glow")?.addEventListener("input", (e) => { ytbarCfg.glow = Number(e.target.value); syncYtbarUi(); pushYtbarCfg(false); });
  $("ytb-bob")?.addEventListener("change", (e) => { ytbarCfg.bob = !!e.target.checked; syncYtbarUi(); pushYtbarCfg(true); });
  $("ytb-flow")?.addEventListener("change", (e) => { ytbarCfg.flow = !!e.target.checked; syncYtbarUi(); pushYtbarCfg(true); });
  $("spd-close")?.addEventListener("click", () => toggleSpdPopover(false));
  $("spd-reset")?.addEventListener("click", () => setTabSpeed(1, true));
  $("spd-minus")?.addEventListener("click", () => setTabSpeed(getActiveSpeed() - 0.25, true));
  $("spd-plus")?.addEventListener("click", () => setTabSpeed(getActiveSpeed() + 0.25, true));
  $("spd-slider")?.addEventListener("input", (e) => setTabSpeed(e.target.value, true));
  $("spd-presets")?.addEventListener("click", (e) => {
    const b = e.target.closest(".vol-preset");
    if (!b) return;
    setTabSpeed(Number(b.dataset.s), true);
  });

  $("vol-close")?.addEventListener("click", () => toggleVolPopover(false));
  $("vol-reset")?.addEventListener("click", () => setTabVolume(100, true));
  $("vol-mute")?.addEventListener("click", () => {
    const cur = getActiveVolPct();
    setTabVolume(cur === 0 ? (volLastNonZero || 100) : 0, true);
  });
  $("vol-minus")?.addEventListener("click", () => setTabVolume(getActiveVolPct() - 25, true));
  $("vol-plus")?.addEventListener("click", () => setTabVolume(getActiveVolPct() + 25, true));
  $("vol-slider")?.addEventListener("input", (e) => setTabVolume(e.target.value, true));
  $("vol-presets")?.addEventListener("click", (e) => {
    const b = e.target.closest(".vol-preset");
    if (!b) return;
    setTabVolume(Number(b.dataset.v), true);
  });

  if (calcPopoverEl) new ResizeObserver(() => { if (state.calcOpen && !popAnim.active) reportPopover(); }).observe(calcPopoverEl);
  if (currPopoverEl) new ResizeObserver(() => { if (state.currOpen && !popAnim.active) reportPopover(); }).observe(currPopoverEl);
  if (volPopoverEl) new ResizeObserver(() => { if (state.volOpen && !popAnim.active) reportPopover(); }).observe(volPopoverEl);
  if (spdPopoverEl) new ResizeObserver(() => { if (state.spdOpen && !popAnim.active) reportPopover(); }).observe(spdPopoverEl);
  if (ytbarPopoverEl) new ResizeObserver(() => { if (state.ytbarOpen && !popAnim.active) reportPopover(); }).observe(ytbarPopoverEl);
  if (aiPopoverEl) new ResizeObserver(() => { if (state.aiOpen && !popAnim.active) reportPopover(); }).observe(aiPopoverEl);
  if (chessPopoverEl) new ResizeObserver(() => { if (state.chessOpen && !popAnim.active) reportPopover(); }).observe(chessPopoverEl);
  if (inboxPopoverEl) new ResizeObserver(() => { if (state.inboxOpen && !popAnim.active) reportPopover(); }).observe(inboxPopoverEl);
  if (plugMorePopoverEl) new ResizeObserver(() => { if (state.plugMoreOpen && !popAnim.active) reportPopover(); }).observe(plugMorePopoverEl);
  ["passgen-popover"].forEach((pid) => {
    const el = $(pid);
    if (el) new ResizeObserver(() => { if (!el.classList.contains("hidden") && !popAnim.active) reportPopover(); }).observe(el);
  });
  updateCurrView();

  document.addEventListener("click", (e) => {
    if (fxPickTarget && currPicker && !currPicker.contains(e.target) && !e.target.closest("#curr-from-btn,#curr-to-btn")) closeCurrPicker();
    if (state.calcOpen && calcPopoverEl && !calcPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-calc")) toggleCalcPopover(false);
    if (state.currOpen && currPopoverEl && !currPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-curr")) { closeCurrPicker(); toggleCurrPopover(false); }
    if (state.volOpen && volPopoverEl && !volPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-gain,#btn-plug-more")) toggleVolPopover(false);
    if (state.spdOpen && spdPopoverEl && !spdPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-spd,#btn-plug-more")) toggleSpdPopover(false);
    if (state.ytbarOpen && ytbarPopoverEl && !ytbarPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-ytbar,#btn-plug-more")) toggleYtbarPopover(false);
    if (state.aiOpen && aiPopoverEl && !aiPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-ai,#btn-plug-more")) toggleAiPopover(false);
    if (state.chessOpen && chessPopoverEl && !chessPopoverEl.contains(e.target) && !e.target.closest("#btn-plug-chess,#btn-plug-more")) toggleChessPopover(false);
    if (state.inboxOpen && inboxPopoverEl && !inboxPopoverEl.contains(e.target) && !e.target.closest("#btn-panel-inbox")) toggleInboxPopover(false);
    if (state.plugMoreOpen && plugMorePopoverEl && !plugMorePopoverEl.contains(e.target) && !e.target.closest("#btn-plug-more")) togglePlugMorePopover(false);
  });

  // --- In-app Rating (1-5 stars), Tags, Review Inbox & Live Notifications ---
  const FB_KEY = "mopsx_feedback_v1";
  const IBX_LOCAL_KEY = "mopsx_feedback_inbox_v1";
  const IBX_META_KEY = "mopsx_inbox_meta_v1";
  const FB_GH_REPO_SLUG = "mrmops020114-commits/MopsX-Browser";
  const FB_GH_REPO = `https://github.com/${FB_GH_REPO_SLUG}`;
  const FB_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
  const FB_LABELS = {
    0: "Нажмите на звёздочку",
    1: "😕 Совсем не зашло",
    2: "😐 Есть что улучшить",
    3: "🙂 Нормально, можно лучше",
    4: "😊 Очень нравится!",
    5: "🔥 Огонь, отличный браузер!"
  };
  const readJsonLs = (k, def) => {
    try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : def; } catch { return def; }
  };
  const writeJsonLs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  const readFbState = () => ({
    launches: 0, activeMs: 0, submitted: false, dismissedAt: 0, neverAsk: false,
    rating: 0, text: "", tags: [], starredClicked: false,
    ...readJsonLs(FB_KEY, {})
  });
  let fbState = readFbState();
  fbState.launches = (Number(fbState.launches) || 0) + 1;
  writeJsonLs(FB_KEY, fbState);

  let ibxMeta = {
    readIds: [],
    notifiedIds: [],
    etag: "",
    ghCache: [],
    relayUrl: "",
    sound: true,
    ...readJsonLs(IBX_META_KEY, {})
  };
  if (!Array.isArray(ibxMeta.readIds)) ibxMeta.readIds = [];
  if (!Array.isArray(ibxMeta.notifiedIds)) ibxMeta.notifiedIds = [];
  if (!Array.isArray(ibxMeta.ghCache)) ibxMeta.ghCache = [];
  let ibxFilter = "all";
  let ibxBusy = false;
  let ibxRelayCache = [];

  const playInboxChime = () => {
    if (!ibxMeta.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        g.gain.setValueAtTime(0.0001, now + i * 0.11);
        g.gain.exponentialRampToValueAtTime(0.06, now + i * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.26);
      });
      setTimeout(() => { try { ctx.close(); } catch {} }, 600);
    } catch {}
  };

  const relTimeRu = (isoOrMs) => {
    const ts = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs || "");
    if (!ts || Number.isNaN(ts)) return "";
    const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 60) return "только что";
    if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
    return new Date(ts).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
  };

  const parseStarsFromIssue = (title, body) => {
    const txt = `${title || ""}\n${body || ""}`;
    const m = txt.match(/([1-5])\s*\/\s*5/);
    return m ? Number(m[1]) : 0;
  };

  const isSafeHttpsUrl = (u) => {
    try { const parsed = new URL(String(u || "")); return parsed.protocol === "https:"; } catch { return false; }
  };

  const getAllInboxItems = () => {
    const localItems = readJsonLs(IBX_LOCAL_KEY, []);
    const all = [
      ...(Array.isArray(localItems) ? localItems : []),
      ...(Array.isArray(ibxRelayCache) ? ibxRelayCache : []),
      ...(Array.isArray(ibxMeta.ghCache) ? ibxMeta.ghCache : [])
    ];
    const seen = new Set();
    const uniq = [];
    for (const it of all) {
      if (!it || !it.id || seen.has(it.id)) continue;
      seen.add(it.id);
      uniq.push(it);
    }
    uniq.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
    return uniq;
  };

  const renderInbox = () => {
    const readSet = new Set(ibxMeta.readIds);
    const all = getAllInboxItems();
    const unreadCnt = all.filter((x) => !readSet.has(x.id)).length;

    const badge = $("inbox-badge");
    if (badge) {
      badge.textContent = unreadCnt > 9 ? "9+" : String(unreadCnt);
      badge.classList.toggle("hidden", unreadCnt <= 0);
    }
    const pill = $("ibx-unread-pill");
    if (pill) {
      pill.textContent = `${unreadCnt} новых`;
      pill.classList.toggle("hidden", unreadCnt <= 0);
    }
    document.querySelectorAll("#inbox-popover .ibx-flt").forEach((b) => {
      b.classList.toggle("active", b.dataset.flt === ibxFilter);
    });

    const listEl = $("ibx-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    const filtered = ibxFilter === "unread" ? all.filter((x) => !readSet.has(x.id)) : all;
    if (!filtered.length) {
      const emp = document.createElement("div");
      emp.className = "ibx-empty";
      emp.textContent = ibxFilter === "unread"
        ? "Непрочитанных сообщений нет."
        : "Пока нет отзывов. Отзывы с GitHub Issues и ваши локальные тесты появятся здесь.";
      listEl.appendChild(emp);
      return;
    }

    for (const item of filtered.slice(0, 40)) {
      const isUnread = !readSet.has(item.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "ibx-item" + (isUnread ? " is-unread" : "");

      const top = document.createElement("div");
      top.className = "ibx-item-top";
      const who = document.createElement("div");
      who.className = "ibx-item-who";
      if (isUnread) {
        const dot = document.createElement("span");
        dot.className = "ibx-dot";
        who.appendChild(dot);
      }
      const authorSpan = document.createElement("span");
      authorSpan.textContent = item.author || "Пользователь";
      who.appendChild(authorSpan);
      top.appendChild(who);
      if (item.stars >= 1 && item.stars <= 5) {
        const st = document.createElement("span");
        st.className = "ibx-stars";
        st.textContent = "★".repeat(item.stars) + "☆".repeat(5 - item.stars);
        top.appendChild(st);
      }
      card.appendChild(top);

      if (item.title) {
        const ti = document.createElement("div");
        ti.className = "ibx-item-title";
        ti.textContent = item.title;
        card.appendChild(ti);
      }
      if (item.body) {
        const bd = document.createElement("div");
        bd.className = "ibx-item-body";
        bd.textContent = item.body;
        card.appendChild(bd);
      }

      const foot = document.createElement("div");
      foot.className = "ibx-item-foot";
      const src = document.createElement("span");
      src.className = "ibx-src";
      src.textContent = item.srcLabel || "GitHub";
      const tm = document.createElement("span");
      tm.textContent = relTimeRu(item.ts);
      foot.appendChild(src);
      foot.appendChild(tm);
      card.appendChild(foot);

      card.addEventListener("click", () => {
        if (!readSet.has(item.id)) {
          ibxMeta.readIds.push(item.id);
          if (ibxMeta.readIds.length > 300) ibxMeta.readIds = ibxMeta.readIds.slice(-300);
          writeJsonLs(IBX_META_KEY, ibxMeta);
          renderInbox();
        }
        if (item.url && isSafeHttpsUrl(item.url)) {
          send({ action: "tab_new", url: item.url });
          toggleInboxPopover(false);
        }
      });
      listEl.appendChild(card);
    }
  };

  const notifyIfNewMessages = (items) => {
    const known = new Set(ibxMeta.notifiedIds);
    const readSet = new Set(ibxMeta.readIds);
    const fresh = items.filter((it) => !known.has(it.id) && !readSet.has(it.id));
    if (!fresh.length) return;
    fresh.forEach((it) => known.add(it.id));
    ibxMeta.notifiedIds = Array.from(known).slice(-300);
    writeJsonLs(IBX_META_KEY, ibxMeta);
    const newest = fresh[0];
    const starTxt = newest.stars > 0 ? ` ${newest.stars}★` : "";
    showToast(fresh.length === 1 ? `Новое сообщение${starTxt} от ${newest.author || "пользователя"}` : `Новых сообщений: ${fresh.length}`);
    playInboxChime();
  };

  const pollInbox = async (manual = false) => {
    if (ibxBusy) return;
    ibxBusy = true;
    const statusEl = $("ibx-status");
    if (manual && statusEl) statusEl.textContent = "Проверяю новые сообщения...";
    try {
      const headers = { Accept: "application/vnd.github+json" };
      if (!manual && ibxMeta.etag) headers["If-None-Match"] = ibxMeta.etag;
      const r = await fetch(`https://api.github.com/repos/${FB_GH_REPO_SLUG}/issues?state=open&per_page=30&sort=created&direction=desc`, { headers });
      if (r.status === 200) {
        const etag = r.headers.get("ETag") || "";
        const data = await r.json();
        if (Array.isArray(data)) {
          const parsed = data
            .filter((x) => x && !x.pull_request)
            .map((x) => ({
              id: `gh-${x.id}`,
              author: x.user && x.user.login ? `@${x.user.login}` : "GitHub",
              title: String(x.title || "").slice(0, 140),
              body: String(x.body || "").replace(/\r\n/g, "\n").slice(0, 500),
              stars: parseStarsFromIssue(x.title, x.body),
              ts: Date.parse(x.created_at || "") || Date.now(),
              url: String(x.html_url || ""),
              srcLabel: /отзыв|review|mopsx/i.test(String(x.title || "")) ? "Отзыв · GH" : "GitHub Issue"
            }));
          ibxMeta.ghCache = parsed;
          if (etag) ibxMeta.etag = etag;
          writeJsonLs(IBX_META_KEY, ibxMeta);
          notifyIfNewMessages(parsed);
        }
      }
      // Optional custom relay (e.g. ntfy.sh topic JSON poll)
      const relay = String(ibxMeta.relayUrl || "").trim();
      if (relay && isSafeHttpsUrl(relay)) {
        try {
          const pollUrl = /ntfy\.sh\/[^/]+$/i.test(relay) ? `${relay}/json?poll=1&since=24h` : relay;
          const rr = await fetch(pollUrl, { cache: "no-store" });
          if (rr.ok) {
            const rawTxt = await rr.text();
            const parsedRelay = [];
            for (const line of rawTxt.split(/\r?\n/)) {
              const t = line.trim();
              if (!t) continue;
              try {
                const j = JSON.parse(t);
                if (j.event && j.event !== "message") continue;
                const msg = String(j.message || j.text || j.body || "").trim();
                if (!msg) continue;
                const title = String(j.title || "Сообщение").trim();
                parsedRelay.push({
                  id: `rl-${j.id || msg.slice(0, 24)}`,
                  author: String(j.author || "Канал"),
                  title: title.slice(0, 120),
                  body: msg.slice(0, 500),
                  stars: parseStarsFromIssue(title, msg),
                  ts: j.time ? Number(j.time) * 1000 : Date.now(),
                  url: "",
                  srcLabel: "Канал"
                });
              } catch {}
            }
            if (parsedRelay.length) {
              ibxRelayCache = parsedRelay;
              notifyIfNewMessages(parsedRelay);
            }
          }
        } catch {}
      }
      if (statusEl) {
        const hhmm = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
        statusEl.textContent = `Обновлено в ${hhmm} · автопроверка каждые 4 мин`;
      }
    } catch {
      if (statusEl) statusEl.textContent = "Не удалось проверить GitHub — показан кэш";
    } finally {
      ibxBusy = false;
      renderInbox();
    }
  };

  function toggleInboxPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.inboxOpen;
    state.inboxOpen = next;
    if (inboxPopoverEl) {
      if (next) {
        closeAllPopovers("inbox");
        renderInbox();
        inboxPopoverEl.classList.remove("hidden");
        placeToolPopover(inboxPopoverEl, $("btn-panel-inbox") || $("btn-panel-settings"));
        popSlide(inboxPopoverEl, true, { dir: "down", rad: 15, durOpen: 215 });
        pollInbox(false);
      } else {
        popSlide(inboxPopoverEl, false, { dir: "down", rad: 15, durClose: 145 });
      }
    }
    syncToolBtnActive();
  }

  $("btn-panel-inbox")?.addEventListener("click", (e) => { e.stopPropagation(); toggleInboxPopover(undefined); });
  $("ibx-close")?.addEventListener("click", () => toggleInboxPopover(false));
  $("ibx-refresh")?.addEventListener("click", () => pollInbox(true));
  $("ibx-write-btn")?.addEventListener("click", () => { toggleInboxPopover(false); openFeedbackModal(true); });
  $("ibx-mark-all")?.addEventListener("click", () => {
    const ids = getAllInboxItems().map((x) => x.id);
    const merged = new Set([...ibxMeta.readIds, ...ids]);
    ibxMeta.readIds = Array.from(merged).slice(-400);
    ibxMeta.notifiedIds = Array.from(new Set([...ibxMeta.notifiedIds, ...ids])).slice(-400);
    writeJsonLs(IBX_META_KEY, ibxMeta);
    renderInbox();
    showToast("Все сообщения отмечены прочитанными");
  });
  $("ibx-cfg-btn")?.addEventListener("click", () => {
    const panel = $("ibx-cfg-panel");
    if (!panel) return;
    panel.classList.toggle("hidden");
    if ($("ibx-sound")) $("ibx-sound").checked = !!ibxMeta.sound;
    if ($("ibx-relay-in")) $("ibx-relay-in").value = ibxMeta.relayUrl || "";
    requestAnimationFrame(() => { if (!popAnim.active) reportPopover(); });
  });
  $("ibx-sound")?.addEventListener("change", (e) => {
    ibxMeta.sound = !!e.target.checked;
    writeJsonLs(IBX_META_KEY, ibxMeta);
  });
  $("ibx-relay-save")?.addEventListener("click", () => {
    const v = String($("ibx-relay-in")?.value || "").trim();
    if (v && !isSafeHttpsUrl(v)) { showToast("Укажите корректный https:// адрес"); return; }
    ibxMeta.relayUrl = v;
    writeJsonLs(IBX_META_KEY, ibxMeta);
    showToast(v ? "Дополнительный канал сохранён" : "Дополнительный канал очищен");
    pollInbox(true);
  });
  document.querySelectorAll("#inbox-popover .ibx-flt").forEach((b) => {
    b.addEventListener("click", () => { ibxFilter = b.dataset.flt || "all"; renderInbox(); });
  });

  // Feedback Modal logic
  let fbPicked = 0;
  let fbHover = 0;
  let fbTags = new Set();
  const syncFbCount = () => {
    const ta = $("fb-text");
    const c = $("fb-count");
    if (ta && c) c.textContent = `${ta.value.length} / 1000`;
  };
  const syncFbGhStars = () => {
    const pill = $("fb-gh-count");
    if (!pill) return;
    const st = window.mopsStats?.readCache?.()?.gh?.stars;
    if (typeof st === "number" && st >= 0) {
      pill.textContent = `★ ${st}`;
      pill.classList.remove("hidden");
    } else {
      pill.classList.add("hidden");
    }
  };
  const paintFbStars = () => {
    const active = fbHover || fbPicked;
    if (feedbackModalEl) feedbackModalEl.setAttribute("data-rating", String(active));
    document.querySelectorAll("#fb-stars .fb-star").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.val || 0) <= active);
    });
    const lbl = $("fb-rating-lbl");
    if (lbl) {
      lbl.textContent = FB_LABELS[active] || FB_LABELS[0];
      lbl.classList.toggle("is-picked", active > 0);
    }
    const subBtn = $("fb-submit");
    if (subBtn) subBtn.disabled = fbPicked < 1;
  };
  const paintFbChips = () => {
    document.querySelectorAll("#fb-chips .fb-chip").forEach((c) => {
      c.classList.toggle("is-on", fbTags.has(c.dataset.tag));
    });
  };
  const closeFeedbackModal = (mode) => {
    if (!feedbackModalEl || feedbackModalEl.classList.contains("hidden")) return;
    if (mode === "snooze") { fbState.dismissedAt = Date.now(); writeJsonLs(FB_KEY, fbState); }
    else if (mode === "never") { fbState.neverAsk = true; writeJsonLs(FB_KEY, fbState); }
    popSlide(feedbackModalEl, false, { dir: "center", rad: 16, baseTransform: "translate(-50%, -50%)", durClose: 150 });
  };
  const openFeedbackModal = (force = false) => {
    if (!feedbackModalEl) return;
    if (!force) {
      if (fbState.submitted || fbState.neverAsk) return;
      if (fbState.dismissedAt && (Date.now() - fbState.dismissedAt < FB_SNOOZE_MS)) return;
      if (document.hidden || state.updateOpen || state.openPanel) return;
      if (confirmModalEl && !confirmModalEl.classList.contains("hidden")) return;
      if (grpModal && !grpModal.classList.contains("hidden")) return;
      if (state.bmOpen || state.histOpen || state.dlOpen || state.transOpen || state.plugOpen || state.calcOpen || state.currOpen || state.volOpen || state.spdOpen || state.ytbarOpen || state.aiOpen || state.chessOpen || state.inboxOpen || state.plugMoreOpen || state.findOpen) return;
    }
    closeAllPopovers();
    fbPicked = fbState.rating || 0;
    fbHover = 0;
    fbTags = new Set(Array.isArray(fbState.tags) ? fbState.tags : []);
    if ($("fb-text")) $("fb-text").value = fbState.text || "";
    $("fb-step-form")?.classList.remove("hidden");
    $("fb-step-thanks")?.classList.add("hidden");
    paintFbStars();
    paintFbChips();
    syncFbCount();
    syncFbGhStars();
    feedbackModalEl.classList.remove("hidden");
    popSlide(feedbackModalEl, true, { dir: "center", rad: 16, baseTransform: "translate(-50%, -50%)", durOpen: 230 });
  };
  window.__mopsxOpenFeedback = () => openFeedbackModal(true);

  const openGhRepo = () => {
    fbState.starredClicked = true;
    writeJsonLs(FB_KEY, fbState);
    send({ action: "tab_new", url: FB_GH_REPO });
    showToast("Открыли GitHub — будем рады звезде ⭐");
  };
  const openGhIssueWithFeedback = () => {
    const stars = fbState.rating || fbPicked || 0;
    const starStr = stars > 0 ? "★".repeat(stars) + "☆".repeat(5 - stars) : "без оценки";
    const tags = Array.isArray(fbState.tags) && fbState.tags.length ? `\nТемы: ${fbState.tags.join(", ")}` : "";
    const comment = (fbState.text || "").trim();
    const title = `Отзыв о MopsX: ${stars}/5`;
    const body = `Оценка: ${starStr} (${stars}/5)${tags}\n\n${comment || "(без комментария)"}`;
    send({ action: "tab_new", url: `${FB_GH_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}` });
    closeFeedbackModal("done");
    showToast("Открыли форму отзыва на GitHub");
  };

  document.querySelectorAll("#fb-stars .fb-star").forEach((btn) => {
    const v = Number(btn.dataset.val || 0);
    btn.addEventListener("mouseenter", () => { fbHover = v; paintFbStars(); });
    btn.addEventListener("mouseleave", () => { fbHover = 0; paintFbStars(); });
    btn.addEventListener("click", () => { fbPicked = v; paintFbStars(); });
  });
  document.querySelectorAll("#fb-chips .fb-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const tg = chip.dataset.tag;
      if (!tg) return;
      if (fbTags.has(tg)) fbTags.delete(tg); else fbTags.add(tg);
      paintFbChips();
    });
  });
  $("fb-text")?.addEventListener("input", syncFbCount);
  $("fb-gh-quick")?.addEventListener("click", openGhRepo);
  $("fb-thanks-star")?.addEventListener("click", openGhRepo);
  $("fb-thanks-issue")?.addEventListener("click", openGhIssueWithFeedback);
  $("fb-x")?.addEventListener("click", () => closeFeedbackModal("snooze"));
  $("fb-later")?.addEventListener("click", () => closeFeedbackModal("snooze"));
  $("fb-never")?.addEventListener("click", () => closeFeedbackModal("never"));
  $("fb-done")?.addEventListener("click", () => closeFeedbackModal("done"));
  $("fb-done-x")?.addEventListener("click", () => closeFeedbackModal("done"));
  $("fb-submit")?.addEventListener("click", async () => {
    if (fbPicked < 1) return;
    const text = ($("fb-text")?.value || "").trim().slice(0, 1000);
    const tags = Array.from(fbTags);
    fbState.rating = fbPicked;
    fbState.text = text;
    fbState.tags = tags;
    fbState.submitted = true;
    fbState.submittedAt = Date.now();
    writeJsonLs(FB_KEY, fbState);

    // Push into local Inbox immediately so user sees it right away with badge!
    const localItems = readJsonLs(IBX_LOCAL_KEY, []);
    const newItem = {
      id: `loc-${Date.now()}`,
      author: "Вы (локально)",
      title: `Оценка: ${fbPicked}/5${tags.length ? " · " + tags.join(", ") : ""}`,
      body: text || "(без комментария)",
      stars: fbPicked,
      ts: Date.now(),
      url: "",
      srcLabel: "Локально"
    };
    const nextLocal = [newItem, ...(Array.isArray(localItems) ? localItems : [])].slice(0, 50);
    writeJsonLs(IBX_LOCAL_KEY, nextLocal);
    ibxMeta.notifiedIds.push(newItem.id);
    writeJsonLs(IBX_META_KEY, ibxMeta);
    renderInbox();

    // Optional relay POST (only if configured in Inbox settings)
    const relay = String(ibxMeta.relayUrl || "").trim();
    if (relay && isSafeHttpsUrl(relay)) {
      try {
        await fetch(relay, {
          method: "POST",
          headers: { "Title": `MopsX ${fbPicked}/5`, "Content-Type": "text/plain; charset=utf-8" },
          body: `${"★".repeat(fbPicked)}${"☆".repeat(5 - fbPicked)} (${fbPicked}/5)${tags.length ? " [" + tags.join(", ") + "]" : ""}\n${text || "(без комментария)"}`
        });
      } catch {}
    }

    const isHigh = fbPicked >= 4;
    if ($("fb-thanks-badge")) $("fb-thanks-badge").textContent = `${fbPicked} / 5`;
    if ($("fb-thanks-title")) $("fb-thanks-title").textContent = isHigh ? "Спасибо за высокую оценку!" : "Спасибо за честный отзыв!";
    if ($("fb-summary-stars")) $("fb-summary-stars").textContent = "★".repeat(fbPicked) + "☆".repeat(5 - fbPicked);
    const stBox = $("fb-summary-tags");
    if (stBox) {
      stBox.innerHTML = "";
      tags.forEach((tg) => {
        const sp = document.createElement("span");
        sp.className = "fb-summary-tag";
        sp.textContent = tg;
        stBox.appendChild(sp);
      });
    }
    if ($("fb-summary-text")) $("fb-summary-text").textContent = text || "Без текстового комментария.";
    if ($("fb-thanks-body")) {
      $("fb-thanks-body").textContent = isHigh
        ? "Поставьте звезду на GitHub — и при желании отправьте отзыв автору, чтобы он появился прямо в его входящих!"
        : "Отправьте отзыв автору через GitHub Issue — он сразу прилетит во входящие разработчика.";
    }
    $("fb-step-form")?.classList.add("hidden");
    $("fb-step-thanks")?.classList.remove("hidden");
    requestAnimationFrame(() => { if (!popAnim.active) reportPopover(); });
    playInboxChime();
    showToast("Отзыв добавлен в «Входящие»!");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (feedbackModalEl && !feedbackModalEl.classList.contains("hidden")) closeFeedbackModal(fbState.submitted ? "done" : "snooze");
      else if (state.inboxOpen) toggleInboxPopover(false);
    }
  });

  renderInbox();
  setTimeout(() => pollInbox(false), 10000);
  setInterval(() => { if (!document.hidden) pollInbox(false); }, 4 * 60 * 1000);

  // Track active browsing time (5 min total OR 3rd+ launch with 1 min active)
  const fbTimer = setInterval(() => {
    if (fbState.submitted || fbState.neverAsk) { clearInterval(fbTimer); return; }
    if (document.hidden) return;
    fbState.activeMs = (Number(fbState.activeMs) || 0) + 15000;
    writeJsonLs(FB_KEY, fbState);
    if (fbState.dismissedAt && (Date.now() - fbState.dismissedAt < FB_SNOOZE_MS)) return;
    const ready = fbState.activeMs >= 5 * 60 * 1000 || (fbState.launches >= 3 && fbState.activeMs >= 60 * 1000);
    if (ready) openFeedbackModal(false);
  }, 15000);

  // Password Generator Plugin (cat-pass-gen)
  function generatePassword() {
    const len = Number($("pg-len")?.value || 18);
    if ($("pg-len-val")) $("pg-len-val").textContent = String(len);
    const sets = [];
    if ($("pg-up")?.checked !== false) sets.push("ABCDEFGHJKLMNPQRSTUVWXYZ");
    if ($("pg-lo")?.checked !== false) sets.push("abcdefghijkmnopqrstuvwxyz");
    if ($("pg-num")?.checked !== false) sets.push("23456789");
    if ($("pg-sym")?.checked !== false) sets.push("!@#$%&*_-+=?");
    if (!sets.length) sets.push("abcdefghijkmnopqrstuvwxyz23456789");
    const pool = sets.join("");
    const rnd = new Uint32Array(len);
    crypto.getRandomValues(rnd);
    let out = "";
    for (let i = 0; i < len; i++) out += pool[rnd[i] % pool.length];
    if ($("pg-out")) $("pg-out").value = out;
    const bits = Math.round(len * Math.log2(pool.length));
    const pct = Math.max(15, Math.min(100, Math.round((bits / 128) * 100)));
    const lbl = bits >= 95 ? "Бронебойный" : bits >= 70 ? "Сильный" : bits >= 50 ? "Средний" : "Слабый";
    const col = bits >= 95 ? "#4ade80" : bits >= 70 ? "#38bdf8" : bits >= 50 ? "#fbbf24" : "#f87171";
    if ($("pg-str-lbl")) $("pg-str-lbl").textContent = `${lbl} (~${bits} бит)`;
    if ($("pg-str-fill")) { $("pg-str-fill").style.width = `${pct}%`; $("pg-str-fill").style.background = col; }
  }
  function togglePassgenPopover(forceState, anchorBtn) {
    const pop = $("passgen-popover"); if (!pop) return;
    const next = typeof forceState === "boolean" ? forceState : !state.passgenOpen;
    if (next) {
      const hasPlug = state.plugins.some((p) => p && p.id === "cat-pass-gen" && p.enabled);
      if (!hasPlug) {
        showToast("Включите плагин «Генератор паролей» в Расширениях");
        togglePlugPopover(true);
        return;
      }
    }
    state.passgenOpen = next;
    if (next) {
      closeAllPopovers("passgen"); generatePassword();
      pop.classList.remove("hidden");
      placeToolPopover(pop, anchorBtn || $("btn-plug-passgen") || $("btn-plug-more") || $("btn-panel-plugins"));
      popSlide(pop, true, { dir: "down", rad: 15, durOpen: 205 });
    } else {
      popSlide(pop, false, { dir: "down", rad: 15, durClose: 140 });
    }
    syncToolBtnActive();
    renderPlugToolbarButtons();
  }
  $("pg-close")?.addEventListener("click", () => togglePassgenPopover(false));
  $("pg-gen")?.addEventListener("click", generatePassword);
  ["pg-len", "pg-up", "pg-lo", "pg-num", "pg-sym"].forEach((id) => $(id)?.addEventListener("input", generatePassword));
  $("pg-copy")?.addEventListener("click", async () => {
    const v = $("pg-out")?.value || "";
    if (!v) return;
    try { await navigator.clipboard.writeText(v); showToast("Пароль скопирован"); } catch { showToast("Не удалось скопировать"); }
  });

  // Initial boot (apply cached theme visually without overwriting C++ saved state).
  try {
    const cachedTheme = localStorage.getItem("mopsx_theme_cache");
    if (cachedTheme) state.theme = cachedTheme;
  } catch {}
  applyTheme(state.theme, true);
  if (window.mopsI18n) window.mopsI18n.applyDom(document.body);
  renderBookmarksBar();
  renderDownloadsShelf();
  applyLayoutMode();
  requestAnimationFrame(reportLayout);
  send({ action: "ui_ready" });

})();
