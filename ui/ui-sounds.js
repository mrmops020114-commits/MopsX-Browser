// MopsX Independent Click & Hover UI Sound Packs (zero external files, both OFF by default)
(() => {
  const CLICK_KEY = "mopsx_ui_sound_click";
  const HOVER_KEY = "mopsx_ui_sound_hover";
  const SOUND_SEL = [
    ".icon-btn", ".win-orb", ".shield-pill", ".omnibox-act-btn",
    ".menu-qtile", ".menu-item-row", ".ctx-menu button",
    ".dl-btn", ".panel-btn", ".def-btn-primary", ".def-btn-ghost",
    ".def-btn-close", ".side-new-tab", ".ff-case",
    ".trp-btn-main", ".trp-btn-ghost", ".plug-install-btn", ".plug-store-foot-btn",
    ".tab", ".tab-close", ".tab-audio-btn", ".tab-group-pill", ".zoom-badge",
    ".btn", ".nav-btn", ".theme-card", ".seg button", ".switch"
  ].join(",");

  // Carefully voiced acoustic packs (smooth lowpass, soft envelopes, zero harshness)
  const PACKS = {
    glass: {
      label: "Стекло",
      masterLp: 2600,
      hover: { wave: "sine", f0: 660, f1: 790, dur: 0.028, gain: 0.018 },
      click: { wave: "triangle", f0: 215, f1: 92, dur: 0.056, gain: 0.068, noiseFreq: 1850, noiseQ: 1.8, noiseGain: 0.026, noiseDur: 0.020 },
      tab:   { wave: "sine", f0: 340, f1: 185, dur: 0.044, gain: 0.046 },
      close: { wave: "triangle", f0: 175, f1: 74, dur: 0.052, gain: 0.058 },
      chime: { wave: "sine", f0: 523, f1: 659, dur: 0.095, gain: 0.020 }
    },
    metal: {
      label: "Металл",
      masterLp: 4200,
      hover: { wave: "triangle", f0: 1380, f1: 1580, dur: 0.020, gain: 0.013 },
      click: { wave: "sine", f0: 410, f1: 185, dur: 0.036, gain: 0.056, noiseFreq: 3600, noiseQ: 3.4, noiseGain: 0.030, noiseDur: 0.014 },
      tab:   { wave: "triangle", f0: 540, f1: 310, dur: 0.030, gain: 0.036 },
      close: { wave: "sine", f0: 290, f1: 120, dur: 0.038, gain: 0.048 },
      chime: { wave: "sine", f0: 988, f1: 1318, dur: 0.072, gain: 0.016 }
    },
    wood: {
      label: "Дерево",
      masterLp: 1750,
      hover: { wave: "sine", f0: 430, f1: 495, dur: 0.034, gain: 0.022 },
      click: { wave: "sine", f0: 168, f1: 70, dur: 0.068, gain: 0.082, noiseFreq: 1120, noiseQ: 1.4, noiseGain: 0.028, noiseDur: 0.024 },
      tab:   { wave: "sine", f0: 250, f1: 132, dur: 0.052, gain: 0.056 },
      close: { wave: "sine", f0: 138, f1: 62, dur: 0.064, gain: 0.068 },
      chime: { wave: "sine", f0: 392, f1: 587, dur: 0.115, gain: 0.022 }
    },
    bamboo: {
      label: "Бамбук",
      masterLp: 3200,
      hover: { wave: "sine", f0: 840, f1: 1120, dur: 0.034, gain: 0.016 },
      click: { wave: "sine", f0: 495, f1: 248, dur: 0.062, gain: 0.058, noiseFreq: 1620, noiseQ: 2.8, noiseGain: 0.020, noiseDur: 0.020 },
      tab:   { wave: "sine", f0: 660, f1: 440, dur: 0.050, gain: 0.042 },
      close: { wave: "sine", f0: 330, f1: 165, dur: 0.058, gain: 0.048 },
      chime: { wave: "sine", f0: 587, f1: 880, dur: 0.130, gain: 0.022 }
    },
    crystal: {
      label: "Кристалл",
      masterLp: 5200,
      hover: { wave: "sine", f0: 1640, f1: 1980, dur: 0.026, gain: 0.012 },
      click: { wave: "sine", f0: 610, f1: 315, dur: 0.048, gain: 0.046, noiseFreq: 4200, noiseQ: 2.6, noiseGain: 0.020, noiseDur: 0.016 },
      tab:   { wave: "sine", f0: 880, f1: 590, dur: 0.042, gain: 0.034 },
      close: { wave: "sine", f0: 460, f1: 210, dur: 0.046, gain: 0.042 },
      chime: { wave: "sine", f0: 1318, f1: 1760, dur: 0.115, gain: 0.016 }
    },
    stone: {
      label: "Камень",
      masterLp: 1250,
      hover: { wave: "sine", f0: 340, f1: 380, dur: 0.026, gain: 0.020 },
      click: { wave: "sine", f0: 136, f1: 60, dur: 0.062, gain: 0.086, noiseFreq: 780, noiseQ: 1.2, noiseGain: 0.026, noiseDur: 0.022 },
      tab:   { wave: "sine", f0: 205, f1: 108, dur: 0.046, gain: 0.056 },
      close: { wave: "sine", f0: 118, f1: 52, dur: 0.058, gain: 0.068 },
      chime: { wave: "sine", f0: 294, f1: 392, dur: 0.105, gain: 0.022 }
    },
    synth: {
      label: "Синт",
      masterLp: 3400,
      hover: { wave: "sine", f0: 880, f1: 1060, dur: 0.038, gain: 0.015 },
      click: { wave: "sine", f0: 300, f1: 148, dur: 0.072, gain: 0.060, noiseFreq: 2200, noiseQ: 2.0, noiseGain: 0.016, noiseDur: 0.018, harmonic: 2 },
      tab:   { wave: "sine", f0: 440, f1: 277, dur: 0.058, gain: 0.042 },
      close: { wave: "triangle", f0: 220, f1: 98, dur: 0.064, gain: 0.050 },
      chime: { wave: "sine", f0: 740, f1: 987, dur: 0.145, gain: 0.020 }
    },
    ceramic: {
      label: "Керамика",
      masterLp: 2300,
      hover: { wave: "sine", f0: 720, f1: 830, dur: 0.030, gain: 0.016 },
      click: { wave: "sine", f0: 330, f1: 168, dur: 0.054, gain: 0.062, noiseFreq: 1420, noiseQ: 2.1, noiseGain: 0.022, noiseDur: 0.018 },
      tab:   { wave: "sine", f0: 455, f1: 255, dur: 0.046, gain: 0.042 },
      close: { wave: "sine", f0: 250, f1: 118, dur: 0.050, gain: 0.052 },
      chime: { wave: "sine", f0: 523, f1: 698, dur: 0.120, gain: 0.020 }
    },
    porcelain: {
      label: "Фарфор",
      masterLp: 3800,
      hover: { wave: "sine", f0: 1180, f1: 1360, dur: 0.024, gain: 0.013 },
      click: { wave: "sine", f0: 450, f1: 210, dur: 0.044, gain: 0.050, noiseFreq: 3000, noiseQ: 2.5, noiseGain: 0.020, noiseDur: 0.015 },
      tab:   { wave: "sine", f0: 620, f1: 350, dur: 0.036, gain: 0.036 },
      close: { wave: "sine", f0: 320, f1: 145, dur: 0.042, gain: 0.046 },
      chime: { wave: "sine", f0: 880, f1: 1175, dur: 0.095, gain: 0.017 }
    }
  };

  let ctx = null;
  let noiseBuf = null;
  let lastHoverTs = 0;
  let lastHoverEl = null;

  function readKey(key) {
    try {
      const v = localStorage.getItem(key);
      if (v === "off") return "off";
      if (v && PACKS[v]) return v;
    } catch {}
    return "off"; // Fresh install default: strictly silent
  }

  let clickPack = readKey(CLICK_KEY);
  let hoverPack = readKey(HOVER_KEY);

  function getCtx(force) {
    if (clickPack === "off" && hoverPack === "off" && !force) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC({ latencyHint: "interactive" }); } catch { return null; }
    }
    if (ctx.state === "suspended") {
      try { ctx.resume().catch(() => {}); } catch {}
    }
    return ctx;
  }

  function getNoise(ac) {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const len = Math.max(1, Math.floor(ac.sampleRate * 0.045));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
    }
    noiseBuf = buf;
    return buf;
  }

  function makeBus(ac, lpFreq) {
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(lpFreq, ac.currentTime);
    lp.Q.setValueAtTime(0.65, ac.currentTime);
    lp.connect(ac.destination);
    return lp;
  }

  function playTone(ac, dest, spec, t, pitchJitter) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = spec.wave || "sine";
    const jitter = pitchJitter || 1;
    osc.frequency.setValueAtTime(spec.f0 * jitter, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.f1 * jitter), t + spec.dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(spec.gain, t + 0.0045);
    g.gain.exponentialRampToValueAtTime(0.0001, t + spec.dur + 0.010);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + spec.dur + 0.016);
  }

  function playHover(kind, packOverride, force) {
    const p = PACKS[packOverride || hoverPack];
    if (!p) return;
    if (!force) {
      const nowMs = performance.now();
      if (nowMs - lastHoverTs < 60) return;
      lastHoverTs = nowMs;
    }
    const ac = getCtx(!!force);
    if (!ac || (!force && ac.state !== "running")) return;
    const bus = makeBus(ac, p.masterLp);
    const mult = kind === "close" ? 0.88 : kind === "tab" ? 0.94 : 1.0;
    const micro = 0.985 + Math.random() * 0.03;
    playTone(ac, bus, p.hover, ac.currentTime, mult * micro);
  }

  function playClick(kind, packOverride, force) {
    const p = PACKS[packOverride || clickPack];
    if (!p) return;
    const ac = getCtx(!!force);
    if (!ac) return;
    const t = ac.currentTime;
    const bus = makeBus(ac, p.masterLp);
    const micro = 0.982 + Math.random() * 0.036;

    const body = kind === "close" ? p.close : kind === "tab" ? p.tab : p.click;
    playTone(ac, bus, body, t, micro);

    if (kind !== "close" && p.click.harmonic) {
      playTone(ac, bus, {
        wave: "sine",
        f0: body.f0 * p.click.harmonic,
        f1: body.f1 * p.click.harmonic,
        dur: body.dur * 0.85,
        gain: body.gain * 0.22
      }, t, micro);
    }

    if (kind === "btn" || kind === "primary") {
      try {
        const src = ac.createBufferSource();
        src.buffer = getNoise(ac);
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(p.click.noiseFreq * micro, t);
        bp.Q.setValueAtTime(p.click.noiseQ, t);
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(p.click.noiseGain, t + 0.002);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + p.click.noiseDur);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(bus);
        src.start(t);
        src.stop(t + p.click.noiseDur + 0.006);
      } catch {}
    }

    if (kind === "primary") {
      playTone(ac, bus, p.chime, t + 0.008, micro);
    }
  }

  function classify(el) {
    if (el.matches(".win-close,.tab-close,.ctx-danger,.dl-btn.danger")) return "close";
    if (el.matches(".omnibox-act-btn.go,.def-btn-primary,.trp-btn-main,.panel-btn.primary,.shield-pill,.plug-install-btn,.btn-primary,.theme-card")) return "primary";
    if (el.matches(".tab,.tab-group-pill,.nav-btn")) return "tab";
    return "btn";
  }

  window.addEventListener("storage", (e) => {
    if (e.key === CLICK_KEY) clickPack = readKey(CLICK_KEY);
    if (e.key === HOVER_KEY) hoverPack = readKey(HOVER_KEY);
  });

  document.addEventListener("pointermove", (e) => {
    if (hoverPack === "off") { lastHoverEl = null; return; }
    const el = e.target && e.target.closest ? e.target.closest(SOUND_SEL) : null;
    if (el && !el.disabled) {
      if (el !== lastHoverEl) {
        lastHoverEl = el;
        playHover(classify(el), undefined, false);
      }
    } else {
      lastHoverEl = null;
    }
  }, { passive: true });

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || clickPack === "off") return;
    const el = e.target && e.target.closest ? e.target.closest(SOUND_SEL) : null;
    if (!el || el.disabled) return;
    playClick(classify(el), undefined, false);
  }, { passive: true });

  window.addEventListener("storage", (e) => {
    if (e.key === CLICK_KEY) clickPack = readKey(CLICK_KEY);
    if (e.key === HOVER_KEY) hoverPack = readKey(HOVER_KEY);
  });

  window.mopsUiSounds = {
    CLICK_KEY,
    HOVER_KEY,
    hover(el) { if (el) playHover(classify(el), undefined, false); },
    click(el) { if (el) playClick(classify(el), undefined, false); },
    previewClick(packName) {
      const k = packName || clickPack;
      if (k !== "off" && PACKS[k]) playClick("primary", k, true);
    },
    previewHover(packName) {
      const k = packName || hoverPack;
      if (k !== "off" && PACKS[k]) playHover("btn", k, true);
    },
    setClickPack(packName) {
      const valid = (packName === "off" || PACKS[packName]) ? packName : "off";
      clickPack = valid;
      try { localStorage.setItem(CLICK_KEY, valid); } catch {}
      return valid;
    },
    setHoverPack(packName) {
      const valid = (packName === "off" || PACKS[packName]) ? packName : "off";
      hoverPack = valid;
      try { localStorage.setItem(HOVER_KEY, valid); } catch {}
      return valid;
    },
    getClickPack() { return clickPack; },
    getHoverPack() { return hoverPack; },
    getPackLabel(packName) {
      return packName === "off" ? "Без звука" : (PACKS[packName] ? PACKS[packName].label : "Без звука");
    },
    packs: ["off", ...Object.keys(PACKS)]
  };
})();
