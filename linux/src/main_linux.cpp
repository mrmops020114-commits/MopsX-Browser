// MopsX Browser — Native Linux host (C++20 + GTK3 + WebKitGTK 4.1 + libsoup-3.0)
// Reuses the shared ui/ frontend and portable src/adblock.hpp + src/json_mini.hpp.

#include <gtk/gtk.h>
#include <webkit2/webkit2.h>
#include <libsoup/soup.h>
#include <cairo.h>
#include <glib.h>
#include <gio/gio.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <memory>
#include <sstream>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "adblock.hpp"
#include "json_mini.hpp"

namespace fs = std::filesystem;

namespace mopsx {

static constexpr const char* kAppVersion = "2.3.0";
static constexpr const char* kGhRepo = "mrmops020114-commits/MopsX-Browser";
static constexpr const char* kLocalScheme = "mopsx";
static constexpr const char* kLocalHost = "aether.local";
static constexpr const char* kHttpsVirtualPrefix = "https://aether.local/";
static constexpr const char* kMopsxVirtualPrefix = "mopsx://aether.local/";
static constexpr const char* kChromeUrl = "mopsx://aether.local/index.html";
static constexpr const char* kNewTabVirtUrl = "https://aether.local/newtab.html";
static constexpr const char* kSettingsVirtUrl = "https://aether.local/settings.html";

static constexpr const char* kBridgeScript = R"JS(
(() => {
  if (window.__mopsxBridgeReady) return;
  window.__mopsxBridgeReady = true;
  const listeners = [];
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage(msg) {
      try {
        const payload = (typeof msg === "string") ? msg : JSON.stringify(msg);
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mopsx) {
          window.webkit.messageHandlers.mopsx.postMessage(payload);
        }
      } catch {}
    },
    addEventListener(type, fn) {
      if (type === "message" && typeof fn === "function") listeners.push(fn);
    },
    removeEventListener(type, fn) {
      if (type !== "message") return;
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    }
  };
  window.__mopsxDispatch = (data) => {
    const ev = { data };
    for (const fn of listeners.slice()) {
      try { fn(ev); } catch {}
    }
  };
})();
)JS";

static std::string ToLowerAscii(std::string s) {
    for (char& c : s) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c + 32);
    }
    return s;
}

static std::string Trim(std::string_view sv) {
    size_t a = 0, b = sv.size();
    while (a < b && (sv[a] == ' ' || sv[a] == '\t' || sv[a] == '\r' || sv[a] == '\n')) ++a;
    while (b > a && (sv[b - 1] == ' ' || sv[b - 1] == '\t' || sv[b - 1] == '\r' || sv[b - 1] == '\n')) --b;
    return std::string(sv.substr(a, b - a));
}

static std::string UrlEncode(std::string_view s) {
    static constexpr const char* hex = "0123456789ABCDEF";
    std::string out;
    out.reserve(s.size() * 3);
    for (unsigned char c : s) {
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
            c == '-' || c == '_' || c == '.' || c == '~') {
            out.push_back(static_cast<char>(c));
        } else {
            out.push_back('%');
            out.push_back(hex[(c >> 4) & 0xF]);
            out.push_back(hex[c & 0xF]);
        }
    }
    return out;
}

static std::string ToVirtualUrl(std::string_view raw) {
    if (raw.starts_with(kMopsxVirtualPrefix)) {
        return std::string(kHttpsVirtualPrefix) + std::string(raw.substr(std::strlen(kMopsxVirtualPrefix)));
    }
    return std::string(raw);
}

static std::string ToLoadUri(std::string_view raw) {
    if (raw.starts_with(kHttpsVirtualPrefix)) {
        return std::string(kMopsxVirtualPrefix) + std::string(raw.substr(std::strlen(kHttpsVirtualPrefix)));
    }
    if (raw.starts_with("http://aether.local/")) {
        return std::string(kMopsxVirtualPrefix) + std::string(raw.substr(std::strlen("http://aether.local/")));
    }
    return std::string(raw);
}

static bool IsLocalUri(std::string_view uri) {
    return uri.starts_with(kMopsxVirtualPrefix) || uri.starts_with(kHttpsVirtualPrefix);
}

static bool IsDangerousScheme(std::string_view uri) {
    std::string low = ToLowerAscii(std::string(uri.substr(0, std::min<size_t>(uri.size(), 32))));
    return low.starts_with("ms-msdt:") || low.starts_with("search-ms:") ||
           low.starts_with("shell:") || low.starts_with("file:///dev/");
}

static std::string ExtractHost(std::string_view url) {
    auto sp = url.find("://");
    if (sp == std::string_view::npos) return {};
    auto h = url.substr(sp + 3);
    auto end = h.find_first_of("/?#");
    if (end != std::string_view::npos) h = h.substr(0, end);
    auto at = h.rfind('@');
    if (at != std::string_view::npos) h = h.substr(at + 1);
    auto col = h.find(':');
    if (col != std::string_view::npos) h = h.substr(0, col);
    return ToLowerAscii(std::string(h));
}

static std::string MimeFromPath(const fs::path& p) {
    std::string ext = ToLowerAscii(p.extension().string());
    if (ext == ".html" || ext == ".htm") return "text/html; charset=utf-8";
    if (ext == ".css") return "text/css; charset=utf-8";
    if (ext == ".js" || ext == ".mjs") return "application/javascript; charset=utf-8";
    if (ext == ".json") return "application/json; charset=utf-8";
    if (ext == ".svg") return "image/svg+xml";
    if (ext == ".png") return "image/png";
    if (ext == ".jpg" || ext == ".jpeg") return "image/jpeg";
    if (ext == ".webp") return "image/webp";
    if (ext == ".gif") return "image/gif";
    if (ext == ".ico") return "image/x-icon";
    if (ext == ".woff2") return "font/woff2";
    if (ext == ".woff") return "font/woff";
    if (ext == ".mp4") return "video/mp4";
    if (ext == ".webm") return "video/webm";
    return "application/octet-stream";
}

static std::string ReadTextFile(const fs::path& p, const std::string& fallback = "") {
    std::ifstream in(p, std::ios::binary);
    if (!in) return fallback;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string out = ss.str();
    return out.empty() ? fallback : out;
}

static void WriteTextFileAtomic(const fs::path& p, const std::string& content) {
    std::error_code ec;
    fs::create_directories(p.parent_path(), ec);
    fs::path tmp = p;
    tmp += ".tmp";
    {
        std::ofstream out(tmp, std::ios::binary | std::ios::trunc);
        if (!out) return;
        out.write(content.data(), static_cast<std::streamsize>(content.size()));
    }
    fs::rename(tmp, p, ec);
    if (ec) {
        std::ofstream out(p, std::ios::binary | std::ios::trunc);
        out.write(content.data(), static_cast<std::streamsize>(content.size()));
        fs::remove(tmp, ec);
    }
}

static int CompareSemver(const std::string& a, const std::string& b) {
    auto parse = [](std::string s) {
        if (!s.empty() && (s[0] == 'v' || s[0] == 'V')) s.erase(s.begin());
        std::vector<int> v;
        size_t pos = 0;
        while (pos < s.size()) {
            char* end = nullptr;
            long n = std::strtol(s.c_str() + pos, &end, 10);
            if (end == s.c_str() + pos) break;
            v.push_back(static_cast<int>(n));
            pos = static_cast<size_t>(end - s.c_str());
            if (pos < s.size() && s[pos] == '.') ++pos;
            else break;
        }
        while (v.size() < 3) v.push_back(0);
        return v;
    };
    auto va = parse(a), vb = parse(b);
    for (size_t i = 0; i < 3; ++i) {
        if (va[i] != vb[i]) return va[i] < vb[i] ? -1 : 1;
    }
    return 0;
}

static std::string BuildSearchUrl(const std::string& engine, const std::string& q) {
    std::string eq = UrlEncode(q);
    if (engine == "google") return "https://www.google.com/search?q=" + eq;
    if (engine == "yandex") return "https://yandex.ru/search/?text=" + eq;
    if (engine == "bing") return "https://www.bing.com/search?q=" + eq;
    if (engine == "brave") return "https://search.brave.com/search?q=" + eq;
    return "https://duckduckgo.com/?q=" + eq;
}

static std::string NormalizeUserInput(const std::string& raw, const std::string& engine, bool https_only) {
    std::string s = Trim(raw);
    if (s.empty()) return kNewTabVirtUrl;
    if (s.starts_with(kHttpsVirtualPrefix) || s.starts_with(kMopsxVirtualPrefix)) return ToVirtualUrl(s);
    if (s.starts_with("http://") || s.starts_with("https://") || s.starts_with("about:")) return s;
    if (s.find(' ') == std::string::npos && (s.find('.') != std::string::npos || s.starts_with("localhost"))) {
        bool local = s.starts_with("localhost") || s.starts_with("127.") || s.starts_with("[::1]");
        return std::string((https_only || !local) ? "https://" : "http://") + s;
    }
    return BuildSearchUrl(engine, s);
}

static void RunJs(WebKitWebView* wv, const std::string& script) {
    if (!wv) return;
#if WEBKIT_CHECK_VERSION(2, 40, 0)
    webkit_web_view_evaluate_javascript(wv, script.c_str(), static_cast<gssize>(script.size()),
                                        nullptr, nullptr, nullptr, nullptr, nullptr);
#else
    webkit_web_view_run_javascript(wv, script.c_str(), nullptr, nullptr, nullptr);
#endif
}

static void OpenPathWithSystem(const std::string& path) {
    if (path.empty()) return;
    gchar* argv[] = { const_cast<gchar*>("xdg-open"), const_cast<gchar*>(path.c_str()), nullptr };
    g_spawn_async(nullptr, argv, nullptr, G_SPAWN_SEARCH_PATH, nullptr, nullptr, nullptr, nullptr);
}

static void SpawnDetached(std::vector<std::string> args) {
    if (args.empty()) return;
    std::vector<gchar*> argv;
    argv.reserve(args.size() + 1);
    for (auto& s : args) argv.push_back(s.data());
    argv.push_back(nullptr);
    g_spawn_async(nullptr, argv.data(), nullptr, G_SPAWN_SEARCH_PATH, nullptr, nullptr, nullptr, nullptr);
}

static fs::path ResolveUiDir(const char* argv0) {
    std::error_code ec;
    auto normalize_dir = [&](fs::path p) -> fs::path {
        fs::path c = fs::weakly_canonical(p, ec);
        if (ec) { ec.clear(); c = p.lexically_normal(); }
        std::string s = c.string();
        while (s.size() > 1 && s.back() == '/') s.pop_back();
        return fs::path(s);
    };
    fs::path exe = fs::read_symlink("/proc/self/exe", ec);
    if (!ec) {
        fs::path base = exe.parent_path();
        if (fs::is_directory(base / "ui", ec)) return normalize_dir(base / "ui");
        if (fs::is_directory(base / "../share/mopsx/ui", ec)) return normalize_dir(base / "../share/mopsx/ui");
    }
    ec.clear();
    if (argv0) {
        fs::path base = fs::absolute(argv0, ec).parent_path();
        if (!ec && fs::is_directory(base / "ui", ec)) return normalize_dir(base / "ui");
        if (!ec && fs::is_directory(base / "../share/mopsx/ui", ec)) return normalize_dir(base / "../share/mopsx/ui");
    }
    ec.clear();
    if (fs::is_directory("/usr/share/mopsx/ui", ec)) return normalize_dir("/usr/share/mopsx/ui");
    return normalize_dir(fs::current_path(ec) / "ui");
}

