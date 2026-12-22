// MopsX Snow Engine — layered depth-of-field snow with 3D flutter, wind gusts,
// pointer breeze, proportional resize, and automatic video/fullscreen masking.
(() => {
  const VIDEO_IFRAME_RE = /(youtube|youtu\.be|twitch|vimeo|rutube|vk\.com\/video|vkvideo|kick\.com|tiktok|dailymotion|streamable|coub|bilibili|kinescope|ok\.ru\/videoembed|plyr|jwplayer|videojs|\/embed\/|player\.)/i;

  function makeRadial(sz, stops) {
    const c = document.createElement("canvas");
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext("2d");
    const r = sz * 0.5;
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    for (const [pos, col] of stops) g.addColorStop(pos, col);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, sz, sz);
    return c;
  }

  function makeClump(sz) {
    const c = document.createElement("canvas");
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext("2d");
    const pts = [
      [0.42, 0.45, 0.34, 0.88],
      [0.59, 0.50, 0.30, 0.72],
      [0.47, 0.62, 0.27, 0.66],
      [0.52, 0.36, 0.22, 0.54]
    ];
    for (const [px, py, rr, al] of pts) {
      const cx = px * sz, cy = py * sz, rad = rr * sz;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255,255,255,${al})`);
      g.addColorStop(0.5, `rgba(232,244,255,${(al * 0.40).toFixed(2)})`);
      g.addColorStop(1, "rgba(220,238,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sz, sz);
    }
    return c;
  }

  function makeCrystal(sz, variant) {
    const c = document.createElement("canvas");
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext("2d");
    const mid = sz * 0.5;
    const glow = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
    glow.addColorStop(0, "rgba(255,255,255,0.40)");
    glow.addColorStop(0.45, "rgba(224,242,254,0.14)");
    glow.addColorStop(1, "rgba(224,242,254,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, sz, sz);

    ctx.save();
    ctx.translate(mid, mid);
    ctx.strokeStyle = "rgba(255,255,255,0.94)";
    ctx.lineCap = "round";
    const arm = sz * 0.40;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((Math.PI / 3) * i);
      ctx.lineWidth = Math.max(1.2, sz * 0.042);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -arm);
      ctx.stroke();

      ctx.lineWidth = Math.max(0.95, sz * 0.028);
      const b1 = arm * (variant ? 0.38 : 0.48);
      const b2 = arm * (variant ? 0.66 : 0.74);
      const b3 = arm * 0.85;
      const len1 = arm * (variant ? 0.30 : 0.25);
      const len2 = arm * (variant ? 0.22 : 0.17);
      const len3 = arm * 0.11;
      ctx.beginPath();
      ctx.moveTo(0, -b1); ctx.lineTo(-len1 * 0.74, -b1 - len1 * 0.66);
      ctx.moveTo(0, -b1); ctx.lineTo(len1 * 0.74, -b1 - len1 * 0.66);
      ctx.moveTo(0, -b2); ctx.lineTo(-len2 * 0.74, -b2 - len2 * 0.66);
      ctx.moveTo(0, -b2); ctx.lineTo(len2 * 0.74, -b2 - len2 * 0.66);
      if (variant) {
        ctx.moveTo(0, -b3); ctx.lineTo(-len3 * 0.7, -b3 - len3 * 0.7);
        ctx.moveTo(0, -b3); ctx.lineTo(len3 * 0.7, -b3 - len3 * 0.7);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.arc(0, 0, sz * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return c;
  }

  let sharedSprites = null;
  function getSprites() {
    if (sharedSprites) return sharedSprites;
    sharedSprites = [
      makeRadial(48, [[0, "rgba(255,255,255,0.98)"], [0.24, "rgba(244,250,255,0.78)"], [0.60, "rgba(218,238,255,0.20)"], [1, "rgba(218,238,255,0)"]]),
      makeClump(56),
      makeCrystal(64, 0),
      makeCrystal(64, 1),
      makeRadial(80, [[0, "rgba(255,255,255,0.46)"], [0.38, "rgba(232,246,255,0.24)"], [0.76, "rgba(214,236,255,0.06)"], [1, "rgba(214,236,255,0)"]])
    ];
    return sharedSprites;
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function collectVideoRects(vw, vh, dpr) {
    const rects = [];
    const pushIfVisible = (el, minW, minH, pad) => {
      const r = el.getBoundingClientRect();
      if (r.width < minW || r.height < minH) return;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) < 0.05) return;
      const x = Math.max(0, (r.left - pad) * dpr);
      const y = Math.max(0, (r.top - pad) * dpr);
      const x2 = Math.min(vw * dpr, (r.right + pad) * dpr);
      const y2 = Math.min(vh * dpr, (r.bottom + pad) * dpr);
      if (x2 > x && y2 > y) rects.push([x, y, x2 - x, y2 - y]);
    };

    const vids = document.querySelectorAll("video");
    for (let i = 0; i < vids.length; i++) pushIfVisible(vids[i], 100, 70, 3);

    const iframes = document.querySelectorAll("iframe");
    for (let i = 0; i < iframes.length; i++) {
      const f = iframes[i];
      const src = (f.getAttribute("src") || "") + " " + (f.getAttribute("data-src") || "");
      if (f.hasAttribute("allowfullscreen") || VIDEO_IFRAME_RE.test(src)) {
        pushIfVisible(f, 160, 90, 3);
      }
    }
    return rects;
  }

  window.createMopsSnow = function createMopsSnow(canvas, isActiveFn, opts) {
    if (!canvas) return () => {};
    const cfg = opts || {};
    const baseCount = cfg.count || 76;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return () => {};
    const sprites = getSprites();

    let raf = 0;
    let last = 0;
    let simT = Math.random() * 100;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let lastW = 0, lastH = 0;
    let cssW = 0, cssH = 0;
    let targetCount = baseCount;
    const flakes = [];

    // Smooth cursor breeze
    let ptrX = -9999, ptrY = -9999, ptrActive = 0;

    // Video cutout mask cache
    let videoRects = [];
    let maskDirty = true;
    let lastMaskTs = 0;

    function spawnFlake(f, topOnly) {
      const rnd = Math.random();
      const layer = rnd < 0.44 ? 0 : (rnd < 0.84 ? 1 : 2);
      const w = Math.max(1, canvas.width);
      const h = Math.max(1, canvas.height);
      f.layer = layer;
      f.x = Math.random() * (w + 80 * dpr) - 40 * dpr;
      f.y = topOnly ? (-20 * dpr - Math.random() * 48 * dpr) : (Math.random() * h);
      f.bx = 0;
      f.by = 0;
      if (layer === 0) {
        f.kind = Math.random() < 0.78 ? 0 : 1;
        f.size = (3.2 + Math.random() * 3.0) * dpr;
        f.vy = (16 + Math.random() * 16) * dpr;
        f.vxBase = (Math.random() - 0.5) * 7 * dpr;
        f.swayAmp = (5 + Math.random() * 6) * dpr;
        f.alpha = 0.24 + Math.random() * 0.24;
      } else if (layer === 1) {
        const kRnd = Math.random();
        f.kind = kRnd < 0.34 ? 1 : (kRnd < 0.58 ? 0 : (kRnd < 0.79 ? 2 : 3));
        f.size = (f.kind >= 2 ? (11 + Math.random() * 7) : (6.0 + Math.random() * 5.2)) * dpr;
        f.vy = (30 + Math.random() * 26) * dpr;
        f.vxBase = (Math.random() - 0.5) * 12 * dpr;
        f.swayAmp = (11 + Math.random() * 13) * dpr;
        f.alpha = 0.46 + Math.random() * 0.34;
      } else {
        f.kind = Math.random() < 0.76 ? 4 : 1;
        f.size = (17 + Math.random() * 14) * dpr;
        f.vy = (50 + Math.random() * 34) * dpr;
        f.vxBase = (Math.random() - 0.5) * 18 * dpr;
        f.swayAmp = (16 + Math.random() * 16) * dpr;
        f.alpha = 0.22 + Math.random() * 0.22;
      }
      f.ph1 = Math.random() * Math.PI * 2;
      f.ph2 = Math.random() * Math.PI * 2;
      f.f1 = 0.55 + Math.random() * 0.75;
      f.f2 = 1.25 + Math.random() * 1.15;
      f.rot = Math.random() * Math.PI * 2;
      f.vr = (Math.random() - 0.5) * (f.kind >= 2 ? 1.1 : 0.45);
      f.tilt = Math.random() * Math.PI * 2;
      f.vtilt = (0.7 + Math.random() * 1.1) * (f.kind >= 2 ? 1.0 : 0.6);
      f.twPh = Math.random() * Math.PI * 2;
      return f;
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssW = Math.max(1, canvas.clientWidth || window.innerWidth);
      cssH = Math.max(1, canvas.clientHeight || window.innerHeight);
      const nw = Math.max(1, Math.floor(cssW * dpr));
      const nh = Math.max(1, Math.floor(cssH * dpr));
      if (nw === lastW && nh === lastH && flakes.length > 0) return;

      const areaScale = Math.max(0.65, Math.min(1.65, (cssW * cssH) / (1440 * 900)));
      targetCount = Math.max(36, Math.min(140, Math.round(baseCount * areaScale)));

      if (flakes.length === 0) {
        canvas.width = nw;
        canvas.height = nh;
        for (let i = 0; i < targetCount; i++) flakes.push(spawnFlake({}, false));
      } else {
        const sx = nw / Math.max(1, lastW);
        const sy = nh / Math.max(1, lastH);
        canvas.width = nw;
        canvas.height = nh;
        for (let i = 0; i < flakes.length; i++) {
          flakes[i].x *= sx;
          flakes[i].y *= sy;
        }
        while (flakes.length < targetCount) flakes.push(spawnFlake({}, false));
        if (flakes.length > targetCount) flakes.length = targetCount;
      }
      lastW = nw;
      lastH = nh;
      maskDirty = true;
    }

    function tick(ts) {
      if (document.hidden || !isActiveFn() || isFullscreen()) {
        raf = 0;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      simT += dt;

      if (maskDirty || (ts - lastMaskTs) > 180) {
        videoRects = collectVideoRects(cssW, cssH, dpr);
        maskDirty = false;
        lastMaskTs = ts;
      }

      const w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Gentle organic wind gusts
      const gust = Math.max(0, Math.sin(simT * 0.17) + 0.35);
      const wind = (Math.sin(simT * 0.23) * 16 + Math.sin(simT * 0.61) * 7 + gust * 10) * dpr;
      ptrActive = Math.max(0, ptrActive - dt * 1.8);
      const bRad = 125 * dpr;
      const bRad2 = bRad * bRad;
      const damp = Math.exp(-dt * 4.5);
      const fadeTop = 44 * dpr;
      const fadeBot = 54 * dpr;
      const isLight = document.documentElement.getAttribute("data-theme") === "snow";
      const margin = 44 * dpr;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.ph1 += dt * f.f1;
        f.ph2 += dt * f.f2;
        f.rot += dt * f.vr;
        f.tilt += dt * f.vtilt;
        f.twPh += dt * 1.85;

        const lw = f.layer === 0 ? 0.42 : (f.layer === 1 ? 0.85 : 1.35);
        const turb = Math.sin(f.ph1) * f.swayAmp + Math.cos(f.ph2) * (f.swayAmp * 0.45);
        const bob = Math.cos(f.ph1 * 1.15) * (f.layer === 0 ? 2.5 : 5.5) * dpr;

        if (ptrActive > 0.02) {
          const dx = f.x - ptrX;
          const dy = f.y - ptrY;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1 && d2 < bRad2) {
            const d = Math.sqrt(d2);
            const push = (1 - d / bRad) * (120 + f.layer * 75) * dpr * ptrActive * dt;
            f.bx += (dx / d) * push;
            f.by += (dy / d) * push * 0.55;
          }
        }
        f.bx *= damp;
        f.by *= damp;

        f.x += (f.vxBase + wind * lw + turb) * dt + f.bx * dt * 3.0;
        f.y += (f.vy + bob) * dt + f.by * dt * 3.0;

        if (f.y > h + margin) spawnFlake(f, true);
        if (f.x < -margin) f.x = w + margin * 0.65;
        if (f.x > w + margin) f.x = -margin * 0.65;

        // Soft top/bottom fade so flakes never pop harshly
        let edgeFade = 1;
        if (f.y < fadeTop) edgeFade = Math.max(0, (f.y + margin * 0.4) / (fadeTop + margin * 0.4));
        else if (f.y > h - fadeBot) edgeFade = Math.max(0, (h + margin * 0.35 - f.y) / (fadeBot + margin * 0.35));

        const tw = 0.80 + 0.20 * Math.sin(f.twPh);
        const alpha = f.alpha * tw * edgeFade * (isLight ? 0.55 : 1.0);
        if (alpha <= 0.02) continue;

        ctx.globalAlpha = Math.min(1, alpha);
        const sp = sprites[f.kind];
        const half = f.size * 0.5;
        if (f.kind >= 1 && f.kind <= 3) {
          const cs = Math.cos(f.rot), sn = Math.sin(f.rot);
          const sx = f.kind >= 2 ? (0.38 + 0.62 * Math.abs(Math.cos(f.tilt))) : 1;
          ctx.setTransform(cs * sx, sn * sx, -sn, cs, f.x, f.y);
          ctx.drawImage(sp, -half, -half, f.size, f.size);
        } else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(sp, f.x - half, f.y - half, f.size, f.size);
        }
      }

      // Punch out all visible <video> and video player <iframe> rectangles so snow never covers video
      if (videoRects.length > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        for (let i = 0; i < videoRects.length; i++) {
          const r = videoRects[i];
          ctx.clearRect(r[0], r[1], r[2], r[3]);
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    }

    function sync() {
      const active = isActiveFn() && !isFullscreen();
      canvas.classList.toggle("hidden", !active);
      if (active && !document.hidden) {
        resize();
        maskDirty = true;
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(tick);
        }
      } else {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    const onResize = () => { if (isActiveFn()) resize(); };
    const onScroll = () => { maskDirty = true; };
    const onPtr = (e) => {
      ptrX = e.clientX * dpr;
      ptrY = e.clientY * dpr;
      ptrActive = 1;
    };

    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("pointermove", onPtr, { passive: true });
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    sync();
    return sync;
  };
})();
