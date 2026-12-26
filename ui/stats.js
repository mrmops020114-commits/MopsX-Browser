(() => {
  const GH_REPO = "mrmops020114-commits/MopsX-Browser";
  const SHARE_URL = `https://github.com/${GH_REPO}/releases/latest/download/MopsX_Setup.exe`;
  const TRACKED_COUNTRIES = [
    "RU", "UA", "BY", "KZ", "DE", "PL", "US", "GB", "FR", "ES",
    "IT", "TR", "NL", "CZ", "SE", "FI", "CA", "BR", "IN", "JP",
    "KR", "CN", "OTHER"
  ];

  // Set this to the deployed HTTPS Worker origin before packaging a release.
  const service = "";
  const KEY = "mopsx_verified_profile_v2";
  const CACHE_KEY = "mopsx_stats_v2";
  let host = null;
  let sentDay = "";
  let busy = false;
  let lastError = "";
  const localKey = "mopsx_local_activity_v2";
  const today = () => new Date().toISOString().slice(0,10);
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  };
  const readCache = () => read(CACHE_KEY);
  const save = (key, value) => localStorage.setItem(key,JSON.stringify(value));
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");

  const cleanLocale = val => {
    if (typeof val !== "string") return "unknown";
    const m = val.trim().slice(0, 12).replace("_", "-").match(/^([a-zA-Z]{2})(?:-([a-zA-Z]{2}))?/);
    return m ? m[1].toLowerCase() + (m[2] ? "-" + m[2].toUpperCase() : "") : "unknown";
  };

  function localActivity() {
    if (!host || host.incognito) return null;
    const data = read(localKey);
    if (!data || !data.days || typeof data.days !== "object") return null;
    const entries = Object.entries(data.days)
      .filter(([d, n]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number(n) > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    const daysSet = new Set(entries.map(([d]) => d));
    const since = new Date(Date.now() - 6*86400000).toISOString().slice(0,10);
    const todayStr = today();
    const yestStr = new Date(Date.now() - 86400000).toISOString().slice(0,10);
    let streak = 0;
    let cursor = daysSet.has(todayStr) ? Date.parse(todayStr) : (daysSet.has(yestStr) ? Date.parse(yestStr) : 0);
    while (cursor > 0 && daysSet.has(new Date(cursor).toISOString().slice(0,10))) {
      streak++;
      cursor -= 86400000;
    }
    const totalLaunches = entries.reduce((sum, [, n]) => sum + Number(n || 0), 0);
    return {
      days: entries.length,
      week: entries.filter(([d]) => d >= since).length,
      month: entries.length,
      today: Number(data.days[todayStr] || 0),
      streak,
      totalLaunches,
      avgPerDay: entries.length ? Math.round((totalLaunches / entries.length) * 10) / 10 : 0
    };
  }

  async function report(force=false) {
    if (!host || host.incognito || !service || busy) return;
    const profile = read(KEY);
    if (!profile || profile.removing || (!force && sentDay === today())) return;
    busy = true;
    try {
      const response = await fetch(service+"/active", {
        method:"POST", credentials:"omit", cache:"no-store", signal:AbortSignal.timeout(10000),
        headers:{"Content-Type":"application/json","Authorization":"Bearer "+profile.secret},
        body:JSON.stringify({version:host.appVersion,locale:cleanLocale(navigator.language)})
      });
      if (response.status === 403) {
        lastError = "Нужно подтвердить профиль";
        return;
      }
      if (!response.ok) throw new Error("offline");
      const result = await response.json();
      if (!result.verified || read(KEY)?.secret !== profile.secret) return;
      sentDay = result.day;
      save(KEY,{...profile,expires:result.expires});
      lastError = "";
    } catch { lastError = "Сервер недоступен"; }
    finally { busy = false; }
  }

  function start(config) {
    if (host || !config || config.incognito !== false) return;
    host = config;
    try {
      const data = read(localKey) || {days:{}};
      const cutoff = new Date(Date.now()-29*86400000).toISOString().slice(0,10);
      for (const date of Object.keys(data.days)) if (date<cutoff) delete data.days[date];
      data.days[today()] = (data.days[today()] || 0) + 1;
      save(localKey,data);
    } catch {}
    if (service) {
      const onActivity = event => {
        if (event.isTrusted && !document.hidden) report();
      };
      document.addEventListener("pointerdown",onActivity,true);
      document.addEventListener("keydown",onActivity,true);
    }
  }

  async function join() {
    if (!service || !host || host.incognito) return;
    const profile = read(KEY) || {secret:hex(crypto.getRandomValues(new Uint8Array(32)))};
    save(KEY,profile);
    const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(profile.secret));
    return service+"/verify?id="+hex(new Uint8Array(hash));
  }
  async function leave() {
    const profile = read(KEY);
    if (!profile || !service) return;
    save(KEY,{...profile,removing:true});
    const res = await fetch(service+"/leave",{method:"POST",credentials:"omit",
      headers:{"Authorization":"Bearer "+profile.secret},signal:AbortSignal.timeout(10000)});
    if (!res.ok) throw new Error("offline");
    localStorage.removeItem(KEY);
    sentDay = "";
    lastError = "";
  }
  function participation() {
    if (!service || !host) return null;
    const profile = read(KEY);
    if (!profile) return {text:"Участие выключено",action:"join"};
    if (profile.removing) return {text:"Удаление не завершено",action:"leave"};
    if (lastError || !profile.expires || profile.expires<=Date.now()) {
      return {text:lastError || "Ожидается подтверждение",action:"join",canLeave:true};
    }
    return {text:"Профиль подтверждён до "+new Date(profile.expires).toLocaleDateString("ru-RU"),action:"leave"};
  }

  const normalizeHistory = list => {
    if (!Array.isArray(list)) return [];
    return list
      .filter(h => h && typeof h.hit_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(h.hit_date))
      .map(h => ({
        hit_date: h.hit_date,
        hit_count: Math.max(0, Number(h.hit_count || 0)),
        new_count: Math.max(0, Number(h.new_count || 0))
      }))
      .sort((a, b) => a.hit_date.localeCompare(b.hit_date))
      .slice(-14);
  };

  async function fetchUsage() {
    if (service) {
      const response = await fetch(service+"/summary", {cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error("offline");
      const data = await response.json();
      if (!Number.isInteger(data.verified) || !Array.isArray(data.countries)) throw new Error("invalid");
      return {...data, history: normalizeHistory(data.history), legacy:false};
    }
    const get = async key => {
      const url = "https://hitscounter.dev/api/history?url="+encodeURIComponent("https://mopsx.browser/v1/"+key);
      const res = await fetch(url,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)});
      if (!res.ok) throw new Error("offline");
      const value = await res.json();
      if (!Number.isFinite(Number(value.total_hits))) throw new Error("invalid");
      return value;
    };
    const [inst, dau] = await Promise.all([get("installs"), get("dau")]);
    const countryResults = await Promise.allSettled(TRACKED_COUNTRIES.map(c => get("cc/"+c)));
    let partialCountries = false;
    const countries = countryResults.map((res, i) => {
      if (res.status !== "fulfilled") { partialCountries = true; return null; }
      return {code:TRACKED_COUNTRIES[i], count:Number(res.value.total_hits)};
    }).filter(c => c && c.count > 0).sort((a,b) => b.count - a.count);
    return {
      legacy:true,
      partialCountries,
      installs:Number(inst.total_hits),
      activeToday:Number(dau.today_hits),
      totalDays:Number(dau.total_hits),
      history:normalizeHistory(dau.history),
      countries
    };
  }

  async function fetchGitHubReleases() {
    const headers = { Accept: "application/vnd.github+json" };
    const [relRes, repoRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${GH_REPO}/releases?per_page=20`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }),
      fetch(`https://api.github.com/repos/${GH_REPO}`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) })
    ]);
    if (!relRes.ok || !repoRes.ok) throw new Error("GitHub unavailable");
    const nowMs = Date.now();
    let totalDownloads = 0;
    let totalAssets = 0;
    let oldestMs = 0;
    const releases = [];
    let latestRelease = null;
    if (relRes.ok) {
      const relJson = await relRes.json();
      if (Array.isArray(relJson)) {
        for (const r of relJson) {
          const assets = Array.isArray(r.assets) ? r.assets : [];
          totalAssets += assets.length;
          const exeAsset = assets.find((a) => /\.exe$/i.test(a.name || "")) || assets[0] || null;
          const cnt = assets.reduce((s, a) => s + Number(a.download_count || 0), 0);
          totalDownloads += cnt;
          const dateStr = r.published_at || r.created_at || "";
          const pubMs = dateStr ? Date.parse(dateStr) : 0;
          if (pubMs && (!oldestMs || pubMs < oldestMs)) oldestMs = pubMs;
          const ageDays = pubMs ? Math.max(0, Math.floor((nowMs - pubMs) / 86400000)) : 0;
          const item = {
            tag: r.tag_name || r.name || "release",
            count: cnt,
            date: dateStr,
            ageDays,
            perDay: pubMs ? Math.round((cnt / Math.max(1, (nowMs - pubMs) / 86400000)) * 10) / 10 : 0,
            sharePct: 0,
            deltaFromPrev: null,
            sizeMb: exeAsset && exeAsset.size ? (exeAsset.size / (1024 * 1024)).toFixed(1) : "",
            notes: (r.body || "").trim(),
            dlUrl: (exeAsset && exeAsset.browser_download_url) || SHARE_URL,
            htmlUrl: r.html_url || `https://github.com/${GH_REPO}/releases`
          };
          releases.push(item);
          if (!latestRelease) latestRelease = item;
        }
      }
    }
    for (let i = 0; i < releases.length; i++) {
      releases[i].sharePct = totalDownloads > 0 ? Math.round((releases[i].count / totalDownloads) * 1000) / 10 : 0;
      releases[i].deltaFromPrev = i + 1 < releases.length ? releases[i].count - releases[i + 1].count : null;
    }
    const repoJson = repoRes.ok ? await repoRes.json() : {};
    const overallSpanDays = oldestMs ? Math.max(1, (nowMs - oldestMs) / 86400000) : 1;
    return {
      totalDownloads,
      totalAssets,
      stars: Number(repoJson.stargazers_count || 0),
      forks: Number(repoJson.forks_count || 0),
      openIssues: Number(repoJson.open_issues_count || 0),
      watchers: Number(repoJson.subscribers_count ?? 0),
      overallPerDay: totalDownloads > 0 ? Math.round((totalDownloads / overallSpanDays) * 10) / 10 : 0,
      latestSharePct: latestRelease ? latestRelease.sharePct : 0,
      latestPerDay: latestRelease ? latestRelease.perDay : 0,
      daysSinceLatest: latestRelease ? latestRelease.ageDays : 0,
      repoUpdatedAt: repoJson.pushed_at || "",
      releases,
      latestRelease
    };
  }

  async function loadAll(force = false) {
    const cached = readCache();
    if (!force && cached && (Date.now() - Number(cached.fetchedAt || 0) < 30000)) {
      return cached;
    }
    const prev = cached || {};
    const [usageRes, ghRes] = await Promise.allSettled([fetchUsage(), fetchGitHubReleases()]);
    const usage = usageRes.status === "fulfilled" ? usageRes.value : prev.usage || null;
    const gh = ghRes.status === "fulfilled" ? ghRes.value : prev.gh || null;
    const combined = {usage,gh,fetchedAt:Date.now(),stale:usageRes.status !== "fulfilled" || ghRes.status !== "fulfilled"};
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(combined)); } catch {}
    return combined;
  }

  window.mopsStats = {
    GH_REPO,
    SHARE_URL,
    readCache,
    loadAll, start, localActivity, participation, join, leave, report, configured: !!service
  };
})();