static cairo_region_t* BuildHoleRegion(int w, int h, int px, int py, int pw, int ph, int pr) {
    cairo_rectangle_int_t full = { 0, 0, w, h };
    cairo_region_t* reg = cairo_region_create_rectangle(&full);
    if (pw <= 0 || ph <= 0) return reg;
    int x0 = std::max(0, px);
    int y0 = std::max(0, py);
    int x1 = std::min(w, px + pw);
    int y1 = std::min(h, py + ph);
    if (x1 <= x0 || y1 <= y0) return reg;
    int r = std::clamp(pr, 0, std::min(x1 - x0, y1 - y0) / 2);
    if (r <= 1) {
        cairo_rectangle_int_t hole = { x0, y0, x1 - x0, y1 - y0 };
        cairo_region_subtract_rectangle(reg, &hole);
        return reg;
    }
    // Middle full-width band
    if (y1 - r > y0 + r) {
        cairo_rectangle_int_t mid = { x0, y0 + r, x1 - x0, (y1 - r) - (y0 + r) };
        cairo_region_subtract_rectangle(reg, &mid);
    }
    // Rounded top & bottom scanline strips matching SetWindowRgn rounded cutout
    for (int dy = 0; dy < r; ++dy) {
        double dist = static_cast<double>(r - dy) - 0.5;
        int inset = r - static_cast<int>(std::floor(std::sqrt(std::max(0.0, static_cast<double>(r * r) - dist * dist))));
        int sx0 = std::max(x0, px + inset);
        int sx1 = std::min(x1, px + pw - inset);
        if (sx1 > sx0) {
            cairo_rectangle_int_t top_s = { sx0, y0 + dy, sx1 - sx0, 1 };
            cairo_rectangle_int_t bot_s = { sx0, y1 - 1 - dy, sx1 - sx0, 1 };
            cairo_region_subtract_rectangle(reg, &top_s);
            cairo_region_subtract_rectangle(reg, &bot_s);
        }
    }
    return reg;
}

static std::string BuildContentBlockerJson() {
    std::string out = "[";
    bool first = true;
    for (std::string_view dom : aether::AdBlocker::kDomains) {
        if (!first) out.push_back(',');
        first = false;
        out += "{\"trigger\":{\"url-filter\":\"^https?://([a-z0-9-]+\\\\.)*";
        for (char c : dom) {
            if (c == '.') out += "\\\\.";
            else out.push_back(c);
        }
        out += "[:/]\"},\"action\":{\"type\":\"block\"}}";
    }
    out += "]";
    return out;
}

static std::string BuildGainScript(int pct) {
    double g = std::clamp(pct, 0, 600) / 100.0;
    std::ostringstream js;
    js << R"JS((()=>{try{
  const gVal=)JS" << g << R"JS(;
  window.__mopsxGainPct=)JS" << std::clamp(pct, 0, 600) << R"JS(;
  if(typeof window.__mopsxGainSet==="function"){window.__mopsxGainSet(window.__mopsxGainPct,true);return;}
  if(!window.__mopsxAudioCtx){
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    const ctx=new AC();
    const gain=ctx.createGain();
    const lim=ctx.createDynamicsCompressor();
    lim.threshold.value=-3;lim.knee.value=12;lim.ratio.value=12;lim.attack.value=0.003;lim.release.value=0.12;
    gain.connect(lim);lim.connect(ctx.destination);
    window.__mopsxAudioCtx=ctx;window.__mopsxGainNode=gain;window.__mopsxBoundMedia=new WeakSet();
  }
  const bind=(el)=>{
    if(!el||window.__mopsxBoundMedia.has(el))return;
    try{const src=window.__mopsxAudioCtx.createMediaElementSource(el);src.connect(window.__mopsxGainNode);window.__mopsxBoundMedia.add(el);}catch{}
  };
  document.querySelectorAll("audio,video").forEach(bind);
  if(window.__mopsxAudioCtx.state==="suspended")window.__mopsxAudioCtx.resume().catch(()=>{});
  window.__mopsxGainNode.gain.value=gVal;
}catch{}})();)JS";
    return js.str();
}

struct Rect {
    int x = 0, y = 0, w = 0, h = 0, r = 0;
    bool valid = false;
};

struct DownloadItem {
    int id = 0;
    WebKitDownload* dl = nullptr;
    std::string name;
    std::string path;
    std::string state = "in_progress";
    guint64 received = 0;
    guint64 total = 0;
    double speed = 0.0;
    gint64 last_us = 0;
    guint64 last_bytes = 0;
};

struct ClosedTabEntry {
    std::string url;
    std::string title;
};

struct Browser;

struct Tab {
    int id = 0;
    Browser* host = nullptr;
    WebKitWebView* webview = nullptr;
    WebKitUserContentManager* ucm = nullptr;
    std::string url;
    std::string title;
    std::string favicon;
    bool loading = false;
    bool can_back = false;
    bool can_forward = false;
    bool pinned = false;
    bool muted = false;
    bool audio_playing = false;
    bool suspended = false;
    int blocked_count = 0;
    double zoom = 1.0;
    std::string last_emit_json;
    std::string last_ctx_link;
    std::string last_ctx_src;
    std::string last_ctx_kind;
    bool last_ctx_editable = false;
};

struct Browser {
    GtkWidget* window = nullptr;
    GtkWidget* root_fixed = nullptr;
    GtkWidget* content_box = nullptr;
    GtkWidget* content_stack = nullptr;
    WebKitWebView* chrome_view = nullptr;
    WebKitUserContentManager* chrome_ucm = nullptr;
    WebKitWebContext* web_ctx = nullptr;
    WebKitUserContentFilter* adblock_filter = nullptr;
    SoupSession* soup = nullptr;

    fs::path ui_dir;
    fs::path config_dir;
    std::string exe_path;
    bool is_incognito = false;
    bool ui_is_ready = false;
    bool is_fullscreen = false;
    bool is_maximized = false;
    bool always_on_top = false;
    bool https_only = false;
    bool winter_mode = false;
    bool restore_session = true;
    bool prewarm_enabled = true;
    bool clear_on_exit = false;
    bool default_prompt_dismissed = false;
    int auto_sleep_minutes = 0;
    int tracking_level = 1;
    double default_zoom = 1.0;
    int total_blocked = 0;
    int win_w = 1280;
    int win_h = 800;

    std::string current_theme = "obsidian";
    std::string search_engine = "duckduckgo";
    std::string home_url = kNewTabVirtUrl;
    std::string ui_lang = "ru";
    std::string update_feed_url;
    std::string plugins_json = "[]";
    std::string pending_start_url = kNewTabVirtUrl;
    std::string pending_settings_section;
    std::string update_latest_url;
    std::string update_latest_version;

    aether::AdBlocker adblock;
    Rect layout_rect{ 0, 76, 1280, 724, 0, true };
    Rect popover_rect{ 0, 0, 0, 0, 14, false };
    std::unordered_map<std::string, double> domain_zoom;

    int next_tab_id = 1;
    int active_tab_id = -1;
    int next_dl_id = 1;
    std::vector<std::unique_ptr<Tab>> tabs;
    std::vector<ClosedTabEntry> closed_tabs;
    std::vector<std::unique_ptr<DownloadItem>> downloads;
    std::string active_find_query;
    std::string pending_screenshot_path;

    static void PostJson(WebKitWebView* wv, const std::string& json) {
        if (!wv) return;
        std::string script = "if(window.__mopsxDispatch)window.__mopsxDispatch(" + json + ");";
        RunJs(wv, script);
    }

    void PostToChrome(const std::string& json) {
        if (!chrome_view) return;
        PostJson(chrome_view, json);
    }

    void BroadcastToLocalPages(const std::string& json) {
        for (auto& t : tabs) {
            if (t->webview && IsLocalUri(t->url)) {
                PostJson(t->webview, json);
            }
        }
    }

    void EmitEvent(const std::string& type, const std::string& extra = "") {
        std::string msg = "{\"type\":\"" + type + "\"";
        if (!extra.empty()) msg += "," + extra;
        msg += "}";
        PostToChrome(msg);
    }

    void EmitToast(const std::string& text) {
        EmitEvent("toast", "\"text\":\"" + aether::JsonEscape(text) + "\"");
    }

    Tab* FindTab(int id) {
        for (auto& t : tabs) if (t->id == id) return t.get();
        return nullptr;
    }

    Tab* ActiveTab() { return FindTab(active_tab_id); }

    std::string LoadStateFile() {
        if (is_incognito) return "{}";
        std::string s = ReadTextFile(config_dir / "state.json", "{}");
        return (!s.empty() && s.front() == '{') ? s : "{}";
    }

    void LoadSettings() {
        std::string p = ReadTextFile(config_dir / "plugins.json", "[]");
        plugins_json = (!p.empty() && p.front() == '[') ? p : "[]";
        std::string j = ReadTextFile(config_dir / "settings.json", "{}");
        std::string th = aether::JsonGetString(j, "theme");
        if (!th.empty()) current_theme = (th == "newyear" ? "obsidian" : th);
        winter_mode = aether::JsonGetBool(j, "winterMode", false);
        std::string se = aether::JsonGetString(j, "searchEngine");
        if (!se.empty()) search_engine = se;
        std::string hu = aether::JsonGetString(j, "homeUrl");
        if (!hu.empty()) home_url = hu;
        std::string lg = aether::JsonGetString(j, "uiLang");
        if (!lg.empty()) ui_lang = lg;
        update_feed_url = aether::JsonGetString(j, "updateUrl");
        adblock.set_enabled(aether::JsonGetBool(j, "shield", true));
        https_only = aether::JsonGetBool(j, "httpsOnly", false);
        restore_session = aether::JsonGetBool(j, "restoreSession", true);
        clear_on_exit = aether::JsonGetBool(j, "clearOnExit", false);
        always_on_top = aether::JsonGetBool(j, "alwaysOnTop", false);
        prewarm_enabled = aether::JsonGetBool(j, "prewarm", true);
        default_prompt_dismissed = aether::JsonGetBool(j, "defaultPromptDismissed", false);
        auto_sleep_minutes = aether::JsonGetInt(j, "autoSleep", 0);
        tracking_level = aether::JsonGetInt(j, "trackingLevel", 1);
        default_zoom = std::clamp(aether::JsonGetDouble(j, "defaultZoom", 1.0), 0.25, 3.0);
    }

    void SaveSettings() {
        if (is_incognito) return;
        std::ostringstream oss;
        oss << "{"
            << "\"theme\":" << aether::JsonQuoteUtf8(current_theme)
            << ",\"winterMode\":" << (winter_mode ? "true" : "false")
            << ",\"searchEngine\":" << aether::JsonQuoteUtf8(search_engine)
            << ",\"homeUrl\":" << aether::JsonQuoteUtf8(home_url)
            << ",\"uiLang\":" << aether::JsonQuoteUtf8(ui_lang)
            << ",\"updateUrl\":" << aether::JsonQuoteUtf8(update_feed_url)
            << ",\"shield\":" << (adblock.enabled() ? "true" : "false")
            << ",\"httpsOnly\":" << (https_only ? "true" : "false")
            << ",\"restoreSession\":" << (restore_session ? "true" : "false")
            << ",\"clearOnExit\":" << (clear_on_exit ? "true" : "false")
            << ",\"alwaysOnTop\":" << (always_on_top ? "true" : "false")
            << ",\"prewarm\":" << (prewarm_enabled ? "true" : "false")
            << ",\"defaultPromptDismissed\":" << (default_prompt_dismissed ? "true" : "false")
            << ",\"autoSleep\":" << auto_sleep_minutes
            << ",\"trackingLevel\":" << tracking_level
            << ",\"defaultZoom\":" << default_zoom
            << "}";
        WriteTextFileAtomic(config_dir / "settings.json", oss.str());
    }

    void EmitPluginsState() {
        std::string msg = "{\"type\":\"plugins_state\",\"plugins\":" + plugins_json + "}";
        PostToChrome(msg);
        BroadcastToLocalPages(msg);
    }

