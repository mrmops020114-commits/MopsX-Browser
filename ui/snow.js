(() => {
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
      [0.44, 0.46, 0.36, 0.85],
      [0.58, 0.52, 0.32, 0.72],
      [0.48, 0.60, 0.28, 0.65]
    ];
    for (const [px, py, rr, al] of pts) {
      const cx = px * sz, cy = py * sz, rad = rr * sz;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(255,255,255,${al})`);
      g.addColorStop(0.5, `rgba(240,248,255,${(al * 0.42).toFixed(2)})`);
      g.addColorStop(1, "rgba(240,248,255,0)");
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
    glow.addColorStop(0, "rgba(255,255,255,0.34)");
    glow.addColorStop(0.55, "rgba(224,242,254,0.10)");
    glow.addColorStop(1, "rgba(224,242,254,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, sz, sz);

    ctx.save();
    ctx.translate(mid, mid);
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineCap = "round";
    const arm = sz * 0.39;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((Math.PI / 3) * i);
      ctx.lineWidth = Math.max(1.2, sz * 0.042);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -arm);
      ctx.stroke();

      ctx.lineWidth = Math.max(1, sz * 0.032);
      const b1 = arm * (variant ? 0.46 : 0.52);
      const b2 = arm * (variant ? 0.74 : 0.78);
      const len1 = arm * (variant ? 0.30 : 0.24);
      const len2 = arm * (variant ? 0.19 : 0.16);
      ctx.beginPath();
      ctx.moveTo(0, -b1); ctx.lineTo(-len1 * 0.72, -b1 - len1 * 0.68);
      ctx.moveTo(0, -b1); ctx.lineTo(len1 * 0.72, -b1 - len1 * 0.68);
      ctx.moveTo(0, -b2); ctx.lineTo(-len2 * 0.72, -b2 - len2 * 0.68);
      ctx.moveTo(0, -b2); ctx.lineTo(len2 * 0.72, -b2 - len2 * 0.68);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return c;
  }

  let sharedSprites = null;
  function getSprites() {
    if (sharedSprites) return sharedSprites;
    sharedSprites = [
      makeRadial(48, [[0, "rgba(255,255,255,0.96)"], [0.28, "rgba(246,251,255,0.72)"], [0.64, "rgba(226,242,255,0.18)"], [1, "rgba(226,242,255,0)"]]),
      makeClump(56),
      makeCrystal(64, 0),
      makeCrystal(64, 1),
      makeRadial(72, [[0, "rgba(255,255,255,0.42)"], [0.45, "rgba(236,248,255,0.22)"], [0.8, "rgba(224,242,254,0.06)"], [1, "rgba(224,242,254,0)"]])
    ];
    return sharedSprites;
  }

  window.createMopsSnow = function createMopsSnow(canvas, isActiveFn, opts) {
    if (!canvas) return () => {};
    const cfg = opts || {};
    const count = cfg.count || 76;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return () => {};
    const sprites = getSprites();
    let raf = 0;
    let last = 0;
    let simT = Math.random() * 100;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const flakes = [];

    function spawnFlake(f, topOnly) {
      const rnd = Math.random();
      const layer = rnd < 0.45 ? 0 : (rnd < 0.85 ? 1 : 2);
      const w = Math.max(1, canvas.width);
      const h = Math.max(1, canvas.height);
      f.layer = layer;
      f.x = Math.random() * (w + 60 * dpr) - 30 * dpr;
      f.y = topOnly ? (-28 * dpr - Math.random() * 40 * dpr) : (Math.random() * h);
      if (layer === 0) {
        f.kind = Math.random() < 0.7 ? 0 : 1;
        f.size = (3.8 + Math.random() * 3.4) * dpr;
        f.vy = (18 + Math.random() * 18) * dpr;
        f.vxBase = (Math.random() - 0.5) * 8 * dpr;
        f.swayAmp = (6 + Math.random() * 7) * dpr;
        f.alpha = 0.28 + Math.random() * 0.24;
      } else if (layer === 1) {
        const kRnd = Math.random();
        f.kind = kRnd < 0.40 ? 1 : (kRnd < 0.68 ? 0 : (kRnd < 0.84 ? 2 : 3));
        f.size = (f.kind >= 2 ? (11 + Math.random() * 6) : (6.5 + Math.random() * 5.5)) * dpr;
        f.vy = (34 + Math.random() * 28) * dpr;
        f.vxBase = (Math.random() - 0.5) * 14 * dpr;
        f.swayAmp = (12 + Math.random() * 14) * dpr;
        f.alpha = 0.48 + Math.random() * 0.34;
      } else {
        f.kind = Math.random() < 0.72 ? 4 : 1;
        f.size = (16 + Math.random() * 12) * dpr;
        f.vy = (58 + Math.random() * 38) * dpr;
        f.vxBase = (Math.random() - 0.5) * 20 * dpr;
        f.swayAmp = (18 + Math.random() * 18) * dpr;
        f.alpha = 0.24 + Math.random() * 0.22;
      }
      f.ph1 = Math.random() * Math.PI * 2;
      f.ph2 = Math.random() * Math.PI * 2;
      f.f1 = 0.65 + Math.random() * 0.85;
      f.f2 = 1.4 + Math.random() * 1.1;
      f.rot = Math.random() * Math.PI * 2;
      f.vr = (Math.random() - 0.5) * (f.kind >= 2 ? 1.4 : 0.6);
      f.twPh = Math.random() * Math.PI * 2;
      return f;
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (flakes.length === 0) {
        for (let i = 0; i < count; i++) flakes.push(spawnFlake({}, false));
      }
    }

    function tick(ts) {
      if (document.hidden || !isActiveFn()) {
        raf = 0;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
      last = ts;
      simT += dt;

      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const wind = (Math.sin(simT * 0.24) * 18 + Math.sin(simT * 0.59) * 8 + 4) * dpr;
      for (const f of flakes) {
        f.ph1 += dt * f.f1;
        f.ph2 += dt * f.f2;
        f.rot += dt * f.vr;
        f.twPh += dt * 2.1;

        const layerWind = f.layer === 0 ? 0.45 : (f.layer === 1 ? 0.85 : 1.3);
        const turb = Math.sin(f.ph1) * f.swayAmp + Math.cos(f.ph2) * (f.swayAmp * 0.42);
        f.x += (f.vxBase + wind * layerWind + turb) * dt;
        f.y += f.vy * dt;

        const margin = 36 * dpr;
        if (f.y > h + margin) spawnFlake(f, true);
        if (f.x < -margin) f.x = w + margin * 0.7;
        if (f.x > w + margin) f.x = -margin * 0.7;

        const tw = 0.84 + 0.16 * Math.sin(f.twPh);
        ctx.globalAlpha = Math.min(1, Math.max(0.05, f.alpha * tw));
        const sp = sprites[f.kind];
        const half = f.size * 0.5;
        if (f.kind >= 1 && f.kind <= 3) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(sp, -half, -half, f.size, f.size);
          ctx.restore();
        } else {
          ctx.drawImage(sp, f.x - half, f.y - half, f.size, f.size);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    }

    function sync() {
      const active = isActiveFn();
      canvas.classList.toggle("hidden", !active);
      if (active && !document.hidden) {
        resize();
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(tick);
        }
      } else {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    window.addEventListener("resize", () => { if (isActiveFn()) resize(); }, { passive: true });
    document.addEventListener("visibilitychange", sync);
    sync();
    return sync;
  };
})();
