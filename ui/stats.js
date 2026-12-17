(() => {
  const GH_REPO = "mrmops020114-commits/MopsX-Browser";
  const CACHE_KEY = "mopsx_combined_stats_v1";
  const HITS_BASE = "https://hitscounter.dev/api";
  const STAT_NS = "https://mopsx.browser/v1";
  const SHARE_URL = `https://github.com/${GH_REPO}/releases/latest/download/MopsX_Setup.exe`;
  const TRACKED_COUNTRIES = [
    "RU", "UA", "BY", "KZ", "DE", "PL", "US", "GB", "FR", "ES",
    "IT", "TR", "NL", "CZ", "SE", "FI", "CA", "BR", "IN", "JP",
    "KR", "CN", "OTHER"
  ];

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function readCounterHistory(pathKey) {
    try {
      const r = await fetch(`${HITS_BASE}/history?url=${encodeURIComponent(`${STAT_NS}/${pathKey}`)}`, { cache: "no-store" });
      if (!r.ok) return { total_hits: 0, today_hits: 0, history: [] };
      return await r.json();
    } catch {
      return { total_hits: 0, today_hits: 0, history: [] };
    }
  }

  async function fetchUsage() {
    const [inst, dau, ...ccRes] = await Promise.all([
      readCounterHistory("installs"),
      readCounterHistory("dau"),
      ...TRACKED_COUNTRIES.map((cc) =>
        readCounterHistory(`cc/${cc}`).then((d) => ({ code: cc, count: Number(d.total_hits || 0) }))
      )
    ]);
    return {
      totalUsers: Number(inst.total_hits || 0),
      newToday: Number(inst.today_hits || 0),
      activeToday: Number(dau.today_hits || 0),
      totalLaunches: Number(dau.total_hits || 0),
      history: Array.isArray(dau.history) ? dau.history : [],
      countries: ccRes.filter((x) => x.count > 0).sort((a, b) => b.count - a.count)
    };
  }

  async function fetchGitHubReleases() {
    const headers = { Accept: "application/vnd.github+json" };
    const [relRes, repoRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${GH_REPO}/releases?per_page=20`, { headers, cache: "no-store" }),
      fetch(`https://api.github.com/repos/${GH_REPO}`, { headers, cache: "no-store" })
    ]);
    let totalDownloads = 0;
    const releases = [];
    let latestRelease = null;
    if (relRes.ok) {
      const relJson = await relRes.json();
      if (Array.isArray(relJson)) {
        for (const r of relJson) {
          const assets = Array.isArray(r.assets) ? r.assets : [];
          const exeAsset = assets.find((a) => /\.exe$/i.test(a.name || "")) || assets[0] || null;
          const cnt = assets.reduce((s, a) => s + Number(a.download_count || 0), 0);
          totalDownloads += cnt;
          const item = {
            tag: r.tag_name || r.name || "release",
            count: cnt,
            date: r.published_at || r.created_at || "",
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
    const repoJson = repoRes.ok ? await repoRes.json() : {};
    return {
      totalDownloads,
      stars: Number(repoJson.stargazers_count || 0),
      forks: Number(repoJson.forks_count || 0),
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
    const usage = usageRes.status === "fulfilled" ? usageRes.value : (prev.usage || {
      totalUsers: 0, newToday: 0, activeToday: 0, totalLaunches: 0, history: [], countries: []
    });
    const gh = ghRes.status === "fulfilled" ? ghRes.value : (prev.gh || {
      totalDownloads: 0, stars: 0, forks: 0, releases: [], latestRelease: null
    });
    const combined = { usage, gh, fetchedAt: Date.now() };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(combined)); } catch {}
    return combined;
  }

  window.mopsStats = {
    GH_REPO,
    SHARE_URL,
    readCache,
    loadAll
  };
})();