    void EmitTabUpdate(const Tab& t) {
        std::string msg;
        msg.reserve(256 + t.url.size() + t.title.size());
        char zbuf[32];
        std::snprintf(zbuf, sizeof(zbuf), "%.3g", t.zoom);
        msg += "{\"type\":\"tab_update\",\"id\":" + std::to_string(t.id) +
               ",\"url\":" + aether::JsonQuoteUtf8(ToVirtualUrl(t.url)) +
               ",\"title\":" + aether::JsonQuoteUtf8(t.title) +
               ",\"favicon\":" + aether::JsonQuoteUtf8(t.favicon) +
               ",\"loading\":" + (t.loading ? "true" : "false") +
               ",\"canBack\":" + (t.can_back ? "true" : "false") +
               ",\"canForward\":" + (t.can_forward ? "true" : "false") +
               ",\"pinned\":" + (t.pinned ? "true" : "false") +
               ",\"muted\":" + (t.muted ? "true" : "false") +
               ",\"audioPlaying\":" + (t.audio_playing ? "true" : "false") +
               ",\"suspended\":" + (t.suspended ? "true" : "false") +
               ",\"blocked\":" + std::to_string(t.blocked_count) +
               ",\"totalBlocked\":" + std::to_string(total_blocked) +
               ",\"zoom\":" + zbuf + "}";
        if (msg == t.last_emit_json) return;
        const_cast<Tab&>(t).last_emit_json = msg;
        PostToChrome(msg);
    }

    void EmitRecentDownloads() {
        if (is_incognito) return;
        const char* dl_dir = g_get_user_special_dir(G_USER_DIRECTORY_DOWNLOAD);
        if (!dl_dir || !*dl_dir) return;
        struct Item { std::string name; std::string path; uintmax_t size; fs::file_time_type mt; };
        std::vector<Item> items;
        std::error_code ec;
        for (const auto& entry : fs::directory_iterator(dl_dir, fs::directory_options::skip_permission_denied, ec)) {
            if (!entry.is_regular_file(ec)) continue;
            std::string name = entry.path().filename().string();
            if (name.empty() || name.front() == '.') continue;
            items.push_back({ name, entry.path().string(), entry.file_size(ec), entry.last_write_time(ec) });
        }
        std::sort(items.begin(), items.end(), [](const Item& a, const Item& b) { return a.mt > b.mt; });
        if (items.size() > 10) items.resize(10);
        std::ostringstream oss;
        oss << "{\"type\":\"downloads_recent\",\"items\":[";
        for (size_t i = 0; i < items.size(); ++i) {
            if (i) oss << ',';
            oss << "{\"name\":" << aether::JsonQuoteUtf8(items[i].name)
                << ",\"path\":" << aether::JsonQuoteUtf8(items[i].path)
                << ",\"size\":" << items[i].size << "}";
        }
        oss << "]}";
        PostToChrome(oss.str());
    }

    void ApplyContentGeometry() {
        if (!root_fixed || !chrome_view || !content_box) return;
        gtk_widget_set_size_request(GTK_WIDGET(chrome_view), std::max(1, win_w), std::max(1, win_h));
        gtk_fixed_move(GTK_FIXED(root_fixed), GTK_WIDGET(chrome_view), 0, 0);

        int lx = std::clamp(layout_rect.x, 0, win_w);
        int ly = std::clamp(layout_rect.y, 0, win_h);
        int lw = std::max(1, std::min(layout_rect.w > 0 ? layout_rect.w : win_w, win_w - lx));
        int lh = std::max(1, std::min(layout_rect.h > 0 ? layout_rect.h : (win_h - ly), win_h - ly));
        gtk_fixed_move(GTK_FIXED(root_fixed), content_box, lx, ly);
        gtk_widget_set_size_request(content_box, lw, lh);

        if (content_stack) {
            gtk_widget_set_size_request(content_stack, lw, lh);
        }

        if (GdkWindow* gwin = gtk_widget_get_window(content_box)) {
            if (popover_rect.valid && popover_rect.w > 0 && popover_rect.h > 0) {
                cairo_region_t* reg = BuildHoleRegion(
                    lw, lh,
                    popover_rect.x - lx, popover_rect.y - ly,
                    popover_rect.w, popover_rect.h,
                    popover_rect.r
                );
                gdk_window_shape_combine_region(gwin, reg, 0, 0);
                gdk_window_input_shape_combine_region(gwin, reg, 0, 0);
                cairo_region_destroy(reg);
            } else {
                gdk_window_shape_combine_region(gwin, nullptr, 0, 0);
                gdk_window_input_shape_combine_region(gwin, nullptr, 0, 0);
            }
        }
    }

    void ApplyAdblockFilter(WebKitUserContentManager* ucm) {
        if (!ucm || !adblock_filter) return;
        webkit_user_content_manager_remove_all_filters(ucm);
        if (adblock.enabled()) {
            webkit_user_content_manager_add_filter(ucm, adblock_filter);
        }
    }

    void AttachLocalBridge(WebKitUserContentManager* ucm, bool is_chrome) {
        WebKitUserScript* bridge = webkit_user_script_new(
            kBridgeScript, WEBKIT_USER_CONTENT_INJECT_TOP_FRAME,
            WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_START, nullptr, nullptr);
        webkit_user_content_manager_add_script(ucm, bridge);
        webkit_user_script_unref(bridge);
        if (is_chrome) {
            g_signal_connect(ucm, "script-message-received::mopsx", G_CALLBACK(OnChromeScriptMsg), this);
        } else {
            g_signal_connect(ucm, "script-message-received::mopsx", G_CALLBACK(OnPageScriptMsg), this);
        }
        webkit_user_content_manager_register_script_message_handler(ucm, "mopsx");
    }

    void ConfigureWebViewSettings(WebKitWebView* wv, bool is_chrome) {
        WebKitSettings* s = webkit_web_view_get_settings(wv);
        webkit_settings_set_enable_javascript(s, TRUE);
        webkit_settings_set_enable_webgl(s, TRUE);
        webkit_settings_set_enable_webaudio(s, TRUE);
        webkit_settings_set_enable_media_stream(s, TRUE);
        webkit_settings_set_enable_mediasource(s, TRUE);
        webkit_settings_set_enable_smooth_scrolling(s, TRUE);
        webkit_settings_set_enable_developer_extras(s, !is_chrome);
        webkit_settings_set_enable_page_cache(s, !is_chrome);
        webkit_settings_set_hardware_acceleration_policy(s, WEBKIT_HARDWARE_ACCELERATION_POLICY_ALWAYS);
        if (is_chrome) {
            webkit_settings_set_allow_universal_access_from_file_urls(s, TRUE);
        }
    }

    void BuildTabWebView(Tab* t) {
        t->ucm = webkit_user_content_manager_new();
        AttachLocalBridge(t->ucm, false);
        ApplyAdblockFilter(t->ucm);

        t->webview = WEBKIT_WEB_VIEW(g_object_new(
            WEBKIT_TYPE_WEB_VIEW,
            "web-context", web_ctx,
            "user-content-manager", t->ucm,
            nullptr));
        ConfigureWebViewSettings(t->webview, false);
        webkit_web_view_set_is_muted(t->webview, t->muted);

        g_object_set_data(G_OBJECT(t->webview), "mopsx-tab", t);
        g_signal_connect(t->webview, "load-changed", G_CALLBACK(OnTabLoadChanged), t);
        g_signal_connect(t->webview, "notify::title", G_CALLBACK(OnTabTitleChanged), t);
        g_signal_connect(t->webview, "notify::uri", G_CALLBACK(OnTabUriChanged), t);
        g_signal_connect(t->webview, "notify::is-playing-audio", G_CALLBACK(OnTabAudioChanged), t);
        g_signal_connect(t->webview, "decide-policy", G_CALLBACK(OnTabDecidePolicy), t);
        g_signal_connect(t->webview, "create", G_CALLBACK(OnTabCreateNew), t);
        g_signal_connect(t->webview, "context-menu", G_CALLBACK(OnTabContextMenu), t);
        g_signal_connect(t->webview, "button-press-event", G_CALLBACK(OnTabButtonPress), this);

        WebKitFindController* fc = webkit_web_view_get_find_controller(t->webview);
        g_signal_connect(fc, "found-text", G_CALLBACK(OnFindFound), this);
        g_signal_connect(fc, "failed-to-find-text", G_CALLBACK(OnFindFailed), this);

        gtk_stack_add_named(GTK_STACK(content_stack), GTK_WIDGET(t->webview), std::to_string(t->id).c_str());
        gtk_widget_show(GTK_WIDGET(t->webview));
    }

    int CreateTab(const std::string& raw_url, bool make_active) {
        auto t = std::make_unique<Tab>();
        t->id = next_tab_id++;
        t->host = this;
        t->url = ToVirtualUrl(raw_url.empty() ? kNewTabVirtUrl : raw_url);
        t->title = IsLocalUri(t->url) ? "MopsX" : t->url;
        t->zoom = default_zoom;
        BuildTabWebView(t.get());

        Tab* raw = t.get();
        tabs.push_back(std::move(t));
        std::ostringstream oss;
        oss << "{\"type\":\"tab_created\",\"id\":" << raw->id
            << ",\"url\":" << aether::JsonQuoteUtf8(raw->url)
            << ",\"active\":" << (make_active ? "true" : "false") << "}";
        PostToChrome(oss.str());

        std::string load_uri = ToLoadUri(raw->url);
        webkit_web_view_load_uri(raw->webview, load_uri.c_str());
        if (make_active) SwitchTab(raw->id);
        EmitTabUpdate(*raw);
        return raw->id;
    }

    void SwitchTab(int id) {
        Tab* target = FindTab(id);
        if (!target) return;
        if (target->suspended) {
            target->suspended = false;
            BuildTabWebView(target);
            webkit_web_view_load_uri(target->webview, ToLoadUri(target->url).c_str());
        }
        if (content_stack && target->webview) {
            gtk_stack_set_visible_child(GTK_STACK(content_stack), GTK_WIDGET(target->webview));
        }
        active_tab_id = id;
        EmitEvent("tab_activated", "\"id\":" + std::to_string(id));
        ApplyContentGeometry();
        EmitTabUpdate(*target);
    }

    void CloseTab(int id) {
        auto it = std::find_if(tabs.begin(), tabs.end(), [id](const auto& t) { return t->id == id; });
        if (it == tabs.end()) return;
        if (!(*it)->url.empty() && !IsLocalUri((*it)->url)) {
            closed_tabs.push_back({ (*it)->url, (*it)->title });
            if (closed_tabs.size() > 25) closed_tabs.erase(closed_tabs.begin());
        }
        if ((*it)->webview) {
            gtk_widget_destroy(GTK_WIDGET((*it)->webview));
            (*it)->webview = nullptr;
        }
        if ((*it)->ucm) {
            g_object_unref((*it)->ucm);
            (*it)->ucm = nullptr;
        }
        tabs.erase(it);
        EmitEvent("tab_closed", "\"id\":" + std::to_string(id));
        if (tabs.empty()) {
            active_tab_id = -1;
            CreateTab(kNewTabVirtUrl, true);
        } else if (active_tab_id == id) {
            SwitchTab(tabs.back()->id);
        }
    }

    void SuspendTab(Tab* t) {
        if (!t || t->suspended || t->id == active_tab_id || t->pinned || t->audio_playing) return;
        if (t->webview) {
            gtk_widget_destroy(GTK_WIDGET(t->webview));
            t->webview = nullptr;
        }
        if (t->ucm) {
            g_object_unref(t->ucm);
            t->ucm = nullptr;
        }
        t->suspended = true;
        t->loading = false;
        EmitTabUpdate(*t);
    }

