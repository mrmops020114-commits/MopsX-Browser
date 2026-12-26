const dayMs = 86400000;
const day = (time) => new Date(time).toISOString().slice(0, 10);
const allowed = new Set(["https://aether.local", "mopsx://aether.local"]);
const validId = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function cleanVersion(value) {
  return typeof value === "string" && /^[0-9][0-9.]{0,15}$/.test(value) ? value : "unknown";
}

function cleanLocale(value) {
  if (typeof value !== "string") return "unknown";
  const norm = value.trim().slice(0, 12).replace("_", "-");
  const m = norm.match(/^([a-zA-Z]{2})(?:-([a-zA-Z]{2}))?/);
  if (!m) return "unknown";
  return m[1].toLowerCase() + (m[2] ? "-" + m[2].toUpperCase() : "");
}

function cleanCountry(value) {
  return typeof value === "string" && /^[A-Z]{2}$/.test(value) ? value : "OTHER";
}

async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}

function verificationPage(siteKey, id) {
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>MopsX · Подтверждение профиля</title>
  <style>
    body{background:#121421;color:#f7f6ff;font:16px/1.55 system-ui,sans-serif;max-width:520px;margin:10vh auto;padding:28px}
    .card{background:#1a1d30;border:1px solid #ffffff1f;border-radius:18px;padding:24px;box-shadow:0 18px 42px #00000055}
    h1{margin:0 0 10px;font-size:22px}
    p{color:#c9cbe0;font-size:14.5px;margin:0 0 16px}
    button{font:inherit;font-weight:600;background:#cdc8ff;color:#16152e;padding:12px 20px;border:0;border-radius:12px;cursor:pointer;margin-top:14px;width:100%}
    button:hover{filter:brightness(1.06)}
  </style>
  <div class="card">
    <h1>Подтвердить профиль MopsX</h1>
    <p>После подтверждения MopsX будет отправлять случайный идентификатор профиля, версию браузера, язык интерфейса и дневную отметку активности. Страна определяется по IP (сам IP не сохраняется). Отключить участие и удалить данные можно в меню «Аналитика».</p>
    <form method="post" action="/verify">
      <input type="hidden" name="id" value="${id}">
      <div class="cf-turnstile" data-sitekey="${siteKey}" data-action="mopsx_join" data-cdata="${id}"></div>
      <button type="submit">Подтвердить и участвовать</button>
    </form>
  </div>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    }
  });
}

function buildGapFilledHistory(startDayMs, daysCount, activeRows, newRows) {
  const actMap = new Map(activeRows.map((r) => [r.hit_date, Number(r.hit_count || 0)]));
  const newMap = new Map(newRows.map((r) => [r.hit_date, Number(r.new_count || 0)]));
  const out = [];
  for (let i = 0; i < daysCount; i++) {
    const d = day(startDayMs + i * dayMs);
    out.push({
      hit_date: d,
      hit_count: actMap.get(d) || 0,
      new_count: newMap.get(d) || 0
    });
  }
  return out;
}

async function summary(db, now) {
  const today = day(now);
  const d14StartMs = Date.parse(today) - 13 * dayMs;
  const d14 = day(d14StartMs);
  const week = day(now - 6 * dayMs);
  const month = day(now - 29 * dayMs);
  const cohortCutMs = Date.parse(today) - 6 * dayMs; // verified at least 7 days ago

  const [
    counts,
    returningRes,
    cohortRes,
    activeHistRes,
    newHistRes,
    countriesRes,
    versionsRes,
    localesRes
  ] = await db.batch([
    db.prepare(`
      SELECT
        COUNT(*) AS verified,
        SUM(CASE WHEN first_day = ? THEN 1 ELSE 0 END) AS newToday,
        SUM(CASE WHEN first_day >= ? THEN 1 ELSE 0 END) AS newWeek,
        SUM(CASE WHEN last_day = ? THEN 1 ELSE 0 END) AS activeToday,
        SUM(CASE WHEN last_day >= ? THEN 1 ELSE 0 END) AS week,
        SUM(CASE WHEN last_day >= ? THEN 1 ELSE 0 END) AS month
      FROM profiles
    `).bind(today, week, today, week, month),
    db.prepare(`
      SELECT
        COUNT(*) AS activeProfiles30d,
        SUM(CASE WHEN d_cnt >= 2 THEN 1 ELSE 0 END) AS returning,
        AVG(d_cnt) AS avgActiveDays
      FROM (
        SELECT profile_id, COUNT(DISTINCT day) AS d_cnt
        FROM activity
        WHERE day >= ?
        GROUP BY profile_id
      )
    `).bind(month),
    db.prepare(`
      SELECT
        COUNT(*) AS eligible,
        SUM(CASE WHEN last_day >= ? THEN 1 ELSE 0 END) AS retained
      FROM profiles
      WHERE verified_at <= ?
    `).bind(week, cohortCutMs),
    db.prepare(`
      SELECT day AS hit_date, COUNT(*) AS hit_count
      FROM activity
      WHERE day >= ?
      GROUP BY day
      ORDER BY day
    `).bind(d14),
    db.prepare(`
      SELECT first_day AS hit_date, COUNT(*) AS new_count
      FROM profiles
      WHERE first_day >= ?
      GROUP BY first_day
      ORDER BY first_day
    `).bind(d14),
    db.prepare(`
      SELECT last_country AS code, COUNT(*) AS count
      FROM profiles
      WHERE last_day >= ?
      GROUP BY last_country
      ORDER BY count DESC
      LIMIT 12
    `).bind(month),
    db.prepare(`
      SELECT last_version AS version, COUNT(*) AS count
      FROM profiles
      WHERE last_day >= ?
      GROUP BY last_version
      ORDER BY count DESC
      LIMIT 6
    `).bind(month),
    db.prepare(`
      SELECT last_locale AS locale, COUNT(*) AS count
      FROM profiles
      WHERE last_day >= ? AND last_locale != 'unknown'
      GROUP BY last_locale
      ORDER BY count DESC
      LIMIT 6
    `).bind(month)
  ]);

  const base = counts.results[0] || {};
  const ret = returningRes.results[0] || {};
  const coh = cohortRes.results[0] || {};
  const eligible = Number(coh.eligible || 0);
  const retained = Number(coh.retained || 0);

  return {
    verified: Number(base.verified || 0),
    newToday: Number(base.newToday || 0),
    newWeek: Number(base.newWeek || 0),
    activeToday: Number(base.activeToday || 0),
    week: Number(base.week || 0),
    month: Number(base.month || 0),
    returning: Number(ret.returning || 0),
    avgActiveDays: ret.avgActiveDays ? Math.round(Number(ret.avgActiveDays) * 10) / 10 : 0,
    retentionD7: eligible > 0 ? Math.round((retained / eligible) * 100) : null,
    retentionCohortSize: eligible,
    history: buildGapFilledHistory(d14StartMs, 14, activeHistRes.results || [], newHistRes.results || []),
    countries: countriesRes.results || [],
    versions: versionsRes.results || [],
    locales: localesRes.results || [],
    asOf: today
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const headers = {
      "Cache-Control": "no-store",
      "Vary": "Origin",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };
    if (allowed.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
    const json = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    const now = Date.now();
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, asOf: day(now) });
    }
    if (request.method === "GET" && url.pathname === "/summary") {
      return json(await summary(env.DB, now));
    }
    if (url.pathname === "/verify" && request.method === "GET") {
      const id = url.searchParams.get("id");
      if (!validId(id) || !/^[a-zA-Z0-9_-]+$/.test(env.TURNSTILE_SITE_KEY || "")) {
        return json({ error: "invalid" }, 400);
      }
      return verificationPage(env.TURNSTILE_SITE_KEY, id);
    }
    if (request.method !== "POST") return json({ error: "unknown" }, 404);

    if (url.pathname === "/verify") {
      if (origin !== url.origin) return json({ error: "origin" }, 403);
      const cl = Number(request.headers.get("Content-Length") || 0);
      if (cl > 8192) return json({ error: "too_large" }, 413);
      const form = await request.formData();
      const id = form.get("id");
      const token = form.get("cf-turnstile-response");
      if (!validId(id) || typeof token !== "string" || !token || token.length > 2048) {
        return json({ error: "invalid" }, 400);
      }
      const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token })
      });
      const check = await response.json();
      if (!check.success || check.hostname !== url.hostname || check.action !== "mopsx_join" || check.cdata !== id) {
        return new Response("Проверка не прошла. Вернитесь в MopsX и попробуйте снова.", { status: 403 });
      }
      const d = day(now);
      await env.DB.prepare(
        "INSERT OR IGNORE INTO profiles(id, verified_at, last_seen, first_day, last_day) VALUES(?, ?, 0, ?, '')"
      ).bind(id, now, d).run();
      return new Response("Профиль подтверждён. Вернитесь в MopsX и нажмите «Обновить».", {
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }

    if (origin && !allowed.has(origin)) return json({ error: "origin" }, 403);
    const auth = request.headers.get("Authorization") || "";
    const secret = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!validId(secret)) return json({ error: "auth" }, 401);
    const id = await digest(secret);

    if (url.pathname === "/leave") {
      await env.DB.prepare("DELETE FROM profiles WHERE id=?").bind(id).run();
      return json({ removed: true });
    }
    if (url.pathname !== "/active") return json({ error: "unknown" }, 404);

    const record = await env.DB.prepare("SELECT verified_at, last_seen, last_day FROM profiles WHERE id=?").bind(id).first();
    if (!record || record.verified_at < now - 30 * dayMs) return json({ error: "verify" }, 403);

    const cl = Number(request.headers.get("Content-Length") || 0);
    if (cl > 2048) return json({ error: "too_large" }, 413);
    let body = {};
    try {
      const text = await request.text();
      if (text.length > 2048) return json({ error: "too_large" }, 413);
      body = text ? JSON.parse(text) : {};
    } catch {
      return json({ error: "bad_json" }, 400);
    }

    const d = day(now);
    const version = cleanVersion(body.version);
    const locale = cleanLocale(body.locale);
    const country = cleanCountry(request.cf?.country);

    // Rate-limit repeated writes within 60 seconds unless day changed
    if (record.last_day === d && now - Number(record.last_seen || 0) < 60000) {
      return json({ verified: true, day: d, throttled: true, expires: record.verified_at + 30 * dayMs });
    }

    await env.DB.batch([
      env.DB.prepare(
        "UPDATE profiles SET last_seen=?, last_day=?, last_country=?, last_version=?, last_locale=? WHERE id=?"
      ).bind(now, d, country, version, locale, id),
      env.DB.prepare(
        `INSERT INTO activity(profile_id, day, country, version, locale, hits)
         VALUES(?, ?, ?, ?, ?, 1)
         ON CONFLICT(profile_id, day) DO UPDATE SET
           country=excluded.country,
           version=excluded.version,
           locale=excluded.locale,
           hits=MIN(activity.hits + 1, 20)`
      ).bind(id, d, country, version, locale)
    ]);

    return json({ verified: true, day: d, expires: record.verified_at + 30 * dayMs });
  },

  async scheduled(event, env) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM activity WHERE day < ?").bind(day(Date.now() - 29 * dayMs)),
      env.DB.prepare("DELETE FROM profiles WHERE verified_at < ?").bind(Date.now() - 30 * dayMs)
    ]);
  }
};
