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
    isIncognito: false,
    openPanel: null,
    quickView: "main",
    bmOpen: false,
    histOpen: false,
    histFilter: "all",
    dlOpen: false,
    dlFilter: "all",
    dlSearch: "",
    transOpen: false,
    plugOpen: false,
    plugins: [],
    updateOpen: false,
    updateReleaseId: "",
    appVersion: "2.0.0",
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
  const dlPopover = $("dl-popover");
  const dlpBody = $("dlp-body");
  const dlpSub = $("dlp-sub");
  const dlpControls = $("dlp-controls");
  const dlpSearch = $("dlp-search");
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
      history: state.history.slice(0, 200)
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
  function reportPopover() {
    let activePop = null;
    let rad = 15;
    if (state.updateOpen && updateModal && !updateModal.classList.contains("hidden")) { activePop = updateModal; rad = 24; }
    else if (grpModal && !grpModal.classList.contains("hidden")) { activePop = grpModal; rad = 14; }
    else if (ctxMenu && !ctxMenu.classList.contains("hidden")) { activePop = ctxMenu; rad = 12; }
    else if (grpCtx && !grpCtx.classList.contains("hidden")) { activePop = grpCtx; rad = 12; }
    else if (pageCtx && !pageCtx.classList.contains("hidden")) { activePop = pageCtx; rad = 12; }
    else if (state.bmOpen && bmPopover && !bmPopover.classList.contains("hidden")) activePop = bmPopover;
    else if (state.histOpen && histPopover && !histPopover.classList.contains("hidden")) activePop = histPopover;
    else if (state.dlOpen && dlPopover && !dlPopover.classList.contains("hidden")) activePop = dlPopover;
    else if (state.transOpen && transPopover && !transPopover.classList.contains("hidden")) activePop = transPopover;
    else if (state.plugOpen && plugPopover && !plugPopover.classList.contains("hidden")) activePop = plugPopover;
    else if (state.findOpen && findBar && !findBar.classList.contains("hidden")) { activePop = findBar; rad = 14; }
    else if (suggestEl && !suggestEl.classList.contains("hidden")) { activePop = suggestEl; rad = 14; }
    if (!activePop) {
      if (lastPopKey !== "0,0,0,0,0") {
        lastPopKey = "0,0,0,0,0";
        send({ action: "popover_rect", x: 0, y: 0, w: 0, h: 0, r: 18 });
      }
      return;
    }
    const r = activePop.getBoundingClientRect();
    const isCtx = activePop === ctxMenu || activePop === grpCtx || activePop === pageCtx || activePop === grpModal;
    let x, y, w, h;
    if (isCtx) {
      x = Math.floor(r.left);
      y = Math.floor(r.top);
      w = Math.ceil(r.right) - x;
      h = Math.ceil(r.bottom) - y;
    } else {
      w = Math.max(Math.round(r.width), activePop.offsetWidth || 0);
      h = Math.max(Math.round(r.height), activePop.offsetHeight || 0);
      const cx = r.left + r.width / 2;
      x = Math.round(Math.min(r.left, cx - w / 2));
      y = Math.round(r.top);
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
    b.className = "tab-audio-btn" + (t.muted ? " muted" : "");
    b.title = t.muted ? "Включить звук" : "Выключить звук";
    b.innerHTML = t.muted
      ? '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>'
      : '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path class="wave-1" d="M15.5 8.5a5 5 0 0 1 0 7"/><path class="wave-2" d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>';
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

  function closeAllCtxMenus() {
    let changed = false;
    for (const m of [ctxMenu, grpCtx, pageCtx, grpModal]) {
      if (m && !m.classList.contains("hidden")) {
        m.classList.add("hidden");
        changed = true;
      }
    }
    if (changed) requestAnimationFrame(reportPopover);
  }

  function placeFloatingMenu(el, x, y) {
    el.style.left = "0px";
    el.style.top = "0px";
    el.classList.remove("hidden");
    const r = el.getBoundingClientRect();
    const w = Math.ceil(Math.max(r.width, el.offsetWidth || 224, 180));
    const h = Math.ceil(Math.max(r.height, el.offsetHeight || 160, 60));
    el.style.left = Math.max(6, Math.min(Math.round(x), window.innerWidth - w - 8)) + "px";
    el.style.top = Math.max(6, Math.min(Math.round(y), window.innerHeight - h - 8)) + "px";
    reportPopover();
    requestAnimationFrame(reportPopover);
  }

  function openTabCtxMenu(x, y, tab) {
    closeAllCtxMenus();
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
    closeAllCtxMenus();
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
    closeAllCtxMenus();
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
      grpModal.classList.remove("hidden");
      requestAnimationFrame(() => {
        reportPopover();
        grpNameIn?.focus();
        grpNameIn?.select();
      });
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
  }

  function updateToolbar() {
    const t = getActiveTab();
    if (!t) return;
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
    $("btn-panel-downloads")?.classList.toggle("active", state.dlOpen);
    $("btn-panel-plugins")?.classList.toggle("active", state.plugOpen);
    $("btn-translate")?.classList.toggle("active", state.transOpen);
    $("btn-find-page")?.classList.toggle("active", state.findOpen);
  }

  function closeAllPopovers(except) {
    if (except !== "bm" && state.bmOpen) {
      state.bmOpen = false;
      bmPopover?.classList.add("hidden");
    }
    if (except !== "hist" && state.histOpen) {
      state.histOpen = false;
      histPopover?.classList.add("hidden");
    }
    if (except !== "dl" && state.dlOpen) {
      state.dlOpen = false;
      dlPopover?.classList.add("hidden");
    }
    if (except !== "trans" && state.transOpen) {
      state.transOpen = false;
      transPopover?.classList.add("hidden");
    }
    if (except !== "plug" && state.plugOpen) {
      state.plugOpen = false;
      plugPopover?.classList.add("hidden");
    }
    if (except !== "find" && state.findOpen) {
      state.findOpen = false;
      findBar?.classList.add("hidden");
      send({ action: "find_clear" });
    }
    if (except && except !== "side" && state.openPanel) {
      state.openPanel = null;
      sidePanel?.classList.add("hidden");
      requestAnimationFrame(reportLayout);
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
    const active = state.plugins.filter((p) => p && p.enabled).length;
    if (plugDot) {
      plugDot.textContent = String(active);
      plugDot.classList.toggle("hidden", active === 0);
    }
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
    if (id.includes("yt") || id.includes("vid")) return ["#ef4444", "#f97316"];
    if (id.includes("scroll")) return ["#3b82f6", "#6366f1"];
    if (id.includes("zoom")) return ["#ec4899", "#f43f5e"];
    if (id.includes("chess")) return ["#059669", "#22d3ee"];
    return ["#6366f1", "#22d3ee"];
  }

  function renderPlugPopover() {
    if (!plugpBody) return;
    plugpBody.innerHTML = "";
    const host = getActiveHost();
    const active = state.plugins.filter((p) => p && p.enabled).length;
    const hereOn = host ? state.plugins.filter((p) => p && p.enabled && pluginMatchesHost(p.matches, host)).length : 0;
    if (plugpSub) {
      plugpSub.textContent = host
        ? `Вкл: ${active}/${state.plugins.length} · На ${host}: ${hereOn}`
        : `Активно: ${active} из ${state.plugins.length}`;
    }

    document.querySelectorAll("#plugp-tabs .plug-tab").forEach((tb) => {
      tb.classList.toggle("active", tb.dataset.ptab === plugFilterTab);
    });

    const q = plugSearchQ.trim().toLowerCase();
    if (plugFilterTab === "store") plugFilterTab = "all";

    let list = state.plugins.map((pl, idx) => ({ pl, idx, here: !!(host && pluginMatchesHost(pl.matches, host)) }));
    if (plugFilterTab === "on") list = list.filter((x) => x.pl && x.pl.enabled);
    if (plugFilterTab === "site") list = list.filter((x) => x.here);
    if (q) {
      list = list.filter((x) => ((x.pl.name || "") + " " + (x.pl.desc || "") + " " + (x.pl.matches || "")).toLowerCase().includes(q));
    }
    list.sort((a, b) => Number(b.here && b.pl.enabled) - Number(a.here && a.pl.enabled) || Number(b.pl.enabled) - Number(a.pl.enabled));

    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "bh-empty";
      const hasAny = state.plugins.length > 0;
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
          const next = state.plugins.filter((_, i) => i !== idx);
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
      plugPopover.classList.toggle("hidden", !next);
      if (next) {
        const anchor = $("btn-panel-plugins");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 386, Math.round(window.innerWidth - r.right - 20)));
          plugPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        closeAllPopovers("plug");
        renderPlugPopover();
        send({ action: "plugins_get" });
      }
    }
    requestAnimationFrame(reportPopover);
    updatePanelButtons();
  }

  function toggleTranslatePopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.transOpen;
    state.transOpen = next;
    if (transPopover) {
      transPopover.classList.toggle("hidden", !next);
      if (next) {
        const anchor = $("btn-translate");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.round(window.innerWidth - r.right - 12));
          transPopover.style.right = `${rightPx}px`;
        }
      }
    }
    if (next) {
      closeAllPopovers("trans");
      syncTransUi();
    }
    requestAnimationFrame(reportPopover);
    updatePanelButtons();
  }

  function updateDownloadsHeader() {
    const liveCount = state.downloads.filter((d) => d.state === "in_progress").length;
    if (dlpSub) {
      dlpSub.textContent = liveCount > 0
        ? `Активных: ${liveCount} · Всего: ${state.downloads.length}`
        : (state.downloads.length > 0 ? `Файлов: ${state.downloads.length}` : "Загрузки пусты");
    }
    if (dlpControls) {
      dlpControls.classList.toggle("hidden", state.downloads.length === 0);
      dlpControls.querySelectorAll(".dlp-chip").forEach((ch) => {
        ch.classList.toggle("active", ch.dataset.filter === state.dlFilter);
      });
    }
  }

  function renderDownloadsPopover() {
    if (!dlpBody) return;
    dlpBody.innerHTML = "";
    updateDownloadsHeader();
    if (state.downloads.length === 0) {
      const empty = document.createElement("div");
      empty.className = "dlp-empty";
      empty.innerHTML = `
        <div class="dlp-empty-ring">
          <svg viewBox="0 0 24 24"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 20h14"/></svg>
        </div>
        <h4>Загрузок пока нет</h4>
        <p>Скачанные файлы, картинки и архивы появятся здесь с прогрессом, типом файла и скоростью</p>
        <button type="button" class="panel-btn" id="dlp-open-empty">Открыть папку Загрузки</button>
      `;
      empty.querySelector("#dlp-open-empty").addEventListener("click", () => send({ action: "open_downloads_folder" }));
      dlpBody.appendChild(empty);
    } else {
      const q = (state.dlSearch || "").trim().toLowerCase();
      const filtered = state.downloads.filter((d) => {
        if (state.dlFilter === "live" && d.state !== "in_progress" && d.state !== "paused") return false;
        if (state.dlFilter === "done" && d.state !== "completed") return false;
        if (q && !(d.name || "").toLowerCase().includes(q)) return false;
        return true;
      });
      if (filtered.length === 0) {
        dlpBody.innerHTML = `<div class="bh-empty"><div class="bh-empty-ic"><svg viewBox="0 0 24 24"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 20h14"/></svg></div><div>Ничего не найдено</div><span>Поменяйте фильтр или запрос</span></div>`;
      } else {
        for (const d of filtered) dlpBody.appendChild(createDownloadCard(d));
      }
    }
    requestAnimationFrame(reportPopover);
  }

  function toggleDownloadsPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.dlOpen;
    state.dlOpen = next;
    if (dlPopover) dlPopover.classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers("dl");
      renderDownloadsPopover();
    } else {
      requestAnimationFrame(reportPopover);
    }
    updatePanelButtons();
  }

  function toggleBmPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.bmOpen;
    state.bmOpen = next;
    if (bmPopover) {
      bmPopover.classList.toggle("hidden", !next);
      if (next) {
        const anchor = $("btn-panel-bookmarks");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 416, Math.round(window.innerWidth - r.right - 20)));
          bmPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        closeAllPopovers("bm");
        renderBmPopover();
      }
    }
    requestAnimationFrame(reportPopover);
    updatePanelButtons();
  }

  function toggleHistPopover(forceState) {
    const next = typeof forceState === "boolean" ? forceState : !state.histOpen;
    state.histOpen = next;
    if (histPopover) {
      histPopover.classList.toggle("hidden", !next);
      if (next) {
        const anchor = $("btn-panel-history");
        if (anchor) {
          const r = anchor.getBoundingClientRect();
          const rightPx = Math.max(14, Math.min(window.innerWidth - 416, Math.round(window.innerWidth - r.right - 20)));
          histPopover.style.right = `${Math.max(14, rightPx)}px`;
        }
        closeAllPopovers("hist");
        renderHistPopover();
      }
    }
    requestAnimationFrame(reportPopover);
    updatePanelButtons();
  }

  function togglePanel(name) {
    if (name === "downloads") {
      toggleDownloadsPopover(true);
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
      state.openPanel = null;
      sidePanel.classList.add("hidden");
    } else {
      state.openPanel = name;
      state.panelFilter = "";
      if (name === "settings") state.quickView = "main";
      sidePanel.classList.remove("hidden");
      renderPanel();
    }
    updatePanelButtons();
    requestAnimationFrame(reportLayout);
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

      if (window._mopsLastQuickView !== state.quickView) {
        window._mopsLastQuickView = state.quickView;
        panelBody.classList.remove("panel-subview-enter");
        void panelBody.offsetWidth;
        panelBody.classList.add("panel-subview-enter");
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
          const res = await window.mopsStats.loadAll(force);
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
            rightText: (() => {
              const c = readCombinedCache();
              const u = state.usageStats || c?.usage;
              const g = state.dlStats || c?.gh;
              return `${u ? u.totalUsers : "—"} / ${g ? g.totalDownloads : "—"}`;
            })(),
            isBadge: true,
            rightOn: ((state.usageStats || readCombinedCache()?.usage)?.totalUsers || 0) > 0,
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
        let hasCustomBg = false;
        try { hasCustomBg = !!localStorage.getItem(CUSTOM_BG_KEY); } catch {}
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

        const curLight = typeof nt.bgLight === "number" ? nt.bgLight : Math.max(30, 100 - (nt.bgDim ?? 0));
        themeCard.appendChild(makeRangeRow("Яркость обоев (светлее / темнее)", curLight, 45, 145, "%", (v) => {
          nt = loadQuickNt(); nt.bgLight = v; nt.bgDim = Math.max(0, 100 - v); saveQuickNt();
        }));
        themeCard.appendChild(makeRangeRow("Размытие обоев", nt.bgBlur ?? 0, 0, 16, " px", (v) => {
          nt = loadQuickNt(); nt.bgBlur = v; saveQuickNt();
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
        [["display", "Стандарт"], ["mono", "Моно"], ["serif", "Классик"], ["rounded", "Мягкий"]].forEach(([fid, lbl]) => {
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

        const dlCard = document.createElement("div");
        dlCard.className = "setting-card";
        dlCard.innerHTML = `<div class="setting-label">Скачали и пользуются MopsX</div>`;
        const kpis = document.createElement("div");
        kpis.className = "stat-kpis";
        kpis.innerHTML = `
          <div class="stat-kpi"><div class="stat-kpi-val">${ghStats ? ghStats.totalDownloads : "…"}</div><div class="stat-kpi-lbl">Скачали (GitHub)</div></div>
          <div class="stat-kpi"><div class="stat-kpi-val">${uStats ? uStats.totalUsers : "…"}</div><div class="stat-kpi-lbl">Пользуются</div></div>
          <div class="stat-kpi"><div class="stat-kpi-val">${uStats ? uStats.activeToday : "…"}</div><div class="stat-kpi-lbl">Сегодня</div></div>
        `;
        dlCard.appendChild(kpis);

        if (ghStats && Array.isArray(ghStats.releases) && ghStats.releases.length > 0) {
          const relLbl = document.createElement("div");
          relLbl.className = "setting-desc";
          relLbl.textContent = `Скачивания по релизам · Новых сегодня: ${uStats ? uStats.newToday : 0} · Звёзд: ${ghStats.stars}`;
          dlCard.appendChild(relLbl);
          const relBars = document.createElement("div");
          relBars.className = "stat-bar-list is-scrollable";
          const maxR = Math.max(1, ...ghStats.releases.map((r) => Number(r.count || 0)));
          ghStats.releases.forEach((r) => {
            const cnt = Number(r.count || 0);
            const pct = Math.round((cnt / maxR) * 100);
            const row = document.createElement("div");
            row.className = "stat-bar-row";
            row.innerHTML = `
              <div class="stat-bar-head"><span>${r.tag}${r.sizeMb ? ` · ${r.sizeMb} МБ` : ""}</span><strong>${cnt}</strong></div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${cnt > 0 ? Math.max(8, pct) : 0}%"></div></div>
            `;
            relBars.appendChild(row);
          });
          dlCard.appendChild(relBars);
        }

        if (uStats && Array.isArray(uStats.history) && uStats.history.length > 0) {
          const histLbl = document.createElement("div");
          histLbl.className = "setting-desc";
          histLbl.textContent = tUi("Активность по дням");
          dlCard.appendChild(histLbl);
          const barList = document.createElement("div");
          barList.className = "stat-bar-list";
          const recent = uStats.history.slice(-7).reverse();
          const maxD = Math.max(1, ...recent.map((h) => Number(h.hit_count || 0)));
          recent.forEach((h) => {
            const cnt = Number(h.hit_count || 0);
            const pct = Math.round((cnt / maxD) * 100);
            const row = document.createElement("div");
            row.className = "stat-bar-row";
            row.innerHTML = `
              <div class="stat-bar-head"><span>${h.hit_date || ""}</span><strong>${cnt}</strong></div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${cnt > 0 ? Math.max(8, pct) : 0}%"></div></div>
            `;
            barList.appendChild(row);
          });
          dlCard.appendChild(barList);
        }

        const dlAct = document.createElement("div");
        dlAct.className = "action-grid";
        const refBtn = document.createElement("button");
        refBtn.type = "button"; refBtn.className = "panel-btn primary"; refBtn.textContent = "Обновить";
        refBtn.addEventListener("click", async () => {
          refBtn.disabled = true; refBtn.textContent = "…";
          await loadAnalyticsAndReleases(true);
        });
        const cpBtn = document.createElement("button");
        cpBtn.type = "button"; cpBtn.className = "panel-btn"; cpBtn.textContent = "Поделиться";
        cpBtn.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(SHARE_SETUP_URL); showToast("Ссылка скопирована"); } catch {}
        });
        dlAct.appendChild(refBtn);
        dlAct.appendChild(cpBtn);
        dlCard.appendChild(dlAct);
        panelBody.appendChild(dlCard);

        const geoCard = document.createElement("div");
        geoCard.className = "setting-card";
        geoCard.innerHTML = `<div class="setting-label">Страны пользователей</div>`;
        const cList = uStats && Array.isArray(uStats.countries) ? uStats.countries : [];
        if (cList.length > 0) {
          const dn = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames([curLangObj.code], { type: "region" }) : null;
          const totalCc = Math.max(1, cList.reduce((s, c) => s + Number(c.count || 0), 0));
          const maxG = Math.max(1, ...cList.map((c) => Number(c.count || 0)));
          const gList = document.createElement("div");
          gList.className = "stat-bar-list";
          cList.forEach((c) => {
            const code = String(c.code || "OTHER").toUpperCase();
            let cName = code === "OTHER" ? "Другие" : code;
            if (code !== "OTHER" && dn && /^[A-Z]{2}$/.test(code)) {
              try { cName = dn.of(code) || code; } catch {}
            }
            const pct = Math.round((Number(c.count || 0) / maxG) * 100);
            const share = Math.round((Number(c.count || 0) / totalCc) * 100);
            const row = document.createElement("div");
            row.className = "stat-bar-row";
            row.innerHTML = `
              <div class="stat-bar-head"><span>${code} · ${cName}</span><strong>${c.count}<span class="stat-pct-chip">${share}%</span></strong></div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.max(8, pct)}%"></div></div>
            `;
            gList.appendChild(row);
          });
          geoCard.appendChild(gList);
        } else {
          const gNote = document.createElement("div");
          gNote.className = "setting-desc";
          gNote.textContent = uStats ? "Пока собрано 0 стран — страны добавляются по мере запусков пользователей." : "Загрузка данных по странам...";
          geoCard.appendChild(gNote);
        }
        panelBody.appendChild(geoCard);

        const locCard = document.createElement("div");
        locCard.className = "setting-card";
        locCard.innerHTML = `<div class="setting-label">Браузер на этом ПК</div>`;
        const sleepCnt = state.tabs.filter((t) => t.sleeping).length;
        const myCc = (() => { try { return localStorage.getItem("mopsx_my_country_v1") || ""; } catch { return ""; } })();
        locCard.innerHTML += `<div class="perf-badge">v${state.appVersion}${myCc ? ` · ${myCc}` : ""} · Вкладок: ${state.tabs.length} (${sleepCnt} спят) · Shield: ${state.totalBlocked}</div>`;
        panelBody.appendChild(locCard);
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

  function renderSuggestions(skipNet) {
    const rawQ = omnibox.value.trim();
    const q = rawQ.toLowerCase();
    if (!q) {
      suggestWebItems = [];
      suggestRendered = [];
      suggestSelIdx = -1;
      suggestEl.classList.add("hidden");
      requestAnimationFrame(reportPopover);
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
      suggestEl.classList.add("hidden");
      requestAnimationFrame(reportPopover);
      return;
    }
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
        suggestEl.classList.add("hidden");
        requestAnimationFrame(reportPopover);
        send({ action: "nav_go", url: it.url });
      });
      suggestEl.appendChild(row);
    });
    suggestEl.classList.remove("hidden");
    requestAnimationFrame(reportPopover);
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

  function patchDownloadCard(card, d) {
    const nameEl = card.querySelector(".dl-name");
    nameEl.textContent = d.name || "Файл";
    if (d.state === "completed") {
      nameEl.style.cursor = "pointer";
      nameEl.title = "Нажмите, чтобы открыть файл";
      nameEl.onclick = () => send({ action: "dl_open", id: d.id });
    } else {
      nameEl.style.cursor = "";
      nameEl.title = d.name || "";
      nameEl.onclick = null;
    }
    const badge = card.querySelector(".dl-badge");
    const track = card.querySelector(".dl-track");
    const fill = card.querySelector(".dl-fill");
    const stats = card.querySelector(".dl-stats");
    const etaEl = card.querySelector(".dl-eta");

    const pct = (d.total > 0) ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
    badge.className = "dl-badge";
    if (d.state === "completed") {
      badge.classList.add("ok");
      badge.textContent = "Готово";
      track.classList.add("hidden");
      stats.textContent = d.total > 0 ? formatBytes(d.total) : formatBytes(d.received);
      etaEl.textContent = "";
    } else if (d.state === "paused") {
      badge.textContent = `Пауза ${d.total > 0 ? pct + "%" : ""}`;
      track.classList.remove("hidden");
      fill.style.width = `${pct}%`;
      stats.textContent = d.total > 0 ? `${formatBytes(d.received)} / ${formatBytes(d.total)}` : formatBytes(d.received);
      etaEl.textContent = "На паузе";
    } else if (d.state === "cancelled") {
      badge.classList.add("err");
      badge.textContent = "Отменено";
      track.classList.add("hidden");
      stats.textContent = formatBytes(d.received);
      etaEl.textContent = "";
    } else {
      badge.classList.add("live");
      badge.textContent = d.total > 0 ? `${pct}%` : "Качается";
      track.classList.remove("hidden");
      fill.style.width = d.total > 0 ? `${pct}%` : "35%";
      stats.textContent = d.total > 0 ? `${formatBytes(d.received)} / ${formatBytes(d.total)}` : formatBytes(d.received);
      etaEl.textContent = (d.speed > 0 ? `${formatBytes(d.speed)}/с` : "") + formatEta(d.received, d.total, d.speed);
    }

    const actions = card.querySelector(".dl-actions");
    const prevKey = actions.dataset.state || "";
    if (prevKey !== d.state) {
      actions.dataset.state = d.state;
      actions.innerHTML = "";
      const addBtn = (lbl, cls, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dl-btn" + (cls ? " " + cls : "");
        b.textContent = lbl;
        b.addEventListener("click", fn);
        actions.appendChild(b);
      };
      if (d.state === "in_progress") {
        addBtn("Пауза", "", () => send({ action: "dl_pause", id: d.id }));
        addBtn("Отмена", "danger", () => send({ action: "dl_cancel", id: d.id }));
      } else if (d.state === "paused") {
        addBtn("Продолжить", "primary", () => send({ action: "dl_resume", id: d.id }));
        addBtn("Отмена", "danger", () => send({ action: "dl_cancel", id: d.id }));
      } else if (d.state === "completed") {
        addBtn("Открыть", "primary", () => send({ action: "dl_open", id: d.id }));
        addBtn("В папке", "", () => send({ action: "dl_reveal", id: d.id }));
        addBtn("Убрать", "", () => {
          state.downloads = state.downloads.filter((x) => x.id !== d.id);
          send({ action: "dl_remove", id: d.id });
          renderDownloadsPopover();
        });
      } else {
        addBtn("Убрать", "", () => {
          state.downloads = state.downloads.filter((x) => x.id !== d.id);
          send({ action: "dl_remove", id: d.id });
          renderDownloadsPopover();
        });
      }
    }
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

  function createDownloadCard(d) {
    const card = document.createElement("div");
    card.className = "dl-card";
    card.dataset.dlId = String(d.id);
    const ex = downloadExtInfo(d.name);
    card.innerHTML = `
      <div class="dl-head">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
          <span class="dl-ext-badge ${ex.cls}">${ex.label}</span>
          <span class="dl-name"></span>
        </div>
        <span class="dl-badge"></span>
      </div>
      <div class="dl-track"><div class="dl-fill"></div></div>
      <div class="dl-meta-row"><span class="dl-stats"></span><span class="dl-eta"></span></div>
      <div class="dl-actions"></div>
    `;
    patchDownloadCard(card, d);
    return card;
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

  $("btn-panel-downloads").addEventListener("click", (e) => { e.stopPropagation(); toggleDownloadsPopover(); });
  $("dlp-filters")?.addEventListener("click", (e) => {
    const b = e.target.closest(".dlp-chip");
    if (!b) return;
    state.dlFilter = b.dataset.filter || "all";
    renderDownloadsPopover();
  });
  dlpSearch?.addEventListener("input", () => {
    state.dlSearch = dlpSearch.value;
    renderDownloadsPopover();
  });
  $("dlp-folder")?.addEventListener("click", () => send({ action: "open_downloads_folder" }));
  $("dlp-clear")?.addEventListener("click", () => {
    state.downloads = state.downloads.filter((d) => d.state === "in_progress" || d.state === "paused");
    send({ action: "dl_clear_done" });
    renderDownloadsPopover();
  });
  $("dlp-close")?.addEventListener("click", () => toggleDownloadsPopover(false));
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

  document.addEventListener("click", (e) => {
    if (!e.target || !e.target.isConnected) return;
    if (e.target.closest(".menu-qtile")) return;
    if (state.bmOpen && bmPopover && !bmPopover.contains(e.target) && !e.target.closest("#btn-panel-bookmarks")) {
      toggleBmPopover(false);
    }
    if (state.histOpen && histPopover && !histPopover.contains(e.target) && !e.target.closest("#btn-panel-history")) {
      toggleHistPopover(false);
    }
    if (state.dlOpen && dlPopover && !dlPopover.contains(e.target) && !e.target.closest("#btn-panel-downloads")) {
      toggleDownloadsPopover(false);
    }
    if (state.transOpen && transPopover && !transPopover.contains(e.target) && !e.target.closest("#btn-translate")) {
      toggleTranslatePopover(false);
    }
    if (state.plugOpen && plugPopover && !plugPopover.contains(e.target) && !e.target.closest("#btn-panel-plugins")) {
      togglePlugPopover(false);
    }
    if (cpPopover && !cpPopover.classList.contains("hidden") && !cpPopover.contains(e.target) && !e.target.closest(".cp-swatch-btn")) {
      cpPopover.classList.add("hidden");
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
    state.openPanel = null;
    sidePanel.classList.add("hidden");
    updatePanelButtons();
    requestAnimationFrame(reportLayout);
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
      suggestEl.classList.add("hidden");
      requestAnimationFrame(reportPopover);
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
      suggestEl.classList.add("hidden");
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
      suggestEl.classList.add("hidden");
      requestAnimationFrame(reportPopover);
      send({ action: "nav_go", url: omnibox.value });
      omnibox.blur();
    } else if (e.key === "Escape") {
      suggestEl.classList.add("hidden");
      requestAnimationFrame(reportPopover);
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
    findBar.classList.toggle("hidden", !next);
    if (next) {
      closeAllPopovers("find");
      findInput.focus();
      findInput.select();
      if (findInput.value) runFind(false, true);
    } else {
      send({ action: "find_clear" });
      if (findCount) findCount.classList.add("hidden");
    }
    requestAnimationFrame(reportPopover);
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
  window.addEventListener("blur", closeAllCtxMenus);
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
    closeAllCtxMenus();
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
      if (isImg) addBtn(P_IC.save, "Сохранить изображение", "", false, "save_image", msg.srcUrl);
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
          renderBookmarksBar();
          applyLayoutMode();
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

        case "page_context_menu":
          openPageCtxMenu(msg);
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

        case "tab_activated":
          closeAllCtxMenus();
          state.activeId = msg.id;
          scheduleUIUpdate();
          break;

        case "tab_closed":
          closeAllCtxMenus();
          state.tabs = state.tabs.filter((t) => t.id !== msg.id);
          tabGroupById.delete(msg.id);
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

        case "download_update": {
          let item = state.downloads.find((x) => x.id === msg.id);
          const prevState = item ? item.state : null;
          if (!item) {
            item = {
              id: msg.id,
              name: msg.name || "Файл",
              path: msg.path || "",
              received: msg.received || 0,
              total: typeof msg.total === "number" ? msg.total : -1,
              speed: msg.speed || 0,
              state: msg.state || "in_progress"
            };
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
          updateDownloadDot();
          if (msg.isNew) {
            if (item.state !== "completed") showToast(`Скачивание: ${item.name}`);
            if (!state.dlOpen) toggleDownloadsPopover(true);
            else renderDownloadsPopover();
          } else if (state.dlOpen && dlpBody) {
            updateDownloadsHeader();
            const card = dlpBody.querySelector(`.dl-card[data-dl-id="${item.id}"]`);
            if (card) { patchDownloadCard(card, item); requestAnimationFrame(reportPopover); }
            else renderDownloadsPopover();
          }
          if (item.state === "completed" && (msg.isNew || prevState !== "completed")) {
            showToast(`Скачано: ${item.name}`);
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

        case "plugins_state":
          if (Array.isArray(msg.plugins)) {
            let needsCatalogUpgrade = false;
            const catChess = PLUG_CATALOG.find((c) => c && c.id === "cat-chess-assist");
            const synced = msg.plugins.map((pl) => {
              if (pl && pl.id === "cat-chess-assist" && catChess && pl.js !== catChess.js) {
                needsCatalogUpgrade = true;
                return { ...pl, js: catChess.js };
              }
              return pl;
            });
            state.plugins = synced;
            if (needsCatalogUpgrade) {
              savePluginsList(synced);
            }
            updatePlugBadge();
            if (state.plugOpen) renderPlugPopover();
            if (state.openPanel === "settings") renderPanel();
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

        case "imported_data": {
          const seenBm = new Set(state.bookmarks.map((b) => b.url));
          let addBm = 0, addHist = 0;
          if (Array.isArray(msg.bookmarks)) {
            for (const b of msg.bookmarks) {
              if (b && b.url && !seenBm.has(b.url)) {
                seenBm.add(b.url);
                state.bookmarks.push({ title: b.title || b.url, url: b.url });
                addBm++;
              }
            }
          }
          const seenH = new Set(state.history.map((h) => h.url));
          if (Array.isArray(msg.history)) {
            for (const h of msg.history) {
              if (h && h.url && !seenH.has(h.url)) {
                seenH.add(h.url);
                state.history.push({ title: h.title || h.url, url: h.url, ts: Date.now() });
                addHist++;
              }
            }
          }
          if (state.history.length > 400) state.history = state.history.slice(0, 400);
          saveState();
          updateToolbar();
          if (state.bmOpen) renderBmPopover();
          if (state.histOpen) renderHistPopover();
          showToast(`Импорт (${msg.source || "браузер"}): +${addBm} закладок, +${addHist} истории`);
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
  if (bmPopover) new ResizeObserver(reportPopover).observe(bmPopover);
  if (histPopover) new ResizeObserver(reportPopover).observe(histPopover);
  if (dlPopover) new ResizeObserver(reportPopover).observe(dlPopover);
  if (transPopover) new ResizeObserver(reportPopover).observe(transPopover);
  if (plugPopover) new ResizeObserver(reportPopover).observe(plugPopover);
  if (updateModal) new ResizeObserver(reportPopover).observe(updateModal);
  if (ctxMenu) new ResizeObserver(reportPopover).observe(ctxMenu);
  if (grpCtx) new ResizeObserver(reportPopover).observe(grpCtx);
  if (pageCtx) new ResizeObserver(reportPopover).observe(pageCtx);
  if (grpModal) new ResizeObserver(reportPopover).observe(grpModal);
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

  window.addEventListener("storage", (e) => {
    if (e.key === "mopsx_theme_cache" && e.newValue) {
      applyTheme(e.newValue, true, false);
      if (state.openPanel === "settings") renderPanel();
    } else if (e.key === CUSTOM_BG_KEY || e.key === NT_LAYOUT_KEY) {
      applyCustomVisuals();
      if (state.openPanel === "settings") renderPanel();
    }
  });
  // Global Winter Mode snow across browser chrome
  var syncGlobalSnow = window.createMopsSnow
    ? window.createMopsSnow($("global-snow-canvas"), () => !!loadQuickNt().winterMode, { count: 78 })
    : () => {};

  // Initial boot (apply cached theme visually without overwriting C++ saved state).
  try {
    const cachedTheme = localStorage.getItem("mopsx_theme_cache");
    if (cachedTheme) state.theme = cachedTheme;
  } catch {}
  applyTheme(state.theme, true);
  if (window.mopsI18n) window.mopsI18n.applyDom(document.body);
  renderBookmarksBar();
  applyLayoutMode();
  requestAnimationFrame(reportLayout);
  send({ action: "ui_ready" });

  (async () => {
    const HITS = "https://hitscounter.dev/api/hit";
    const NS = "https://mopsx.browser/v1";
    const TRACKED = new Set(["RU","UA","BY","KZ","DE","PL","US","GB","FR","ES","IT","TR","NL","CZ","SE","FI","CA","BR","IN","JP","KR","CN"]);
    const today = new Date().toISOString().slice(0, 10);
    let updated = false;
    try {
      if (!localStorage.getItem("mopsx_usage_inst_v1")) {
        const r = await fetch(`${HITS}?url=${encodeURIComponent(`${NS}/installs`)}&output=json`, { cache: "no-store" });
        if (r.ok) { localStorage.setItem("mopsx_usage_inst_v1", "1"); updated = true; }
      }
      if (localStorage.getItem("mopsx_usage_dau_v1") !== today) {
        const r = await fetch(`${HITS}?url=${encodeURIComponent(`${NS}/dau`)}&output=json`, { cache: "no-store" });
        if (r.ok) { localStorage.setItem("mopsx_usage_dau_v1", today); updated = true; }
      }
      if (localStorage.getItem("mopsx_usage_geo_day_v1") !== today) {
        let cc = "";
        const tryGeo = async (url, pick) => {
          try {
            const res = await fetch(url, { cache: "no-store" });
            if (res.ok) {
              const j = await res.json();
              const v = pick(j);
              if (v && /^[a-z]{2}$/i.test(String(v).trim())) return String(v).trim().toUpperCase();
            }
          } catch {}
          return "";
        };
        cc = await tryGeo("https://ipwho.is/?fields=success,country_code", (j) => j && j.country_code);
        if (!cc) cc = await tryGeo("https://api.country.is/", (j) => j && j.country);
        if (!cc) cc = await tryGeo("https://get.geojs.io/v1/ip/country.json", (j) => j && j.country);
        if (!cc) {
          try { cc = localStorage.getItem("mopsx_my_country_v1") || ""; } catch {}
        }
        if (cc) {
          try { localStorage.setItem("mopsx_my_country_v1", cc); } catch {}
          const bucket = TRACKED.has(cc) ? cc : "OTHER";
          const hr = await fetch(`${HITS}?url=${encodeURIComponent(`${NS}/cc/${bucket}`)}&output=json`, { cache: "no-store" });
          if (hr.ok) {
            localStorage.setItem("mopsx_usage_geo_day_v1", today);
            updated = true;
          }
        }
      }
      if (updated) {
        try { localStorage.removeItem("mopsx_combined_stats_v1"); } catch {}
      }
    } catch {}
  })();
})();