    void EmitSettingsState(WebKitWebView* target) {
        std::string extra = LoadStateFile();
        std::ostringstream oss;
        oss << "{\"type\":\"settings_state\""
            << ",\"theme\":" << aether::JsonQuoteUtf8(current_theme)
            << ",\"winterMode\":" << (winter_mode ? "true" : "false")
            << ",\"searchEngine\":" << aether::JsonQuoteUtf8(search_engine)
            << ",\"homeUrl\":" << aether::JsonQuoteUtf8(home_url)
            << ",\"restoreSession\":" << (restore_session ? "true" : "false")
            << ",\"shield\":" << (adblock.enabled() ? "true" : "false")
            << ",\"trackingLevel\":" << tracking_level
            << ",\"defaultZoom\":" << default_zoom
            << ",\"httpsOnly\":" << (https_only ? "true" : "false")
            << ",\"clearOnExit\":" << (clear_on_exit ? "true" : "false")
            << ",\"alwaysOnTop\":" << (always_on_top ? "true" : "false")
            << ",\"autoSleep\":" << auto_sleep_minutes
            << ",\"prewarm\":" << (prewarm_enabled ? "true" : "false")
            << ",\"totalBlocked\":" << total_blocked
            << ",\"isDefaultBrowser\":false"
            << ",\"openSection\":" << aether::JsonQuoteUtf8(pending_settings_section)
            << ",\"appVersion\":" << aether::JsonQuoteUtf8(kAppVersion)
            << ",\"uiLang\":" << aether::JsonQuoteUtf8(ui_lang)
            << ",\"updateUrl\":" << aether::JsonQuoteUtf8(update_feed_url)
            << ",\"plugins\":" << plugins_json
            << ",\"uiState\":" << extra
            << "}";
        pending_settings_section.clear();
        PostJson(target, oss.str());
    }

    void HandleSuggestRequest(int seq, const std::string& q) {
        if (!soup || q.empty()) return;
        std::string url = "https://duckduckgo.com/ac/?q=" + UrlEncode(q) + "&type=list";
        SoupMessage* msg = soup_message_new("GET", url.c_str());
        if (!msg) return;
        struct Ctx { Browser* self; int seq; };
        auto* ctx = new Ctx{ this, seq };
        soup_session_send_and_read_async(
            soup, msg, G_PRIORITY_DEFAULT, nullptr,
            [](GObject* src, GAsyncResult* res, gpointer ud) {
                std::unique_ptr<Ctx> ctx(static_cast<Ctx*>(ud));
                GError* err = nullptr;
                GBytes* body = soup_session_send_and_read_finish(SOUP_SESSION(src), res, &err);
                if (err) { g_error_free(err); return; }
                gsize sz = 0;
                const char* data = static_cast<const char*>(g_bytes_get_data(body, &sz));
                std::string raw(data ? data : "", sz);
                g_bytes_unref(body);
                // DuckDuckGo type=list returns ["query", ["s1", "s2", ...]]
                std::vector<std::string> items;
                size_t lb = raw.find('[', raw.find('[') + 1);
                if (lb != std::string::npos) {
                    size_t pos = lb + 1;
                    while (pos < raw.size() && items.size() < 6) {
                        size_t q1 = raw.find('"', pos);
                        if (q1 == std::string::npos) break;
                        size_t end_arr = raw.find(']', pos);
                        if (end_arr != std::string::npos && end_arr < q1) break;
                        std::string item;
                        size_t i = q1 + 1;
                        while (i < raw.size() && raw[i] != '"') {
                            if (raw[i] == '\\' && i + 1 < raw.size()) ++i;
                            item.push_back(raw[i++]);
                        }
                        if (!item.empty()) items.push_back(item);
                        pos = i + 1;
                    }
                }
                std::ostringstream oss;
                oss << "{\"type\":\"omnibox_suggestions\",\"seq\":" << ctx->seq << ",\"items\":[";
                for (size_t i = 0; i < items.size(); ++i) {
                    if (i) oss << ',';
                    oss << aether::JsonQuoteUtf8(items[i]);
                }
                oss << "]}";
                ctx->self->PostToChrome(oss.str());
            },
            ctx
        );
        g_object_unref(msg);
    }

    void CheckUpdatesAsync(bool manual) {
        if (!soup) return;
        std::string url = update_feed_url.empty()
            ? (std::string("https://api.github.com/repos/") + kGhRepo + "/releases/latest")
            : update_feed_url;
        SoupMessage* msg = soup_message_new("GET", url.c_str());
        if (!msg) return;
        SoupMessageHeaders* hdrs = soup_message_get_request_headers(msg);
        soup_message_headers_append(hdrs, "User-Agent", "MopsX-Browser-Linux/2.3");
        soup_message_headers_append(hdrs, "Accept", "application/vnd.github+json");
        struct Ctx { Browser* self; bool manual; };
        auto* ctx = new Ctx{ this, manual };
        soup_session_send_and_read_async(
            soup, msg, G_PRIORITY_DEFAULT, nullptr,
            [](GObject* src, GAsyncResult* res, gpointer ud) {
                std::unique_ptr<Ctx> ctx(static_cast<Ctx*>(ud));
                GError* err = nullptr;
                GBytes* body = soup_session_send_and_read_finish(SOUP_SESSION(src), res, &err);
                if (err) {
                    g_error_free(err);
                    if (ctx->manual) ctx->self->EmitToast("Ошибка проверки обновлений");
                    return;
                }
                gsize sz = 0;
                const char* data = static_cast<const char*>(g_bytes_get_data(body, &sz));
                std::string raw(data ? data : "", sz);
                g_bytes_unref(body);

                std::string tag = aether::JsonGetString(raw, "tag_name");
                if (tag.empty()) tag = aether::JsonGetString(raw, "version");
                std::string notes = aether::JsonGetString(raw, "body");
                if (notes.empty()) notes = aether::JsonGetString(raw, "notes");
                std::string html_url = aether::JsonGetString(raw, "html_url");
                if (html_url.empty()) html_url = std::string("https://github.com/") + kGhRepo + "/releases/latest";

                if (!tag.empty() && CompareSemver(tag, kAppVersion) > 0) {
                    ctx->self->update_latest_version = tag;
                    ctx->self->update_latest_url = html_url;
                    std::ostringstream oss;
                    oss << "{\"type\":\"update_available\""
                        << ",\"version\":" << aether::JsonQuoteUtf8(tag)
                        << ",\"releaseId\":" << aether::JsonQuoteUtf8(tag)
                        << ",\"title\":" << aether::JsonQuoteUtf8("Доступно обновление MopsX " + tag)
                        << ",\"notes\":" << aether::JsonQuoteUtf8(notes)
                        << ",\"url\":" << aether::JsonQuoteUtf8(html_url)
                        << "}";
                    ctx->self->PostToChrome(oss.str());
                } else if (ctx->manual) {
                    ctx->self->EmitToast(std::string("Актуальная версия v") + kAppVersion);
                }
            },
            ctx
        );
        g_object_unref(msg);
    }

    void CaptureScreenshot() {
        Tab* t = ActiveTab();
        if (!t || !t->webview) return;
        webkit_web_view_get_snapshot(
            t->webview, WEBKIT_SNAPSHOT_REGION_VISIBLE, WEBKIT_SNAPSHOT_OPTIONS_NONE, nullptr,
            [](GObject* src, GAsyncResult* res, gpointer ud) {
                auto* self = static_cast<Browser*>(ud);
                GError* err = nullptr;
                cairo_surface_t* surf = webkit_web_view_get_snapshot_finish(WEBKIT_WEB_VIEW(src), res, &err);
                if (err || !surf) {
                    if (err) g_error_free(err);
                    self->EmitToast("Ошибка захвата скриншота");
                    return;
                }
                const char* pic = g_get_user_special_dir(G_USER_DIRECTORY_PICTURES);
                fs::path dir = (pic && *pic) ? fs::path(pic) : fs::path(g_get_home_dir());
                char fname[96];
                std::snprintf(fname, sizeof(fname), "MopsX_%lld.png", static_cast<long long>(std::time(nullptr)));
                fs::path out = dir / fname;
                if (cairo_surface_write_to_png(surf, out.c_str()) == CAIRO_STATUS_SUCCESS) {
                    self->EmitToast("Скриншот сохранён: " + out.filename().string());
                } else {
                    self->EmitToast("Не удалось сохранить скриншот");
                }
                cairo_surface_destroy(surf);
            },
            this
        );
    }

    void HandlePageMessage(WebKitWebView* wv, const std::string& j) {
        std::string action = aether::JsonGetString(j, "action");
        if (action == "newtab_stats") {
            std::ostringstream oss;
            oss << "{\"type\":\"newtab_stats\",\"blocked\":" << total_blocked
                << ",\"theme\":" << aether::JsonQuoteUtf8(current_theme)
                << ",\"winterMode\":" << (winter_mode ? "true" : "false")
                << ",\"searchEngine\":" << aether::JsonQuoteUtf8(search_engine)
                << ",\"shield\":" << (adblock.enabled() ? "true" : "false") << "}";
            PostJson(wv, oss.str());
        } else if (action == "settings_get") {
            EmitSettingsState(wv);
        } else if (action == "settings_update") {
            std::string k = aether::JsonGetString(j, "key");
            if (k == "theme") {
                std::string v = aether::JsonGetString(j, "value");
                if (!v.empty()) {
                    current_theme = (v == "newyear" ? "obsidian" : v);
                    SaveSettings();
                    std::string ev = "{\"type\":\"theme_changed\",\"theme\":" + aether::JsonQuoteUtf8(current_theme) + ",\"clearCustomBg\":true}";
                    PostToChrome(ev);
                    BroadcastToLocalPages(ev);
                }
            } else if (k == "winterMode") {
                winter_mode = aether::JsonGetBool(j, "value", false);
                SaveSettings();
                std::string ev = std::string("{\"type\":\"winter_mode_changed\",\"enabled\":") + (winter_mode ? "true" : "false") + "}";
                PostToChrome(ev);
                BroadcastToLocalPages(ev);
            } else if (k == "uiLang") {
                std::string v = aether::JsonGetString(j, "value");
                if (!v.empty()) {
                    ui_lang = v;
                    SaveSettings();
                    std::string ev = "{\"type\":\"lang_changed\",\"lang\":" + aether::JsonQuoteUtf8(v) + "}";
                    PostToChrome(ev);
                    BroadcastToLocalPages(ev);
                }
            } else if (k == "searchEngine") {
                search_engine = aether::JsonGetString(j, "value");
                SaveSettings();
                std::string sev = "{\"type\":\"setting_sync\",\"key\":\"searchEngine\",\"value\":" + aether::JsonQuoteUtf8(search_engine) + "}";
                PostToChrome(sev);
                BroadcastToLocalPages(sev);
            } else if (k == "homeUrl") {
                home_url = aether::JsonGetString(j, "value");
                if (home_url.empty()) home_url = kNewTabVirtUrl;
                SaveSettings();
            } else if (k == "verticalTabs") {
                bool b = aether::JsonGetBool(j, "value", false);
                PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"verticalTabs\",\"value\":") + (b ? "true" : "false") + "}");
            } else if (k == "showBookmarksBar") {
                bool b = aether::JsonGetBool(j, "value", true);
                PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"showBookmarksBar\",\"value\":") + (b ? "true" : "false") + "}");
            } else if (k == "trackingLevel") {
                tracking_level = std::clamp(aether::JsonGetInt(j, "value", 2), 0, 3);
                SaveSettings();
            } else if (k == "prewarm") {
                prewarm_enabled = aether::JsonGetBool(j, "value", true);
                SaveSettings();
            } else if (k == "shield") {
                bool b = aether::JsonGetBool(j, "value", true);
                adblock.set_enabled(b);
                for (auto& t : tabs) ApplyAdblockFilter(t->ucm);
                SaveSettings();
                EmitEvent("shield_state", std::string("\"enabled\":") + (b ? "true" : "false") +
                          ",\"totalBlocked\":" + std::to_string(total_blocked));
            } else if (k == "httpsOnly") {
                https_only = aether::JsonGetBool(j, "value", false);
                SaveSettings();
                PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"httpsOnly\",\"value\":") + (https_only ? "true" : "false") + "}");
            } else if (k == "restoreSession") {
                restore_session = aether::JsonGetBool(j, "value", true);
                SaveSettings();
            } else if (k == "clearOnExit") {
                clear_on_exit = aether::JsonGetBool(j, "value", false);
                SaveSettings();
                PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"clearOnExit\",\"value\":") + (clear_on_exit ? "true" : "false") + "}");
            } else if (k == "alwaysOnTop") {
                always_on_top = aether::JsonGetBool(j, "value", false);
                gtk_window_set_keep_above(GTK_WINDOW(window), always_on_top ? TRUE : FALSE);
                SaveSettings();
                PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"alwaysOnTop\",\"value\":") + (always_on_top ? "true" : "false") + "}");
            } else if (k == "autoSleep") {
                auto_sleep_minutes = std::max(0, aether::JsonGetInt(j, "value", 0));
                SaveSettings();
            } else if (k == "defaultZoom") {
                default_zoom = std::clamp(aether::JsonGetDouble(j, "value", 1.0), 0.25, 3.0);
                SaveSettings();
            } else if (k == "updateUrl") {
                update_feed_url = aether::JsonGetString(j, "value");
                SaveSettings();
            }
        } else if (action == "settings_action") {
            std::string act = aether::JsonGetString(j, "cmd");
            if (act.empty()) act = aether::JsonGetString(j, "name");
            if (act == "clear_cache") {
                webkit_website_data_manager_clear(
                    webkit_web_context_get_website_data_manager(web_ctx),
                    WEBKIT_WEBSITE_DATA_DISK_CACHE, 0, nullptr, nullptr, nullptr);
                EmitToast("Кэш очищен");
            } else if (act == "clear_cookies" || act == "clear_site_data") {
                webkit_website_data_manager_clear(
                    webkit_web_context_get_website_data_manager(web_ctx),
                    static_cast<WebKitWebsiteDataTypes>(WEBKIT_WEBSITE_DATA_COOKIES | WEBKIT_WEBSITE_DATA_DISK_CACHE),
                    0, nullptr, nullptr, nullptr);
                EmitToast("Cookies и данные сайтов очищены");
            } else if (act == "clear_history") {
                PostToChrome("{\"type\":\"clear_history_cmd\"}");
                EmitToast("История очищена");
            } else if (act == "suspend_others") {
                for (auto& pt : tabs) {
                    if (!pt->suspended && pt->id != active_tab_id && !pt->pinned && !pt->audio_playing) {
                        SuspendTab(pt.get());
                    }
                }
                EmitToast("Фоновые вкладки усыплены");
            } else if (act == "devtools") {
                if (Tab* t = ActiveTab(); t && t->webview) {
                    webkit_web_inspector_show(webkit_web_view_get_inspector(t->webview));
                }
            } else if (act == "open_downloads") {
                const char* d = g_get_user_special_dir(G_USER_DIRECTORY_DOWNLOAD);
                if (d && *d) OpenPathWithSystem(d);
            } else if (act == "set_default" || act == "set_default_browser") {
                SpawnDetached({ "xdg-settings", "set", "default-web-browser", "mopsx-browser.desktop" });
                EmitToast("Запрос на браузер по умолчанию отправлен");
            }
        } else if (action == "plugins_get") {
            EmitPluginsState();
        } else if (action == "plugins_save") {
            std::string pj = aether::JsonGetString(j, "pluginsJson");
            if (!pj.empty() && pj.front() == '[') {
                plugins_json = pj;
                WriteTextFileAtomic(config_dir / "plugins.json", plugins_json);
                EmitPluginsState();
            }
        } else if (action == "plugins_reset") {
            plugins_json = "[]";
            WriteTextFileAtomic(config_dir / "plugins.json", plugins_json);
            EmitPluginsState();
        } else if (action == "set_theme_from_page") {
            std::string v = aether::JsonGetString(j, "theme");
            if (!v.empty()) {
                current_theme = (v == "newyear" ? "obsidian" : v);
                SaveSettings();
                std::string ev = "{\"type\":\"theme_changed\",\"theme\":" + aether::JsonQuoteUtf8(current_theme) + "}";
                PostToChrome(ev);
                BroadcastToLocalPages(ev);
            }
        } else if (action == "nt_layout_sync") {
            std::string ev = "{\"type\":\"nt_layout_changed\",\"layout\":" + aether::JsonQuoteUtf8(aether::JsonGetString(j, "layout")) + "}";
            PostToChrome(ev);
            BroadcastToLocalPages(ev);
        } else if (action == "update_check_now") {
            CheckUpdatesAsync(true);
        } else if (action == "open_newtab") {
            CreateTab(kNewTabVirtUrl, true);
        }
    }

    void HandleChromeMessage(const std::string& json) {
        std::string action = aether::JsonGetString(json, "action");
        if (action == "ui_ready") {
            ui_is_ready = true;
            std::string saved = LoadStateFile();
            std::ostringstream oss;
            oss << "{\"type\":\"state_loaded\",\"data\":" << saved
                << ",\"hostConfig\":{\"theme\":" << aether::JsonQuoteUtf8(current_theme)
                << ",\"winterMode\":" << (winter_mode ? "true" : "false")
                << ",\"searchEngine\":" << aether::JsonQuoteUtf8(search_engine)
                << ",\"shield\":" << (adblock.enabled() ? "true" : "false")
                << ",\"restoreSession\":" << (restore_session ? "true" : "false")
                << ",\"autoSleep\":" << auto_sleep_minutes
                << ",\"prewarm\":" << (prewarm_enabled ? "true" : "false")
                << ",\"incognito\":" << (is_incognito ? "true" : "false")
                << ",\"httpsOnly\":" << (https_only ? "true" : "false")
                << ",\"clearOnExit\":" << (clear_on_exit ? "true" : "false")
                << ",\"alwaysOnTop\":" << (always_on_top ? "true" : "false")
                << ",\"isDefaultBrowser\":false"
                << ",\"appVersion\":" << aether::JsonQuoteUtf8(kAppVersion)
                << ",\"uiLang\":" << aether::JsonQuoteUtf8(ui_lang)
                << ",\"updateUrl\":" << aether::JsonQuoteUtf8(update_feed_url)
                << ",\"defaultPromptDismissed\":" << (default_prompt_dismissed ? "true" : "false")
                << "}}";
            PostToChrome(oss.str());
            if (tabs.empty()) {
                CreateTab(pending_start_url, true);
            }
            EmitPluginsState();
            EmitRecentDownloads();
            return;
        }
        if (action == "layout_rect") {
            layout_rect.x = aether::JsonGetInt(json, "x", 0);
            layout_rect.y = aether::JsonGetInt(json, "y", 76);
            layout_rect.w = aether::JsonGetInt(json, "w", win_w);
            layout_rect.h = aether::JsonGetInt(json, "h", win_h - layout_rect.y);
            layout_rect.valid = true;
            ApplyContentGeometry();
            return;
        }
        if (action == "popover_rect") {
            popover_rect.x = aether::JsonGetInt(json, "x", 0);
            popover_rect.y = aether::JsonGetInt(json, "y", 0);
            popover_rect.w = aether::JsonGetInt(json, "w", 0);
            popover_rect.h = aether::JsonGetInt(json, "h", 0);
            popover_rect.r = aether::JsonGetInt(json, "r", 14);
            popover_rect.valid = (popover_rect.w > 0 && popover_rect.h > 0);
            ApplyContentGeometry();
            return;
        }
        if (action == "content_visible") {
            bool vis = aether::JsonGetBool(json, "visible", true);
            if (content_box) {
                if (vis) gtk_widget_show(content_box);
                else gtk_widget_hide(content_box);
            }
            return;
        }
        if (action == "tab_new" || action == "new_tab") {
            CreateTab(aether::JsonGetString(json, "url"), true);
            return;
        }
        if (action == "tab_switch") {
            SwitchTab(aether::JsonGetInt(json, "id", -1));
            return;
        }
        if (action == "tab_close") {
            CloseTab(aether::JsonGetInt(json, "id", -1));
            return;
        }
        if (action == "tab_pin") {
            if (Tab* t = FindTab(aether::JsonGetInt(json, "id", -1))) {
                t->pinned = !t->pinned;
                EmitTabUpdate(*t);
            }
            return;
        }
        if (action == "tab_mute") {
            if (Tab* t = FindTab(aether::JsonGetInt(json, "id", -1))) {
                if (!t->audio_playing && !t->muted) return;
                t->muted = !t->muted;
                if (t->webview) webkit_web_view_set_is_muted(t->webview, t->muted);
                EmitTabUpdate(*t);
            }
            return;
        }
        if (action == "tab_duplicate") {
            if (Tab* t = FindTab(aether::JsonGetInt(json, "id", -1))) {
                CreateTab(t->url, true);
            }
            return;
        }
        if (action == "tab_suspend") {
            if (Tab* t = FindTab(aether::JsonGetInt(json, "id", -1))) {
                if (t->suspended) SwitchTab(t->id);
                else SuspendTab(t);
            }
            return;
        }
        if (action == "tab_suspend_others") {
            int n = 0;
            for (auto& t : tabs) {
                if (!t->suspended && t->id != active_tab_id && !t->pinned && !t->audio_playing) {
                    SuspendTab(t.get());
                    ++n;
                }
            }
            EmitToast(n > 0 ? ("Усыплено вкладок: " + std::to_string(n)) : "Нет фоновых вкладок для сна");
            return;
        }
        if (action == "tab_reopen_closed") {
            if (!closed_tabs.empty()) {
                auto c = closed_tabs.back();
                closed_tabs.pop_back();
                CreateTab(c.url, true);
            }
            return;
        }
        if (action == "tab_reorder") {
            int from_id = aether::JsonGetInt(json, "fromId", -1);
            int to_id = aether::JsonGetInt(json, "toId", -1);
            auto fi = std::find_if(tabs.begin(), tabs.end(), [from_id](const auto& t) { return t->id == from_id; });
            auto ti = std::find_if(tabs.begin(), tabs.end(), [to_id](const auto& t) { return t->id == to_id; });
            if (fi != tabs.end() && ti != tabs.end() && fi != ti) {
                auto moved = std::move(*fi);
                tabs.erase(fi);
                ti = std::find_if(tabs.begin(), tabs.end(), [to_id](const auto& t) { return t->id == to_id; });
                tabs.insert(ti, std::move(moved));
            }
            return;
        }
        if (action == "nav_go") {
            std::string url = NormalizeUserInput(aether::JsonGetString(json, "url"), search_engine, https_only);
            if (Tab* t = ActiveTab(); t && t->webview) {
                webkit_web_view_load_uri(t->webview, ToLoadUri(url).c_str());
            } else {
                CreateTab(url, true);
            }
            return;
        }
        if (action == "nav_back") {
            if (Tab* t = ActiveTab(); t && t->webview) webkit_web_view_go_back(t->webview);
            return;
        }
        if (action == "nav_forward") {
            if (Tab* t = ActiveTab(); t && t->webview) webkit_web_view_go_forward(t->webview);
            return;
        }
        if (action == "nav_reload") {
            if (Tab* t = ActiveTab(); t && t->webview) webkit_web_view_reload(t->webview);
            return;
        }
        if (action == "nav_stop") {
            if (Tab* t = ActiveTab(); t && t->webview) webkit_web_view_stop_loading(t->webview);
            return;
        }
        if (action == "nav_home") {
            if (Tab* t = ActiveTab(); t && t->webview) webkit_web_view_load_uri(t->webview, ToLoadUri(home_url).c_str());
            return;
        }
        if (action == "reload_all") {
            for (auto& t : tabs) if (t->webview && !t->suspended) webkit_web_view_reload(t->webview);
            EmitToast("Все вкладки обновлены");
            return;
        }
        if (action == "mute_background") {
            for (auto& t : tabs) {
                if (t->id != active_tab_id && t->audio_playing && !t->muted && t->webview) {
                    t->muted = true;
                    webkit_web_view_set_is_muted(t->webview, TRUE);
                    EmitTabUpdate(*t);
                }
            }
            return;
        }
        if (action == "open_settings") {
            pending_settings_section = aether::JsonGetString(json, "section");
            CreateTab(kSettingsVirtUrl, true);
            return;
        }
        if (action == "open_settings_plugins" || action == "open_settings_section") {
            std::string sec = (action == "open_settings_plugins") ? "plugins" : aether::JsonGetString(json, "section");
            if (sec != "general" && sec != "home" && sec != "search" && sec != "privacy" &&
                sec != "performance" && sec != "plugins" && sec != "configs") {
                sec = "general";
            }
            for (auto& pt : tabs) {
                if (pt->url == kSettingsVirtUrl && pt->webview) {
                    SwitchTab(pt->id);
                    PostJson(pt->webview, "{\"type\":\"open_section\",\"section\":" + aether::JsonQuoteUtf8(sec) + "}");
                    return;
                }
            }
            pending_settings_section = sec;
            CreateTab(kSettingsVirtUrl, true);
            return;
        }
        if (action == "open_incognito") {
            if (!exe_path.empty()) SpawnDetached({ exe_path, "--incognito" });
            return;
        }
        if (action == "shield_toggle") {
            adblock.set_enabled(!adblock.enabled());
            for (auto& t : tabs) ApplyAdblockFilter(t->ucm);
            SaveSettings();
            EmitEvent("shield_state", std::string("\"enabled\":") + (adblock.enabled() ? "true" : "false") +
                      ",\"totalBlocked\":" + std::to_string(total_blocked));
            return;
        }
        if (action == "set_theme") {
            std::string th = aether::JsonGetString(json, "theme");
            if (!th.empty()) {
                current_theme = (th == "newyear" ? "obsidian" : th);
                SaveSettings();
                std::string ev = "{\"type\":\"theme_changed\",\"theme\":" + aether::JsonQuoteUtf8(current_theme) + "}";
                PostToChrome(ev);
                BroadcastToLocalPages(ev);
            }
            return;
        }
        if (action == "set_winter_mode") {
            winter_mode = aether::JsonGetBool(json, "enabled", false);
            SaveSettings();
            std::string ev = std::string("{\"type\":\"winter_mode_changed\",\"enabled\":") + (winter_mode ? "true" : "false") + "}";
            PostToChrome(ev);
            BroadcastToLocalPages(ev);
            return;
        }
        if (action == "set_lang") {
            std::string lg = aether::JsonGetString(json, "lang");
            if (!lg.empty()) {
                ui_lang = lg;
                SaveSettings();
                std::string ev = "{\"type\":\"lang_changed\",\"lang\":" + aether::JsonQuoteUtf8(lg) + "}";
                PostToChrome(ev);
                BroadcastToLocalPages(ev);
            }
            return;
        }
        if (action == "set_search_engine") {
            search_engine = aether::JsonGetString(json, "engine");
            SaveSettings();
            return;
        }
        if (action == "set_https_only") {
            https_only = aether::JsonGetBool(json, "enabled", false);
            SaveSettings();
            return;
        }
        if (action == "set_always_on_top") {
            always_on_top = aether::JsonGetBool(json, "enabled", false);
            gtk_window_set_keep_above(GTK_WINDOW(window), always_on_top ? TRUE : FALSE);
            SaveSettings();
            return;
        }
        if (action == "set_default_browser") {
            SpawnDetached({ "xdg-settings", "set", "default-web-browser", "mopsx-browser.desktop" });
            return;
        }
        if (action == "dismiss_default_prompt") {
            default_prompt_dismissed = true;
            SaveSettings();
            return;
        }
        if (action == "state_save") {
            std::string d = aether::JsonGetString(json, "dataJson");
            if (!is_incognito && !d.empty() && d.front() == '{') {
                WriteTextFileAtomic(config_dir / "state.json", d);
            }
            return;
        }
        if (action == "plugins_get") {
            EmitPluginsState();
            return;
        }
        if (action == "plugins_save") {
            std::string pj = aether::JsonGetString(json, "pluginsJson");
            if (!pj.empty() && pj.front() == '[') {
                plugins_json = pj;
                WriteTextFileAtomic(config_dir / "plugins.json", plugins_json);
                EmitPluginsState();
            }
            return;
        }
        if (action == "plugin_volume") {
            int tid = aether::JsonGetInt(json, "tabId", active_tab_id);
            int pct = aether::JsonGetInt(json, "percent", 100);
            if (Tab* t = FindTab(tid); t && t->webview) {
                RunJs(t->webview, BuildGainScript(pct));
            }
            return;
        }
        if (action == "plugin_trigger") {
            std::string id = aether::JsonGetString(json, "id");
            Tab* t = ActiveTab();
            if (!t || !t->webview || IsLocalUri(t->url)) {
                EmitToast("Откройте сайт для работы плагина");
                return;
            }
            if (id == "cat-audio-boost") RunJs(t->webview, BuildGainScript(200));
            return;
        }
        if (action == "find_text") {
            std::string q = aether::JsonGetString(json, "query");
            bool back = aether::JsonGetBool(json, "backward", false);
            bool mcase = aether::JsonGetBool(json, "matchCase", false);
            bool reset = aether::JsonGetBool(json, "reset", false);
            if (Tab* t = ActiveTab(); t && t->webview) {
                WebKitFindController* fc = webkit_web_view_get_find_controller(t->webview);
                guint32 opts = WEBKIT_FIND_OPTIONS_WRAP_AROUND | (mcase ? 0u : WEBKIT_FIND_OPTIONS_CASE_INSENSITIVE);
                if (back) opts |= WEBKIT_FIND_OPTIONS_BACKWARDS;
                if (reset || q != active_find_query) {
                    active_find_query = q;
                    webkit_find_controller_search(fc, q.c_str(), opts, 1000);
                } else if (back) {
                    webkit_find_controller_search_previous(fc);
                } else {
                    webkit_find_controller_search_next(fc);
                }
            }
            return;
        }
        if (action == "find_clear") {
            active_find_query.clear();
            if (Tab* t = ActiveTab(); t && t->webview) {
                if (WebKitFindController* fc = webkit_web_view_get_find_controller(t->webview)) {
                    webkit_find_controller_search_finish(fc);
                }
            }
            return;
        }
        if (action == "zoom_set") {
            if (Tab* t = ActiveTab(); t && t->webview) {
                double z = std::clamp(aether::JsonGetDouble(json, "zoom", 1.0), 0.25, 3.0);
                t->zoom = z;
                webkit_web_view_set_zoom_level(t->webview, z);
                std::string host = ExtractHost(t->url);
                if (!host.empty() && !IsLocalUri(t->url)) domain_zoom[host] = z;
                EmitTabUpdate(*t);
            }
            return;
        }
        if (action == "omnibox_suggest") {
            HandleSuggestRequest(aether::JsonGetInt(json, "seq", 0), aether::JsonGetString(json, "q"));
            return;
        }
        if (action == "update_check_now") {
            CheckUpdatesAsync(true);
            return;
        }
        if (action == "update_download") {
            if (!update_latest_url.empty()) OpenPathWithSystem(update_latest_url);
            else OpenPathWithSystem(std::string("https://github.com/") + kGhRepo + "/releases/latest");
            return;
        }
        if (action == "dl_open" || action == "dl_reveal") {
            int did = aether::JsonGetInt(json, "id", 0);
            std::string path = aether::JsonGetString(json, "path");
            if (path.empty()) {
                for (auto& d : downloads) if (d->id == did) path = d->path;
            }
            if (!path.empty()) {
                if (action == "dl_reveal") {
                    OpenPathWithSystem(fs::path(path).parent_path().string());
                } else {
                    OpenPathWithSystem(path);
                }
            }
            return;
        }
        if (action == "dl_cancel") {
            int did = aether::JsonGetInt(json, "id", 0);
            for (auto& d : downloads) {
                if (d->id == did && d->dl) webkit_download_cancel(d->dl);
            }
            return;
        }
        if (action == "dl_remove") {
            int did = aether::JsonGetInt(json, "id", 0);
            for (auto& d : downloads) {
                if (d->id == did && d->dl) webkit_download_cancel(d->dl);
            }
            downloads.erase(std::remove_if(downloads.begin(), downloads.end(),
                [did](const auto& d) { return d->id == did && !d->dl; }), downloads.end());
            return;
        }
        if (action == "dl_clear_done") {
            downloads.erase(std::remove_if(downloads.begin(), downloads.end(),
                [](const auto& d) { return d->state == "completed" || d->state == "cancelled"; }), downloads.end());
            return;
        }
        if (action == "open_downloads_folder") {
            const char* d = g_get_user_special_dir(G_USER_DIRECTORY_DOWNLOAD);
            if (d && *d) OpenPathWithSystem(d);
            return;
        }
        if (action == "capture_screenshot") {
            CaptureScreenshot();
            return;
        }
        if (action == "page_print") {
            if (Tab* t = ActiveTab(); t && t->webview) {
                WebKitPrintOperation* op = webkit_print_operation_new(t->webview);
                webkit_print_operation_run_dialog(op, GTK_WINDOW(window));
                g_object_unref(op);
            }
            return;
        }
        if (action == "devtools_open") {
            if (Tab* t = ActiveTab(); t && t->webview) {
                webkit_web_inspector_show(webkit_web_view_get_inspector(t->webview));
            }
            return;
        }
        if (action == "translate_web") {
            std::string lang = aether::JsonGetString(json, "lang");
            if (lang.empty()) lang = "ru";
            if (Tab* t = ActiveTab(); t && t->webview && !IsLocalUri(t->url)) {
                std::string u = "https://translate.google.com/translate?sl=auto&tl=" + UrlEncode(lang) + "&u=" + UrlEncode(t->url);
                CreateTab(u, true);
            }
            return;
        }
        if (action == "page_ctx_cmd") {
            std::string cmd = aether::JsonGetString(json, "cmd");
            std::string val = aether::JsonGetString(json, "value");
            Tab* t = ActiveTab();
            if (cmd == "open_new_tab" && !val.empty()) CreateTab(val, true);
            else if (cmd == "open_bg_tab" && !val.empty()) CreateTab(val, false);
            else if (cmd == "copy_text" || cmd == "copy") {
                GtkClipboard* cb = gtk_clipboard_get(GDK_SELECTION_CLIPBOARD);
                if (!val.empty()) gtk_clipboard_set_text(cb, val.c_str(), -1);
                else if (t && t->webview) webkit_web_view_execute_editing_command(t->webview, WEBKIT_EDITING_COMMAND_COPY);
            } else if (cmd == "cut" && t && t->webview) {
                webkit_web_view_execute_editing_command(t->webview, WEBKIT_EDITING_COMMAND_CUT);
            } else if (cmd == "paste" && t && t->webview) {
                webkit_web_view_execute_editing_command(t->webview, WEBKIT_EDITING_COMMAND_PASTE);
            } else if (cmd == "select_all" && t && t->webview) {
                webkit_web_view_execute_editing_command(t->webview, WEBKIT_EDITING_COMMAND_SELECT_ALL);
            } else if (cmd == "search_text" && !val.empty()) {
                CreateTab(BuildSearchUrl(search_engine, val), true);
            } else if (cmd == "back" && t && t->webview) webkit_web_view_go_back(t->webview);
            else if (cmd == "forward" && t && t->webview) webkit_web_view_go_forward(t->webview);
            else if (cmd == "reload" && t && t->webview) webkit_web_view_reload(t->webview);
            else if (cmd == "print" && t && t->webview) {
                WebKitPrintOperation* op = webkit_print_operation_new(t->webview);
                webkit_print_operation_run_dialog(op, GTK_WINDOW(window));
                g_object_unref(op);
            } else if (cmd == "inspect" && t && t->webview) {
                webkit_web_inspector_show(webkit_web_view_get_inspector(t->webview));
            }
            return;
        }
        if (action == "clear_cache") {
            webkit_website_data_manager_clear(
                webkit_web_context_get_website_data_manager(web_ctx),
                WEBKIT_WEBSITE_DATA_DISK_CACHE, 0, nullptr, nullptr, nullptr);
            EmitToast("Кэш очищен");
            return;
        }
        if (action == "win_min") {
            gtk_window_iconify(GTK_WINDOW(window));
            return;
        }
        if (action == "win_max") {
            if (is_maximized) gtk_window_unmaximize(GTK_WINDOW(window));
            else gtk_window_maximize(GTK_WINDOW(window));
            return;
        }
        if (action == "win_close") {
            gtk_window_close(GTK_WINDOW(window));
            return;
        }
        if (action == "win_fullscreen") {
            is_fullscreen = !is_fullscreen;
            if (is_fullscreen) gtk_window_fullscreen(GTK_WINDOW(window));
            else gtk_window_unfullscreen(GTK_WINDOW(window));
            return;
        }
        if (action == "win_drag") {
            GdkDisplay* disp = gdk_display_get_default();
            GdkSeat* seat = disp ? gdk_display_get_default_seat(disp) : nullptr;
            GdkDevice* ptr = seat ? gdk_seat_get_pointer(seat) : nullptr;
            if (ptr) {
                int rx = 0, ry = 0;
                gdk_device_get_position(ptr, nullptr, &rx, &ry);
                gtk_window_begin_move_drag(GTK_WINDOW(window), GDK_BUTTON_PRIMARY, rx, ry, GDK_CURRENT_TIME);
            }
            return;
        }
        if (action == "win_resize") {
            std::string dir = aether::JsonGetString(json, "edge");
            GdkWindowEdge edge = GDK_WINDOW_EDGE_SOUTH_EAST;
            if (dir == "left" || dir == "w") edge = GDK_WINDOW_EDGE_WEST;
            else if (dir == "right" || dir == "e") edge = GDK_WINDOW_EDGE_EAST;
            else if (dir == "top" || dir == "n") edge = GDK_WINDOW_EDGE_NORTH;
            else if (dir == "bottom" || dir == "s") edge = GDK_WINDOW_EDGE_SOUTH;
            else if (dir == "nw" || dir == "top-left") edge = GDK_WINDOW_EDGE_NORTH_WEST;
            else if (dir == "ne" || dir == "top-right") edge = GDK_WINDOW_EDGE_NORTH_EAST;
            else if (dir == "sw" || dir == "bottom-left") edge = GDK_WINDOW_EDGE_SOUTH_WEST;
            GdkDisplay* disp = gdk_display_get_default();
            GdkSeat* seat = disp ? gdk_display_get_default_seat(disp) : nullptr;
            GdkDevice* ptr = seat ? gdk_seat_get_pointer(seat) : nullptr;
            if (ptr) {
                int rx = 0, ry = 0;
                gdk_device_get_position(ptr, nullptr, &rx, &ry);
                gtk_window_begin_resize_drag(GTK_WINDOW(window), edge, GDK_BUTTON_PRIMARY, rx, ry, GDK_CURRENT_TIME);
            }
            return;
        }
    }

    static std::string ExtractScriptString(WebKitJavascriptResult* res) {
        if (!res) return {};
        JSCValue* val = webkit_javascript_result_get_js_value(res);
        if (!val) return {};
        gchar* str = jsc_value_to_string(val);
        std::string out = str ? str : "";
        if (str) g_free(str);
        return out;
    }

    static void OnChromeScriptMsg(WebKitUserContentManager*, WebKitJavascriptResult* res, gpointer ud) {
        static_cast<Browser*>(ud)->HandleChromeMessage(ExtractScriptString(res));
    }

    static void OnPageScriptMsg(WebKitUserContentManager*, WebKitJavascriptResult* res, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        Tab* t = self->ActiveTab();
        if (!t || !t->webview || !IsLocalUri(t->url)) return;
        self->HandlePageMessage(t->webview, ExtractScriptString(res));
    }

    static void OnSchemeRequest(WebKitURISchemeRequest* req, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        const char* raw_uri = webkit_uri_scheme_request_get_uri(req);
        std::string uri = raw_uri ? raw_uri : "";
        std::string rel = "index.html";
        if (uri.starts_with(kMopsxVirtualPrefix)) {
            rel = uri.substr(std::strlen(kMopsxVirtualPrefix));
        } else {
            auto pos = uri.find(kLocalHost);
            if (pos != std::string::npos) {
                auto slash = uri.find('/', pos);
                if (slash != std::string::npos) rel = uri.substr(slash + 1);
            }
        }
        auto qpos = rel.find_first_of("?#");
        if (qpos != std::string::npos) rel = rel.substr(0, qpos);
        if (rel.empty() || rel == "/") rel = "index.html";

        std::error_code ec;
        fs::path target = fs::weakly_canonical(self->ui_dir / rel, ec);
        std::string root_s = self->ui_dir.string();
        while (root_s.size() > 1 && root_s.back() == '/') root_s.pop_back();
        std::string target_s = target.string();
        if (ec || target_s.size() <= root_s.size() || target_s.compare(0, root_s.size(), root_s) != 0 ||
            target_s[root_s.size()] != '/' || !fs::is_regular_file(target, ec)) {
            GError* gerr = g_error_new_literal(G_IO_ERROR, G_IO_ERROR_NOT_FOUND, "Not found");
            webkit_uri_scheme_request_finish_error(req, gerr);
            g_error_free(gerr);
            return;
        }
        std::string bytes = ReadTextFile(target);
        gchar* copy = static_cast<gchar*>(g_malloc(std::max<size_t>(1, bytes.size())));
        if (!bytes.empty()) std::memcpy(copy, bytes.data(), bytes.size());
        GInputStream* stream = g_memory_input_stream_new_from_data(copy, static_cast<gssize>(bytes.size()), g_free);
        std::string mime = MimeFromPath(target);
        webkit_uri_scheme_request_finish(req, stream, static_cast<gint64>(bytes.size()), mime.c_str());
        g_object_unref(stream);
    }

    static void OnTabLoadChanged(WebKitWebView* wv, WebKitLoadEvent ev, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        if (ev == WEBKIT_LOAD_STARTED || ev == WEBKIT_LOAD_COMMITTED) {
            t->loading = true;
        } else if (ev == WEBKIT_LOAD_FINISHED) {
            t->loading = false;
            const char* uri = webkit_web_view_get_uri(wv);
            if (uri && *uri) {
                t->url = ToVirtualUrl(uri);
                std::string host = ExtractHost(t->url);
                if (!host.empty() && !IsLocalUri(t->url)) {
                    auto it = t->host->domain_zoom.find(host);
                    if (it != t->host->domain_zoom.end()) {
                        t->zoom = it->second;
                        webkit_web_view_set_zoom_level(wv, it->second);
                    }
                }
            }
        }
        t->can_back = webkit_web_view_can_go_back(wv);
        t->can_forward = webkit_web_view_can_go_forward(wv);
        t->host->EmitTabUpdate(*t);
    }

    static void OnTabTitleChanged(WebKitWebView* wv, GParamSpec*, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        const char* title = webkit_web_view_get_title(wv);
        if (title && *title) t->title = title;
        t->host->EmitTabUpdate(*t);
    }

    static void OnTabUriChanged(WebKitWebView* wv, GParamSpec*, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        const char* uri = webkit_web_view_get_uri(wv);
        if (uri && *uri) t->url = ToVirtualUrl(uri);
        t->can_back = webkit_web_view_can_go_back(wv);
        t->can_forward = webkit_web_view_can_go_forward(wv);
        t->host->EmitTabUpdate(*t);
    }

    static void OnTabAudioChanged(WebKitWebView* wv, GParamSpec*, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        t->audio_playing = webkit_web_view_is_playing_audio(wv);
        t->host->EmitTabUpdate(*t);
    }

    static gboolean OnTabDecidePolicy(WebKitWebView* wv, WebKitPolicyDecision* dec, WebKitPolicyDecisionType type, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        if (type == WEBKIT_POLICY_DECISION_TYPE_NAVIGATION_ACTION ||
            type == WEBKIT_POLICY_DECISION_TYPE_NEW_WINDOW_ACTION) {
            auto* nav = webkit_navigation_policy_decision_get_navigation_action(WEBKIT_NAVIGATION_POLICY_DECISION(dec));
            WebKitURIRequest* req = webkit_navigation_action_get_request(nav);
            const char* raw_uri = req ? webkit_uri_request_get_uri(req) : nullptr;
            std::string uri = raw_uri ? raw_uri : "";
            if (IsDangerousScheme(uri)) {
                webkit_policy_decision_ignore(dec);
                t->host->EmitToast("Заблокирован опасный протокол");
                return TRUE;
            }
            if (t->host->adblock.should_block(uri)) {
                ++t->blocked_count;
                ++t->host->total_blocked;
                t->host->EmitTabUpdate(*t);
                webkit_policy_decision_ignore(dec);
                return TRUE;
            }
            if (type == WEBKIT_POLICY_DECISION_TYPE_NEW_WINDOW_ACTION && !uri.empty()) {
                t->host->CreateTab(uri, true);
                webkit_policy_decision_ignore(dec);
                return TRUE;
            }
        }
        return FALSE;
    }

    static GtkWidget* OnTabCreateNew(WebKitWebView*, WebKitNavigationAction* nav, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        WebKitURIRequest* req = webkit_navigation_action_get_request(nav);
        const char* uri = req ? webkit_uri_request_get_uri(req) : nullptr;
        t->host->CreateTab(uri ? uri : kNewTabVirtUrl, true);
        return nullptr;
    }

    static gboolean OnTabContextMenu(WebKitWebView* wv, WebKitContextMenu*, GdkEvent*, WebKitHitTestResult* hit, gpointer ud) {
        auto* t = static_cast<Tab*>(ud);
        if (IsLocalUri(t->url)) return FALSE;
        guint ctx = webkit_hit_test_result_get_context(hit);
        const char* link = (ctx & WEBKIT_HIT_TEST_RESULT_CONTEXT_LINK) ? webkit_hit_test_result_get_link_uri(hit) : "";
        const char* img = (ctx & WEBKIT_HIT_TEST_RESULT_CONTEXT_IMAGE) ? webkit_hit_test_result_get_image_uri(hit) : "";
        const char* med = (ctx & WEBKIT_HIT_TEST_RESULT_CONTEXT_MEDIA) ? webkit_hit_test_result_get_media_uri(hit) : "";
        bool editable = (ctx & WEBKIT_HIT_TEST_RESULT_CONTEXT_EDITABLE) != 0;
        const char* kind = (img && *img) ? "image" : ((med && *med) ? "video" : "page");

        int rx = 0, ry = 0, wx = 0, wy = 0;
        GdkDisplay* disp = gdk_display_get_default();
        GdkSeat* seat = disp ? gdk_display_get_default_seat(disp) : nullptr;
        GdkDevice* ptr = seat ? gdk_seat_get_pointer(seat) : nullptr;
        if (ptr) {
            gdk_device_get_position(ptr, nullptr, &rx, &ry);
            int ox = 0, oy = 0;
            if (GdkWindow* win = gtk_widget_get_window(t->host->window)) {
                gdk_window_get_origin(win, &ox, &oy);
            }
            wx = rx - ox;
            wy = ry - oy;
        }
        std::ostringstream ev;
        ev << "\"x\":" << wx << ",\"y\":" << wy
           << ",\"kind\":" << aether::JsonQuoteUtf8(kind)
           << ",\"linkUrl\":" << aether::JsonQuoteUtf8(link ? link : "")
           << ",\"srcUrl\":" << aether::JsonQuoteUtf8((img && *img) ? img : (med ? med : ""))
           << ",\"selection\":\"\""
           << ",\"editable\":" << (editable ? "true" : "false")
           << ",\"canBack\":" << (t->can_back ? "true" : "false")
           << ",\"canForward\":" << (t->can_forward ? "true" : "false");
        t->host->EmitEvent("page_context_menu", ev.str());
        return TRUE;
    }

    static gboolean OnTabButtonPress(WebKitWebView*, GdkEventButton* ev, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        if (self->popover_rect.valid) {
            int wx = static_cast<int>(ev->x) + self->layout_rect.x;
            int wy = static_cast<int>(ev->y) + self->layout_rect.y;
            bool inside = wx >= self->popover_rect.x - 3 && wx <= self->popover_rect.x + self->popover_rect.w + 3 &&
                          wy >= self->popover_rect.y - 3 && wy <= self->popover_rect.y + self->popover_rect.h + 3;
            if (!inside) self->EmitEvent("dismiss_popovers");
        }
        return FALSE;
    }

    static void OnFindFound(WebKitFindController*, guint match_count, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        self->EmitEvent("find_result", "\"total\":" + std::to_string(match_count) + ",\"current\":1");
    }

    static void OnFindFailed(WebKitFindController*, gpointer ud) {
        static_cast<Browser*>(ud)->EmitEvent("find_result", "\"total\":0,\"current\":0");
    }

    static void EmitDownload(Browser* self, const DownloadItem& d) {
        std::ostringstream oss;
        oss << "{\"type\":\"download_update\",\"id\":" << d.id
            << ",\"name\":" << aether::JsonQuoteUtf8(d.name)
            << ",\"path\":" << aether::JsonQuoteUtf8(d.path)
            << ",\"received\":" << d.received
            << ",\"total\":" << d.total
            << ",\"speed\":" << static_cast<long long>(d.speed)
            << ",\"state\":" << aether::JsonQuoteUtf8(d.state) << "}";
        self->PostToChrome(oss.str());
    }

    static void OnDownloadStarted(WebKitWebContext*, WebKitDownload* dl, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        auto item = std::make_unique<DownloadItem>();
        item->id = self->next_dl_id++;
        item->dl = dl;
        item->last_us = g_get_monotonic_time();
        DownloadItem* raw = item.get();
        self->downloads.push_back(std::move(item));

        g_signal_connect(dl, "decide-destination", G_CALLBACK(+[](WebKitDownload* d, const gchar* suggested, gpointer p) -> gboolean {
            auto* it = static_cast<DownloadItem*>(p);
            const char* dl_dir = g_get_user_special_dir(G_USER_DIRECTORY_DOWNLOAD);
            fs::path dir = (dl_dir && *dl_dir) ? fs::path(dl_dir) : (fs::path(g_get_home_dir()) / "Downloads");
            std::error_code ec;
            fs::create_directories(dir, ec);
            std::string base = (suggested && *suggested) ? suggested : "download.bin";
            fs::path dest = dir / base;
            int n = 1;
            while (fs::exists(dest, ec)) {
                dest = dir / (fs::path(base).stem().string() + " (" + std::to_string(n++) + ")" + fs::path(base).extension().string());
            }
            it->name = dest.filename().string();
            it->path = dest.string();
            gchar* uri = g_filename_to_uri(it->path.c_str(), nullptr, nullptr);
            if (uri) {
                webkit_download_set_destination(d, uri);
                g_free(uri);
            }
            return TRUE;
        }), raw);

        g_signal_connect(dl, "received-data", G_CALLBACK(+[](WebKitDownload* d, guint64, gpointer p) {
            auto* it = static_cast<DownloadItem*>(p);
            it->received = webkit_download_get_received_data_length(d);
            WebKitURIResponse* resp = webkit_download_get_response(d);
            if (resp) it->total = webkit_uri_response_get_content_length(resp);
            gint64 now = g_get_monotonic_time();
            if (now - it->last_us >= 200000) {
                double dt = (now - it->last_us) / 1e6;
                it->speed = (it->received >= it->last_bytes && dt > 0.01) ? (it->received - it->last_bytes) / dt : 0.0;
                it->last_us = now;
                it->last_bytes = it->received;
                if (auto* b = static_cast<Browser*>(g_object_get_data(G_OBJECT(d), "mopsx-browser"))) EmitDownload(b, *it);
            }
        }), raw);

        g_signal_connect(dl, "finished", G_CALLBACK(+[](WebKitDownload* d, gpointer p) {
            auto* it = static_cast<DownloadItem*>(p);
            it->state = "completed";
            it->received = webkit_download_get_received_data_length(d);
            if (it->total == 0) it->total = it->received;
            it->speed = 0.0;
            it->dl = nullptr;
            if (auto* b = static_cast<Browser*>(g_object_get_data(G_OBJECT(d), "mopsx-browser"))) EmitDownload(b, *it);
        }), raw);

        g_signal_connect(dl, "failed", G_CALLBACK(+[](WebKitDownload* d, GError*, gpointer p) {
            auto* it = static_cast<DownloadItem*>(p);
            it->state = "cancelled";
            it->speed = 0.0;
            it->dl = nullptr;
            if (auto* b = static_cast<Browser*>(g_object_get_data(G_OBJECT(d), "mopsx-browser"))) EmitDownload(b, *it);
        }), raw);

        g_object_set_data(G_OBJECT(dl), "mopsx-browser", self);
    }

    static void OnSizeAllocate(GtkWidget*, GtkAllocation* alloc, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        if (alloc->width > 10 && alloc->height > 10 && (alloc->width != self->win_w || alloc->height != self->win_h)) {
            self->win_w = alloc->width;
            self->win_h = alloc->height;
            self->ApplyContentGeometry();
        }
    }

    static gboolean OnWinState(GtkWidget*, GdkEventWindowState* ev, gpointer ud) {
        auto* self = static_cast<Browser*>(ud);
        self->is_maximized = (ev->new_window_state & GDK_WINDOW_STATE_MAXIMIZED) != 0;
        self->EmitEvent("win_state", std::string("\"maximized\":") + (self->is_maximized ? "true" : "false"));
        return FALSE;
    }

    static gboolean OnFocusOut(GtkWidget*, GdkEventFocus*, gpointer ud) {
        static_cast<Browser*>(ud)->EmitEvent("dismiss_popovers");
        return FALSE;
    }

    void Start(int argc, char** argv) {
        for (int i = 1; i < argc; ++i) {
            std::string a = argv[i];
            if (a == "--incognito") is_incognito = true;
            else if (a.starts_with("http://") || a.starts_with("https://")) pending_start_url = a;
        }
        std::error_code ec;
        fs::path self_exe = fs::read_symlink("/proc/self/exe", ec);
        if (!ec) exe_path = self_exe.string();

        ui_dir = ResolveUiDir(argc > 0 ? argv[0] : nullptr);
        config_dir = fs::path(g_get_user_config_dir()) / "mopsx";
        fs::create_directories(config_dir, ec);
        LoadSettings();

        soup = soup_session_new();
        web_ctx = is_incognito ? webkit_web_context_new_ephemeral() : webkit_web_context_new();
        webkit_web_context_set_cache_model(web_ctx, WEBKIT_CACHE_MODEL_WEB_BROWSER);
        webkit_web_context_register_uri_scheme(web_ctx, kLocalScheme, OnSchemeRequest, this, nullptr);
        WebKitSecurityManager* sm = webkit_web_context_get_security_manager(web_ctx);
        webkit_security_manager_register_uri_scheme_as_secure(sm, kLocalScheme);
        webkit_security_manager_register_uri_scheme_as_local(sm, kLocalScheme);
        webkit_security_manager_register_uri_scheme_as_cors_enabled(sm, kLocalScheme);
        g_signal_connect(web_ctx, "download-started", G_CALLBACK(OnDownloadStarted), this);

        // Compile built-in AdBlocker filter asynchronously via WebKitUserContentFilterStore
        std::string store_dir = (config_dir / "filters").string();
        WebKitUserContentFilterStore* store = webkit_user_content_filter_store_new(store_dir.c_str());
        std::string rules_json = BuildContentBlockerJson();
        GBytes* rules_bytes = g_bytes_new(rules_json.data(), rules_json.size());
        webkit_user_content_filter_store_save(
            store, "mopsx-adblock", rules_bytes, nullptr,
            [](GObject* src, GAsyncResult* res, gpointer ud) {
                auto* self = static_cast<Browser*>(ud);
                GError* err = nullptr;
                WebKitUserContentFilter* flt = webkit_user_content_filter_store_save_finish(
                    WEBKIT_USER_CONTENT_FILTER_STORE(src), res, &err);
                if (flt) {
                    self->adblock_filter = flt;
                    for (auto& t : self->tabs) self->ApplyAdblockFilter(t->ucm);
                } else if (err) {
                    g_error_free(err);
                }
            },
            this
        );
        g_bytes_unref(rules_bytes);
        g_object_unref(store);

        window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
        gtk_window_set_title(GTK_WINDOW(window), is_incognito ? "MopsX (Инкогнито)" : "MopsX");
        gtk_window_set_default_size(GTK_WINDOW(window), win_w, win_h);
        gtk_window_set_decorated(GTK_WINDOW(window), FALSE);
        gtk_window_set_icon_name(GTK_WINDOW(window), "mopsx-browser");
        fs::path icon_p = ui_dir / "mopsx_icon.png";
        if (fs::is_regular_file(icon_p, ec)) {
            gtk_window_set_icon_from_file(GTK_WINDOW(window), icon_p.c_str(), nullptr);
        }
        if (always_on_top) gtk_window_set_keep_above(GTK_WINDOW(window), TRUE);

        root_fixed = gtk_fixed_new();
        gtk_container_add(GTK_CONTAINER(window), root_fixed);

        chrome_ucm = webkit_user_content_manager_new();
        AttachLocalBridge(chrome_ucm, true);
        chrome_view = WEBKIT_WEB_VIEW(g_object_new(
            WEBKIT_TYPE_WEB_VIEW,
            "web-context", web_ctx,
            "user-content-manager", chrome_ucm,
            nullptr));
        ConfigureWebViewSettings(chrome_view, true);
        GdkRGBA bg = { 0.055, 0.063, 0.086, 1.0 };
        webkit_web_view_set_background_color(chrome_view, &bg);

        content_box = gtk_event_box_new();
        gtk_event_box_set_visible_window(GTK_EVENT_BOX(content_box), TRUE);
        content_stack = gtk_stack_new();
        gtk_stack_set_transition_type(GTK_STACK(content_stack), GTK_STACK_TRANSITION_TYPE_NONE);
        gtk_container_add(GTK_CONTAINER(content_box), content_stack);

        gtk_fixed_put(GTK_FIXED(root_fixed), GTK_WIDGET(chrome_view), 0, 0);
        gtk_fixed_put(GTK_FIXED(root_fixed), content_box, layout_rect.x, layout_rect.y);

        g_signal_connect(window, "destroy", G_CALLBACK(gtk_main_quit), nullptr);
        g_signal_connect(window, "size-allocate", G_CALLBACK(OnSizeAllocate), this);
        g_signal_connect(window, "window-state-event", G_CALLBACK(OnWinState), this);
        g_signal_connect(window, "focus-out-event", G_CALLBACK(OnFocusOut), this);

        gtk_widget_show_all(window);
        ApplyContentGeometry();
        webkit_web_view_load_uri(chrome_view, kChromeUrl);

        g_timeout_add_seconds(12, [](gpointer ud) -> gboolean {
            static_cast<Browser*>(ud)->CheckUpdatesAsync(false);
            return G_SOURCE_REMOVE;
        }, this);

        gtk_main();

        if (clear_on_exit && !is_incognito) {
            webkit_website_data_manager_clear(
                webkit_web_context_get_website_data_manager(web_ctx),
                WEBKIT_WEBSITE_DATA_DISK_CACHE, 0, nullptr, nullptr, nullptr);
        }
        if (adblock_filter) webkit_user_content_filter_unref(adblock_filter);
        if (soup) g_object_unref(soup);
        if (chrome_ucm) g_object_unref(chrome_ucm);
        if (web_ctx) g_object_unref(web_ctx);
    }
};

} // namespace mopsx

int main(int argc, char** argv) {
    gtk_init(&argc, &argv);
    mopsx::Browser app;
    app.Start(argc, argv);
    return 0;
}
