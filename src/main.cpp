#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#ifndef WINVER
#define WINVER 0x0A00
#endif
#ifndef NTDDI_VERSION
#define NTDDI_VERSION 0x0A000004
#endif
#include <windows.h>
#include <commdlg.h>
#include <dwmapi.h>
#include <objbase.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <tlhelp32.h>
#include <windowsx.h>
#include <winhttp.h>
#include <WebView2.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <cwctype>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "adblock.hpp"
#include "com_helpers.hpp"
#include "json_mini.hpp"
#include "sqlite_reader.hpp"
#include "image_tools.hpp"

namespace fs = std::filesystem;

namespace aether {

static constexpr const wchar_t* kWindowClassName = L"MopsXWindowClass";
static constexpr const wchar_t* kWindowTitle = L"MopsX";
static constexpr const wchar_t* kVirtualHost = L"aether.local";
static constexpr const wchar_t* kChromeUrl = L"https://aether.local/index.html";
static constexpr const wchar_t* kNewTabUrl = L"https://aether.local/newtab.html";
static constexpr const wchar_t* kSettingsUrl = L"https://aether.local/settings.html";
static constexpr UINT WM_APP_TRANSLATE_DONE = WM_APP + 10;
static constexpr UINT WM_APP_UPDATE_CHECK_DONE = WM_APP + 12;
static constexpr UINT WM_APP_UPDATE_PROGRESS = WM_APP + 13;
static constexpr UINT WM_APP_SUGGEST_DONE = WM_APP + 14;
static constexpr UINT WM_APP_SYS_MEDIA = WM_APP + 15;
static constexpr UINT WM_APP_TOAST = WM_APP + 16;
static constexpr UINT WM_APP_EXT_INSTALL_DONE = WM_APP + 17;
static constexpr ULONG_PTR kCopyDataOpenUrl = 0x4D505831;
static constexpr const char* kAppVersion = "2.5.4";
static constexpr const char* kExtMandatoryPinId = "ikkiomngodfmfdmeomohmjeobdgpholf";

struct SuggestResult {
    int seq = 0;
    std::string query;
    std::vector<std::string> items;
};
static constexpr const char* kDefaultUpdateFeedUrl = "";

struct UpdateCheckResult {
    bool ok = false;
    bool manual = false;
    std::string version;
    std::string release_id;
    std::string title;
    std::string notes;
    std::string url;
    bool force = false;
    std::string error;
};

struct UpdateProgressMsg {
    int percent = 0;
    bool done = false;
    bool ok = false;
    std::wstring setup_path;
    std::string error;
};

struct TranslateResult {
    int tab_id = -1;
    std::string lang;
    std::vector<std::pair<std::string, std::string>> pairs;
    bool ok = false;
    bool final_batch = true;
    int total_count = 0;
    std::string error_msg;
};

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif
#ifndef DWMWA_WINDOW_CORNER_PREFERENCE
#define DWMWA_WINDOW_CORNER_PREFERENCE 33
#endif
#ifndef DWMWCP_ROUND
#define DWMWCP_ROUND 2
#endif

using CreateEnvFn = HRESULT(STDAPICALLTYPE*)(
    PCWSTR browserExecutableFolder,
    PCWSTR userDataFolder,
    ICoreWebView2EnvironmentOptions* environmentOptions,
    ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler* environmentCreatedHandler);

struct RectPx {
    int x = 0;
    int y = 0;
    int w = 0;
    int h = 0;
    bool valid = false;
};

struct Tab {
    int id = 0;
    std::wstring url;
    std::wstring title = L"New Tab";
    std::wstring favicon;
    bool loading = false;
    bool can_back = false;
    bool can_forward = false;
    bool pinned = false;
    bool muted = false;
    bool audio_playing = false;
    bool suspended = false;
    int blocked_count = 0;
    double zoom = 1.0;
    ULONGLONG last_active_ms = 0;
    RECT applied_bounds{ -1, -1, -1, -1 };
    std::wstring plugin_script_id;
    mutable std::string last_emit_json;
    bool auto_play_video = false;
    bool deferred_load = false;

    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> webview;
    ComPtr<ICoreWebView2_3> webview3;
    ComPtr<ICoreWebView2_4> webview4;
    ComPtr<ICoreWebView2_8> webview8;
    ComPtr<ICoreWebView2_15> webview15;
    ComPtr<ICoreWebView2_19> webview19;
    EventRegistrationToken nav_starting_tok{};
    EventRegistrationToken nav_completed_tok{};
    EventRegistrationToken title_tok{};
    EventRegistrationToken source_tok{};
    EventRegistrationToken history_tok{};
    EventRegistrationToken web_res_tok{};
    EventRegistrationToken new_win_tok{};
    EventRegistrationToken ctx_menu_tok{};
    EventRegistrationToken favicon_tok{};
    EventRegistrationToken audio_tok{};
    EventRegistrationToken download_tok{};
    EventRegistrationToken accel_tok{};
    EventRegistrationToken fullscreen_tok{};
    EventRegistrationToken perm_tok{};
};

static std::wstring GetExeDir() {
    wchar_t buf[MAX_PATH * 4]{};
    DWORD len = GetModuleFileNameW(nullptr, buf, static_cast<DWORD>(std::size(buf)));
    fs::path p(std::wstring(buf, len));
    return p.parent_path().wstring();
}

static std::wstring GetAppDataDir() {
    wchar_t* appdata = nullptr;
    std::wstring dir;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &appdata)) && appdata) {
        dir = std::wstring(appdata) + L"\\MopsX";
        CoTaskMemFree(appdata);
    } else {
        dir = GetExeDir() + L"\\userdata";
    }
    fs::create_directories(dir);
    return dir;
}

static std::string UrlEncode(std::string_view input) {
    static constexpr char kHex[] = "0123456789ABCDEF";
    std::string out;
    out.reserve(input.size() * 3);
    for (unsigned char c : input) {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
            (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~') {
            out.push_back(static_cast<char>(c));
        } else if (c == ' ') {
            out.push_back('+');
        } else {
            out.push_back('%');
            out.push_back(kHex[c >> 4]);
            out.push_back(kHex[c & 0x0F]);
        }
    }
    return out;
}

static bool JsonReadStringAt(const std::string& s, size_t& pos, std::string& out) {
    while (pos < s.size() && (s[pos] == ' ' || s[pos] == '\t' || s[pos] == '\r' || s[pos] == '\n')) ++pos;
    if (pos >= s.size() || s[pos] != '"') return false;
    ++pos;
    std::wstring wbuf;
    std::string u8;
    auto flush_w = [&]() {
        if (wbuf.empty()) return;
        int n = WideCharToMultiByte(CP_UTF8, 0, wbuf.data(), static_cast<int>(wbuf.size()), nullptr, 0, nullptr, nullptr);
        if (n > 0) {
            std::string tmp(static_cast<size_t>(n), '\0');
            WideCharToMultiByte(CP_UTF8, 0, wbuf.data(), static_cast<int>(wbuf.size()), tmp.data(), n, nullptr, nullptr);
            u8 += tmp;
        }
        wbuf.clear();
    };
    while (pos < s.size()) {
        char c = s[pos++];
        if (c == '"') {
            flush_w();
            out = std::move(u8);
            return true;
        }
        if (c == '\\' && pos < s.size()) {
            char esc = s[pos++];
            switch (esc) {
                case '"': flush_w(); u8.push_back('"'); break;
                case '\\': flush_w(); u8.push_back('\\'); break;
                case '/': flush_w(); u8.push_back('/'); break;
                case 'b': flush_w(); u8.push_back('\b'); break;
                case 'f': flush_w(); u8.push_back('\f'); break;
                case 'n': flush_w(); u8.push_back('\n'); break;
                case 'r': flush_w(); u8.push_back('\r'); break;
                case 't': flush_w(); u8.push_back('\t'); break;
                case 'u':
                    if (pos + 4 <= s.size()) {
                        unsigned code = 0;
                        bool hex_ok = true;
                        for (int k = 0; k < 4; ++k) {
                            char h = s[pos + k];
                            code <<= 4;
                            if (h >= '0' && h <= '9') code |= (h - '0');
                            else if (h >= 'a' && h <= 'f') code |= (h - 'a' + 10);
                            else if (h >= 'A' && h <= 'F') code |= (h - 'A' + 10);
                            else { hex_ok = false; break; }
                        }
                        if (hex_ok) {
                            pos += 4;
                            wbuf.push_back(static_cast<wchar_t>(code));
                        }
                    }
                    break;
                default: flush_w(); u8.push_back(esc); break;
            }
        } else {
            flush_w();
            u8.push_back(c);
        }
    }
    flush_w();
    return false;
}

static std::vector<std::string> JsonParseStringArray(const std::string& json) {
    std::vector<std::string> items;
    size_t pos = 0;
    while (pos < json.size() && json[pos] != '[') ++pos;
    if (pos >= json.size()) return items;
    ++pos;
    while (pos < json.size()) {
        while (pos < json.size() && (json[pos] == ' ' || json[pos] == ',' || json[pos] == '\r' || json[pos] == '\n' || json[pos] == '\t')) ++pos;
        if (pos >= json.size() || json[pos] == ']') break;
        std::string val;
        if (JsonReadStringAt(json, pos, val)) items.push_back(std::move(val));
        else break;
    }
    return items;
}

static std::string SanitizeJsString(std::string_view s) {
    std::string esc = JsonEscape(s);
    std::string out;
    out.reserve(esc.size());
    for (size_t i = 0; i < esc.size(); ++i) {
        if (i + 2 < esc.size() &&
            static_cast<unsigned char>(esc[i]) == 0xE2 &&
            static_cast<unsigned char>(esc[i + 1]) == 0x80 &&
            (static_cast<unsigned char>(esc[i + 2]) == 0xA8 || static_cast<unsigned char>(esc[i + 2]) == 0xA9)) {
            out += (static_cast<unsigned char>(esc[i + 2]) == 0xA8) ? "\\u2028" : "\\u2029";
            i += 2;
        } else {
            out.push_back(esc[i]);
        }
    }
    return out;
}

static void SkipJsonValue(const std::string& json, size_t& p) {
    while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t' || json[p] == ':')) ++p;
    if (p >= json.size()) return;
    if (json[p] == '"') {
        std::string dummy;
        JsonReadStringAt(json, p, dummy);
        return;
    }
    if (json[p] == '[' || json[p] == '{') {
        char open_c = json[p];
        char close_c = (open_c == '[') ? ']' : '}';
        int depth = 1;
        bool in_str = false;
        ++p;
        while (p < json.size() && depth > 0) {
            char c = json[p++];
            if (in_str) {
                if (c == '\\' && p < json.size()) ++p;
                else if (c == '"') in_str = false;
            } else {
                if (c == '"') in_str = true;
                else if (c == open_c) ++depth;
                else if (c == close_c) --depth;
            }
        }
        return;
    }
    while (p < json.size() && json[p] != ',' && json[p] != ']' && json[p] != '}' &&
           json[p] != ' ' && json[p] != '\r' && json[p] != '\n' && json[p] != '\t') {
        ++p;
    }
}

static std::vector<std::string> ParseDictChromeArray(const std::string& json) {
    std::vector<std::string> items;
    size_t p = json.find('[');
    if (p == std::string::npos) return items;
    ++p;
    bool has_subarrays = false;
    while (p < json.size()) {
        while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
        if (p >= json.size() || json[p] == ']') break;
        if (json[p] == '[') {
            has_subarrays = true;
            ++p;
            std::string first;
            if (JsonReadStringAt(json, p, first)) items.push_back(std::move(first));
            else items.emplace_back();
            int depth = 1;
            bool in_str = false;
            while (p < json.size() && depth > 0) {
                char c = json[p++];
                if (in_str) {
                    if (c == '\\' && p < json.size()) ++p;
                    else if (c == '"') in_str = false;
                } else {
                    if (c == '"') in_str = true;
                    else if (c == '[') ++depth;
                    else if (c == ']') --depth;
                }
            }
        } else if (json[p] == '"') {
            std::string val;
            if (JsonReadStringAt(json, p, val)) {
                if (!has_subarrays && items.empty()) items.push_back(std::move(val));
            } else {
                break;
            }
        } else {
            SkipJsonValue(json, p);
        }
    }
    return items;
}

static std::string ParseGtxSingleText(const std::string& json) {
    size_t p = json.find('[');
    if (p == std::string::npos) return {};
    ++p;
    while (p < json.size() && (json[p] == ' ' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
    if (p >= json.size() || json[p] != '[') return {};
    ++p;
    std::string combined;
    while (p < json.size()) {
        while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
        if (p >= json.size() || json[p] == ']') break;
        if (json[p] == '[') {
            ++p;
            std::string seg;
            if (JsonReadStringAt(json, p, seg)) combined += seg;
            int depth = 1;
            bool in_str = false;
            while (p < json.size() && depth > 0) {
                char c = json[p++];
                if (in_str) {
                    if (c == '\\' && p < json.size()) ++p;
                    else if (c == '"') in_str = false;
                } else {
                    if (c == '"') in_str = true;
                    else if (c == '[') ++depth;
                    else if (c == ']') --depth;
                }
            }
        } else {
            SkipJsonValue(json, p);
        }
    }
    return combined;
}

static bool HttpSendAndRead(HINTERNET hConnect, const wchar_t* method, const std::wstring& path,
                            const wchar_t* headers, const std::string* body,
                            DWORD& out_status, std::string& out_resp) {
    out_status = 0;
    out_resp.clear();
    if (!hConnect) return false;
    HINTERNET hReq = WinHttpOpenRequest(hConnect, method, path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, WINHTTP_FLAG_SECURE);
    if (!hReq) return false;
    LPVOID data = (body && !body->empty()) ? const_cast<char*>(body->data()) : WINHTTP_NO_REQUEST_DATA;
    DWORD len = body ? static_cast<DWORD>(body->size()) : 0;
    BOOL ok = WinHttpSendRequest(hReq, headers ? headers : WINHTTP_NO_ADDITIONAL_HEADERS, headers ? static_cast<DWORD>(-1) : 0, data, len, len, 0);
    if (ok) ok = WinHttpReceiveResponse(hReq, nullptr);
    DWORD ssz = sizeof(out_status);
    if (ok) {
        WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                            WINHTTP_HEADER_NAME_BY_INDEX, &out_status, &ssz, WINHTTP_NO_HEADER_INDEX);
    }
    if (ok && out_status >= 200 && out_status < 300) {
        DWORD avail = 0;
        while (WinHttpQueryDataAvailable(hReq, &avail) && avail > 0) {
            std::string chunk(avail, '\0');
            DWORD read = 0;
            if (!WinHttpReadData(hReq, chunk.data(), avail, &read) || read == 0) break;
            out_resp.append(chunk.data(), read);
        }
    }
    WinHttpCloseHandle(hReq);
    return ok && out_status >= 200 && out_status < 300 && !out_resp.empty();
}

static bool HttpTranslateGtxSingle(HINTERNET hSession, const std::string& text, const std::string& tl, std::string& out_text) {
    HINTERNET hGtx = WinHttpConnect(hSession, L"translate.googleapis.com", INTERNET_DEFAULT_HTTPS_PORT, 0);
    if (!hGtx) return false;
    std::wstring path = L"/translate_a/single?client=gtx&sl=auto&tl=" + std::wstring(tl.begin(), tl.end()) + L"&dt=t";
    std::string body = "q=" + UrlEncode(text);
    static constexpr const wchar_t* kHdr = L"Content-Type: application/x-www-form-urlencoded; charset=utf-8\r\n";
    DWORD status = 0;
    std::string resp;
    bool ok = HttpSendAndRead(hGtx, L"POST", path, kHdr, &body, status, resp);
    WinHttpCloseHandle(hGtx);
    if (!ok) return false;
    out_text = ParseGtxSingleText(resp);
    return !out_text.empty();
}

static bool HttpTranslateMultiBatch(HINTERNET hSession, HINTERNET& hConnect,
                                    const std::vector<std::string>& batch, const std::string& tl,
                                    std::vector<std::pair<std::string, std::string>>& out_pairs,
                                    DWORD& last_status) {
    if (batch.empty()) return true;
    std::string body;
    for (size_t i = 0; i < batch.size(); ++i) {
        if (i > 0) body.push_back('&');
        body += "q=";
        body += UrlEncode(batch[i]);
    }
    std::wstring path = L"/translate_a/t?client=dict-chrome-ex&sl=auto&tl=" + std::wstring(tl.begin(), tl.end());
    static constexpr const wchar_t* kHeaders = L"Content-Type: application/x-www-form-urlencoded; charset=utf-8\r\n";
    std::string resp;
    bool ok = HttpSendAndRead(hConnect, L"POST", path, kHeaders, &body, last_status, resp);
    if (!ok && last_status == 0) {
        if (hConnect) WinHttpCloseHandle(hConnect);
        hConnect = WinHttpConnect(hSession, L"clients5.google.com", INTERNET_DEFAULT_HTTPS_PORT, 0);
        ok = HttpSendAndRead(hConnect, L"POST", path, kHeaders, &body, last_status, resp);
    }
    if (ok) {
        std::vector<std::string> parsed = ParseDictChromeArray(resp);
        if (parsed.size() == batch.size()) {
            for (size_t i = 0; i < batch.size(); ++i) {
                if (!parsed[i].empty()) out_pairs.emplace_back(batch[i], parsed[i]);
            }
            return true;
        }
    }
    if (batch.size() > 1) {
        size_t mid = batch.size() / 2;
        std::vector<std::string> left(batch.begin(), batch.begin() + mid);
        std::vector<std::string> right(batch.begin() + mid, batch.end());
        bool l_ok = HttpTranslateMultiBatch(hSession, hConnect, left, tl, out_pairs, last_status);
        bool r_ok = HttpTranslateMultiBatch(hSession, hConnect, right, tl, out_pairs, last_status);
        return l_ok || r_ok;
    }
    std::string gtx;
    if (HttpTranslateGtxSingle(hSession, batch[0], tl, gtx)) {
        out_pairs.emplace_back(batch[0], gtx);
        return true;
    }
    return false;
}

static std::string Trim(std::string_view sv) {
    size_t start = sv.find_first_not_of(" \t\r\n");
    if (start == std::string_view::npos) return {};
    size_t end = sv.find_last_not_of(" \t\r\n");
    return std::string(sv.substr(start, end - start + 1));
}

static bool LooksLikeUrl(const std::string& s) {
    if (s.empty()) return false;
    if (s.find(' ') != std::string::npos) return false;
    if (s.starts_with("http://") || s.starts_with("https://") ||
        s.starts_with("file://") || s.starts_with("about:") ||
        s.starts_with("data:")) {
        return true;
    }
    if (s == "localhost" || s.starts_with("localhost:") || s.starts_with("localhost/")) {
        return true;
    }
    if (s.starts_with("127.0.0.1") || s.starts_with("[::1]")) {
        return true;
    }
    auto dot = s.find('.');
    if (dot != std::string::npos && dot > 0 && dot + 1 < s.size()) {
        // Basic check for domain-like TLD.
        auto slash = s.find('/');
        std::string host = slash == std::string::npos ? s : s.substr(0, slash);
        auto colon = host.find(':');
        if (colon != std::string::npos) host = host.substr(0, colon);
        if (host.back() != '.' && host.find("..") == std::string::npos) {
            return true;
        }
    }
    return false;
}

struct SavedTabEntry {
    std::string url;
    std::string title;
    std::string favicon;
    bool pinned = false;
};

struct DownloadEntry {
    int id = 0;
    std::wstring path;
    std::wstring name;
    INT64 total = -1;
    INT64 received = 0;
    INT64 last_bytes = 0;
    ULONGLONG speed_tick_ms = 0;
    ULONGLONG last_emit_ms = 0;
    double speed_bps = 0.0;
    std::string state = "in_progress";
    ComPtr<ICoreWebView2DownloadOperation> op;
    EventRegistrationToken bytes_tok{};
    EventRegistrationToken state_tok{};
};

class BrowserApp {
public:
    HWND hwnd = nullptr;
    HWND chrome_host = nullptr;
    HWND content_host = nullptr;
    HMODULE loader_mod = nullptr;
    CreateEnvFn create_env_fn = nullptr;

    ComPtr<ICoreWebView2Environment> env;
    ComPtr<ICoreWebView2Controller> chrome_ctrl;
    ComPtr<ICoreWebView2> chrome_wv;
    ComPtr<ICoreWebView2_3> chrome_wv3;

    std::vector<std::unique_ptr<Tab>> tabs;
    std::unique_ptr<Tab> spare_tab; // Pre-warmed hidden New Tab for instant ~10ms Ctrl+T
    bool ui_is_ready = false;
    int next_tab_id = 1;
    int active_tab_id = -1;
    int total_blocked = 0;
    int auto_sleep_minutes = 2;
    bool prewarm_enabled = false;
    bool restore_session = true;
    int tracking_level = 2; // 0=None, 1=Basic, 2=Balanced, 3=Strict
    double default_zoom = 1.0;
    bool https_only = false;
    bool clear_on_exit = false;
    bool always_on_top = false;
    std::string home_url = "aether://newtab";
    std::vector<SavedTabEntry> restored_tabs;
    std::vector<SavedTabEntry> closed_tabs_stack;
    std::vector<std::unique_ptr<DownloadEntry>> downloads;
    int next_dl_id = 1;
    bool is_incognito = false;
    bool default_prompt_dismissed = false;
    std::wstring incognito_profile_dir;
    int restored_active_idx = 0;
    int saved_win_x = CW_USEDEFAULT;
    int saved_win_y = CW_USEDEFAULT;
    int saved_win_w = 0;
    int saved_win_h = 0;
    bool saved_maximized = false;

    static constexpr UINT_PTR kTimerAutoSleep = 1001;
    static constexpr UINT_PTR kTimerPrewarm = 1002;
    static constexpr UINT_PTR kTimerDefaultCheck = 1003;
    static constexpr UINT_PTR kTimerSaveSession = 1004;
    static constexpr UINT_PTR kTimerUpdatePoll = 1005;
    static constexpr UINT_PTR kTimerDownloadPoll = 1006;
    static constexpr UINT_PTR kTimerOutsideClick = 1007;
    bool outside_prev_down = false;
    int default_check_ticks = 0;
    ULONGLONG last_ws_trim_ms = 0;

    int last_media_tab_id = -1;
    ULONGLONG last_tab_media_ms = 0;
    bool last_tab_media_active = false;
    HANDLE sys_media_proc = nullptr;
    HANDLE sys_media_in_w = nullptr;
    std::mutex sys_media_write_mu;
    std::mutex sys_media_cache_mu;
    std::string sys_media_cache_json;
    ULONGLONG sys_media_poll_ms = 0;
    std::atomic<bool> sys_media_started{ false };
    std::atomic<bool> sys_media_stop{ false };
    std::thread sys_media_thr;

    std::string update_feed_url = kDefaultUpdateFeedUrl;
    bool auto_update_on_launch = false;
    bool exiting_for_update = false;
    std::string update_dismissed_id;
    std::string update_last_notified_id;
    std::string update_latest_version;
    std::string update_latest_release_id;
    std::string update_latest_title;
    std::string update_latest_notes;
    std::string update_latest_url;
    std::atomic<bool> update_checking{ false };
    std::atomic<bool> update_downloading{ false };
    std::unordered_map<std::string, double> domain_zooms;
    std::unordered_map<std::string, bool> session_perms;
    int next_confirm_id = 1;
    std::unordered_map<int, std::function<void(bool)>> pending_confirms;
    std::atomic<int> skip_ctrl_z_count{ 0 };

    RectPx content_rect_css;
    RectPx popover_rect_css;
    int popover_radius_css = 15;
    bool is_fullscreen = false;
    WINDOWPLACEMENT saved_placement{};
    std::string search_engine = "ddg";
    std::string current_theme = "obsidian";
    bool winter_mode = false;
    std::string ui_lang = "ru";

    AdBlocker adblock;
    std::wstring exe_dir;
    std::wstring ui_dir;
    std::wstring data_dir;
    std::wstring state_file;
    std::wstring session_file;
    std::wstring session_backup_file;
    std::wstring plugins_file;
    bool session_ready = false;
    std::string plugins_json = "[]";
    std::string pending_settings_section;
    bool content_hidden_by_ui = false;
    HWND ext_popup_hwnd = nullptr;
    ComPtr<ICoreWebView2Controller> ext_popup_ctrl;
    ComPtr<ICoreWebView2> ext_popup_wv;
    std::string ext_popup_id;
    std::string ext_popup_last_id;
    ULONGLONG ext_popup_closed_ms = 0;
    bool ext_popup_closing = false;

    double GetDpiScale() const {
        if (!hwnd) return 1.0;
        UINT dpi = GetDpiForWindow(hwnd);
        return dpi > 0 ? static_cast<double>(dpi) / 96.0 : 1.0;
    }

    bool Init(HINSTANCE hInstance, const std::wstring& start_url) {
        exe_dir = GetExeDir();
        ui_dir = exe_dir + L"\\ui";
        if (!fs::exists(ui_dir + L"\\index.html")) {
            // Dev layout fallback if run from build subdir.
            fs::path alt = fs::path(exe_dir).parent_path() / L"ui";
            if (fs::exists(alt / L"index.html")) {
                ui_dir = alt.wstring();
            }
        }
        data_dir = GetAppDataDir();
        // Clean up any leftover closed incognito profile directories from previous runs.
        {
            std::error_code ec;
            for (const auto& entry : fs::directory_iterator(data_dir, ec)) {
                if (entry.is_directory(ec)) {
                    std::wstring fn = entry.path().filename().wstring();
                    if (fn.starts_with(L"incognito_")) {
                        fs::remove_all(entry.path(), ec);
                    }
                }
            }
        }
        state_file = data_dir + L"\\state.json";
        session_file = data_dir + L"\\session.json";
        session_backup_file = data_dir + L"\\session.backup.json";
        plugins_file = data_dir + L"\\plugins.json";
        {
            std::ifstream fuf(fs::path(exe_dir + L"\\update_feed.txt"), std::ios::binary);
            if (fuf) {
                std::ostringstream oss;
                oss << fuf.rdbuf();
                std::string u = Trim(oss.str());
                if (!u.empty()) update_feed_url = u;
            }
        }
        LoadSessionAndSettingsSync();
        LoadPluginsSync();

        // Optional pre-launch auto-update: check, download, run silent installer and exit before opening window
        if (auto_update_on_launch && !is_incognito) {
            std::wstring cmd = GetCommandLineW() ? GetCommandLineW() : L"";
            if (cmd.find(L"--no-autoupdate") == std::wstring::npos && cmd.find(L"--post-update") == std::wstring::npos) {
                if (TryAutoUpdateBeforeLaunch()) {
                    exiting_for_update = true;
                    return false;
                }
            }
        }

        std::wstring loader_path = exe_dir + L"\\WebView2Loader.dll";
        loader_mod = LoadLibraryW(loader_path.c_str());
        if (!loader_mod) {
            MessageBoxW(nullptr, L"WebView2Loader.dll not found next to MopsX.exe.", kWindowTitle, MB_ICONERROR);
            return false;
        }
        create_env_fn = reinterpret_cast<CreateEnvFn>(GetProcAddress(loader_mod, "CreateCoreWebView2EnvironmentWithOptions"));
        if (!create_env_fn) {
            MessageBoxW(nullptr, L"Failed to resolve CreateCoreWebView2EnvironmentWithOptions.", kWindowTitle, MB_ICONERROR);
            return false;
        }

        WNDCLASSEXW wc{};
        wc.cbSize = sizeof(WNDCLASSEXW);
        wc.style = CS_HREDRAW | CS_VREDRAW;
        wc.lpfnWndProc = &BrowserApp::WndProc;
        wc.hInstance = hInstance;
        wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        wc.hbrBackground = CreateSolidBrush(RGB(14, 15, 20));
        wc.lpszClassName = kWindowClassName;
        wc.hIcon = LoadIconW(hInstance, MAKEINTRESOURCEW(101));
        wc.hIconSm = LoadIconW(hInstance, MAKEINTRESOURCEW(101));
        RegisterClassExW(&wc);

        int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        int vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
        int sw = GetSystemMetrics(SM_CXSCREEN);
        int sh = GetSystemMetrics(SM_CYSCREEN);
        if (vw <= 0) { vx = 0; vw = sw; }
        if (vh <= 0) { vy = 0; vh = sh; }
        int ww = (saved_win_w >= 760) ? std::min(saved_win_w, std::max(760, vw)) : std::min(vw - 36, std::min(1380, std::max(960, sw - 100)));
        int wh = (saved_win_h >= 480) ? std::min(saved_win_h, std::max(480, vh)) : std::min(vh - 36, std::min(880, std::max(640, sh - 90)));
        int wx = (saved_win_w >= 760 && saved_win_x != CW_USEDEFAULT)
            ? std::clamp(saved_win_x, vx - ww + 140, vx + vw - 140)
            : (sw - ww) / 2;
        int wy = (saved_win_h >= 480 && saved_win_y != CW_USEDEFAULT)
            ? std::clamp(saved_win_y, vy, vy + vh - 90)
            : (sh - wh) / 2;

        hwnd = CreateWindowExW(
            WS_EX_APPWINDOW,
            kWindowClassName,
            is_incognito ? L"MopsX — Инкогнито" : kWindowTitle,
            WS_POPUP | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_CLIPCHILDREN,
            wx, wy, ww, wh,
            nullptr, nullptr, hInstance, this);
        if (!hwnd) return false;

        BOOL dark = TRUE;
        if (FAILED(DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark)))) {
            DwmSetWindowAttribute(hwnd, 19, &dark, sizeof(dark));
        }
        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner, sizeof(corner));
        // Subtle 1px DWM shadow margin without ever showing a native caption bar.
        MARGINS shadow_margins{ 0, 0, 1, 0 };
        DwmExtendFrameIntoClientArea(hwnd, &shadow_margins);
        SetWindowPos(hwnd, nullptr, 0, 0, 0, 0,
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);

        ShowWindow(hwnd, saved_maximized ? SW_MAXIMIZE : SW_SHOW);
        if (always_on_top) {
            SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
        UpdateWindow(hwnd);

        // Separate child hosts for chrome UI and content tabs.
        // We cut the exact content rectangle out of chrome_host via RGN_DIFF so
        // WebView2 DirectComposition surfaces NEVER overlap or hide web pages.
        WNDCLASSEXW cwc{};
        cwc.cbSize = sizeof(WNDCLASSEXW);
        cwc.style = CS_HREDRAW | CS_VREDRAW;
        cwc.lpfnWndProc = DefWindowProcW;
        cwc.hInstance = hInstance;
        cwc.hbrBackground = CreateSolidBrush(RGB(14, 15, 22));
        cwc.lpszClassName = L"MopsXHostClass";
        RegisterClassExW(&cwc);

        chrome_host = CreateWindowExW(
            0, L"MopsXHostClass", L"",
            WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN,
            0, 0, ww, wh,
            hwnd, nullptr, hInstance, nullptr);

        content_host = CreateWindowExW(
            0, L"MopsXHostClass", L"",
            WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN,
            10, 130, std::max(100, ww - 20), std::max(100, wh - 140),
            hwnd, nullptr, hInstance, nullptr);

        if (!is_incognito) {
            SetPropW(hwnd, L"MopsX_MainWindow", reinterpret_cast<HANDLE>(1));
            RegisterDefaultBrowserHKCU();
        }
        pending_start_url_ = start_url.empty() ? kNewTabUrl : start_url;
        InitWebView2Env();
        return true;
    }

    std::wstring pending_start_url_;

    void CreateContentController(HWND host, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler* handler) {
        if (!env) return;
        if (is_incognito) {
            ICoreWebView2Environment10* env10 = nullptr;
            if (SUCCEEDED(env->QueryInterface(IID_ICoreWebView2Environment10, reinterpret_cast<void**>(&env10))) && env10) {
                ICoreWebView2ControllerOptions* opts = nullptr;
                if (SUCCEEDED(env10->CreateCoreWebView2ControllerOptions(&opts)) && opts) {
                    opts->put_IsInPrivateModeEnabled(TRUE);
                    HRESULT hr = env10->CreateCoreWebView2ControllerWithOptions(host, opts, handler);
                    opts->Release();
                    env10->Release();
                    if (SUCCEEDED(hr)) return;
                } else {
                    env10->Release();
                }
            }
        }
        env->CreateCoreWebView2Controller(host, handler);
    }

    static bool RegWriteStr(HKEY root, const wchar_t* subkey, const wchar_t* val_name, const std::wstring& data) {
        HKEY hk = nullptr;
        if (RegCreateKeyExW(root, subkey, 0, nullptr, 0, KEY_SET_VALUE, nullptr, &hk, nullptr) != ERROR_SUCCESS) {
            return false;
        }
        DWORD bytes = static_cast<DWORD>((data.size() + 1) * sizeof(wchar_t));
        LONG res = RegSetValueExW(hk, val_name, 0, REG_SZ, reinterpret_cast<const BYTE*>(data.c_str()), bytes);
        RegCloseKey(hk);
        return res == ERROR_SUCCESS;
    }

    void RegisterDefaultBrowserHKCU() {
        wchar_t exe_path[MAX_PATH]{};
        GetModuleFileNameW(nullptr, exe_path, MAX_PATH);
        std::wstring exe(exe_path);
        std::wstring ico = exe + L",0";
        std::wstring open_url_cmd = L"\"" + exe + L"\" \"%1\"";
        std::wstring open_app_cmd = L"\"" + exe + L"\"";

        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL", nullptr, L"MopsX Document");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL\\Application", L"ApplicationName", L"MopsX");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL\\Application", L"ApplicationDescription", L"MopsX Web Browser");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL\\Application", L"ApplicationIcon", ico);
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL\\DefaultIcon", nullptr, ico);
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Classes\\MopsXURL\\shell\\open\\command", nullptr, open_url_cmd);

        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX", nullptr, L"MopsX");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\DefaultIcon", nullptr, ico);
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities", L"ApplicationName", L"MopsX");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities", L"ApplicationDescription", L"MopsX Web Browser");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities", L"ApplicationIcon", ico);
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities\\URLAssociations", L"http", L"MopsXURL");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities\\URLAssociations", L"https", L"MopsXURL");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities\\FileAssociations", L".htm", L"MopsXURL");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities\\FileAssociations", L".html", L"MopsXURL");
        RegWriteStr(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MopsX\\shell\\open\\command", nullptr, open_app_cmd);

        RegWriteStr(HKEY_CURRENT_USER, L"Software\\RegisteredApplications", L"MopsX", L"Software\\Clients\\StartMenuInternet\\MopsX\\Capabilities");
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, nullptr, nullptr);
    }

    bool IsDefaultBrowser() const {
        auto is_mopsx_str = [](const wchar_t* s) -> bool {
            if (!s || !*s) return false;
            std::wstring lower(s);
            for (auto& ch : lower) ch = static_cast<wchar_t>(towlower(ch));
            return lower.find(L"mopsx.exe") != std::wstring::npos || lower == L"mopsxurl";
        };
        for (const wchar_t* proto : { L"https", L"http" }) {
            wchar_t exe_buf[MAX_PATH * 2]{};
            DWORD len = MAX_PATH * 2;
            if (SUCCEEDED(AssocQueryStringW(ASSOCF_NONE, ASSOCSTR_EXECUTABLE, proto, L"open", exe_buf, &len))) {
                if (is_mopsx_str(exe_buf)) return true;
            }
            for (const wchar_t* sub : { L"UserChoice", L"UserChoiceLatest\\ProgId" }) {
                std::wstring key = std::wstring(L"Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\") + proto + L"\\" + sub;
                wchar_t prog[256]{};
                DWORD sz = sizeof(prog);
                if (RegGetValueW(HKEY_CURRENT_USER, key.c_str(), L"ProgId", RRF_RT_REG_SZ, nullptr, prog, &sz) == ERROR_SUCCESS) {
                    if (is_mopsx_str(prog)) return true;
                }
            }
        }
        return false;
    }

    void OpenDefaultBrowserSettings() {
        RegisterDefaultBrowserHKCU();
        default_check_ticks = 30;
        if (hwnd) SetTimer(hwnd, kTimerDefaultCheck, 1000, nullptr);
        HINSTANCE h = ShellExecuteW(hwnd, L"open", L"ms-settings:defaultapps?registeredAppUser=MopsX", nullptr, nullptr, SW_SHOWNORMAL);
        if (reinterpret_cast<INT_PTR>(h) <= 32) {
            ShellExecuteW(hwnd, L"open", L"ms-settings:defaultapps", nullptr, nullptr, SW_SHOWNORMAL);
        }
    }

    void TranslateActiveTab(const std::string& lang) {
        Tab* t = ActiveTab();
        if (!t || !t->webview) return;
        if (lang == "orig") {
            t->webview->ExecuteScript(L"window.__mopsxRestoreTrans && window.__mopsxRestoreTrans();", nullptr);
            EmitEvent("translate_state", "\"translated\":false,\"lang\":\"\"");
            EmitEvent("toast", "\"text\":\"Показан оригинал страницы\"");
            return;
        }
        if (t->url.starts_with(L"https://aether.local/")) {
            EmitEvent("toast", "\"text\":\"Перевод доступен для веб-страниц\"");
            return;
        }
        EmitEvent("toast", "\"text\":\"Переводим страницу...\"");
        static constexpr const wchar_t* kExtractScript = LR"JS(
(() => {
  if (!window.__mopsxTrans) {
    const orig = new WeakMap();
    const origAttr = new WeakMap();
    const cache = new Map();
    const skipTags = new Set(['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','SVG','CANVAS']);
    const hasLetter = (s) => (s.length >= 2 && /[\p{L}]/u.test(s)) || /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/.test(s);
    const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim();
    let origTitle = document.title;
    let active = false;
    let obs = null;

    function isEditable(el) {
      return !!(el.closest && el.closest('[contenteditable="true"], #__mopsx_reader_overlay'));
    }

    function collect() {
      const root = document.body || document.documentElement;
      if (!root) return { nodes: [], attrs: [] };
      const nodes = [];
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const p = n.parentElement;
        if (!p || skipTags.has(p.tagName) || p.tagName === 'INPUT' || isEditable(p)) continue;
        if (!orig.has(n)) orig.set(n, n.nodeValue || '');
        const raw = orig.get(n);
        const s = norm(raw);
        if (hasLetter(s)) nodes.push([n, raw, s, p]);
      }
      const attrs = [];
      root.querySelectorAll('input[placeholder], textarea[placeholder], input[type="submit"][value], input[type="button"][value]').forEach((el) => {
        if (isEditable(el)) return;
        const prop = (el.tagName === 'INPUT' && (el.type === 'submit' || el.type === 'button')) ? 'value' : 'placeholder';
        if (!origAttr.has(el)) origAttr.set(el, { prop, val: el.getAttribute(prop) || el[prop] || '' });
        const rec = origAttr.get(el);
        const s = norm(rec.val);
        if (hasLetter(s)) attrs.push([el, rec.prop, rec.val, s]);
      });
      return { nodes, attrs };
    }

    function applyFromCache() {
      if (!active || cache.size === 0) return;
      const { nodes, attrs } = collect();
      for (const [n, raw, s] of nodes) {
        if (cache.has(s)) {
          const lead = raw.match(/^\s*/)?.[0] || '';
          const trail = raw.match(/\s*$/)?.[0] || '';
          const next = lead + cache.get(s) + trail;
          if (n.nodeValue !== next) n.nodeValue = next;
        }
      }
      for (const [el, prop, , s] of attrs) {
        if (cache.has(s)) {
          const next = cache.get(s);
          if (el[prop] !== next) el[prop] = next;
        }
      }
      const nt = norm(origTitle);
      if (cache.has(nt) && document.title !== cache.get(nt)) document.title = cache.get(nt);
    }

    function ensureObserver() {
      if (obs || !document.body) return;
      let timer = null;
      obs = new MutationObserver(() => {
        if (!active || cache.size === 0) return;
        clearTimeout(timer);
        timer = setTimeout(applyFromCache, 180);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }

    window.__mopsxTrans = {
      resetSession() {
        cache.clear();
        active = true;
        origTitle = document.title;
      },
      extract() {
        origTitle = origTitle || document.title;
        const { nodes, attrs } = collect();
        const vh = window.innerHeight || 900;
        const visible = [];
        const rest = [];
        const seen = new Set();
        const pushStr = (s, target) => {
          if (s && !seen.has(s)) { seen.add(s); target.push(s); }
        };
        const nt = norm(origTitle);
        if (hasLetter(nt)) pushStr(nt, visible);
        for (const [, , s, el] of nodes) {
          let vis = false;
          try {
            const r = el.getBoundingClientRect();
            vis = r.width > 0 && r.height > 0 && r.bottom >= -60 && r.top <= vh + 120;
          } catch {}
          pushStr(s, vis ? visible : rest);
        }
        for (const [el, , , s] of attrs) {
          let vis = false;
          try {
            const r = el.getBoundingClientRect();
            vis = r.width > 0 && r.height > 0 && r.bottom >= -60 && r.top <= vh + 120;
          } catch {}
          pushStr(s, vis ? visible : rest);
        }
        return visible.concat(rest).slice(0, 900);
      },
      apply(map) {
        active = true;
        for (const k in map) {
          if (Object.prototype.hasOwnProperty.call(map, k)) cache.set(k, map[k]);
        }
        applyFromCache();
        ensureObserver();
      },
      restore() {
        active = false;
        if (obs) { obs.disconnect(); obs = null; }
        const root = document.body || document.documentElement;
        if (root) {
          const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = w.nextNode())) {
            if (orig.has(n)) n.nodeValue = orig.get(n);
          }
          root.querySelectorAll('input, textarea').forEach((el) => {
            if (origAttr.has(el)) {
              const rec = origAttr.get(el);
              el[rec.prop] = rec.val;
            }
          });
        }
        if (origTitle) document.title = origTitle;
      }
    };
    window.__mopsxRestoreTrans = () => window.__mopsxTrans.restore();
    window.__mopsxApplyTrans = (m) => window.__mopsxTrans.apply(m);
  }
  window.__mopsxTrans.resetSession();
  return window.__mopsxTrans.extract();
})();
)JS";
        int tab_id = t->id;
        HWND target_hwnd = hwnd;
        std::string safe_lang;
        for (char ch : lang) {
            if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '-') safe_lang.push_back(ch);
        }
        if (safe_lang.empty()) safe_lang = "ru";

        auto* cb = MakeCallback<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
            IID_ICoreWebView2ExecuteScriptCompletedHandler,
            [tab_id, target_hwnd, safe_lang](HRESULT hr, LPCWSTR json_w) -> HRESULT {
                if (FAILED(hr) || !json_w) {
                    auto* res = new TranslateResult{ tab_id, safe_lang, {}, false, true, 0, "Страница недоступна для перевода" };
                    if (!PostMessageW(target_hwnd, WM_APP_TRANSLATE_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                    return S_OK;
                }
                std::vector<std::string> items = JsonParseStringArray(WideToUtf8(json_w));
                if (items.empty()) {
                    auto* res = new TranslateResult{ tab_id, safe_lang, {}, false, true, 0, "Не найден текст для перевода" };
                    if (!PostMessageW(target_hwnd, WM_APP_TRANSLATE_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                    return S_OK;
                }
                std::thread([tab_id, target_hwnd, safe_lang, items = std::move(items)]() {
                    HINTERNET hSession = WinHttpOpen(
                        L"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
                    int total_translated = 0;
                    DWORD last_status = 0;
                    if (hSession) {
                        WinHttpSetTimeouts(hSession, 6000, 6000, 8000, 12000);
                        HINTERNET hConnect = WinHttpConnect(hSession, L"clients5.google.com", INTERNET_DEFAULT_HTTPS_PORT, 0);
                        size_t i = 0;
                        while (i < items.size()) {
                            std::vector<std::string> batch;
                            size_t encoded_approx = 0;
                            while (i < items.size() && batch.size() < 40) {
                                std::string clean = items[i];
                                for (char& c : clean) if (c == '\r' || c == '\n') c = ' ';
                                if (clean.size() > 3500) clean.resize(3500);
                                size_t est = clean.size() * 3 + 4;
                                if (!batch.empty() && encoded_approx + est > 6500) break;
                                encoded_approx += est;
                                batch.push_back(std::move(clean));
                                ++i;
                            }
                            if (batch.empty()) break;
                            std::vector<std::pair<std::string, std::string>> pairs;
                            if (HttpTranslateMultiBatch(hSession, hConnect, batch, safe_lang, pairs, last_status) && !pairs.empty()) {
                                total_translated += static_cast<int>(pairs.size());
                                auto* partial = new TranslateResult{
                                    tab_id, safe_lang, std::move(pairs), true, (i >= items.size()), total_translated, {}
                                };
                                if (!PostMessageW(target_hwnd, WM_APP_TRANSLATE_DONE, 0, reinterpret_cast<LPARAM>(partial))) {
                                    delete partial;
                                    break;
                                }
                                if (i >= items.size()) {
                                    if (hConnect) WinHttpCloseHandle(hConnect);
                                    WinHttpCloseHandle(hSession);
                                    return;
                                }
                            }
                        }
                        if (hConnect) WinHttpCloseHandle(hConnect);
                        WinHttpCloseHandle(hSession);
                    }
                    std::string err;
                    if (total_translated == 0) {
                        err = last_status > 0
                            ? ("Сервис перевода вернул HTTP " + std::to_string(last_status))
                            : "Нет ответа от сервиса перевода";
                    }
                    auto* done = new TranslateResult{
                        tab_id, safe_lang, {}, total_translated > 0, true, total_translated, std::move(err)
                    };
                    if (!PostMessageW(target_hwnd, WM_APP_TRANSLATE_DONE, 0, reinterpret_cast<LPARAM>(done))) {
                        delete done;
                    }
                }).detach();
                return S_OK;
            });
        t->webview->ExecuteScript(kExtractScript, cb);
        cb->Release();
    }

    void ApplyTranslateResult(std::unique_ptr<TranslateResult> res) {
        if (!res) return;
        Tab* tab = FindTab(res->tab_id);
        if (!tab || !tab->webview) return;
        if (!res->pairs.empty()) {
            std::ostringstream oss;
            oss << "window.__mopsxApplyTrans && window.__mopsxApplyTrans({";
            for (size_t i = 0; i < res->pairs.size(); ++i) {
                if (i > 0) oss << ",";
                oss << "\"" << SanitizeJsString(res->pairs[i].first) << "\":\"" << SanitizeJsString(res->pairs[i].second) << "\"";
            }
            oss << "});";
            tab->webview->ExecuteScript(Utf8ToWide(oss.str()).c_str(), nullptr);
        }
        if (!res->final_batch) return;
        if (!res->ok || res->total_count <= 0) {
            EmitEvent("translate_state", "\"translated\":false,\"lang\":\"\"");
            std::string err = res->error_msg.empty() ? "Не удалось перевести страницу" : res->error_msg;
            EmitEvent("toast", "\"text\":\"" + JsonEscape(err) + "\"");
            return;
        }
        std::string label = (res->lang == "ru") ? "Русский" : (res->lang == "en") ? "English" : (res->lang == "de") ? "Deutsch" : (res->lang == "uk") ? "Українська" : (res->lang == "es") ? "Español" : (res->lang == "fr") ? "Français" : res->lang;
        EmitEvent("translate_state", "\"translated\":true,\"lang\":\"" + JsonEscape(res->lang) + "\"");
        EmitEvent("toast", "\"text\":\"Переведено (" + std::to_string(res->total_count) + "): " + JsonEscape(label) + "\"");
    }

    static bool HttpFetchUrlBytes(const std::wstring& full_url, std::string& out_bytes, std::string& out_err, HWND prog_hwnd = nullptr, DWORD connect_ms = 7000, DWORD recv_ms = 30000) {
        out_bytes.clear();
        URL_COMPONENTS uc{};
        uc.dwStructSize = sizeof(uc);
        wchar_t host[256]{};
        wchar_t path[2048]{};
        uc.lpszHostName = host;
        uc.dwHostNameLength = static_cast<DWORD>(std::size(host));
        uc.lpszUrlPath = path;
        uc.dwUrlPathLength = static_cast<DWORD>(std::size(path));
        if (!WinHttpCrackUrl(full_url.c_str(), 0, 0, &uc) || uc.dwHostNameLength == 0) {
            out_err = "Некорректный URL";
            return false;
        }
        std::wstring req_path = (uc.dwUrlPathLength > 0) ? std::wstring(path, uc.dwUrlPathLength) : L"/";
        HINTERNET hSession = WinHttpOpen(L"MopsX-Updater/1.3", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!hSession) { out_err = "WinHttpOpen failed"; return false; }
        WinHttpSetTimeouts(hSession, 3500, connect_ms, connect_ms, recv_ms);
        HINTERNET hConnect = WinHttpConnect(hSession, host, uc.nPort ? uc.nPort : (uc.nScheme == INTERNET_SCHEME_HTTPS ? INTERNET_DEFAULT_HTTPS_PORT : INTERNET_DEFAULT_HTTP_PORT), 0);
        if (!hConnect) { WinHttpCloseHandle(hSession); out_err = "Нет подключения к серверу"; return false; }
        DWORD flags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET hReq = WinHttpOpenRequest(hConnect, L"GET", req_path.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
        if (!hReq) { WinHttpCloseHandle(hConnect); WinHttpCloseHandle(hSession); out_err = "Ошибка запроса"; return false; }
        DWORD redir = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
        WinHttpSetOption(hReq, WINHTTP_OPTION_REDIRECT_POLICY, &redir, sizeof(redir));
        BOOL ok = WinHttpSendRequest(hReq, L"Cache-Control: no-cache\r\nAccept: application/vnd.github+json, application/json, */*\r\n", static_cast<DWORD>(-1), WINHTTP_NO_REQUEST_DATA, 0, 0, 0);
        if (ok) ok = WinHttpReceiveResponse(hReq, nullptr);
        DWORD status = 0, ssz = sizeof(status);
        if (ok) WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &ssz, WINHTTP_NO_HEADER_INDEX);
        DWORD content_len = 0, cl_sz = sizeof(content_len);
        if (ok) WinHttpQueryHeaders(hReq, WINHTTP_QUERY_CONTENT_LENGTH | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &content_len, &cl_sz, WINHTTP_NO_HEADER_INDEX);
        if (ok && status >= 200 && status < 300) {
            DWORD avail = 0;
            int last_pct = -1;
            while (WinHttpQueryDataAvailable(hReq, &avail) && avail > 0) {
                std::string chunk(avail, '\0');
                DWORD read = 0;
                if (!WinHttpReadData(hReq, chunk.data(), avail, &read) || read == 0) break;
                out_bytes.append(chunk.data(), read);
                if (prog_hwnd && content_len > 0) {
                    int pct = std::clamp(static_cast<int>((static_cast<uint64_t>(out_bytes.size()) * 100ULL) / content_len), 0, 99);
                    if (pct != last_pct) {
                        last_pct = pct;
                        auto* pm = new UpdateProgressMsg{ pct, false, false, L"", "" };
                        if (!PostMessageW(prog_hwnd, WM_APP_UPDATE_PROGRESS, 0, reinterpret_cast<LPARAM>(pm))) delete pm;
                    }
                }
            }
        } else {
            out_err = "HTTP " + std::to_string(status);
            ok = FALSE;
        }
        WinHttpCloseHandle(hReq);
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        return ok && !out_bytes.empty();
    }

    static int CompareSemver(const std::string& a, const std::string& b) {
        auto parse = [](std::string s) {
            s = Trim(s);
            if (!s.empty() && (s[0] == 'v' || s[0] == 'V')) s.erase(0, 1);
            std::array<int, 3> out{ 0, 0, 0 };
            size_t i = 0;
            for (int part = 0; part < 3 && i < s.size(); ++part) {
                int val = 0;
                while (i < s.size() && std::isdigit(static_cast<unsigned char>(s[i]))) {
                    val = val * 10 + (s[i] - '0');
                    ++i;
                }
                out[part] = val;
                if (i < s.size() && s[i] == '.') ++i;
                else break;
            }
            return out;
        };
        auto pa = parse(a);
        auto pb = parse(b);
        for (int i = 0; i < 3; ++i) {
            if (pa[i] != pb[i]) return pa[i] > pb[i] ? 1 : -1;
        }
        return 0;
    }

    static std::string ExtractExeAssetUrl(const std::string& body, const std::string& tag) {
        size_t pos = 0;
        const std::string key = "\"browser_download_url\"";
        while ((pos = body.find(key, pos)) != std::string::npos) {
            size_t colon = body.find(':', pos + key.size());
            if (colon == std::string::npos) break;
            size_t p = colon + 1;
            while (p < body.size() && (body[p] == ' ' || body[p] == '\t' || body[p] == '\r' || body[p] == '\n')) ++p;
            std::string val;
            if (p < body.size() && body[p] == '"' && JsonReadStringAt(body, p, val)) {
                std::string low = val;
                for (char& c : low) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
                if (low.size() >= 4 && low.ends_with(".exe") && low.starts_with("https://")) {
                    return Trim(val);
                }
            }
            pos += key.size();
        }
        if (!tag.empty()) {
            return "https://github.com/mrmops020114-commits/MopsX-Browser/releases/download/" + tag + "/MopsX_Setup.exe";
        }
        return "https://github.com/mrmops020114-commits/MopsX-Browser/releases/latest/download/MopsX_Setup.exe";
    }

    bool TryAutoUpdateBeforeLaunch() {
        const bool is_github_default = update_feed_url.empty();
        std::string feed_u = is_github_default
            ? "https://api.github.com/repos/mrmops020114-commits/MopsX-Browser/releases/latest"
            : update_feed_url;
        feed_u += (feed_u.find('?') == std::string::npos ? "?_t=" : "&_t=") + std::to_string(GetTickCount64());
        std::string body, err;
        // Short timeouts so offline launch never hangs
        if (!HttpFetchUrlBytes(Utf8ToWide(feed_u), body, err, nullptr, 3000, 4500)) {
            return false;
        }
        std::string latest_ver, dl_url;
        if (is_github_default || feed_u.find("api.github.com") != std::string::npos) {
            std::string tag = Trim(JsonGetString(body, "tag_name"));
            latest_ver = (!tag.empty() && (tag[0] == 'v' || tag[0] == 'V')) ? tag.substr(1) : tag;
            dl_url = ExtractExeAssetUrl(body, tag);
        } else {
            latest_ver = Trim(JsonGetString(body, "version"));
            if (!latest_ver.empty() && (latest_ver[0] == 'v' || latest_ver[0] == 'V')) {
                latest_ver.erase(0, 1);
            }
            dl_url = Trim(JsonGetString(body, "url"));
        }
        if (latest_ver.empty() || dl_url.empty() || !dl_url.starts_with("https://")) return false;
        if (CompareSemver(latest_ver, kAppVersion) <= 0) return false;

        std::string bin;
        if (!HttpFetchUrlBytes(Utf8ToWide(dl_url), bin, err, nullptr, 5000, 45000)) return false;
        if (bin.size() < 200000 || bin[0] != 'M' || bin[1] != 'Z') return false;

        wchar_t tmp[MAX_PATH]{};
        GetTempPathW(MAX_PATH, tmp);
        std::wstring setup_path = std::wstring(tmp) + L"MopsX_Update.exe";
        {
            std::ofstream ofs(fs::path(setup_path), std::ios::binary | std::ios::trunc);
            if (!ofs) return false;
            ofs.write(bin.data(), static_cast<std::streamsize>(bin.size()));
        }
        std::wstring params = L"--silent --launch --target \"" + exe_dir + L"\"";
        HINSTANCE r = ShellExecuteW(nullptr, L"open", setup_path.c_str(), params.c_str(), nullptr, SW_SHOWNORMAL);
        return reinterpret_cast<INT_PTR>(r) > 32;
    }

    void TriggerUpdateCheck(bool manual) {
        bool expected = false;
        if (!update_checking.compare_exchange_strong(expected, true)) return;
        const bool is_github_default = update_feed_url.empty();
        std::string feed_u = is_github_default
            ? "https://api.github.com/repos/mrmops020114-commits/MopsX-Browser/releases/latest"
            : update_feed_url;
        feed_u += (feed_u.find('?') == std::string::npos ? "?_t=" : "&_t=") + std::to_string(GetTickCount64());
        HWND target_hwnd = hwnd;
        std::thread([this, feed_u, is_github_default, manual, target_hwnd]() {
            auto* res = new UpdateCheckResult();
            res->manual = manual;
            std::string body, err;
            if (HttpFetchUrlBytes(Utf8ToWide(feed_u), body, err)) {
                if (is_github_default || feed_u.find("api.github.com") != std::string::npos) {
                    std::string tag = Trim(JsonGetString(body, "tag_name"));
                    std::string clean_v = (!tag.empty() && (tag[0] == 'v' || tag[0] == 'V')) ? tag.substr(1) : tag;
                    res->version = clean_v;
                    res->release_id = tag.empty() ? clean_v : tag;
                    std::string rname = Trim(JsonGetString(body, "name"));
                    res->title = rname.empty() ? ("Доступно обновление MopsX " + (tag.empty() ? clean_v : tag)) : rname;
                    res->notes = JsonGetString(body, "body");
                    res->url = ExtractExeAssetUrl(body, tag);
                    res->force = false;
                    res->ok = !res->version.empty();
                    if (!res->ok) res->error = "Неверный ответ GitHub Releases";
                } else {
                    res->version = Trim(JsonGetString(body, "version"));
                    if (!res->version.empty() && (res->version[0] == 'v' || res->version[0] == 'V')) {
                        res->version.erase(0, 1);
                    }
                    res->release_id = Trim(JsonGetString(body, "releaseId"));
                    if (res->release_id.empty()) res->release_id = res->version;
                    res->title = JsonGetString(body, "title");
                    res->notes = JsonGetString(body, "notes");
                    res->url = Trim(JsonGetString(body, "url"));
                    res->force = JsonGetBool(body, "force", JsonGetBool(body, "forceShow", false));
                    res->ok = !res->url.empty() || !res->version.empty();
                    if (!res->ok) res->error = "Неверный формат update.json";
                }
            } else {
                res->error = err;
            }
            update_checking = false;
            if (!target_hwnd || !PostMessageW(target_hwnd, WM_APP_UPDATE_CHECK_DONE, 0, reinterpret_cast<LPARAM>(res))) {
                delete res;
            }
        }).detach();
    }

    void HandleUpdateCheckResult(std::unique_ptr<UpdateCheckResult> res) {
        if (!res) return;
        if (!res->ok) {
            if (res->manual) {
                std::string ev = "{\"type\":\"update_status\",\"state\":\"error\",\"message\":\"" + JsonEscape(res->error) + "\",\"currentVersion\":\"" + std::string(kAppVersion) + "\"}";
                BroadcastToLocalPages(ev);
                EmitEvent("toast", "\"text\":\"Ошибка проверки обновлений\"");
            }
            return;
        }
        bool newer_ver = (!res->version.empty() && CompareSemver(res->version, kAppVersion) > 0);
        bool has_new = newer_ver ||
                       (res->force && !res->release_id.empty() && res->release_id != update_dismissed_id);
        std::ostringstream st;
        st << "{\"type\":\"update_status\",\"state\":\"" << (has_new ? "available" : "up_to_date") << "\""
           << ",\"currentVersion\":\"" << kAppVersion << "\""
           << ",\"latestVersion\":\"" << JsonEscape(res->version) << "\""
           << ",\"releaseId\":\"" << JsonEscape(res->release_id) << "\""
           << ",\"title\":\"" << JsonEscape(res->title) << "\""
           << ",\"notes\":\"" << JsonEscape(res->notes) << "\""
           << ",\"url\":\"" << JsonEscape(res->url) << "\""
           << "}";
        BroadcastToLocalPages(st.str());

        if (!res->url.empty() && (res->manual || (has_new && res->release_id != update_dismissed_id && res->release_id != update_last_notified_id))) {
            if (res->manual && !has_new) {
                EmitEvent("toast", "\"text\":\"У вас актуальная версия MopsX v" + std::string(kAppVersion) + "\"");
                return;
            }
            update_last_notified_id = res->release_id;
            update_latest_version = res->version.empty() ? kAppVersion : res->version;
            update_latest_release_id = res->release_id;
            update_latest_title = res->title.empty() ? ("Доступно обновление MopsX " + update_latest_version) : res->title;
            update_latest_notes = res->notes;
            update_latest_url = res->url;
            std::ostringstream ev;
            ev << "\"version\":\"" << JsonEscape(update_latest_version) << "\""
               << ",\"releaseId\":\"" << JsonEscape(update_latest_release_id) << "\""
               << ",\"title\":\"" << JsonEscape(update_latest_title) << "\""
               << ",\"notes\":\"" << JsonEscape(update_latest_notes) << "\""
               << ",\"url\":\"" << JsonEscape(update_latest_url) << "\""
               << ",\"force\":" << (res->force ? "true" : "false");
            EmitEvent("update_available", ev.str());
        } else if (res->manual) {
            EmitEvent("toast", "\"text\":\"Актуальная версия v" + std::string(kAppVersion) + "\"");
        }
    }

    void StartUpdateDownload() {
        std::string dl_url = update_latest_url;
        if (dl_url.empty()) {
            dl_url = "https://github.com/mrmops020114-commits/MopsX-Browser/releases/latest/download/MopsX_Setup.exe";
        }
        bool expected = false;
        if (!update_downloading.compare_exchange_strong(expected, true)) return;
        HWND target_hwnd = hwnd;
        std::thread([this, dl_url, target_hwnd]() {
            std::string bin, err;
            bool ok = HttpFetchUrlBytes(Utf8ToWide(dl_url), bin, err, target_hwnd);
            std::wstring setup_path;
            if (ok) {
                if (bin.size() < 200000 || bin[0] != 'M' || bin[1] != 'Z') {
                    ok = false;
                    err = "Скачанный файл не является установщиком (.exe)";
                } else {
                    wchar_t tmp[MAX_PATH]{};
                    GetTempPathW(MAX_PATH, tmp);
                    setup_path = std::wstring(tmp) + L"MopsX_Update.exe";
                    std::ofstream ofs(fs::path(setup_path), std::ios::binary | std::ios::trunc);
                    if (!ofs) {
                        ok = false;
                        err = "Не удалось записать временный файл";
                    } else {
                        ofs.write(bin.data(), static_cast<std::streamsize>(bin.size()));
                    }
                }
            }
            update_downloading = false;
            auto* pm = new UpdateProgressMsg{ ok ? 100 : 0, true, ok, setup_path, err };
            if (!target_hwnd || !PostMessageW(target_hwnd, WM_APP_UPDATE_PROGRESS, 0, reinterpret_cast<LPARAM>(pm))) {
                delete pm;
            }
        }).detach();
    }

    void HandleUpdateProgress(std::unique_ptr<UpdateProgressMsg> msg_p) {
        if (!msg_p) return;
        if (!msg_p->done) {
            EmitEvent("update_progress", "\"percent\":" + std::to_string(msg_p->percent));
            return;
        }
        if (!msg_p->ok) {
            EmitEvent("update_progress", "\"done\":true,\"ok\":false,\"error\":\"" + JsonEscape(msg_p->error) + "\"");
            return;
        }
        EmitEvent("update_progress", "\"percent\":100,\"done\":true,\"ok\":true");
        std::wstring params = L"--silent --launch --target \"" + exe_dir + L"\"";
        HINSTANCE r = ShellExecuteW(nullptr, L"open", msg_p->setup_path.c_str(), params.c_str(), nullptr, SW_SHOWNORMAL);
        if (reinterpret_cast<INT_PTR>(r) > 32) {
            PostMessageW(hwnd, WM_CLOSE, 0, 0);
        } else {
            EmitEvent("update_progress", "\"done\":true,\"ok\":false,\"error\":\"Не удалось запустить установщик\"");
        }
    }

    void SetAlwaysOnTop(bool on) {
        if (!hwnd) return;
        SetWindowPos(hwnd, on ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0,
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    void MuteBackgroundTabs() {
        int muted_now = 0;
        for (auto& t : tabs) {
            if (t->id != active_tab_id && !t->muted) {
                t->muted = true;
                if (t->webview8) t->webview8->put_IsMuted(TRUE);
                EmitTabUpdate(*t);
                ++muted_now;
            }
        }
        EmitEvent("toast", muted_now > 0
            ? "\"text\":\"Заглушено фоновых вкладок: " + std::to_string(muted_now) + "\""
            : "\"text\":\"Фоновые вкладки уже без звука\"");
    }

    void CaptureActiveTabScreenshot() {
        Tab* t = ActiveTab();
        if (!t || !t->webview) return;
        wchar_t* dl = nullptr;
        std::wstring dir = exe_dir;
        if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Downloads, 0, nullptr, &dl)) && dl) {
            dir = dl;
            CoTaskMemFree(dl);
        }
        SYSTEMTIME st{};
        GetLocalTime(&st);
        wchar_t name[96]{};
        swprintf_s(name, L"MopsX_Screenshot_%04d%02d%02d_%02d%02d%02d.png",
                   st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);
        std::wstring full_path = dir + L"\\" + name;

        ComPtr<IStream> stream;
        if (FAILED(SHCreateStreamOnFileEx(full_path.c_str(),
                STGM_CREATE | STGM_WRITE | STGM_SHARE_DENY_NONE,
                FILE_ATTRIBUTE_NORMAL, TRUE, nullptr, stream.put())) || !stream) {
            EmitEvent("toast", "\"text\":\"Не удалось создать файл скриншота\"");
            return;
        }
        auto* cb = MakeCallback<ICoreWebView2CapturePreviewCompletedHandler, HRESULT>(
            IID_ICoreWebView2CapturePreviewCompletedHandler,
            [this, full_path, stream](HRESULT hr) -> HRESULT {
                if (SUCCEEDED(hr)) {
                    EmitEvent("toast", "\"text\":\"Скриншот сохранён в Загрузки\"");
                    ShellExecuteW(hwnd, L"open", L"explorer.exe", (L"/select,\"" + full_path + L"\"").c_str(), nullptr, SW_SHOWNORMAL);
                } else {
                    EmitEvent("toast", "\"text\":\"Ошибка захвата скриншота\"");
                }
                return S_OK;
            });
        t->webview->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, stream.get(), cb);
        cb->Release();
    }

    void ToggleReaderModeOnActiveTab() {
        Tab* t = ActiveTab();
        if (!t || !t->webview) return;
        if (t->url.starts_with(L"https://aether.local/")) {
            EmitEvent("toast", "\"text\":\"Режим чтения работает на веб-статьях\"");
            return;
        }
        static constexpr const wchar_t* kReaderScript = LR"JS(
(() => {
  const existing = document.getElementById('__mopsx_reader_overlay');
  if (existing) { existing.remove(); document.documentElement.style.overflow = ''; return; }
  const src = document.querySelector('article, main, [role="main"]') || document.body;
  const title = (document.querySelector('h1')?.innerText || document.title || 'Режим чтения').trim();
  const blocks = [...src.querySelectorAll('h1,h2,h3,p,blockquote,pre,ul,ol')];
  const seen = new Set();
  const frag = document.createDocumentFragment();
  blocks.forEach(el => {
    const txt = (el.innerText || '').trim();
    if (txt.length < 24 && !/^H[1-3]$/.test(el.tagName)) return;
    if (seen.has(txt)) return;
    seen.add(txt);
    const node = document.createElement(el.tagName.toLowerCase());
    node.textContent = txt;
    frag.appendChild(node);
  });
  const wrap = document.createElement('div');
  wrap.id = '__mopsx_reader_overlay';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#14161f;color:#e7e9f0;overflow-y:auto;padding:48px 24px 96px;font:19px/1.72 Georgia,"Times New Roman",serif;';
  const inner = document.createElement('div');
  inner.style.cssText = 'max-width:720px;margin:0 auto;';
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:28px;font:500 13px/1 system-ui,sans-serif;color:#9aa3b8;';
  bar.innerHTML = '<span>MopsX Reader</span>';
  const close = document.createElement('button');
  close.textContent = 'Закрыть чтение';
  close.style.cssText = 'padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#fff;cursor:pointer;font:500 12px/1 system-ui,sans-serif;';
  close.onclick = () => { wrap.remove(); document.documentElement.style.overflow = ''; };
  bar.appendChild(close);
  const h1 = document.createElement('h1');
  h1.textContent = title;
  h1.style.cssText = 'font:700 32px/1.25 system-ui,sans-serif;margin:0 0 24px;color:#fff;';
  inner.appendChild(bar);
  inner.appendChild(h1);
  if (frag.childNodes.length) inner.appendChild(frag);
  else {
    const p = document.createElement('p');
    p.textContent = (document.body?.innerText || '').slice(0, 12000);
    inner.appendChild(p);
  }
  wrap.appendChild(inner);
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(wrap);
})();
)JS";
        t->webview->ExecuteScript(kReaderScript, nullptr);
        EmitEvent("toast", "\"text\":\"Режим чтения переключён\"");
    }

    void LaunchIncognitoWindow() {
        wchar_t exe_path[MAX_PATH * 4]{};
        GetModuleFileNameW(nullptr, exe_path, static_cast<DWORD>(std::size(exe_path)));
        std::wstring cmd = std::wstring(L"\"") + exe_path + L"\" --incognito";
        STARTUPINFOW si{};
        si.cb = sizeof(si);
        PROCESS_INFORMATION pi{};
        if (CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
            AllowSetForegroundWindow(pi.dwProcessId);
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
        } else {
            EmitEvent("toast", "\"text\":\"Не удалось открыть окно Инкогнито\"");
        }
    }

    DownloadEntry* FindDownload(int id) {
        for (auto& d : downloads) {
            if (d->id == id) return d.get();
        }
        return nullptr;
    }

    void EmitDownloadUpdate(const DownloadEntry& d, bool is_new = false) {
        std::ostringstream oss;
        oss << "{\"type\":\"download_update\""
            << ",\"id\":" << d.id
            << ",\"name\":\"" << JsonEscape(WideToUtf8(d.name)) << "\""
            << ",\"path\":\"" << JsonEscape(WideToUtf8(d.path)) << "\""
            << ",\"received\":" << d.received
            << ",\"total\":" << d.total
            << ",\"speed\":" << static_cast<long long>(d.speed_bps)
            << ",\"state\":\"" << JsonEscape(d.state) << "\""
            << ",\"isNew\":" << (is_new ? "true" : "false") << "}";
        PostToChrome(oss.str());
    }

    bool HasActiveDownloads() const {
        for (const auto& d : downloads) {
            if (d && d->state == "in_progress") return true;
        }
        return false;
    }

    static bool IsFinalDownloadFileReady(const std::wstring& path, INT64 expected_total) {
        if (path.empty() || expected_total <= 0) return false;
        WIN32_FILE_ATTRIBUTE_DATA fad{};
        if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &fad)) return false;
        if (fad.dwFileAttributes == INVALID_FILE_ATTRIBUTES || (fad.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY)) {
            return false;
        }
        ULARGE_INTEGER sz{};
        sz.HighPart = fad.nFileSizeHigh;
        sz.LowPart = fad.nFileSizeLow;
        if (sz.QuadPart == 0 || static_cast<INT64>(sz.QuadPart) < expected_total) return false;
        HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;
        CloseHandle(h);
        return true;
    }

    void RefreshDownloadMetadata(DownloadEntry& d) {
        if (!d.op) return;
        LPWSTR res_path = nullptr;
        if (SUCCEEDED(d.op->get_ResultFilePath(&res_path)) && res_path) {
            if (*res_path) {
                d.path = res_path;
                d.name = fs::path(res_path).filename().wstring();
            }
            CoTaskMemFree(res_path);
        }
        INT64 recv = d.received;
        INT64 tot = -1;
        if (SUCCEEDED(d.op->get_BytesReceived(&recv)) && recv >= 0) d.received = recv;
        if (SUCCEEDED(d.op->get_TotalBytesToReceive(&tot)) && tot >= 0) d.total = tot;
    }

    void SyncDownloadFromOp(DownloadEntry* d, bool force_emit, bool suppress_emit = false) {
        if (!d || !d->op) return;
        const std::string prev_state = d->state;
        const INT64 prev_recv = d->received;
        const INT64 prev_tot = d->total;
        const std::wstring prev_path = d->path;

        RefreshDownloadMetadata(*d);

        COREWEBVIEW2_DOWNLOAD_STATE st = COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS;
        HRESULT hr_st = d->op->get_State(&st);
        std::string next_state = d->state;
        if (SUCCEEDED(hr_st)) {
            if (st == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED) {
                next_state = "completed";
            } else if (st == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED) {
                BOOL can_res = FALSE;
                d->op->get_CanResume(&can_res);
                next_state = can_res ? "paused" : "cancelled";
            } else {
                next_state = "in_progress";
            }
        }
        if (next_state == "in_progress" && d->total > 0 && d->received >= d->total &&
            IsFinalDownloadFileReady(d->path, d->total)) {
            next_state = "completed";
        }
        if (next_state == "completed" && !d->path.empty()) {
            EnsureMarkOfTheWeb(d->path);
        }
        d->state = next_state;

        ULONGLONG now = GetTickCount64();
        if (d->state == "in_progress") {
            ULONGLONG dt = now - d->speed_tick_ms;
            if (dt >= 300) {
                d->speed_bps = static_cast<double>(std::max<INT64>(0, d->received - d->last_bytes)) * 1000.0 / static_cast<double>(dt);
                d->last_bytes = d->received;
                d->speed_tick_ms = now;
            }
        } else {
            d->speed_bps = 0.0;
        }

        if (!suppress_emit) {
            bool state_changed = (d->state != prev_state);
            bool path_changed = (d->path != prev_path);
            bool bytes_changed = (d->received != prev_recv || d->total != prev_tot);
            bool finished_now = (d->state != "in_progress" && state_changed);
            if (force_emit || state_changed || path_changed || finished_now ||
                (bytes_changed && (now - d->last_emit_ms >= 120 || (d->total > 0 && d->received >= d->total)))) {
                d->last_emit_ms = now;
                EmitDownloadUpdate(*d, false);
            }
        }

        if (hwnd && !HasActiveDownloads()) {
            KillTimer(hwnd, kTimerDownloadPoll);
        }
    }

    void EnsureSysMediaWorker() {
        if (sys_media_started.exchange(true)) return;
        sys_media_stop = false;

        std::wstring script_path = data_dir + L"\\sys_media_bridge.ps1";
        {
            std::ofstream ofs(fs::path(script_path), std::ios::binary | std::ios::trunc);
            if (ofs) {
                ofs << R"PS([Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $t) {
  $task = $asTaskGeneric.MakeGenericMethod($t).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  return $task.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$asReadFn = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [type[]]@([Windows.Storage.Streams.IInputStream]))
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch {
  [Console]::Out.WriteLine('{"type":"media_state","source":"sys","active":false}')
  [Console]::Out.Flush()
  exit 0
}
$lastThumbKey = ""
$lastThumbData = ""
function Pick-Session {
  $sessions = $mgr.GetSessions()
  foreach ($item in $sessions) {
    try {
      $pb = $item.GetPlaybackInfo()
      if ($pb -and $pb.PlaybackStatus.ToString() -eq 'Playing') { return $item }
    } catch {}
  }
  $cur = $mgr.GetCurrentSession()
  if ($cur) { return $cur }
  if ($sessions -and $sessions.Count -gt 0) { return $sessions[0] }
  return $null
}
function Emit-State {
  $s = Pick-Session
  if (-not $s) {
    [Console]::Out.WriteLine('{"type":"media_state","source":"sys","active":false}')
    [Console]::Out.Flush()
    return
  }
  try {
    $props = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $pb = $s.GetPlaybackInfo()
    $tl = $s.GetTimelineProperties()
    $app = [string]$s.SourceAppUserModelId
    $title = if ($props -and $props.Title) { [string]$props.Title } else { "" }
    $artist = if ($props -and $props.Artist) { [string]$props.Artist } else { "" }
    $playing = ($pb -and $pb.PlaybackStatus.ToString() -eq 'Playing')
    $dur = 0.0
    $pos = 0.0
    if ($tl) {
      $dur = [Math]::Max(0.0, ($tl.EndTime - $tl.StartTime).TotalSeconds)
      $pos = [Math]::Max(0.0, ($tl.Position - $tl.StartTime).TotalSeconds)
    }
    $thumbKey = $app + "|" + $title + "|" + $artist
    if ($thumbKey -ne $lastThumbKey -or [string]::IsNullOrEmpty($lastThumbData)) {
      $lastThumbKey = $thumbKey
      $lastThumbData = ""
      if ($props -and $props.Thumbnail) {
        try {
          $st = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
          if ($st -and $asReadFn) {
            $net = $asReadFn.Invoke($null, @($st))
            if ($net) {
              $ms = New-Object System.IO.MemoryStream
              $net.CopyTo($ms)
              $bytes = $ms.ToArray()
              if ($bytes.Length -gt 4 -and $bytes.Length -le 1572864) {
                $mime = "image/jpeg"
                if ($bytes[0] -eq 137 -and $bytes[1] -eq 80 -and $bytes[2] -eq 78 -and $bytes[3] -eq 71) { $mime = "image/png" }
                elseif ($bytes[0] -eq 82 -and $bytes[1] -eq 73 -and $bytes[2] -eq 70 -and $bytes[3] -eq 70) { $mime = "image/webp" }
                elseif ($bytes[0] -eq 71 -and $bytes[1] -eq 73 -and $bytes[2] -eq 70) { $mime = "image/gif" }
                $lastThumbData = "data:" + $mime + ";base64," + [Convert]::ToBase64String($bytes)
              }
              $ms.Dispose(); $net.Dispose()
            }
          }
        } catch {}
      }
    }
    if ([string]::IsNullOrWhiteSpace($title) -and [string]::IsNullOrWhiteSpace($artist)) {
      [Console]::Out.WriteLine('{"type":"media_state","source":"sys","active":false}')
    } else {
      $obj = @{
        type = "media_state"; source = "sys"; active = $true; playing = $playing;
        app = $app; title = $title; artist = $artist; cover = $lastThumbData;
        pos = [Math]::Round($pos, 2); dur = [Math]::Round($dur, 2); canSeek = ($dur -gt 0)
      }
      [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
    }
    [Console]::Out.Flush()
  } catch {
    [Console]::Out.WriteLine('{"type":"media_state","source":"sys","active":false}')
    [Console]::Out.Flush()
  }
}
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $cmd = $line.Trim()
  if ($cmd -eq 'quit') { break }
  $s = Pick-Session
  if ($cmd -eq 'poll') { Emit-State; continue }
  if ($s) {
    try {
      if ($cmd -eq 'toggle') { Await ($s.TryTogglePlayPauseAsync()) ([bool]) | Out-Null }
      elseif ($cmd -eq 'next') { Await ($s.TrySkipNextAsync()) ([bool]) | Out-Null }
      elseif ($cmd -eq 'prev') { Await ($s.TrySkipPreviousAsync()) ([bool]) | Out-Null }
      elseif ($cmd.StartsWith('seek:')) {
        $sec = [double]::Parse($cmd.Substring(5), [System.Globalization.CultureInfo]::InvariantCulture)
        $tl = $s.GetTimelineProperties()
        $baseSec = if ($tl) { $tl.StartTime.TotalSeconds } else { 0.0 }
        $ticks = [long](($baseSec + [Math]::Max(0.0, $sec)) * 10000000.0)
        Await ($s.TryChangePlaybackPositionAsync($ticks)) ([bool]) | Out-Null
      } elseif ($cmd.StartsWith('seek_rel:')) {
        $delta = [double]::Parse($cmd.Substring(9), [System.Globalization.CultureInfo]::InvariantCulture)
        $tl = $s.GetTimelineProperties()
        if ($tl) {
          $cur = ($tl.Position - $tl.StartTime).TotalSeconds
          $end = ($tl.EndTime - $tl.StartTime).TotalSeconds
          $tgt = [Math]::Max(0.0, $cur + $delta)
          if ($end -gt 0) { $tgt = [Math]::Min($end, $tgt) }
          $ticks = [long](($tl.StartTime.TotalSeconds + $tgt) * 10000000.0)
          Await ($s.TryChangePlaybackPositionAsync($ticks)) ([bool]) | Out-Null
        }
      }
    } catch {}
    Start-Sleep -Milliseconds 25
  }
  Emit-State
}
)PS";
            }
        }

        SECURITY_ATTRIBUTES sa{ sizeof(SECURITY_ATTRIBUTES), nullptr, TRUE };
        HANDLE in_r = nullptr, in_w = nullptr;
        HANDLE out_r = nullptr, out_w = nullptr;
        if (!CreatePipe(&in_r, &in_w, &sa, 0) || !CreatePipe(&out_r, &out_w, &sa, 0)) {
            if (in_r) CloseHandle(in_r);
            if (in_w) CloseHandle(in_w);
            if (out_r) CloseHandle(out_r);
            if (out_w) CloseHandle(out_w);
            return;
        }
        SetHandleInformation(in_w, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(out_r, HANDLE_FLAG_INHERIT, 0);

        STARTUPINFOW si{};
        si.cb = sizeof(si);
        si.dwFlags = STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW;
        si.wShowWindow = SW_HIDE;
        si.hStdInput = in_r;
        si.hStdOutput = out_w;
        si.hStdError = out_w;

        std::wstring cmd = L"powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + script_path + L"\"";
        PROCESS_INFORMATION pi{};
        BOOL ok = CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi);
        CloseHandle(in_r);
        CloseHandle(out_w);
        if (!ok) {
            CloseHandle(in_w);
            CloseHandle(out_r);
            return;
        }
        CloseHandle(pi.hThread);
        sys_media_proc = pi.hProcess;
        sys_media_in_w = in_w;

        HWND target_hwnd = hwnd;
        sys_media_thr = std::thread([this, out_r, target_hwnd]() {
            std::string buf;
            char tmp[4096];
            DWORD read_bytes = 0;
            while (!sys_media_stop.load() && ReadFile(out_r, tmp, sizeof(tmp), &read_bytes, nullptr) && read_bytes > 0) {
                buf.append(tmp, tmp + read_bytes);
                size_t nl = 0;
                while ((nl = buf.find('\n')) != std::string::npos) {
                    std::string line = buf.substr(0, nl);
                    buf.erase(0, nl + 1);
                    while (!line.empty() && (line.back() == '\r' || line.back() == ' ')) line.pop_back();
                    if (!line.empty() && line.front() == '{') {
                        auto* msg = new std::string(std::move(line));
                        if (!target_hwnd || !PostMessageW(target_hwnd, WM_APP_SYS_MEDIA, 0, reinterpret_cast<LPARAM>(msg))) {
                            delete msg;
                        }
                    }
                }
            }
            CloseHandle(out_r);
        });
    }

    void SendSysMediaCmd(const std::string& cmd) {
        EnsureSysMediaWorker();
        std::lock_guard<std::mutex> lk(sys_media_write_mu);
        if (!sys_media_in_w) return;
        std::string payload = cmd + "\n";
        DWORD written = 0;
        WriteFile(sys_media_in_w, payload.data(), static_cast<DWORD>(payload.size()), &written, nullptr);
    }

    void StopSysMediaWorker() {
        sys_media_stop = true;
        {
            std::lock_guard<std::mutex> lk(sys_media_write_mu);
            if (sys_media_in_w) {
                std::string quit_cmd = "quit\n";
                DWORD written = 0;
                WriteFile(sys_media_in_w, quit_cmd.data(), static_cast<DWORD>(quit_cmd.size()), &written, nullptr);
                CloseHandle(sys_media_in_w);
                sys_media_in_w = nullptr;
            }
        }
        if (sys_media_proc) {
            if (WaitForSingleObject(sys_media_proc, 400) == WAIT_TIMEOUT) {
                TerminateProcess(sys_media_proc, 0);
            }
            CloseHandle(sys_media_proc);
            sys_media_proc = nullptr;
        }
        if (sys_media_thr.joinable()) sys_media_thr.join();
    }

    static bool IsLikelyMediaUrl(const std::wstring& u) {
        return u.find(L"youtube.com") != std::wstring::npos ||
               u.find(L"music.youtube.com") != std::wstring::npos ||
               u.find(L"spotify.com") != std::wstring::npos ||
               u.find(L"soundcloud.com") != std::wstring::npos ||
               u.find(L"music.yandex") != std::wstring::npos ||
               u.find(L"vk.com") != std::wstring::npos ||
               u.find(L"twitch.tv") != std::wstring::npos;
    }

    Tab* PickMediaTabCandidate() {
        for (auto& pt : tabs) {
            if (!pt->suspended && pt->audio_playing && pt->webview && !pt->url.starts_with(L"https://aether.local/")) {
                return pt.get();
            }
        }
        if (last_media_tab_id > 0) {
            if (Tab* lt = FindTab(last_media_tab_id); lt && !lt->suspended && lt->webview && !lt->url.starts_with(L"https://aether.local/")) {
                return lt;
            }
        }
        Tab* best = nullptr;
        for (auto& pt : tabs) {
            if (!pt->suspended && pt->webview && !pt->url.starts_with(L"https://aether.local/") && IsLikelyMediaUrl(pt->url)) {
                if (!best || pt->last_active_ms > best->last_active_ms) best = pt.get();
            }
        }
        return best;
    }

    void FallbackSysMediaPoll(int requester_tab_id) {
        last_tab_media_active = false;
        ULONGLONG now = GetTickCount64();
        if (now - sys_media_poll_ms >= 260) {
            sys_media_poll_ms = now;
            SendSysMediaCmd("poll");
        }
        std::string cached;
        {
            std::lock_guard<std::mutex> lk(sys_media_cache_mu);
            cached = sys_media_cache_json;
        }
        if (!cached.empty()) {
            if (Tab* req = FindTab(requester_tab_id); req && req->webview) {
                req->webview->PostWebMessageAsJson(Utf8ToWide(cached).c_str());
            }
        }
    }

    void HandleMediaQuery(int requester_tab_id) {
        Tab* mt = PickMediaTabCandidate();
        if (!mt || !mt->webview) {
            FallbackSysMediaPoll(requester_tab_id);
            return;
        }
        static constexpr wchar_t kMediaProbeScript[] = LR"JS((() => {
            const ms = navigator.mediaSession && navigator.mediaSession.metadata;
            const vids = Array.from(document.querySelectorAll('video, audio'));
            let best = null;
            for (const m of vids) {
                if (!m.paused && (m.duration > 0 || m.currentTime > 0 || !m.muted)) { best = m; break; }
            }
            if (!best) {
                best = vids.find(m => (m.duration > 3 || m.currentTime > 0) && m.readyState >= 1) || vids[0] || null;
            }
            if (!best && !(ms && ms.title)) return { active: false };
            const ytTitle = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, .ytp-title-link')?.textContent?.trim();
            const ytChan = document.querySelector('#owner #channel-name a, ytd-channel-name a')?.textContent?.trim();
            const title = (ms && ms.title) || ytTitle || document.title.replace(/\s*-\s*YouTube$/i, '').trim() || location.hostname;
            const artist = (ms && ms.artist) || ytChan || location.hostname.replace(/^www\./, '');
            let cover = '';
            if (ms && ms.artwork && ms.artwork.length) {
                cover = ms.artwork[ms.artwork.length - 1].src || ms.artwork[0].src || '';
            }
            if (!cover) {
                const vm = location.search.match(/[?&]v=([^&]+)/);
                if (vm && location.hostname.includes('youtube.com')) {
                    cover = 'https://i.ytimg.com/vi/' + vm[1] + '/hqdefault.jpg';
                } else {
                    const domImg = document.querySelector('[data-testid="cover-art-image"], img.entity-img, .track-cover img, .audio_row__cover, .player-controls__track img');
                    const og = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
                    cover = (domImg && domImg.src) || (og && og.content) || '';
                }
            }
            const dur = best && Number.isFinite(best.duration) ? best.duration : 0;
            const pos = best && Number.isFinite(best.currentTime) ? best.currentTime : 0;
            const playing = best ? !best.paused : (navigator.mediaSession && navigator.mediaSession.playbackState === 'playing');
            return { active: true, playing: !!playing, title, artist, cover, pos, dur, canSeek: dur > 0 && Number.isFinite(dur) };
        })();)JS";

        int mt_id = mt->id;
        std::string fav_utf8 = WideToUtf8(mt->favicon);
        auto* cb = MakeCallback<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
            IID_ICoreWebView2ExecuteScriptCompletedHandler,
            [this, requester_tab_id, mt_id, fav_utf8](HRESULT hr, LPCWSTR json_w) -> HRESULT {
                if (FAILED(hr) || !json_w) {
                    FallbackSysMediaPoll(requester_tab_id);
                    return S_OK;
                }
                std::string raw = WideToUtf8(json_w);
                if (!JsonGetBool(raw, "active", false)) {
                    FallbackSysMediaPoll(requester_tab_id);
                    return S_OK;
                }
                last_media_tab_id = mt_id;
                last_tab_media_active = true;
                last_tab_media_ms = GetTickCount64();

                std::string title = JsonGetString(raw, "title");
                std::string artist = JsonGetString(raw, "artist");
                std::string cover = JsonGetString(raw, "cover");
                if (cover.empty()) cover = fav_utf8;
                bool playing = JsonGetBool(raw, "playing", false);
                bool can_seek = JsonGetBool(raw, "canSeek", false);
                double pos = JsonGetDouble(raw, "pos", 0.0);
                double dur = JsonGetDouble(raw, "dur", 0.0);

                std::ostringstream oss;
                oss << std::fixed << std::setprecision(2)
                    << "{\"type\":\"media_state\",\"source\":\"tab\",\"tabId\":" << mt_id
                    << ",\"active\":true,\"playing\":" << (playing ? "true" : "false")
                    << ",\"title\":\"" << JsonEscape(title) << "\""
                    << ",\"artist\":\"" << JsonEscape(artist) << "\""
                    << ",\"cover\":\"" << JsonEscape(cover) << "\""
                    << ",\"pos\":" << pos << ",\"dur\":" << dur
                    << ",\"canSeek\":" << (can_seek ? "true" : "false") << "}";
                if (Tab* req = FindTab(requester_tab_id); req && req->webview) {
                    req->webview->PostWebMessageAsJson(Utf8ToWide(oss.str()).c_str());
                }
                return S_OK;
            });
        mt->webview->ExecuteScript(kMediaProbeScript, cb);
        cb->Release();
    }

    void HandleMediaCmd(int requester_tab_id, const std::string& json) {
        std::string cmd = JsonGetString(json, "cmd");
        std::string src = JsonGetString(json, "source");
        int target_tab = JsonGetInt(json, "tabId", -1);
        double val = JsonGetDouble(json, "value", 0.0);

        if (cmd == "focus_tab" && target_tab > 0) {
            SwitchTab(target_tab);
            return;
        }
        if ((src == "tab" || target_tab > 0)) {
            if (Tab* mt = FindTab(target_tab > 0 ? target_tab : last_media_tab_id); mt && mt->webview) {
                std::ostringstream js;
                js << std::fixed << std::setprecision(3) << "(() => {"
                   << "const vids = Array.from(document.querySelectorAll('video, audio'));"
                   << "let m = vids.find(x => !x.paused) || vids.find(x => x.duration > 3 || x.currentTime > 0) || vids[0];";
                if (cmd == "toggle") {
                    js << "if (m) { if (m.paused) { m.play().catch(()=>{ const b = document.querySelector('.ytp-play-button'); if (b) b.click(); }); } else { m.pause(); } }"
                       << "else { const b = document.querySelector('.ytp-play-button, [data-testid=\"control-button-playpause\"]'); if (b) b.click(); }";
                } else if (cmd == "seek") {
                    js << "if (m && Number.isFinite(m.duration)) { m.currentTime = Math.max(0, Math.min(m.duration, " << val << ")); }";
                } else if (cmd == "seek_rel") {
                    js << "if (m) { const d = Number.isFinite(m.duration) ? m.duration : 1e9; m.currentTime = Math.max(0, Math.min(d, (m.currentTime || 0) + " << val << ")); }";
                } else if (cmd == "prev") {
                    js << "const b = document.querySelector('.ytp-prev-button, [data-testid=\"control-button-skip-back\"], .skipControl__previous, .player-controls__btn_prev'); if (b) b.click(); else if (m) m.currentTime = 0;";
                } else if (cmd == "next") {
                    js << "const b = document.querySelector('.ytp-next-button, [data-testid=\"control-button-skip-forward\"], .skipControl__next, .player-controls__btn_next'); if (b) b.click();";
                }
                js << "})();";
                auto* cb = MakeCallback<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
                    IID_ICoreWebView2ExecuteScriptCompletedHandler,
                    [this, requester_tab_id](HRESULT, LPCWSTR) -> HRESULT {
                        HandleMediaQuery(requester_tab_id);
                        return S_OK;
                    });
                mt->webview->ExecuteScript(Utf8ToWide(js.str()).c_str(), cb);
                cb->Release();
                return;
            }
        }

        // System-wide Windows media fallback (GSMTC)
        if (cmd == "toggle") {
            std::string cached;
            { std::lock_guard<std::mutex> lk(sys_media_cache_mu); cached = sys_media_cache_json; }
            if (cached.empty() || !JsonGetBool(cached, "active", false)) {
                keybd_event(VK_MEDIA_PLAY_PAUSE, 0, 0, 0);
                keybd_event(VK_MEDIA_PLAY_PAUSE, 0, KEYEVENTF_KEYUP, 0);
            }
            SendSysMediaCmd("toggle");
        } else if (cmd == "prev") {
            SendSysMediaCmd("prev");
        } else if (cmd == "next") {
            SendSysMediaCmd("next");
        } else if (cmd == "seek") {
            std::ostringstream cs; cs << std::fixed << std::setprecision(2) << "seek:" << val;
            SendSysMediaCmd(cs.str());
        } else if (cmd == "seek_rel") {
            std::ostringstream cs; cs << std::fixed << std::setprecision(2) << "seek_rel:" << val;
            SendSysMediaCmd(cs.str());
        }
    }

    void InitWebView2Env() {
        // Minimal pure-C++20 COM options object enabling native Chromium extensions (ICoreWebView2EnvironmentOptions6).
        static constexpr const wchar_t* kWv2Args =
            L"--process-per-site --renderer-process-limit=4 --autoplay-policy=no-user-gesture-required "
            L"--disk-cache-size=134217728 "
            L"--enable-quic --enable-parallel-downloading --enable-gpu-rasterization --enable-smooth-scrolling "
            L"--disable-logging --log-level=3 "
            L"--disable-background-networking --disable-component-update --disable-domain-reliability "
            L"--disable-breakpad --disable-client-side-phishing-detection --disable-sync "
            L"--disable-default-apps --no-pings "
            L"--enable-features=ParallelDownloading "
            L"--disable-features=BackForwardCache,SpareRendererForSitePerProcess,Prerender2,OptimizationGuideModelDownloading,OptimizationHints,MediaRouter,Translate,AutofillServerCommunication,DownloadBubble,InterestFeedContentSuggestions,msEdgeCollections,msEdgeSidebarV2,msHubApps,msEdgeReadingView,msShopping,msEdgeRewards,msEdgeWallet";

        class MopsEnvOptions final : public ICoreWebView2EnvironmentOptions, public ICoreWebView2EnvironmentOptions6 {
        public:
            explicit MopsEnvOptions(const wchar_t* args) : args_(args ? args : L"") {}
            HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
                if (!ppv) return E_POINTER;
                if (IsEqualIID(riid, IID_IUnknown) || IsEqualIID(riid, IID_ICoreWebView2EnvironmentOptions)) {
                    *ppv = static_cast<ICoreWebView2EnvironmentOptions*>(this);
                    AddRef();
                    return S_OK;
                }
                if (IsEqualIID(riid, IID_ICoreWebView2EnvironmentOptions6)) {
                    *ppv = static_cast<ICoreWebView2EnvironmentOptions6*>(this);
                    AddRef();
                    return S_OK;
                }
                *ppv = nullptr;
                return E_NOINTERFACE;
            }
            ULONG STDMETHODCALLTYPE AddRef() override { return ++ref_; }
            ULONG STDMETHODCALLTYPE Release() override {
                ULONG r = --ref_;
                if (r == 0) delete this;
                return r;
            }
            HRESULT STDMETHODCALLTYPE get_AdditionalBrowserArguments(LPWSTR* value) override {
                return DupWStr(args_, value);
            }
            HRESULT STDMETHODCALLTYPE put_AdditionalBrowserArguments(LPCWSTR value) override {
                args_ = value ? value : L"";
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE get_Language(LPWSTR* value) override {
                return DupWStr(lang_, value);
            }
            HRESULT STDMETHODCALLTYPE put_Language(LPCWSTR value) override {
                lang_ = value ? value : L"";
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE get_TargetCompatibleBrowserVersion(LPWSTR* value) override {
                return DupWStr(target_ver_, value);
            }
            HRESULT STDMETHODCALLTYPE put_TargetCompatibleBrowserVersion(LPCWSTR value) override {
                target_ver_ = value ? value : L"";
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE get_AllowSingleSignOnUsingOSPrimaryAccount(BOOL* allow) override {
                if (!allow) return E_POINTER;
                *allow = sso_;
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE put_AllowSingleSignOnUsingOSPrimaryAccount(BOOL allow) override {
                sso_ = allow;
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE get_AreBrowserExtensionsEnabled(BOOL* value) override {
                if (!value) return E_POINTER;
                *value = ext_enabled_;
                return S_OK;
            }
            HRESULT STDMETHODCALLTYPE put_AreBrowserExtensionsEnabled(BOOL value) override {
                ext_enabled_ = value;
                return S_OK;
            }
        private:
            static HRESULT DupWStr(const std::wstring& s, LPWSTR* out) {
                if (!out) return E_POINTER;
                size_t bytes = (s.size() + 1) * sizeof(wchar_t);
                auto* mem = static_cast<wchar_t*>(CoTaskMemAlloc(bytes));
                if (!mem) return E_OUTOFMEMORY;
                std::memcpy(mem, s.c_str(), bytes);
                *out = mem;
                return S_OK;
            }
            std::atomic<ULONG> ref_{ 1 };
            std::wstring args_;
            std::wstring lang_;
            std::wstring target_ver_{ L"120.0.2210.91" };
            BOOL sso_ = FALSE;
            BOOL ext_enabled_ = TRUE;
        };

        SetEnvironmentVariableW(L"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", kWv2Args);
        std::wstring profile_dir = is_incognito
            ? (data_dir + L"\\incognito_" + std::to_wstring(GetCurrentProcessId()))
            : (data_dir + L"\\profile");
        if (is_incognito) incognito_profile_dir = profile_dir;
        fs::create_directories(profile_dir);

        auto* opts = new MopsEnvOptions(kWv2Args);
        auto* handler = MakeCallback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT, ICoreWebView2Environment*>(IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, [this](HRESULT hr, ICoreWebView2Environment* created_env) -> HRESULT {
                if (FAILED(hr) || !created_env) {
                    if (MessageBoxW(hwnd,
                        L"Для работы MopsX требуется Microsoft Edge WebView2 Runtime.\nОткрыть страницу загрузки официального установщика Microsoft?",
                        kWindowTitle, MB_YESNO | MB_ICONERROR) == IDYES) {
                        ShellExecuteW(nullptr, L"open", L"https://go.microsoft.com/fwlink/p/?LinkId=2124703", nullptr, nullptr, SW_SHOWNORMAL);
                    }
                    PostQuitMessage(1);
                    return hr;
                }
                env.reset(created_env);
                env->AddRef();
                // Launch UI chrome AND initial/restored tabs in parallel!
                CreateChromeWebView();
                bool has_pending = !pending_start_url_.empty() && pending_start_url_ != kNewTabUrl;
                if (!is_incognito && restore_session && !restored_tabs.empty()) {
                    int target_active = std::clamp(restored_active_idx, 0, static_cast<int>(restored_tabs.size()) - 1);
                    for (int i = 0; i < static_cast<int>(restored_tabs.size()); ++i) {
                        std::wstring u = Utf8ToWide(restored_tabs[i].url);
                        if (u.empty()) u = kNewTabUrl;
                        bool is_act = !has_pending && (i == target_active);
                        CreateTab(u, is_act, restored_tabs[i].pinned, Utf8ToWide(restored_tabs[i].title), false, !is_act, Utf8ToWide(restored_tabs[i].favicon));
                    }
                    if (has_pending) {
                        CreateTab(ResolveInputToUrl(WideToUtf8(pending_start_url_)), true);
                    }
                } else if (has_pending) {
                    CreateTab(ResolveInputToUrl(WideToUtf8(pending_start_url_)), true);
                } else {
                    std::wstring start = is_incognito
                        ? kNewTabUrl
                        : ((home_url == "aether://newtab" || home_url.empty()) ? kNewTabUrl : ResolveInputToUrl(home_url));
                    CreateTab(start, true);
                }
                session_ready = true;
                SaveSessionAndSettingsSync();
                SetTimer(hwnd, kTimerAutoSleep, 20000, nullptr);
                SetTimer(hwnd, kTimerUpdatePoll, 180000, nullptr);
                return S_OK;
            });
        HRESULT env_hr = create_env_fn(nullptr, profile_dir.c_str(), static_cast<ICoreWebView2EnvironmentOptions*>(opts), handler);
        opts->Release();
        handler->Release();
        if (FAILED(env_hr)) {
            if (MessageBoxW(hwnd,
                L"Microsoft Edge WebView2 Runtime не найден на этом ПК.\nОткрыть загрузку официального установщика Microsoft?",
                kWindowTitle, MB_YESNO | MB_ICONERROR) == IDYES) {
                ShellExecuteW(nullptr, L"open", L"https://go.microsoft.com/fwlink/p/?LinkId=2124703", nullptr, nullptr, SW_SHOWNORMAL);
            }
            PostQuitMessage(1);
        }
    }

    void CreateChromeWebView() {
        auto* handler = MakeCallback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>(IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, [this](HRESULT hr, ICoreWebView2Controller* ctrl) -> HRESULT {
                if (FAILED(hr) || !ctrl) return hr;
                chrome_ctrl.reset(ctrl);
                chrome_ctrl->AddRef();
                chrome_ctrl->put_ZoomFactor(1.0);
                chrome_ctrl->get_CoreWebView2(chrome_wv.put());

                // Match dark shell background so there's zero white flash.
                ICoreWebView2Controller2* ctrl2 = nullptr;
                if (SUCCEEDED(ctrl->QueryInterface(IID_ICoreWebView2Controller2, reinterpret_cast<void**>(&ctrl2))) && ctrl2) {
                    COREWEBVIEW2_COLOR bg{ 255, 14, 15, 20 };
                    ctrl2->put_DefaultBackgroundColor(bg);
                    ctrl2->Release();
                }

                if (SUCCEEDED(chrome_wv->QueryInterface(IID_ICoreWebView2_3, reinterpret_cast<void**>(chrome_wv3.put()))) && chrome_wv3) {
                    chrome_wv3->SetVirtualHostNameToFolderMapping(
                        kVirtualHost, ui_dir.c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS);
                }

                ICoreWebView2Settings* settings = nullptr;
                if (SUCCEEDED(chrome_wv->get_Settings(&settings)) && settings) {
                    settings->put_AreDefaultContextMenusEnabled(FALSE);
                    settings->put_AreDevToolsEnabled(FALSE);
                    settings->put_IsBuiltInErrorPageEnabled(FALSE);
                    settings->put_IsStatusBarEnabled(FALSE);
                    settings->put_IsZoomControlEnabled(FALSE);
                    settings->put_AreHostObjectsAllowed(FALSE);
                    ICoreWebView2Settings4* cs4 = nullptr;
                    if (SUCCEEDED(settings->QueryInterface(IID_ICoreWebView2Settings4, reinterpret_cast<void**>(&cs4))) && cs4) {
                        cs4->put_IsPasswordAutosaveEnabled(FALSE);
                        cs4->put_IsGeneralAutofillEnabled(FALSE);
                        cs4->Release();
                    }
                    settings->Release();
                }

                EventRegistrationToken nav_guard_tok{};
                auto* chrome_nav_guard = MakeCallback<ICoreWebView2NavigationStartingEventHandler, ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs*>(IID_ICoreWebView2NavigationStartingEventHandler, [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
                        LPWSTR uri = nullptr;
                        bool allowed = false;
                        if (SUCCEEDED(args->get_Uri(&uri)) && uri) {
                            std::wstring u(uri);
                            allowed = (u == L"https://aether.local/index.html" || u.starts_with(L"https://aether.local/index.html?"));
                            CoTaskMemFree(uri);
                        }
                        if (!allowed) args->put_Cancel(TRUE);
                        return S_OK;
                    });
                chrome_wv->add_NavigationStarting(chrome_nav_guard, &nav_guard_tok);
                chrome_nav_guard->Release();

                EventRegistrationToken tok{};
                auto* msg_handler = MakeCallback<ICoreWebView2WebMessageReceivedEventHandler, ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs*>(IID_ICoreWebView2WebMessageReceivedEventHandler, [this](ICoreWebView2* wv, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                        LPWSTR src = nullptr;
                        LPWSTR frame_src = nullptr;
                        bool trusted = false;
                        if (SUCCEEDED(wv->get_Source(&src)) && src) {
                            std::wstring s(src);
                            trusted = (s == L"https://aether.local/index.html" || s.starts_with(L"https://aether.local/index.html?"));
                            CoTaskMemFree(src);
                        }
                        if (trusted && SUCCEEDED(args->get_Source(&frame_src)) && frame_src) {
                            std::wstring fs_w(frame_src);
                            trusted = (fs_w == L"https://aether.local/index.html" || fs_w.starts_with(L"https://aether.local/index.html?"));
                            CoTaskMemFree(frame_src);
                        } else {
                            trusted = false;
                        }
                        if (!trusted) return S_OK;
                        LPWSTR json_w = nullptr;
                        if (SUCCEEDED(args->get_WebMessageAsJson(&json_w)) && json_w) {
                            HandleChromeMessage(WideToUtf8(json_w));
                            CoTaskMemFree(json_w);
                        }
                        return S_OK;
                    });
                chrome_wv->add_WebMessageReceived(msg_handler, &tok);
                msg_handler->Release();

                auto* accel_handler = MakeCallback<ICoreWebView2AcceleratorKeyPressedEventHandler, ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs*>(IID_ICoreWebView2AcceleratorKeyPressedEventHandler, [this](ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* args) -> HRESULT {
                        return HandleAccelerator(args);
                    });
                chrome_ctrl->add_AcceleratorKeyPressed(accel_handler, &tok);
                accel_handler->Release();

                ResizeAll();
                chrome_ctrl->put_IsVisible(TRUE);
                RaiseContentHost();
                chrome_wv->Navigate(kChromeUrl);
                return S_OK;
            });
        env->CreateCoreWebView2Controller(chrome_host ? chrome_host : hwnd, handler);
        handler->Release();
    }

    void PostToChrome(const std::string& json_utf8) {
        if (!chrome_wv) return;
        std::wstring w = Utf8ToWide(json_utf8);
        chrome_wv->PostWebMessageAsJson(w.c_str());
    }

    std::wstring ResolveInputToUrl(const std::string& raw) const {
        std::string s = Trim(raw);
        if (s.empty()) return kNewTabUrl;
        if (s == "aether://newtab" || s == "about:newtab" || s == "about:home") return kNewTabUrl;
        if (s == "aether://settings" || s == "mopsx://settings" || s == "about:preferences" || s == "about:settings") return kSettingsUrl;

        if (LooksLikeUrl(s)) {
            if (s.find("://") == std::string::npos && !s.starts_with("about:") && !s.starts_with("data:")) {
                if (s.starts_with("localhost") || s.starts_with("127.0.0.1") || s.starts_with("[::1]")) {
                    return Utf8ToWide("http://" + s);
                }
                return Utf8ToWide("https://" + s);
            }
            return Utf8ToWide(s);
        }

        std::string encoded = UrlEncode(s);
        if (search_engine == "google") return Utf8ToWide("https://www.google.com/search?q=" + encoded);
        if (search_engine == "brave")  return Utf8ToWide("https://search.brave.com/search?q=" + encoded);
        if (search_engine == "bing")   return Utf8ToWide("https://www.bing.com/search?q=" + encoded);
        if (search_engine == "yandex") return Utf8ToWide("https://yandex.ru/search/?text=" + encoded);
        return Utf8ToWide("https://duckduckgo.com/?q=" + encoded);
    }

    Tab* FindTab(int id) {
        for (auto& t : tabs) {
            if (t->id == id) return t.get();
        }
        return nullptr;
    }

    Tab* ActiveTab() { return FindTab(active_tab_id); }

    void EmitTabUpdate(const Tab& t) {
        std::string msg;
        msg.reserve(256 + t.url.size() + t.title.size() + t.favicon.size());
        msg += "{\"type\":\"tab_update\",\"id\":";
        msg += std::to_string(t.id);
        msg += ",\"url\":\"";
        msg += JsonEscape(WideToUtf8(t.url));
        msg += "\",\"title\":\"";
        msg += JsonEscape(WideToUtf8(t.title));
        msg += "\",\"favicon\":\"";
        msg += JsonEscape(WideToUtf8(t.favicon));
        msg += "\",\"loading\":";
        msg += (t.loading ? "true" : "false");
        msg += ",\"canBack\":";
        msg += (t.can_back ? "true" : "false");
        msg += ",\"canForward\":";
        msg += (t.can_forward ? "true" : "false");
        msg += ",\"pinned\":";
        msg += (t.pinned ? "true" : "false");
        msg += ",\"muted\":";
        msg += (t.muted ? "true" : "false");
        msg += ",\"audioPlaying\":";
        msg += (t.audio_playing ? "true" : "false");
        msg += ",\"suspended\":";
        msg += (t.suspended ? "true" : "false");
        msg += ",\"blocked\":";
        msg += std::to_string(t.blocked_count);
        msg += ",\"totalBlocked\":";
        msg += std::to_string(total_blocked);
        msg += ",\"zoom\":";
        char zbuf[32];
        std::snprintf(zbuf, sizeof(zbuf), "%.3g", t.zoom);
        msg += zbuf;
        msg += "}";
        if (msg == t.last_emit_json) return;
        t.last_emit_json = msg;
        PostToChrome(msg);
    }

    void EmitEvent(const std::string& type, const std::string& extra_json = "") {
        std::string msg = "{\"type\":\"" + type + "\"";
        if (!extra_json.empty()) {
            msg += "," + extra_json;
        }
        msg += "}";
        PostToChrome(msg);
    }

    void RequestGlassConfirm(
        const std::string& kind,
        const std::string& title,
        const std::string& body,
        const std::string& ok_label,
        const std::string& cancel_label,
        std::function<void(bool)> cb,
        const std::string& extra_fields = "") {
        if (!ui_is_ready || !chrome_wv) {
            if (cb) cb(false);
            return;
        }
        const int cid = next_confirm_id++;
        pending_confirms[cid] = std::move(cb);
        std::string extra = "\"id\":" + std::to_string(cid)
            + ",\"kind\":\"" + JsonEscape(kind) + "\""
            + ",\"title\":\"" + JsonEscape(title) + "\""
            + ",\"body\":\"" + JsonEscape(body) + "\""
            + ",\"okLabel\":\"" + JsonEscape(ok_label) + "\""
            + ",\"cancelLabel\":\"" + JsonEscape(cancel_label) + "\"";
        if (!extra_fields.empty()) {
            extra += "," + extra_fields;
        }
        EmitEvent("confirm_modal", extra);
    }

    static std::string DefaultPluginsJson() {
        return "[]";
    }

    static std::string StripLegacyBuiltinPlugins(const std::string& json, bool& changed) {
        changed = false;
        size_t p = json.find('[');
        if (p == std::string::npos) return json;
        ++p;
        std::string out = "[";
        bool first = true;
        while (p < json.size()) {
            while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
            if (p >= json.size() || json[p] == ']') break;
            size_t start = p;
            SkipJsonValue(json, p);
            std::string elem = json.substr(start, p - start);
            bool is_builtin = elem.find("\"builtin\":true") != std::string::npos ||
                              elem.find("\"builtin\": true") != std::string::npos;
            if (is_builtin) {
                changed = true;
                continue;
            }
            if (!first) out += ",";
            out += elem;
            first = false;
        }
        out += "]";
        return changed ? out : json;
    }

    void LoadPluginsSync() {
        std::string raw;
        if (!plugins_file.empty()) {
            std::ifstream ifs(fs::path(plugins_file), std::ios::binary);
            if (ifs) {
                std::ostringstream oss;
                oss << ifs.rdbuf();
                raw = Trim(oss.str());
            }
        }
        if (raw.size() >= 2 && raw.front() == '[' && raw.back() == ']') {
            bool stripped = false;
            plugins_json = StripLegacyBuiltinPlugins(raw, stripped);
            if (stripped) WritePluginsFileSync();
        } else {
            plugins_json = DefaultPluginsJson();
            WritePluginsFileSync();
        }
    }

    void WritePluginsFileSync() {
        if (plugins_file.empty()) return;
        std::ofstream ofs(fs::path(plugins_file), std::ios::binary | std::ios::trunc);
        if (ofs) ofs.write(plugins_json.data(), static_cast<std::streamsize>(plugins_json.size()));
    }

    struct PluginSpec {
        std::string id;
        std::string matches;
        std::string css;
        std::string js;
        bool enabled = false;
    };

    static std::vector<PluginSpec> ParsePluginsForRunner(const std::string& json) {
        std::vector<PluginSpec> out;
        size_t p = json.find('[');
        if (p == std::string::npos) return out;
        ++p;
        while (p < json.size()) {
            while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
            if (p >= json.size() || json[p] == ']') break;
            if (json[p] != '{') {
                SkipJsonValue(json, p);
                continue;
            }
            ++p;
            PluginSpec spec;
            while (p < json.size()) {
                while (p < json.size() && (json[p] == ' ' || json[p] == ',' || json[p] == '\r' || json[p] == '\n' || json[p] == '\t')) ++p;
                if (p >= json.size() || json[p] == '}') {
                    if (p < json.size()) ++p;
                    break;
                }
                std::string key;
                if (!JsonReadStringAt(json, p, key)) {
                    SkipJsonValue(json, p);
                    continue;
                }
                while (p < json.size() && (json[p] == ' ' || json[p] == '\t' || json[p] == '\r' || json[p] == '\n')) ++p;
                if (p < json.size() && json[p] == ':') ++p;
                while (p < json.size() && (json[p] == ' ' || json[p] == '\t' || json[p] == '\r' || json[p] == '\n')) ++p;
                if (p >= json.size()) break;
                if (json[p] == '"') {
                    std::string val;
                    if (JsonReadStringAt(json, p, val)) {
                        if (key == "id") spec.id = std::move(val);
                        else if (key == "matches") spec.matches = std::move(val);
                        else if (key == "css") spec.css = std::move(val);
                        else if (key == "js") spec.js = std::move(val);
                    }
                } else if (key == "enabled") {
                    if (json.compare(p, 4, "true") == 0) { spec.enabled = true; p += 4; }
                    else if (json.compare(p, 5, "false") == 0) { spec.enabled = false; p += 5; }
                    else SkipJsonValue(json, p);
                } else {
                    SkipJsonValue(json, p);
                }
            }
            if (!spec.id.empty()) out.push_back(std::move(spec));
        }
        return out;
    }

    static std::string StripLineSepForJs(const std::string& s) {
        std::string out;
        out.reserve(s.size());
        for (size_t i = 0; i < s.size(); ++i) {
            if (i + 2 < s.size() &&
                static_cast<unsigned char>(s[i]) == 0xE2 &&
                static_cast<unsigned char>(s[i + 1]) == 0x80 &&
                (static_cast<unsigned char>(s[i + 2]) == 0xA8 || static_cast<unsigned char>(s[i + 2]) == 0xA9)) {
                out.push_back('\n');
                i += 2;
            } else {
                out.push_back(s[i]);
            }
        }
        return out;
    }

    std::wstring BuildPluginsRunnerJs() const {
        const auto parsed_plugins = ParsePluginsForRunner(plugins_json);
        std::ostringstream plugs_meta;
        plugs_meta << "[";
        for (size_t i = 0; i < parsed_plugins.size(); ++i) {
            const auto& pl = parsed_plugins[i];
            if (i > 0) plugs_meta << ",";
            plugs_meta << "{\"id\":\"" << SanitizeJsString(pl.id) << "\""
                       << ",\"matches\":\"" << SanitizeJsString(pl.matches) << "\""
                       << ",\"enabled\":" << (pl.enabled ? "true" : "false")
                       << ",\"css\":\"" << SanitizeJsString(pl.css) << "\"}";
        }
        plugs_meta << "]";

        std::ostringstream js;
        js << R"JS((() => {
  try {
    const u = location.href || "";
    if (!u || u.startsWith("https://aether.local/") || u.startsWith("about:") || u.startsWith("edge:") || u.startsWith("data:")) return;
    if (window.top !== window.self) return;
    const nyActive = )JS" << (winter_mode ? "true" : "false") << R"JS(;
    const syncSiteSnow = () => {
      try {
        const oldC = document.getElementById("mopsx-global-snow");
        if (!nyActive) {
          if (window.__mopsxSnowStop) { try { window.__mopsxSnowStop(); } catch (_) {} window.__mopsxSnowStop = null; }
          if (oldC) oldC.remove();
          return;
        }
        if (oldC || window.__mopsxSnowStop) return;
        const mount = () => {
          if (!document.documentElement || document.getElementById("mopsx-global-snow")) return;
          const cv = document.createElement("canvas");
          cv.id = "mopsx-global-snow";
          cv.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;";
          document.documentElement.appendChild(cv);
          const ctx = cv.getContext("2d", { alpha: true });
          if (!ctx) { cv.remove(); return; }
          const VID_IF_RE = /(youtube|youtu\.be|twitch|vimeo|rutube|vk\.com\/video|vkvideo|kick\.com|tiktok|dailymotion|streamable|coub|bilibili|kinescope|ok\.ru\/videoembed|plyr|jwplayer|videojs|\/embed\/|player\.)/i;
          const mkRad = (sz, stops) => {
            const c = document.createElement("canvas"); c.width = sz; c.height = sz;
            const x = c.getContext("2d"), g = x.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2);
            stops.forEach((s) => g.addColorStop(s[0], s[1]));
            x.fillStyle = g; x.fillRect(0, 0, sz, sz);
            return c;
          };
          const mkClump = (sz) => {
            const c = document.createElement("canvas"); c.width = sz; c.height = sz;
            const x = c.getContext("2d");
            [[0.42,0.45,0.34,0.88],[0.59,0.50,0.30,0.72],[0.47,0.62,0.27,0.66],[0.52,0.36,0.22,0.54]].forEach(([px,py,rr,al]) => {
              const g = x.createRadialGradient(px*sz,py*sz,0,px*sz,py*sz,rr*sz);
              g.addColorStop(0,`rgba(255,255,255,${al})`); g.addColorStop(0.5,`rgba(232,244,255,${(al*0.4).toFixed(2)})`); g.addColorStop(1,"rgba(220,238,255,0)");
              x.fillStyle = g; x.fillRect(0,0,sz,sz);
            });
            return c;
          };
          const mkCrys = (sz, variant) => {
            const c = document.createElement("canvas"); c.width = sz; c.height = sz;
            const x = c.getContext("2d"), m = sz / 2, arm = sz * 0.40;
            const g = x.createRadialGradient(m, m, 0, m, m, m);
            g.addColorStop(0, "rgba(255,255,255,0.40)"); g.addColorStop(0.45, "rgba(224,242,254,0.14)"); g.addColorStop(1, "rgba(224,242,254,0)");
            x.fillStyle = g; x.fillRect(0, 0, sz, sz);
            x.save(); x.translate(m, m); x.strokeStyle = "rgba(255,255,255,0.94)"; x.lineCap = "round";
            for (let i = 0; i < 6; i++) {
              x.save(); x.rotate((Math.PI / 3) * i);
              x.lineWidth = Math.max(1.2, sz * 0.042);
              x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -arm); x.stroke();
              x.lineWidth = Math.max(0.95, sz * 0.028);
              const b1 = arm * (variant ? 0.38 : 0.48), b2 = arm * (variant ? 0.66 : 0.74), l1 = arm * (variant ? 0.30 : 0.25), l2 = arm * (variant ? 0.22 : 0.17);
              x.beginPath();
              x.moveTo(0, -b1); x.lineTo(-l1 * 0.74, -b1 - l1 * 0.66); x.moveTo(0, -b1); x.lineTo(l1 * 0.74, -b1 - l1 * 0.66);
              x.moveTo(0, -b2); x.lineTo(-l2 * 0.74, -b2 - l2 * 0.66); x.moveTo(0, -b2); x.lineTo(l2 * 0.74, -b2 - l2 * 0.66);
              x.stroke(); x.restore();
            }
            x.fillStyle = "rgba(255,255,255,0.95)"; x.beginPath(); x.arc(0, 0, sz * 0.055, 0, 6.283); x.fill();
            x.restore();
            return c;
          };
          const sprites = [
            mkRad(48, [[0, "rgba(255,255,255,0.98)"], [0.24, "rgba(244,250,255,0.78)"], [0.60, "rgba(218,238,255,0.20)"], [1, "rgba(218,238,255,0)"]]),
            mkClump(56),
            mkCrys(64, 0),
            mkCrys(64, 1),
            mkRad(80, [[0, "rgba(255,255,255,0.46)"], [0.38, "rgba(232,246,255,0.24)"], [0.76, "rgba(214,236,255,0.06)"], [1, "rgba(214,236,255,0)"]])
          ];
          const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
          let raf = 0, last = 0, simT = Math.random() * 100, stopped = false;
          let dpr = Math.min(window.devicePixelRatio || 1, 2), lastW = 0, lastH = 0, cssW = 0, cssH = 0;
          let ptrX = -9999, ptrY = -9999, ptrAct = 0;
          let videoRects = [], maskDirty = true, lastMaskTs = 0;
          const flakes = [];
          const collectMasks = () => {
            const out = [];
            const vw = cssW, vh = cssH;
            const addEl = (el, minW, minH, pad) => {
              const r = el.getBoundingClientRect();
              if (r.width < minW || r.height < minH) return;
              if (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return;
              const cs = getComputedStyle(el);
              if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) < 0.05) return;
              const x = Math.max(0, (r.left - pad) * dpr), y = Math.max(0, (r.top - pad) * dpr);
              const x2 = Math.min(vw * dpr, (r.right + pad) * dpr), y2 = Math.min(vh * dpr, (r.bottom + pad) * dpr);
              if (x2 > x && y2 > y) out.push([x, y, x2 - x, y2 - y]);
            };
            const vids = document.querySelectorAll("video");
            for (let i = 0; i < vids.length; i++) addEl(vids[i], 100, 70, 4);
            const players = document.querySelectorAll("#movie_player, .html5-video-player");
            for (let i = 0; i < players.length; i++) addEl(players[i], 160, 100, 4);
            const ifs = document.querySelectorAll("iframe");
            for (let i = 0; i < ifs.length; i++) {
              const f = ifs[i];
              const s = (f.getAttribute("src") || "") + " " + (f.getAttribute("data-src") || "");
              if (f.hasAttribute("allowfullscreen") || VID_IF_RE.test(s)) addEl(f, 160, 90, 4);
            }
            return out;
          };
          const spawn = (f, topOnly) => {
            const rnd = Math.random(), layer = rnd < 0.44 ? 0 : (rnd < 0.84 ? 1 : 2);
            f.layer = layer; f.bx = 0; f.by = 0;
            f.x = Math.random() * (cv.width + 80 * dpr) - 40 * dpr;
            f.y = topOnly ? (-20 * dpr - Math.random() * 48 * dpr) : (Math.random() * cv.height);
            if (layer === 0) {
              f.kind = Math.random() < 0.78 ? 0 : 1; f.sz = (3.2 + Math.random() * 3.0) * dpr; f.vy = (16 + Math.random() * 16) * dpr;
              f.vx = (Math.random() - 0.5) * 7 * dpr; f.amp = (5 + Math.random() * 6) * dpr; f.a = 0.24 + Math.random() * 0.24;
            } else if (layer === 1) {
              const k = Math.random(); f.kind = k < 0.34 ? 1 : (k < 0.58 ? 0 : (k < 0.79 ? 2 : 3));
              f.sz = (f.kind >= 2 ? 11 + Math.random() * 7 : 6.0 + Math.random() * 5.2) * dpr;
              f.vy = (30 + Math.random() * 26) * dpr; f.vx = (Math.random() - 0.5) * 12 * dpr; f.amp = (11 + Math.random() * 13) * dpr; f.a = 0.46 + Math.random() * 0.34;
            } else {
              f.kind = Math.random() < 0.76 ? 4 : 1; f.sz = (17 + Math.random() * 14) * dpr; f.vy = (50 + Math.random() * 34) * dpr;
              f.vx = (Math.random() - 0.5) * 18 * dpr; f.amp = (16 + Math.random() * 16) * dpr; f.a = 0.22 + Math.random() * 0.22;
            }
            f.ph1 = Math.random() * 6.283; f.ph2 = Math.random() * 6.283; f.f1 = 0.55 + Math.random() * 0.75; f.f2 = 1.25 + Math.random() * 1.15;
            f.rot = Math.random() * 6.283; f.vr = (Math.random() - 0.5) * (f.kind >= 2 ? 1.1 : 0.45);
            f.tilt = Math.random() * 6.283; f.vtilt = (0.7 + Math.random() * 1.1) * (f.kind >= 2 ? 1.0 : 0.6); f.tw = Math.random() * 6.283;
            return f;
          };
          const resize = () => {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
            const nw = Math.max(1, Math.floor(cssW * dpr)), nh = Math.max(1, Math.floor(cssH * dpr));
            if (nw === lastW && nh === lastH && flakes.length > 0) return;
            const target = Math.max(36, Math.min(115, Math.round(72 * Math.max(0.65, Math.min(1.5, (cssW * cssH) / (1440 * 900))))));
            if (flakes.length === 0) {
              cv.width = nw; cv.height = nh;
              for (let i = 0; i < target; i++) flakes.push(spawn({}, false));
            } else {
              const sx = nw / Math.max(1, lastW), sy = nh / Math.max(1, lastH);
              cv.width = nw; cv.height = nh;
              for (let i = 0; i < flakes.length; i++) { flakes[i].x *= sx; flakes[i].y *= sy; }
              while (flakes.length < target) flakes.push(spawn({}, false));
              if (flakes.length > target) flakes.length = target;
            }
            lastW = nw; lastH = nh; maskDirty = true;
          };
          const tick = (ts) => {
            if (stopped || document.hidden || isFs() || !document.contains(cv)) {
              raf = 0; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); return;
            }
            const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
            last = ts; simT += dt;
            if (maskDirty || (ts - lastMaskTs) > 180) { videoRects = collectMasks(); maskDirty = false; lastMaskTs = ts; }
            const w = cv.width, h = cv.height;
            const gust = Math.max(0, Math.sin(simT * 0.17) + 0.35);
            const wind = (Math.sin(simT * 0.23) * 16 + Math.sin(simT * 0.61) * 7 + gust * 10) * dpr;
            ptrAct = Math.max(0, ptrAct - dt * 1.8);
            const bRad = 120 * dpr, bRad2 = bRad * bRad, damp = Math.exp(-dt * 4.5);
            const fadeTop = 40 * dpr, fadeBot = 50 * dpr, m = 44 * dpr;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, w, h);
            for (let i = 0; i < flakes.length; i++) {
              const f = flakes[i];
              f.ph1 += dt * f.f1; f.ph2 += dt * f.f2; f.rot += dt * f.vr; f.tilt += dt * f.vtilt; f.tw += dt * 1.85;
              const lw = f.layer === 0 ? 0.42 : (f.layer === 1 ? 0.85 : 1.35);
              const bob = Math.cos(f.ph1 * 1.15) * (f.layer === 0 ? 2.5 : 5.5) * dpr;
              if (ptrAct > 0.02) {
                const dx = f.x - ptrX, dy = f.y - ptrY, d2 = dx * dx + dy * dy;
                if (d2 > 1 && d2 < bRad2) {
                  const d = Math.sqrt(d2), push = (1 - d / bRad) * (110 + f.layer * 70) * dpr * ptrAct * dt;
                  f.bx += (dx / d) * push; f.by += (dy / d) * push * 0.55;
                }
              }
              f.bx *= damp; f.by *= damp;
              f.x += (f.vx + wind * lw + Math.sin(f.ph1) * f.amp + Math.cos(f.ph2) * f.amp * 0.45) * dt + f.bx * dt * 3;
              f.y += (f.vy + bob) * dt + f.by * dt * 3;
              if (f.y > h + m) spawn(f, true);
              if (f.x < -m) f.x = w + m * 0.65;
              if (f.x > w + m) f.x = -m * 0.65;
              let ef = 1;
              if (f.y < fadeTop) ef = Math.max(0, (f.y + m * 0.4) / (fadeTop + m * 0.4));
              else if (f.y > h - fadeBot) ef = Math.max(0, (h + m * 0.35 - f.y) / (fadeBot + m * 0.35));
              const al = f.a * (0.80 + 0.20 * Math.sin(f.tw)) * ef;
              if (al <= 0.02) continue;
              ctx.globalAlpha = Math.min(1, al);
              const half = f.sz * 0.5;
              if (f.kind >= 1 && f.kind <= 3) {
                const cs = Math.cos(f.rot), sn = Math.sin(f.rot), sx = f.kind >= 2 ? (0.38 + 0.62 * Math.abs(Math.cos(f.tilt))) : 1;
                ctx.setTransform(cs * sx, sn * sx, -sn, cs, f.x, f.y);
                ctx.drawImage(sprites[f.kind], -half, -half, f.sz, f.sz);
              } else {
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.drawImage(sprites[f.kind], f.x - half, f.y - half, f.sz, f.sz);
              }
            }
            if (videoRects.length > 0) {
              ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
              for (let i = 0; i < videoRects.length; i++) {
                const r = videoRects[i];
                ctx.clearRect(r[0], r[1], r[2], r[3]);
              }
            }
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
            raf = requestAnimationFrame(tick);
          };
          const syncState = () => {
            const show = !stopped && !document.hidden && !isFs();
            cv.style.display = show ? "block" : "none";
            if (show) {
              maskDirty = true;
              if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
            } else {
              if (raf) { cancelAnimationFrame(raf); raf = 0; }
              ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
            }
          };
          const onScroll = () => { maskDirty = true; };
          const onPtr = (e) => { ptrX = e.clientX * dpr; ptrY = e.clientY * dpr; ptrAct = 1; };
          window.addEventListener("resize", resize, { passive: true });
          window.addEventListener("scroll", onScroll, { passive: true, capture: true });
          window.addEventListener("pointermove", onPtr, { passive: true });
          document.addEventListener("visibilitychange", syncState);
          document.addEventListener("fullscreenchange", syncState);
          document.addEventListener("webkitfullscreenchange", syncState);
          window.__mopsxSnowStop = () => {
            stopped = true;
            if (raf) cancelAnimationFrame(raf);
            window.removeEventListener("resize", resize);
            window.removeEventListener("scroll", onScroll, { capture: true });
            window.removeEventListener("pointermove", onPtr);
            document.removeEventListener("visibilitychange", syncState);
            document.removeEventListener("fullscreenchange", syncState);
            document.removeEventListener("webkitfullscreenchange", syncState);
          };
          resize();
          syncState();
        };
        if (document.documentElement) mount();
        else document.addEventListener("DOMContentLoaded", mount, { once: true });
      } catch (_) {}
    };
    syncSiteSnow();
    // #5 floating scroll-to-top button
    try {
      if (!window.__mopsxUxInstalled) {
        window.__mopsxUxInstalled = true;
        // Floating scroll-to-top button (#5)
        const mountTopBtn = () => {
          if (!document.documentElement || document.getElementById("mopsx-scroll-top")) return;
          const btn = document.createElement("button");
          btn.id = "mopsx-scroll-top";
          btn.type = "button";
          btn.title = "Наверх";
          btn.setAttribute("aria-label", "Наверх");
          btn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>';
          btn.style.cssText = "position:fixed;right:20px;bottom:22px;width:38px;height:38px;border-radius:999px;border:1px solid rgba(255,255,255,0.18);background:rgba(16,20,30,0.76);backdrop-filter:blur(16px) saturate(1.4);color:#f1f5f9;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2147483640;opacity:0;pointer-events:none;transform:translateY(10px) scale(0.9);box-shadow:0 8px 24px rgba(0,0,0,0.34),inset 0 1px 0 rgba(255,255,255,0.18);transition:opacity 180ms ease,transform 220ms cubic-bezier(0.22,1.2,0.36,1),background 150ms ease;";
          const syncTopBtn = () => {
            const fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
            const show = !fs && window.scrollY > 480;
            btn.style.opacity = show ? "1" : "0";
            btn.style.pointerEvents = show ? "auto" : "none";
            btn.style.transform = show ? "translateY(0) scale(1)" : "translateY(10px) scale(0.9)";
          };
          btn.addEventListener("mouseenter", () => { btn.style.background = "rgba(32,40,58,0.92)"; });
          btn.addEventListener("mouseleave", () => { btn.style.background = "rgba(16,20,30,0.76)"; });
          btn.addEventListener("click", () => {
            window.scrollTo({ top: 0, behavior: "smooth" });
          });
          window.addEventListener("scroll", syncTopBtn, { passive: true });
          document.addEventListener("fullscreenchange", syncTopBtn);
          document.addEventListener("webkitfullscreenchange", syncTopBtn);
          document.documentElement.appendChild(btn);
          syncTopBtn();
        };
        if (document.documentElement) mountTopBtn();
        else document.addEventListener("DOMContentLoaded", mountTopBtn, { once: true });
      }
    } catch (_) {}
    const host = (location.hostname || "").toLowerCase();
    const plugs = )JS" << plugs_meta.str() << R"JS(;
    const matchHost = (pat) => {
      const p = (pat || "*").trim();
      if (!p || p === "*" || p === "<all_urls>") return true;
      return p.split(/[,\s;]+/).some((tok) => {
        const t = tok.replace(/^\*+:\/\//, "").replace(/^\*\./, "").replace(/\/\*.*$/, "").trim().toLowerCase();
        return t && (host === t || host.endsWith("." + t));
      });
    };
    try {
      const origUad = navigator.userAgentData;
      if (origUad && !origUad.__mopsxPatched) {
        const mapBrands = (arr) => Array.isArray(arr) ? arr.map((b) => {
          const nm = String((b && b.brand) || "");
          return /edge/i.test(nm) ? { brand: "MopsX", version: "1" } : b;
        }) : [];
        const patchedUad = {
          __mopsxPatched: true,
          brands: mapBrands(origUad.brands),
          mobile: !!origUad.mobile,
          platform: origUad.platform || "Windows",
          getHighEntropyValues: async (hints) => {
            const vals = await origUad.getHighEntropyValues(hints);
            const out = { ...vals };
            if (Array.isArray(out.brands)) out.brands = mapBrands(out.brands);
            if (Array.isArray(out.fullVersionList)) out.fullVersionList = mapBrands(out.fullVersionList);
            return out;
          },
          toJSON: () => ({
            brands: mapBrands(origUad.brands),
            mobile: !!origUad.mobile,
            platform: origUad.platform || "Windows"
          })
        };
        Object.defineProperty(Navigator.prototype, "userAgentData", {
          get: () => patchedUad,
          configurable: true
        });
      }
    } catch (_) {}
    window.__mopsxRanPlugins = window.__mopsxRanPlugins || {};
    window.__mopsxPluginCleanup = window.__mopsxPluginCleanup || {};
    for (const pl of plugs) {
      if (!pl || !pl.id) continue;
      const sid = "mopsx-plg-" + String(pl.id).replace(/[^a-zA-Z0-9_-]/g, "");
      const old = document.getElementById(sid);
      if (!pl.enabled || !matchHost(pl.matches)) {
        if (old) old.remove();
        if (window.__mopsxPluginCleanup[pl.id]) {
          try { window.__mopsxPluginCleanup[pl.id](); } catch (_) {}
          delete window.__mopsxPluginCleanup[pl.id];
        }
        delete window.__mopsxRanPlugins[pl.id];
        continue;
      }
      if (pl.css && String(pl.css).trim()) {
        if (!old) {
          const st = document.createElement("style");
          st.id = sid;
          st.textContent = String(pl.css);
          (document.head || document.documentElement).appendChild(st);
        } else if (old.textContent !== String(pl.css)) {
          old.textContent = String(pl.css);
        }
      } else if (old) {
        old.remove();
      }
    }
)JS";
        // Execute enabled plugin JS directly in WebView2 script context (no new Function / unsafe-eval) so strict site CSP cannot block plugins!
        for (const auto& pl : parsed_plugins) {
            if (!pl.enabled || Trim(pl.js).empty()) continue;
            js << "    if (matchHost(\"" << SanitizeJsString(pl.matches) << "\") && !window.__mopsxRanPlugins[\"" << SanitizeJsString(pl.id) << "\"]) {\n"
               << "      window.__mopsxRanPlugins[\"" << SanitizeJsString(pl.id) << "\"] = true;\n"
               << "      try {\n"
               << "        (function(){\n" << StripLineSepForJs(pl.js) << "\n        })();\n"
               << "      } catch (err) {\n"
               << "        try { console.warn('[MopsX plugin]', \"" << SanitizeJsString(pl.id) << "\", err); } catch (_) {}\n"
               << "      }\n"
               << "    }\n";
        }
        js << R"JS(  } catch (_) {}
})();)JS";
        return Utf8ToWide(js.str());
    }

    void ApplyPluginsToWebView(Tab* t, bool execute_now = false) {
        if (!t || !t->webview) return;
        if (!t->plugin_script_id.empty()) {
            t->webview->RemoveScriptToExecuteOnDocumentCreated(t->plugin_script_id.c_str());
            t->plugin_script_id.clear();
        }
        std::wstring script = BuildPluginsRunnerJs();
        int tid = t->id;
        auto* cb = MakeCallback<ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler, HRESULT, LPCWSTR>(
            IID_ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler,
            [this, tid](HRESULT hr, LPCWSTR script_id) -> HRESULT {
                if (SUCCEEDED(hr) && script_id) {
                    if (Tab* tab = FindTab(tid)) tab->plugin_script_id = script_id;
                    else if (spare_tab && tid == 0) spare_tab->plugin_script_id = script_id;
                }
                return S_OK;
            });
        t->webview->AddScriptToExecuteOnDocumentCreated(script.c_str(), cb);
        cb->Release();
        if (execute_now && !t->suspended && !t->url.empty() && !t->url.starts_with(L"https://aether.local/")) {
            t->webview->ExecuteScript(script.c_str(), nullptr);
        }
    }

    void RefreshPluginsOnAllTabs() {
        for (auto& pt : tabs) ApplyPluginsToWebView(pt.get(), true);
        if (spare_tab && spare_tab->webview) ApplyPluginsToWebView(spare_tab.get(), false);
    }

    void EmitPluginsState() {
        std::string msg = "{\"type\":\"plugins_state\",\"plugins\":" + plugins_json + "}";
        PostToChrome(msg);
        BroadcastToLocalPages(msg);
    }

    void SavePluginsRaw(const std::string& raw_arr) {
        std::string t = Trim(raw_arr);
        if (t.size() < 2 || t.front() != '[' || t.back() != ']') return;
        plugins_json = std::move(t);
        WritePluginsFileSync();
        RefreshPluginsOnAllTabs();
        EmitPluginsState();
    }

    static void ParseTabsFromSessionJson(const std::string& s, std::vector<SavedTabEntry>& out) {
        out.clear();
        size_t tpos = s.find("\"tabs\"");
        if (tpos == std::string::npos) return;
        size_t arr = s.find('[', tpos);
        if (arr == std::string::npos) return;
        size_t cur = arr + 1;
        while (cur < s.size()) {
            size_t obj_start = s.find('{', cur);
            size_t arr_end = s.find(']', cur);
            if (obj_start == std::string::npos || (arr_end != std::string::npos && arr_end < obj_start)) break;
            size_t p = obj_start + 1;
            bool in_str = false;
            while (p < s.size()) {
                char c = s[p];
                if (c == '"' && s[p - 1] != '\\') in_str = !in_str;
                else if (!in_str && c == '}') break;
                ++p;
            }
            if (p >= s.size()) break;
            std::string obj_json = s.substr(obj_start, p - obj_start + 1);
            SavedTabEntry entry;
            entry.url = JsonGetString(obj_json, "url");
            entry.title = JsonGetString(obj_json, "title");
            entry.favicon = JsonGetString(obj_json, "favicon");
            entry.pinned = JsonGetBool(obj_json, "pinned", false);
            if (!entry.url.empty() && entry.url != "https://aether.local/settings.html") {
                out.push_back(std::move(entry));
            }
            cur = p + 1;
        }
    }

    static std::string ReadFileUtf8(const std::wstring& path) {
        std::ifstream ifs(fs::path(path), std::ios::binary);
        if (!ifs) return {};
        std::ostringstream oss;
        oss << ifs.rdbuf();
        return oss.str();
    }

    static void WriteFileAtomic(const std::wstring& path, const std::string& body) {
        std::wstring tmp = path + L".tmp";
        {
            std::ofstream ofs(fs::path(tmp), std::ios::binary | std::ios::trunc);
            if (!ofs) return;
            ofs.write(body.data(), static_cast<std::streamsize>(body.size()));
            ofs.flush();
            if (!ofs) return;
        }
        MoveFileExW(tmp.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH);
    }

    void LoadSessionAndSettingsSync() {
        // First read state.json as fallback for user preferences (theme, searchEngine, autoSleep, prewarm).
        auto norm_theme = [](const std::string& th) -> std::string {
            static const char* kValid[] = { "obsidian", "titanium", "eclipse", "kyoto", "glacial", "monolith", "nebula", "matcha" };
            for (const char* v : kValid) if (th == v) return th;
            return "obsidian";
        };
        std::string st = LoadStateFile();
        if (st != "{}") {
            std::string th = JsonGetString(st, "theme");
            if (!th.empty()) current_theme = norm_theme(th);
            winter_mode = JsonGetBool(st, "winterMode", winter_mode);
            std::string eng = JsonGetString(st, "searchEngine");
            if (!eng.empty()) search_engine = eng;
            int slp = JsonGetInt(st, "autoSleep", -1);
            if (slp >= 0) auto_sleep_minutes = slp;
            prewarm_enabled = JsonGetBool(st, "prewarm", prewarm_enabled);
        }

        // Read dedicated native session.json (fall back to session.backup.json if primary missing/corrupt).
        std::string s = ReadFileUtf8(session_file);
        if (s.empty() && !session_backup_file.empty()) {
            s = ReadFileUtf8(session_backup_file);
        }
        if (s.empty()) return;

        std::string th = JsonGetString(s, "theme");
        if (!th.empty()) current_theme = norm_theme(th);
        winter_mode = JsonGetBool(s, "winterMode", winter_mode);
        std::string lng = JsonGetString(s, "uiLang");
        if (!lng.empty()) ui_lang = lng;
        std::string eng = JsonGetString(s, "searchEngine");
        if (!eng.empty()) search_engine = eng;
        std::string hm = JsonGetString(s, "homeUrl");
        if (!hm.empty()) home_url = hm;
        restore_session = JsonGetBool(s, "restoreSession", restore_session);
        default_prompt_dismissed = JsonGetBool(s, "defaultPromptDismissed", false);
        adblock.set_enabled(JsonGetBool(s, "shield", adblock.enabled()));
        tracking_level = std::clamp(JsonGetInt(s, "trackingLevel", tracking_level), 0, 3);
        default_zoom = std::clamp(JsonGetDouble(s, "defaultZoom", default_zoom), 0.5, 2.0);
        https_only = JsonGetBool(s, "httpsOnly", false);
        clear_on_exit = JsonGetBool(s, "clearOnExit", false);
        always_on_top = JsonGetBool(s, "alwaysOnTop", false);
        auto_sleep_minutes = std::max(0, JsonGetInt(s, "autoSleep", auto_sleep_minutes));
        prewarm_enabled = JsonGetBool(s, "prewarm", prewarm_enabled);
        std::string uurl = JsonGetString(s, "updateUrl");
        if (!uurl.empty()) update_feed_url = uurl;
        auto_update_on_launch = JsonGetBool(s, "autoUpdateOnLaunch", false);
        std::string udis = JsonGetString(s, "dismissedRelease");
        if (!udis.empty()) update_dismissed_id = udis;

        domain_zooms.clear();
        size_t zpos = s.find("\"siteZooms\"");
        if (zpos != std::string::npos) {
            size_t zb = s.find('{', zpos);
            size_t ze = (zb != std::string::npos) ? s.find('}', zb) : std::string::npos;
            if (zb != std::string::npos && ze != std::string::npos && ze > zb) {
                std::string zobj = s.substr(zb + 1, ze - zb - 1);
                size_t p = 0;
                while (p < zobj.size()) {
                    std::string k;
                    while (p < zobj.size() && zobj[p] != '"') ++p;
                    if (p >= zobj.size() || !JsonReadStringAt(zobj, p, k)) break;
                    while (p < zobj.size() && (zobj[p] == ' ' || zobj[p] == ':')) ++p;
                    size_t nstart = p;
                    while (p < zobj.size() && (isdigit(static_cast<unsigned char>(zobj[p])) || zobj[p] == '.')) ++p;
                    if (p > nstart && !k.empty()) {
                        try { domain_zooms[k] = std::clamp(std::stod(zobj.substr(nstart, p - nstart)), 0.25, 3.0); } catch (...) {}
                    }
                    ++p;
                }
            }
        }

        saved_win_x = JsonGetInt(s, "winX", CW_USEDEFAULT);
        saved_win_y = JsonGetInt(s, "winY", CW_USEDEFAULT);
        saved_win_w = JsonGetInt(s, "winW", 0);
        saved_win_h = JsonGetInt(s, "winH", 0);
        saved_maximized = JsonGetBool(s, "maximized", false);
        restored_active_idx = JsonGetInt(s, "activeIdx", 0);

        ParseTabsFromSessionJson(s, restored_tabs);
        if (restored_tabs.empty() && !session_backup_file.empty()) {
            std::string bs = ReadFileUtf8(session_backup_file);
            if (!bs.empty()) {
                ParseTabsFromSessionJson(bs, restored_tabs);
                restored_active_idx = JsonGetInt(bs, "activeIdx", 0);
            }
        }
    }

    void SaveSessionAndSettingsSync() {
        if (is_incognito || session_file.empty() || !session_ready) return;
        WINDOWPLACEMENT wp{ sizeof(WINDOWPLACEMENT) };
        if (hwnd && GetWindowPlacement(hwnd, &wp)) {
            saved_win_x = wp.rcNormalPosition.left;
            saved_win_y = wp.rcNormalPosition.top;
            saved_win_w = wp.rcNormalPosition.right - wp.rcNormalPosition.left;
            saved_win_h = wp.rcNormalPosition.bottom - wp.rcNormalPosition.top;
            saved_maximized = (wp.showCmd == SW_SHOWMAXIMIZED) || IsZoomed(hwnd);
        }

        int active_idx = 0;
        int real_tabs = 0;
        std::vector<SavedTabEntry> to_save;
        for (size_t i = 0; i < tabs.size(); ++i) {
            if (tabs[i]->id == active_tab_id) {
                active_idx = static_cast<int>(to_save.size());
            }
            std::string u = WideToUtf8(tabs[i]->url);
            if (u == "https://aether.local/settings.html") continue;
            if (!u.empty() && u != "https://aether.local/newtab.html") real_tabs++;
            SavedTabEntry e;
            e.url = u.empty() ? WideToUtf8(kNewTabUrl) : u;
            e.title = WideToUtf8(tabs[i]->title);
            e.favicon = WideToUtf8(tabs[i]->favicon);
            e.pinned = tabs[i]->pinned;
            to_save.push_back(std::move(e));
        }

        std::ostringstream oss;
        oss << "{\n"
            << "  \"theme\": \"" << JsonEscape(current_theme) << "\",\n"
            << "  \"winterMode\": " << (winter_mode ? "true" : "false") << ",\n"
            << "  \"uiLang\": \"" << JsonEscape(ui_lang) << "\",\n"
            << "  \"searchEngine\": \"" << JsonEscape(search_engine) << "\",\n"
            << "  \"homeUrl\": \"" << JsonEscape(home_url) << "\",\n"
            << "  \"restoreSession\": " << (restore_session ? "true" : "false") << ",\n"
            << "  \"defaultPromptDismissed\": " << (default_prompt_dismissed ? "true" : "false") << ",\n"
            << "  \"shield\": " << (adblock.enabled() ? "true" : "false") << ",\n"
            << "  \"trackingLevel\": " << tracking_level << ",\n"
            << "  \"defaultZoom\": " << default_zoom << ",\n"
            << "  \"httpsOnly\": " << (https_only ? "true" : "false") << ",\n"
            << "  \"clearOnExit\": " << (clear_on_exit ? "true" : "false") << ",\n"
            << "  \"alwaysOnTop\": " << (always_on_top ? "true" : "false") << ",\n"
            << "  \"autoSleep\": " << auto_sleep_minutes << ",\n"
            << "  \"prewarm\": " << (prewarm_enabled ? "true" : "false") << ",\n"
            << "  \"updateUrl\": \"" << JsonEscape(update_feed_url) << "\",\n"
            << "  \"autoUpdateOnLaunch\": " << (auto_update_on_launch ? "true" : "false") << ",\n"
            << "  \"dismissedRelease\": \"" << JsonEscape(update_dismissed_id) << "\",\n"
            << "  \"winX\": " << saved_win_x << ",\n"
            << "  \"winY\": " << saved_win_y << ",\n"
            << "  \"winW\": " << saved_win_w << ",\n"
            << "  \"winH\": " << saved_win_h << ",\n"
            << "  \"maximized\": " << (saved_maximized ? "true" : "false") << ",\n"
            << "  \"activeIdx\": " << active_idx << ",\n"
            << "  \"tabs\": [";
        for (size_t i = 0; i < to_save.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "\n    {\"url\":\"" << JsonEscape(to_save[i].url)
                << "\",\"title\":\"" << JsonEscape(to_save[i].title)
                << "\",\"favicon\":\"" << JsonEscape(to_save[i].favicon)
                << "\",\"pinned\":" << (to_save[i].pinned ? "true" : "false") << "}";
        }
        oss << "\n  ],\n  \"siteZooms\": {";
        bool first_z = true;
        for (const auto& [zk, zv] : domain_zooms) {
            if (!first_z) oss << ",";
            first_z = false;
            oss << "\"" << JsonEscape(zk) << "\":" << zv;
        }
        oss << "}\n}\n";

        std::string body = oss.str();
        WriteFileAtomic(session_file, body);
        if (!session_backup_file.empty() && (to_save.size() >= 2 || real_tabs >= 1)) {
            WriteFileAtomic(session_backup_file, body);
        }
    }

    void RestoreBackupSessionTabs() {
        if (session_backup_file.empty()) return;
        std::string bs = ReadFileUtf8(session_backup_file);
        if (bs.empty()) {
            EmitEvent("toast", "\"text\":\"Резервная копия сессии не найдена\"");
            return;
        }
        std::vector<SavedTabEntry> bt;
        ParseTabsFromSessionJson(bs, bt);
        int opened = 0;
        for (const auto& entry : bt) {
            std::wstring wurl = Utf8ToWide(entry.url);
            if (wurl.empty() || wurl == kNewTabUrl) continue;
            bool dup = false;
            for (const auto& ex : tabs) {
                if (ex->url == wurl) { dup = true; break; }
            }
            if (!dup) {
                CreateTab(wurl, opened == 0, entry.pinned, Utf8ToWide(entry.title), false, opened > 0, Utf8ToWide(entry.favicon));
                opened++;
            }
        }
        if (opened > 0) {
            EmitEvent("toast", "\"text\":\"Восстановлено вкладок: " + std::to_string(opened) + "\"");
        } else {
            EmitEvent("toast", "\"text\":\"Все вкладки сессии уже открыты\"");
        }
    }

    void ApplyTrackingPrevention(ICoreWebView2* wv) {
        if (!wv) return;
        ICoreWebView2_13* wv13 = nullptr;
        if (SUCCEEDED(wv->QueryInterface(IID_ICoreWebView2_13, reinterpret_cast<void**>(&wv13))) && wv13) {
            ICoreWebView2Profile* prof = nullptr;
            if (SUCCEEDED(wv13->get_Profile(&prof)) && prof) {
                ICoreWebView2Profile3* prof3 = nullptr;
                if (SUCCEEDED(prof->QueryInterface(IID_ICoreWebView2Profile3, reinterpret_cast<void**>(&prof3))) && prof3) {
                    auto lvl = static_cast<COREWEBVIEW2_TRACKING_PREVENTION_LEVEL>(std::clamp(tracking_level, 0, 3));
                    prof3->put_PreferredTrackingPreventionLevel(lvl);
                    prof3->Release();
                }
                prof->Release();
            }
            wv13->Release();
        }
    }

    void ClearAllSiteData() {
        ICoreWebView2* wv = chrome_wv.get();
        if (!wv && !tabs.empty()) wv = tabs[0]->webview.get();
        if (!wv) return;
        ICoreWebView2_13* wv13 = nullptr;
        if (SUCCEEDED(wv->QueryInterface(IID_ICoreWebView2_13, reinterpret_cast<void**>(&wv13))) && wv13) {
            ICoreWebView2Profile* prof = nullptr;
            if (SUCCEEDED(wv13->get_Profile(&prof)) && prof) {
                ICoreWebView2Profile2* prof2 = nullptr;
                if (SUCCEEDED(prof->QueryInterface(IID_ICoreWebView2Profile2, reinterpret_cast<void**>(&prof2))) && prof2) {
                    auto* cb = MakeCallback<ICoreWebView2ClearBrowsingDataCompletedHandler, HRESULT>(
                        IID_ICoreWebView2ClearBrowsingDataCompletedHandler,
                        [this](HRESULT) -> HRESULT {
                            EmitEvent("toast", "\"text\":\"Cookies и данные сайтов очищены\"");
                            return S_OK;
                        });
                    prof2->ClearBrowsingDataAll(cb);
                    cb->Release();
                    prof2->Release();
                }
                prof->Release();
            }
            wv13->Release();
        }
    }

    void ApplyTabSettingsAndBrand(ICoreWebView2* wv) {
        if (!wv) return;
        ICoreWebView2Settings* settings = nullptr;
        if (SUCCEEDED(wv->get_Settings(&settings)) && settings) {
            settings->put_AreDefaultContextMenusEnabled(TRUE);
            settings->put_AreDevToolsEnabled(TRUE);
            settings->put_IsStatusBarEnabled(TRUE);
            settings->put_IsZoomControlEnabled(TRUE);
            settings->put_IsScriptEnabled(TRUE);
            settings->put_AreHostObjectsAllowed(FALSE);

            ICoreWebView2Settings2* settings2 = nullptr;
            if (SUCCEEDED(settings->QueryInterface(IID_ICoreWebView2Settings2, reinterpret_cast<void**>(&settings2))) && settings2) {
                LPWSTR ua_w = nullptr;
                if (SUCCEEDED(settings2->get_UserAgent(&ua_w)) && ua_w) {
                    std::wstring ua(ua_w);
                    CoTaskMemFree(ua_w);
                    size_t edg = ua.find(L" Edg/");
                    if (edg != std::wstring::npos) {
                        size_t sp = ua.find(L' ', edg + 1);
                        std::wstring head = ua.substr(0, edg);
                        std::wstring tail = (sp == std::wstring::npos) ? L"" : ua.substr(sp);
                        ua = head + L" MopsX/2.0.0" + tail;
                    } else if (ua.find(L"MopsX/") == std::wstring::npos) {
                        ua += L" MopsX/2.0.0";
                    }
                    settings2->put_UserAgent(ua.c_str());
                }
                settings2->Release();
            }

            ICoreWebView2Settings4* settings4 = nullptr;
            if (SUCCEEDED(settings->QueryInterface(IID_ICoreWebView2Settings4, reinterpret_cast<void**>(&settings4))) && settings4) {
                settings4->put_IsPasswordAutosaveEnabled(TRUE);
                settings4->put_IsGeneralAutofillEnabled(TRUE);
                settings4->Release();
            }
            settings->Release();
        }
    }

    void PrewarmSpareTab() {
        if (!env || !prewarm_enabled || spare_tab || tabs.size() >= 6) return;
        auto tab = std::make_unique<Tab>();
        tab->id = 0;
        tab->url = kNewTabUrl;
        tab->title = L"New Tab";
        tab->last_active_ms = GetTickCount64();
        spare_tab = std::move(tab);

        auto* handler = MakeCallback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>(IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, [this](HRESULT hr, ICoreWebView2Controller* ctrl) -> HRESULT {
                if (FAILED(hr) || !ctrl) {
                    spare_tab.reset();
                    return hr;
                }
                if (!spare_tab) {
                    ctrl->Close();
                    return S_OK;
                }
                spare_tab->controller.reset(ctrl);
                spare_tab->controller->AddRef();
                spare_tab->controller->get_CoreWebView2(spare_tab->webview.put());
                spare_tab->webview->QueryInterface(IID_ICoreWebView2_3, reinterpret_cast<void**>(spare_tab->webview3.put()));
                spare_tab->webview->QueryInterface(IID_ICoreWebView2_4, reinterpret_cast<void**>(spare_tab->webview4.put()));
                spare_tab->webview->QueryInterface(IID_ICoreWebView2_8, reinterpret_cast<void**>(spare_tab->webview8.put()));
                spare_tab->webview->QueryInterface(IID_ICoreWebView2_15, reinterpret_cast<void**>(spare_tab->webview15.put()));
                spare_tab->webview->QueryInterface(IID_ICoreWebView2_19, reinterpret_cast<void**>(spare_tab->webview19.put()));
                SetTabMemoryLow(spare_tab.get(), true);

                ICoreWebView2Controller2* ctrl2 = nullptr;
                if (SUCCEEDED(ctrl->QueryInterface(IID_ICoreWebView2Controller2, reinterpret_cast<void**>(&ctrl2))) && ctrl2) {
                    COREWEBVIEW2_COLOR bg{ 255, 14, 15, 20 };
                    ctrl2->put_DefaultBackgroundColor(bg);
                    ctrl2->Release();
                }
                if (spare_tab->webview3) {
                    spare_tab->webview3->SetVirtualHostNameToFolderMapping(
                        kVirtualHost, ui_dir.c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS);
                }
                ApplyTabSettingsAndBrand(spare_tab->webview.get());
                spare_tab->controller->put_IsVisible(FALSE);
                ApplyTabBounds(spare_tab.get());
                spare_tab->webview->Navigate(kNewTabUrl);
                return S_OK;
            });
        CreateContentController(content_host ? content_host : hwnd, handler);
        handler->Release();
    }

    static void AttachWebResourceFilters(ICoreWebView2* wv) {
        if (!wv) return;
        wv->AddWebResourceRequestedFilter(L"http://*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
        wv->AddWebResourceRequestedFilter(L"https://*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    }

    static void SetTabMemoryLow(Tab* t, bool low) {
        if (t && t->webview19) {
            t->webview19->put_MemoryUsageTargetLevel(
                low ? COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW : COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
        }
    }

    void MaterializeTab(Tab* tab, bool make_active) {
        if (!env || !tab || tab->controller) return;
        int id = tab->id;
        auto* handler = MakeCallback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>(IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, [this, id, make_active](HRESULT hr, ICoreWebView2Controller* ctrl) -> HRESULT {
                if (FAILED(hr) || !ctrl) return hr;
                Tab* t = FindTab(id);
                if (!t) {
                    ctrl->Close();
                    return S_OK;
                }
                t->deferred_load = false;
                t->controller.reset(ctrl);
                t->controller->AddRef();
                t->controller->get_CoreWebView2(t->webview.put());
                t->webview->QueryInterface(IID_ICoreWebView2_3, reinterpret_cast<void**>(t->webview3.put()));
                t->webview->QueryInterface(IID_ICoreWebView2_4, reinterpret_cast<void**>(t->webview4.put()));
                t->webview->QueryInterface(IID_ICoreWebView2_8, reinterpret_cast<void**>(t->webview8.put()));
                t->webview->QueryInterface(IID_ICoreWebView2_15, reinterpret_cast<void**>(t->webview15.put()));
                t->webview->QueryInterface(IID_ICoreWebView2_19, reinterpret_cast<void**>(t->webview19.put()));

                ICoreWebView2Controller2* ctrl2 = nullptr;
                if (SUCCEEDED(ctrl->QueryInterface(IID_ICoreWebView2Controller2, reinterpret_cast<void**>(&ctrl2))) && ctrl2) {
                    COREWEBVIEW2_COLOR bg{ 255, 14, 15, 20 };
                    ctrl2->put_DefaultBackgroundColor(bg);
                    ctrl2->Release();
                }

                if (t->webview3) {
                    t->webview3->SetVirtualHostNameToFolderMapping(
                        kVirtualHost, ui_dir.c_str(), COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY_CORS);
                }

                ApplyTabSettingsAndBrand(t->webview.get());

                // Intercept only HTTP/HTTPS (skip data:/blob:/about:/file: from crossing COM IPC).
                AttachWebResourceFilters(t->webview.get());
                ApplyTrackingPrevention(t->webview.get());
                const bool is_local = t->url.starts_with(L"https://aether.local/");
                if (is_local) {
                    t->zoom = 1.0;
                    t->controller->put_ZoomFactor(1.0);
                } else if (std::abs(t->zoom - 1.0) > 0.01) {
                    t->controller->put_ZoomFactor(t->zoom);
                }
                if (t->muted && t->webview8) {
                    t->webview8->put_IsMuted(TRUE);
                }

                WireTabEvents(t);
                RaiseContentHost();
                ApplyTabBounds(t);
                bool visible_now = (active_tab_id == t->id && !t->suspended);
                t->controller->put_IsVisible(visible_now);
                SetTabMemoryLow(t, !visible_now && !t->audio_playing);
                t->webview->Navigate(t->url.c_str());

                if (make_active && active_tab_id == t->id) {
                    t->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                }
                EmitTabUpdate(*t);
                return S_OK;
            });
        CreateContentController(content_host ? content_host : hwnd, handler);
        handler->Release();
    }

    void CreateTab(const std::wstring& initial_url, bool make_active = true, bool pinned = false, const std::wstring& initial_title = L"", bool auto_play_video = false, bool defer_init = false, const std::wstring& initial_favicon = L"") {
        if (!env) return;
        const std::wstring target_url = initial_url.empty() ? kNewTabUrl : initial_url;

        // If requesting Settings tab and one is already open, focus it instead of duplicating!
        if (target_url == kSettingsUrl) {
            for (auto& existing : tabs) {
                if (existing->url == kSettingsUrl) {
                    SwitchTab(existing->id);
                    return;
                }
            }
        }

        // Instant promotion from pre-warmed spare tab (~10ms New Tab!)
        if (!defer_init && spare_tab && spare_tab->controller && spare_tab->webview && target_url == kNewTabUrl && !pinned) {
            auto tab = std::move(spare_tab);
            tab->id = next_tab_id++;
            tab->url = kNewTabUrl;
            tab->title = L"New Tab";
            tab->loading = false;
            tab->pinned = false;
            tab->zoom = 1.0;
            tab->controller->put_ZoomFactor(1.0);
            tab->last_active_ms = GetTickCount64();
            int id = tab->id;
            AttachWebResourceFilters(tab->webview.get());
            WireTabEvents(tab.get());
            tabs.push_back(std::move(tab));

            if (ui_is_ready) {
                std::ostringstream oss;
                oss << "{\"type\":\"tab_created\",\"id\":" << id
                    << ",\"url\":\"" << JsonEscape(WideToUtf8(kNewTabUrl)) << "\""
                    << ",\"title\":\"Новая вкладка\""
                    << ",\"active\":" << (make_active ? "true" : "false") << "}";
                PostToChrome(oss.str());
            }
            if (make_active) SwitchTab(id);
            if (auto* t = FindTab(id)) {
                SetTabMemoryLow(t, !make_active);
                ApplyTrackingPrevention(t->webview.get());
                EmitTabUpdate(*t);
                std::string th_ev = "{\"type\":\"theme_changed\",\"theme\":\"" + JsonEscape(current_theme) + "\"}";
                t->webview->PostWebMessageAsJson(Utf8ToWide(th_ev).c_str());
                if (make_active && t->controller) {
                    t->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                }
            }
            SetTimer(hwnd, kTimerPrewarm, 450, nullptr);
            ScheduleSessionSave();
            return;
        }

        auto tab = std::make_unique<Tab>();
        tab->id = next_tab_id++;
        tab->url = target_url;
        tab->favicon = initial_favicon;
        tab->pinned = pinned;
        tab->auto_play_video = auto_play_video;
        tab->deferred_load = defer_init;
        tab->suspended = defer_init;
        tab->zoom = default_zoom;
        tab->title = !initial_title.empty()
            ? initial_title
            : (tab->url == kNewTabUrl ? L"New Tab" : (tab->url == kSettingsUrl ? L"Настройки — MopsX" : tab->url));
        tab->last_active_ms = GetTickCount64();
        int id = tab->id;
        Tab* raw_tab = tab.get();
        tabs.push_back(std::move(tab));

        if (ui_is_ready) {
            std::wstring init_title = !initial_title.empty()
                ? initial_title
                : ((target_url == kNewTabUrl) ? L"Новая вкладка" : (target_url == kSettingsUrl ? L"Настройки — MopsX" : L""));
            std::ostringstream oss;
            oss << "{\"type\":\"tab_created\",\"id\":" << id
                << ",\"url\":\"" << JsonEscape(WideToUtf8(target_url)) << "\""
                << ",\"title\":\"" << JsonEscape(WideToUtf8(init_title)) << "\""
                << ",\"active\":" << (make_active ? "true" : "false") << "}";
            PostToChrome(oss.str());
        }

        if (defer_init) {
            EmitTabUpdate(*raw_tab);
            return;
        }

        if (make_active) {
            SwitchTab(id);
        }
        MaterializeTab(raw_tab, make_active);
    }

    static bool IsDangerousScheme(const std::wstring& low) {
        return low.starts_with(L"ms-msdt:") || low.starts_with(L"search-ms:") ||
               low.starts_with(L"search:") || low.starts_with(L"shell:") ||
               low.starts_with(L"vbscript:") || low.starts_with(L"jscript:") ||
               low.starts_with(L"ms-appinstaller:") || low.starts_with(L"ms-officecmd:") ||
               low.starts_with(L"ms-cxh:") || low.starts_with(L"ms-word:") ||
               low.starts_with(L"ms-excel:") || low.starts_with(L"ms-powerpoint:") ||
               low.starts_with(L"ms-access:") || low.starts_with(L"ms-visio:") ||
               low.starts_with(L"ms-settings:") || low.starts_with(L"msteams:") ||
               low.starts_with(L"ms-retail:") || low.starts_with(L"cmd:") ||
               low.starts_with(L"powershell:") || low.starts_with(L"wscript:") ||
               low.starts_with(L"cscript:") || low.starts_with(L"hcp:") ||
               low.starts_with(L"mhtml:") || low.starts_with(L"res:");
    }

    static bool IsRiskyDownloadName(const std::wstring& fname, std::wstring& out_ext, bool& out_double_ext, bool& out_rtlo) {
        out_double_ext = false;
        out_rtlo = false;
        for (wchar_t ch : fname) {
            if (ch == L'\u202E' || ch == L'\u202D' || ch == L'\u202A' || ch == L'\u202B' ||
                ch == L'\u202C' || (ch >= L'\u2066' && ch <= L'\u2069')) {
                out_rtlo = true;
                break;
            }
        }
        std::wstring ext = fs::path(fname).extension().wstring();
        for (auto& ch : ext) ch = static_cast<wchar_t>(std::towlower(ch));
        out_ext = ext;
        static const wchar_t* kRiskyExts[] = {
            L".exe", L".msi", L".msp", L".msix", L".msixbundle", L".appx", L".appxbundle",
            L".appinstaller", L".bat", L".cmd", L".ps1", L".psm1", L".vbs", L".vbe",
            L".wsf", L".wsh", L".hta", L".scr", L".pif", L".reg", L".com", L".js",
            L".jse", L".jar", L".dll", L".cpl", L".msc", L".lnk", L".url", L".scf",
            L".chm", L".iso", L".img", L".vhd", L".vhdx", L".inf", L".sct", L".xll",
            L".docm", L".xlsm", L".pptm", L".py", L".pyw", L".sh", L".gadget"
        };
        bool risky = out_rtlo;
        for (const wchar_t* k : kRiskyExts) {
            if (ext == k) { risky = true; break; }
        }
        if (risky && !ext.empty()) {
            std::wstring stem_ext = fs::path(fname).stem().extension().wstring();
            for (auto& ch : stem_ext) ch = static_cast<wchar_t>(std::towlower(ch));
            if (stem_ext == L".jpg" || stem_ext == L".jpeg" || stem_ext == L".png" || stem_ext == L".gif" ||
                stem_ext == L".pdf" || stem_ext == L".txt" || stem_ext == L".doc" || stem_ext == L".docx" ||
                stem_ext == L".xls" || stem_ext == L".xlsx" || stem_ext == L".mp3" || stem_ext == L".mp4" ||
                stem_ext == L".avi" || stem_ext == L".zip" || stem_ext == L".rar" || stem_ext == L".7z") {
                out_double_ext = true;
            }
        }
        return risky;
    }

    static void EnsureMarkOfTheWeb(const std::wstring& file_path) {
        std::wstring ext;
        bool dbl = false, rtlo = false;
        if (!IsRiskyDownloadName(fs::path(file_path).filename().wstring(), ext, dbl, rtlo)) return;
        std::wstring ads_path = file_path + L":Zone.Identifier";
        HANDLE h = CreateFileW(ads_path.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr,
                               CREATE_NEW, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return;
        static const char kZoneData[] = "[ZoneTransfer]\r\nZoneId=3\r\n";
        DWORD written = 0;
        WriteFile(h, kZoneData, static_cast<DWORD>(sizeof(kZoneData) - 1), &written, nullptr);
        CloseHandle(h);
    }

    void WireTabEvents(Tab* t) {
        int id = t->id;
        ApplyPluginsToWebView(t, false);

        auto* nav_start = MakeCallback<ICoreWebView2NavigationStartingEventHandler, ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs*>(IID_ICoreWebView2NavigationStartingEventHandler, [this, id](ICoreWebView2* wv, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab) return S_OK;
                LPWSTR uri = nullptr;
                std::wstring uri_w;
                if (SUCCEEDED(args->get_Uri(&uri)) && uri) {
                    uri_w = uri;
                    CoTaskMemFree(uri);
                }
                BOOL is_redir = FALSE;
                args->get_IsRedirected(&is_redir);
                {
                    std::wstring low = uri_w;
                    for (auto& ch : low) ch = static_cast<wchar_t>(std::towlower(ch));
                    if (IsDangerousScheme(low) ||
                        (is_redir && (low.starts_with(L"file:") || low.starts_with(L"https://aether.local") || low.starts_with(L"http://aether.local")))) {
                        args->put_Cancel(TRUE);
                        EmitEvent("toast", "\"text\":\"Заблокирован опасный переход\"");
                        return S_OK;
                    }
                }
                if (https_only && uri_w.starts_with(L"http://") &&
                    !uri_w.starts_with(L"http://localhost") &&
                    !uri_w.starts_with(L"http://127.0.0.1") &&
                    !uri_w.starts_with(L"http://[::1]")) {
                    args->put_Cancel(TRUE);
                    std::wstring https_uri = L"https://" + uri_w.substr(7);
                    wv->Navigate(https_uri.c_str());
                    return S_OK;
                }
                tab->loading = true;
                tab->suspended = false;
                tab->blocked_count = 0;
                if (!uri_w.empty()) tab->url = uri_w;
                EmitTabUpdate(*tab);
                return S_OK;
            });
        t->webview->add_NavigationStarting(nav_start, &t->nav_starting_tok);
        nav_start->Release();

        auto* nav_done = MakeCallback<ICoreWebView2NavigationCompletedEventHandler, ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs*>(IID_ICoreWebView2NavigationCompletedEventHandler, [this, id](ICoreWebView2* wv, ICoreWebView2NavigationCompletedEventArgs*) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab) return S_OK;
                tab->loading = false;
                BOOL back = FALSE, fwd = FALSE;
                wv->get_CanGoBack(&back);
                wv->get_CanGoForward(&fwd);
                tab->can_back = back != FALSE;
                tab->can_forward = fwd != FALSE;
                LPWSTR uri = nullptr;
                if (SUCCEEDED(wv->get_Source(&uri)) && uri) {
                    tab->url = uri;
                    CoTaskMemFree(uri);
                }
                LPWSTR title = nullptr;
                if (SUCCEEDED(wv->get_DocumentTitle(&title)) && title) {
                    if (tab->url == kNewTabUrl) tab->title = L"New Tab";
                    else if (wcslen(title) > 0) tab->title = title;
                    CoTaskMemFree(title);
                }
                EmitTabUpdate(*tab);
                // Apply per-domain saved zoom (internal pages stay locked at 1.0 for consistent UI)
                if (tab->controller && tab->url.starts_with(L"https://aether.local/")) {
                    if (std::abs(tab->zoom - 1.0) > 0.01) {
                        tab->zoom = 1.0;
                        tab->controller->put_ZoomFactor(1.0);
                        EmitTabUpdate(*tab);
                    }
                } else if (!tab->url.empty() && !tab->url.starts_with(L"https://aether.local/") && tab->controller) {
                    std::string host = ExtractHostUtf8(WideToUtf8(tab->url));
                    auto itz = host.empty() ? domain_zooms.end() : domain_zooms.find(host);
                    double wanted = (itz != domain_zooms.end()) ? itz->second : default_zoom;
                    if (std::abs(tab->zoom - wanted) > 0.01) {
                        tab->zoom = wanted;
                        tab->controller->put_ZoomFactor(wanted);
                        EmitTabUpdate(*tab);
                    }
                }
                // Record history if not internal or incognito mode, and persist session tabs.
                if (!is_incognito && tab->url != kNewTabUrl && !tab->url.starts_with(L"https://aether.local")) {
                    std::ostringstream oss;
                    oss << "{\"type\":\"history_add\",\"url\":\"" << JsonEscape(WideToUtf8(tab->url))
                        << "\",\"title\":\"" << JsonEscape(WideToUtf8(tab->title)) << "\"}";
                    PostToChrome(oss.str());
                }
                if (tab->auto_play_video && wv) {
                    tab->auto_play_video = false;
                    static constexpr wchar_t kAutoPlayVideoScript[] = LR"JS((() => {
                        if (window.__mopsxAutoPlayStarted) return;
                        window.__mopsxAutoPlayStarted = true;
                        let tries = 0;
                        const timer = setInterval(() => {
                            tries++;
                            const p = document.getElementById('movie_player');
                            const v = document.querySelector('video');
                            if (p) {
                                try { if (typeof p.unMute === 'function') p.unMute(); } catch (_) {}
                                try { if (typeof p.setVolume === 'function') p.setVolume(100); } catch (_) {}
                                try { if (typeof p.playVideo === 'function') p.playVideo(); } catch (_) {}
                            }
                            if (v) {
                                try { if (v.muted) v.muted = false; if (v.volume < 0.5) v.volume = 1; } catch (_) {}
                                if (v.paused) {
                                    try {
                                        const pr = v.play();
                                        if (pr && pr.catch) pr.catch(() => {
                                            const btn = document.querySelector('.ytp-large-play-button, .ytp-play-button');
                                            if (btn) btn.click();
                                        });
                                    } catch (_) {}
                                }
                                const unmuteBtn = document.querySelector('.ytp-unmute');
                                if (unmuteBtn && unmuteBtn.offsetParent !== null) {
                                    try { unmuteBtn.click(); } catch (_) {}
                                }
                            }
                            if ((v && !v.paused && !v.muted && v.readyState >= 2 && tries >= 5) || tries >= 50) {
                                clearInterval(timer);
                            }
                        }, 150);
                    })();)JS";
                    wv->ExecuteScript(kAutoPlayVideoScript, nullptr);
                }
                ScheduleSessionSave();
                return S_OK;
            });
        t->webview->add_NavigationCompleted(nav_done, &t->nav_completed_tok);
        nav_done->Release();

        auto* title_cb = MakeCallback<ICoreWebView2DocumentTitleChangedEventHandler, ICoreWebView2*, IUnknown*>(IID_ICoreWebView2DocumentTitleChangedEventHandler, [this, id](ICoreWebView2* wv, IUnknown*) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab) return S_OK;
                LPWSTR title = nullptr;
                if (SUCCEEDED(wv->get_DocumentTitle(&title)) && title) {
                    tab->title = (tab->url == kNewTabUrl) ? L"New Tab" : title;
                    CoTaskMemFree(title);
                }
                EmitTabUpdate(*tab);
                return S_OK;
            });
        t->webview->add_DocumentTitleChanged(title_cb, &t->title_tok);
        title_cb->Release();

        auto* src_cb = MakeCallback<ICoreWebView2SourceChangedEventHandler, ICoreWebView2*, ICoreWebView2SourceChangedEventArgs*>(IID_ICoreWebView2SourceChangedEventHandler, [this, id](ICoreWebView2* wv, ICoreWebView2SourceChangedEventArgs*) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab) return S_OK;
                LPWSTR uri = nullptr;
                if (SUCCEEDED(wv->get_Source(&uri)) && uri) {
                    tab->url = uri;
                    CoTaskMemFree(uri);
                }
                BOOL back = FALSE, fwd = FALSE;
                wv->get_CanGoBack(&back);
                wv->get_CanGoForward(&fwd);
                tab->can_back = back != FALSE;
                tab->can_forward = fwd != FALSE;
                EmitTabUpdate(*tab);
                return S_OK;
            });
        t->webview->add_SourceChanged(src_cb, &t->source_tok);
        src_cb->Release();

        auto* hist_cb = MakeCallback<ICoreWebView2HistoryChangedEventHandler, ICoreWebView2*, IUnknown*>(IID_ICoreWebView2HistoryChangedEventHandler, [this, id](ICoreWebView2* wv, IUnknown*) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab) return S_OK;
                BOOL back = FALSE, fwd = FALSE;
                wv->get_CanGoBack(&back);
                wv->get_CanGoForward(&fwd);
                tab->can_back = back != FALSE;
                tab->can_forward = fwd != FALSE;
                EmitTabUpdate(*tab);
                return S_OK;
            });
        t->webview->add_HistoryChanged(hist_cb, &t->history_tok);
        hist_cb->Release();

        // Zero-alloc ad/tracker blocker + targeted Client Hints (Sec-CH-UA) rebranding.
        auto* res_cb = MakeCallback<ICoreWebView2WebResourceRequestedEventHandler, ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs*>(IID_ICoreWebView2WebResourceRequestedEventHandler, [this, id](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* args) -> HRESULT {
                ICoreWebView2WebResourceRequest* req = nullptr;
                if (FAILED(args->get_Request(&req)) || !req) return S_OK;
                LPWSTR uri = nullptr;
                if (SUCCEEDED(req->get_Uri(&uri)) && uri) {
                    const std::wstring_view uv(uri);
                    if (uv.starts_with(L"https://aether.local/") || uv.starts_with(L"http://aether.local/")) {
                        CoTaskMemFree(uri);
                        req->Release();
                        return S_OK;
                    }
                    if (adblock.enabled() && adblock.should_block(uv)) {
                        CoTaskMemFree(uri);
                        ICoreWebView2WebResourceResponse* resp = nullptr;
                        if (SUCCEEDED(env->CreateWebResourceResponse(nullptr, 204, L"Blocked", L"", &resp)) && resp) {
                            args->put_Response(resp);
                            resp->Release();
                        }
                        if (Tab* tab = FindTab(id)) {
                            tab->blocked_count++;
                            total_blocked++;
                            if (tab->id == active_tab_id && (tab->blocked_count <= 5 || tab->blocked_count % 5 == 0)) {
                                EmitTabUpdate(*tab);
                            }
                        }
                        req->Release();
                        return S_OK;
                    }
                    CoTaskMemFree(uri);
                }

                // Only rewrite Sec-CH-UA on navigation/API requests, skipping images/fonts/media/scripts/CSS.
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
                if (SUCCEEDED(args->get_ResourceContext(&ctx)) &&
                    (ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT ||
                     ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST ||
                     ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH)) {
                    ICoreWebView2HttpRequestHeaders* hdrs = nullptr;
                    if (SUCCEEDED(req->get_Headers(&hdrs)) && hdrs) {
                        for (const wchar_t* hname : { L"Sec-CH-UA", L"Sec-CH-UA-Full-Version-List" }) {
                            LPWSTR hv = nullptr;
                            if (SUCCEEDED(hdrs->GetHeader(hname, &hv)) && hv) {
                                std::wstring v(hv);
                                CoTaskMemFree(hv);
                                size_t pos = 0;
                                bool changed = false;
                                while ((pos = v.find(L"Microsoft Edge", pos)) != std::wstring::npos) {
                                    v.replace(pos, 14, L"MopsX");
                                    pos += 5;
                                    changed = true;
                                }
                                if (changed) hdrs->SetHeader(hname, v.c_str());
                            }
                        }
                        hdrs->Release();
                    }
                }
                req->Release();
                return S_OK;
            });
        t->webview->add_WebResourceRequested(res_cb, &t->web_res_tok);
        res_cb->Release();

        // Anti-popup guard + open user-initiated target=_blank links in tabs.
        auto* newwin_cb = MakeCallback<ICoreWebView2NewWindowRequestedEventHandler, ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs*>(IID_ICoreWebView2NewWindowRequestedEventHandler, [this](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
                BOOL user_init = TRUE;
                args->get_IsUserInitiated(&user_init);
                LPWSTR uri = nullptr;
                if (SUCCEEDED(args->get_Uri(&uri)) && uri) {
                    std::wstring u(uri);
                    CoTaskMemFree(uri);
                    std::wstring low = u;
                    for (auto& ch : low) ch = static_cast<wchar_t>(std::towlower(ch));
                    args->put_Handled(TRUE);
                    if (!user_init || low.starts_with(L"javascript:") || low.starts_with(L"file:") ||
                        low.starts_with(L"https://aether.local") || low.starts_with(L"http://aether.local") ||
                        IsDangerousScheme(low)) {
                        EmitEvent("toast", "\"text\":\"Всплывающее окно заблокировано\"");
                        return S_OK;
                    }
                    CreateTab(u, true);
                }
                return S_OK;
            });
        t->webview->add_NewWindowRequested(newwin_cb, &t->new_win_tok);
        newwin_cb->Release();

        // Custom frosted context menu for web pages (keeps New Tab local menu untouched).
        ComPtr<ICoreWebView2_11> wv11;
        if (SUCCEEDED(t->webview->QueryInterface(IID_ICoreWebView2_11, reinterpret_cast<void**>(wv11.put()))) && wv11) {
            int ctx_tab_id = t->id;
            auto* ctx_cb = MakeCallback<ICoreWebView2ContextMenuRequestedEventHandler, ICoreWebView2*, ICoreWebView2ContextMenuRequestedEventArgs*>(
                IID_ICoreWebView2ContextMenuRequestedEventHandler,
                [this, ctx_tab_id](ICoreWebView2*, ICoreWebView2ContextMenuRequestedEventArgs* args) -> HRESULT {
                    Tab* cur = FindTab(ctx_tab_id);
                    if (!cur || !args) return S_OK;
                    if (cur->url.starts_with(L"https://aether.local/")) return S_OK;
                    ComPtr<ICoreWebView2ContextMenuTarget> target;
                    if (FAILED(args->get_ContextMenuTarget(target.put())) || !target) return S_OK;
                    POINT pt{};
                    args->get_Location(&pt);
                    COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND kind = COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_PAGE;
                    target->get_Kind(&kind);
                    BOOL editable = FALSE, has_link = FALSE, has_src = FALSE, has_sel = FALSE;
                    target->get_IsEditable(&editable);
                    target->get_HasLinkUri(&has_link);
                    target->get_HasSourceUri(&has_src);
                    target->get_HasSelection(&has_sel);
                    std::wstring link_w, src_w, sel_w;
                    LPWSTR tmp = nullptr;
                    if (has_link && SUCCEEDED(target->get_LinkUri(&tmp)) && tmp) { link_w = tmp; CoTaskMemFree(tmp); tmp = nullptr; }
                    if (has_src && SUCCEEDED(target->get_SourceUri(&tmp)) && tmp) { src_w = tmp; CoTaskMemFree(tmp); tmp = nullptr; }
                    if (has_sel && SUCCEEDED(target->get_SelectionText(&tmp)) && tmp) { sel_w = tmp; CoTaskMemFree(tmp); tmp = nullptr; }
                    if (sel_w.size() > 600) sel_w.resize(600);
                    BOOL can_back = FALSE, can_fwd = FALSE;
                    if (cur->webview) {
                        cur->webview->get_CanGoBack(&can_back);
                        cur->webview->get_CanGoForward(&can_fwd);
                    }
                    double s = GetDpiScale();
                    if (s <= 0.01) s = 1.0;
                    int cx = (content_rect_css.valid ? content_rect_css.x : 0) + static_cast<int>(std::lround(pt.x / s));
                    int cy = (content_rect_css.valid ? content_rect_css.y : 0) + static_cast<int>(std::lround(pt.y / s));
                    const char* kind_str = "page";
                    if (kind == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_IMAGE) kind_str = "image";
                    else if (kind == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_SELECTED_TEXT) kind_str = "text";
                    else if (kind == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_AUDIO) kind_str = "audio";
                    else if (kind == COREWEBVIEW2_CONTEXT_MENU_TARGET_KIND_VIDEO) kind_str = "video";

                    args->put_Handled(TRUE);
                    std::ostringstream ev;
                    ev << "\"x\":" << cx << ",\"y\":" << cy
                       << ",\"kind\":\"" << kind_str << "\""
                       << ",\"editable\":" << (editable ? "true" : "false")
                       << ",\"canBack\":" << (can_back ? "true" : "false")
                       << ",\"canForward\":" << (can_fwd ? "true" : "false")
                       << ",\"linkUrl\":\"" << JsonEscape(WideToUtf8(link_w)) << "\""
                       << ",\"srcUrl\":\"" << JsonEscape(WideToUtf8(src_w)) << "\""
                       << ",\"selection\":\"" << JsonEscape(WideToUtf8(sel_w)) << "\""
                       << ",\"pageUrl\":\"" << JsonEscape(WideToUtf8(cur->url)) << "\"";
                    EmitEvent("page_context_menu", ev.str());
                    return S_OK;
                });
            wv11->add_ContextMenuRequested(ctx_cb, &t->ctx_menu_tok);
            ctx_cb->Release();
        }

        // Site permission guard (blocks silent clipboard/fonts/file access; prompts cleanly for HTTPS camera/mic/geo).
        auto* perm_cb = MakeCallback<ICoreWebView2PermissionRequestedEventHandler, ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs*>(IID_ICoreWebView2PermissionRequestedEventHandler, [this](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* args) -> HRESULT {
                COREWEBVIEW2_PERMISSION_KIND kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                args->get_PermissionKind(&kind);
                LPWSTR uri_w = nullptr;
                std::wstring origin;
                if (SUCCEEDED(args->get_Uri(&uri_w)) && uri_w) {
                    origin = uri_w;
                    CoTaskMemFree(uri_w);
                }
                bool is_local = origin.starts_with(L"https://aether.local/");
                bool is_secure = origin.starts_with(L"https://") || origin.starts_with(L"http://localhost") || origin.starts_with(L"http://127.0.0.1");
                if (is_local || kind == COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY) {
                    args->put_State(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                    return S_OK;
                }
                if (kind == COREWEBVIEW2_PERMISSION_KIND_LOCAL_NETWORK || kind == COREWEBVIEW2_PERMISSION_KIND_LOOPBACK_NETWORK) {
                    bool allow_local = origin.starts_with(L"http://localhost") || origin.starts_with(L"http://127.0.0.1") || origin.starts_with(L"https://localhost");
                    args->put_State(allow_local ? COREWEBVIEW2_PERMISSION_STATE_ALLOW : COREWEBVIEW2_PERMISSION_STATE_DENY);
                    return S_OK;
                }
                if (!is_secure ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_FILE_READ_WRITE ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS ||
                    kind == COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION) {
                    args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
                    return S_OK;
                }
                const wchar_t* what = L"специальный доступ";
                if (kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE) what = L"микрофон";
                else if (kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA) what = L"камера";
                else if (kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION) what = L"геолокация";
                else if (kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS) what = L"уведомления";
                std::string host = ExtractHostUtf8(WideToUtf8(origin));
                std::string pkey = host + "|" + std::to_string(static_cast<int>(kind));
                if (auto it = session_perms.find(pkey); it != session_perms.end()) {
                    args->put_State(it->second ? COREWEBVIEW2_PERMISSION_STATE_ALLOW : COREWEBVIEW2_PERMISSION_STATE_DENY);
                    return S_OK;
                }
                std::string body_u8 = "Запрашивает доступ: " + WideToUtf8(what) + ". Разрешить на эту сессию?";
                std::string meta_u8 = "\"sub\":\"" + JsonEscape(host) + "\"";
                ComPtr<ICoreWebView2Deferral> def;
                args->GetDeferral(def.put());
                ComPtr<ICoreWebView2PermissionRequestedEventArgs> args_keep;
                args_keep.reset(args);
                args_keep->AddRef();
                RequestGlassConfirm(
                    "perm",
                    "Запрос доступа",
                    body_u8,
                    "Разрешить",
                    "Запретить",
                    [this, pkey, args_keep, def](bool allow) {
                        session_perms[pkey] = allow;
                        if (args_keep) {
                            args_keep->put_State(allow ? COREWEBVIEW2_PERMISSION_STATE_ALLOW : COREWEBVIEW2_PERMISSION_STATE_DENY);
                        }
                        if (def) def->Complete();
                    },
                    meta_u8);
                return S_OK;
            });
        t->webview->add_PermissionRequested(perm_cb, &t->perm_tok);
        perm_cb->Release();

        // Receive messages from our local New Tab page (`https://aether.local/newtab.html`).
        auto* nt_msg = MakeCallback<ICoreWebView2WebMessageReceivedEventHandler, ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs*>(IID_ICoreWebView2WebMessageReceivedEventHandler, [this, id](ICoreWebView2* wv, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                LPWSTR src = nullptr;
                LPWSTR frame_src = nullptr;
                bool is_local = false;
                auto is_trusted_local = [](const std::wstring& u) {
                    return u == L"https://aether.local/newtab.html" ||
                           u.starts_with(L"https://aether.local/newtab.html?") ||
                           u.starts_with(L"https://aether.local/newtab.html#") ||
                           u == L"https://aether.local/settings.html" ||
                           u.starts_with(L"https://aether.local/settings.html?") ||
                           u.starts_with(L"https://aether.local/settings.html#");
                };
                if (SUCCEEDED(wv->get_Source(&src)) && src) {
                    is_local = is_trusted_local(src);
                    CoTaskMemFree(src);
                }
                if (is_local && SUCCEEDED(args->get_Source(&frame_src)) && frame_src) {
                    is_local = is_trusted_local(frame_src);
                    CoTaskMemFree(frame_src);
                } else {
                    is_local = false;
                }
                if (!is_local) return S_OK;
                LPWSTR json_w = nullptr;
                if (SUCCEEDED(args->get_WebMessageAsJson(&json_w)) && json_w) {
                    std::string j = WideToUtf8(json_w);
                    CoTaskMemFree(json_w);
                    std::string action = JsonGetString(j, "action");
                    if (action == "nav_go") {
                        Tab* tab = FindTab(id);
                        if (tab) {
                            std::wstring target = ResolveInputToUrl(JsonGetString(j, "url"));
                            tab->url = target;
                            tab->webview->Navigate(target.c_str());
                        }
                    } else if (action == "newtab_stats") {
                        int sleeping = 0;
                        for (auto& pt : tabs) if (pt->suspended) sleeping++;
                        std::ostringstream oss;
                        oss << "{\"type\":\"stats\",\"totalBlocked\":" << total_blocked
                            << ",\"tabs\":" << tabs.size()
                            << ",\"sleeping\":" << sleeping
                            << ",\"theme\":\"" << JsonEscape(current_theme) << "\""
                            << ",\"winterMode\":" << (winter_mode ? "true" : "false")
                            << ",\"searchEngine\":\"" << JsonEscape(search_engine) << "\""
                            << ",\"shield\":" << (adblock.enabled() ? "true" : "false") << "}";
                        wv->PostWebMessageAsJson(Utf8ToWide(oss.str()).c_str());
                    } else if (action == "settings_get") {
                        std::string extra = LoadStateFile();
                        std::ostringstream oss;
                        oss << "{\"type\":\"settings_state\""
                            << ",\"theme\":\"" << JsonEscape(current_theme) << "\""
                            << ",\"winterMode\":" << (winter_mode ? "true" : "false")
                            << ",\"searchEngine\":\"" << JsonEscape(search_engine) << "\""
                            << ",\"homeUrl\":\"" << JsonEscape(home_url) << "\""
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
                            << ",\"isDefaultBrowser\":" << (IsDefaultBrowser() ? "true" : "false")
                            << ",\"openSection\":\"" << JsonEscape(pending_settings_section) << "\""
                            << ",\"appVersion\":\"" << kAppVersion << "\""
                            << ",\"uiLang\":\"" << JsonEscape(ui_lang) << "\""
                            << ",\"updateUrl\":\"" << JsonEscape(update_feed_url) << "\""
                            << ",\"autoUpdateOnLaunch\":" << (auto_update_on_launch ? "true" : "false")
                            << ",\"plugins\":" << plugins_json
                            << ",\"uiState\":" << extra
                            << "}";
                        pending_settings_section.clear();
                        wv->PostWebMessageAsJson(Utf8ToWide(oss.str()).c_str());
                    } else if (action == "settings_update") {
                        std::string k = JsonGetString(j, "key");
                        if (k == "theme") {
                            std::string v = JsonGetString(j, "value");
                            if (!v.empty()) {
                                current_theme = (v == "newyear" ? "obsidian" : v);
                                SaveSessionAndSettingsSync();
                                RefreshPluginsOnAllTabs();
                                std::string ev = "{\"type\":\"theme_changed\",\"theme\":\"" + JsonEscape(current_theme) + "\",\"clearCustomBg\":true}";
                                PostToChrome(ev);
                                BroadcastToLocalPages(ev);
                            }
                        } else if (k == "winterMode") {
                            winter_mode = JsonGetBool(j, "value", false);
                            SaveSessionAndSettingsSync();
                            RefreshPluginsOnAllTabs();
                            std::string ev = std::string("{\"type\":\"winter_mode_changed\",\"enabled\":") + (winter_mode ? "true" : "false") + "}";
                            PostToChrome(ev);
                            BroadcastToLocalPages(ev);
                        } else if (k == "uiLang") {
                            std::string v = JsonGetString(j, "value");
                            if (!v.empty()) {
                                ui_lang = v;
                                std::string ev = "{\"type\":\"lang_changed\",\"lang\":\"" + JsonEscape(ui_lang) + "\"}";
                                PostToChrome(ev);
                                BroadcastToLocalPages(ev);
                            }
                        } else if (k == "searchEngine") {
                            std::string v = JsonGetString(j, "value");
                            if (!v.empty()) {
                                search_engine = v;
                                std::string sev = "{\"type\":\"setting_sync\",\"key\":\"searchEngine\",\"value\":\"" + JsonEscape(v) + "\"}";
                                PostToChrome(sev);
                                BroadcastToLocalPages(sev);
                            }
                        } else if (k == "updateUrl") {
                            update_feed_url = Trim(JsonGetString(j, "value"));
                            update_last_notified_id.clear();
                            update_dismissed_id.clear();
                            TriggerUpdateCheck(false);
                        } else if (k == "autoUpdateOnLaunch") {
                            auto_update_on_launch = JsonGetBool(j, "value", false);
                            std::string sev = std::string("{\"type\":\"setting_sync\",\"key\":\"autoUpdateOnLaunch\",\"value\":") + (auto_update_on_launch ? "true" : "false") + "}";
                            PostToChrome(sev);
                            BroadcastToLocalPages(sev);
                        } else if (k == "homeUrl") {
                            home_url = JsonGetString(j, "value");
                            if (home_url.empty()) home_url = "aether://newtab";
                        } else if (k == "restoreSession") {
                            restore_session = JsonGetBool(j, "value", true);
                        } else if (k == "verticalTabs") {
                            bool b = JsonGetBool(j, "value", false);
                            PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"verticalTabs\",\"value\":") + (b ? "true" : "false") + "}");
                        } else if (k == "showBookmarksBar") {
                            bool b = JsonGetBool(j, "value", true);
                            PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"showBookmarksBar\",\"value\":") + (b ? "true" : "false") + "}");
                        } else if (k == "shield") {
                            bool b = JsonGetBool(j, "value", true);
                            adblock.set_enabled(b);
                            EmitEvent("shield_state", std::string("\"enabled\":") + (b ? "true" : "false") +
                                                      ",\"totalBlocked\":" + std::to_string(total_blocked));
                        } else if (k == "trackingLevel") {
                            tracking_level = std::clamp(JsonGetInt(j, "value", 2), 0, 3);
                            for (auto& pt : tabs) {
                                if (pt->webview) ApplyTrackingPrevention(pt->webview.get());
                            }
                        } else if (k == "defaultZoom") {
                            default_zoom = std::clamp(JsonGetDouble(j, "value", 1.0), 0.5, 2.0);
                            if (auto* act = ActiveTab()) SetTabZoom(act, default_zoom);
                        } else if (k == "httpsOnly") {
                            https_only = JsonGetBool(j, "value", false);
                            PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"httpsOnly\",\"value\":") + (https_only ? "true" : "false") + "}");
                        } else if (k == "clearOnExit") {
                            clear_on_exit = JsonGetBool(j, "value", false);
                            PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"clearOnExit\",\"value\":") + (clear_on_exit ? "true" : "false") + "}");
                        } else if (k == "alwaysOnTop") {
                            always_on_top = JsonGetBool(j, "value", false);
                            SetAlwaysOnTop(always_on_top);
                            PostToChrome(std::string("{\"type\":\"setting_sync\",\"key\":\"alwaysOnTop\",\"value\":") + (always_on_top ? "true" : "false") + "}");
                        } else if (k == "autoSleep") {
                            auto_sleep_minutes = std::max(0, JsonGetInt(j, "value", 5));
                        } else if (k == "prewarm") {
                            prewarm_enabled = JsonGetBool(j, "value", true);
                            if (!prewarm_enabled && spare_tab) {
                                if (spare_tab->controller) spare_tab->controller->Close();
                                spare_tab.reset();
                            } else if (prewarm_enabled && !spare_tab) {
                                SetTimer(hwnd, kTimerPrewarm, 300, nullptr);
                            }
                        }
                        SaveSessionAndSettingsSync();
                    } else if (action == "settings_action") {
                        std::string cmd = JsonGetString(j, "cmd");
                        if (cmd == "suspend_others") {
                            for (auto& pt : tabs) {
                                if (pt->id != active_tab_id && !pt->pinned && !pt->audio_playing) SuspendTab(pt.get());
                            }
                            EmitEvent("toast", "\"text\":\"Фоновые вкладки усыплены\"");
                        } else if (cmd == "clear_cache") {
                            if (auto* act = ActiveTab(); act && act->webview) {
                                act->webview->ExecuteScript(L"caches.keys().then(ks=>ks.forEach(k=>caches.delete(k)))", nullptr);
                            }
                            EmitEvent("toast", "\"text\":\"Кэш очищен\"");
                        } else if (cmd == "clear_history") {
                            PostToChrome("{\"type\":\"clear_history_cmd\"}");
                            EmitEvent("toast", "\"text\":\"История очищена\"");
                        } else if (cmd == "clear_site_data") {
                            ClearAllSiteData();
                        } else if (cmd == "open_downloads") {
                            wchar_t* dl = nullptr;
                            if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Downloads, 0, nullptr, &dl)) && dl) {
                                ShellExecuteW(hwnd, L"open", dl, nullptr, nullptr, SW_SHOWNORMAL);
                                CoTaskMemFree(dl);
                            }
                        } else if (cmd == "devtools") {
                            if (auto* act = ActiveTab(); act && act->webview) act->webview->OpenDevToolsWindow();
                        } else if (cmd == "set_default_browser") {
                            OpenDefaultBrowserSettings();
                        }
                    } else if (action == "nt_layout_sync") {
                        PostToChrome("{\"type\":\"nt_layout_changed\"}");
                        BroadcastToLocalPages("{\"type\":\"nt_layout_changed\"}");
                    } else if (action == "open_newtab") {
                        if (auto* act = ActiveTab(); act && act->url == kNewTabUrl && act->webview) {
                            act->webview->PostWebMessageAsJson(L"{\"type\":\"nt_enter_edit\"}");
                        } else {
                            CreateTab(kNewTabUrl, true);
                        }
                    } else if (action == "plugins_get") {
                        std::string ev = "{\"type\":\"plugins_state\",\"plugins\":" + plugins_json + "}";
                        wv->PostWebMessageAsJson(Utf8ToWide(ev).c_str());
                    } else if (action == "plugins_save") {
                        std::string pj = JsonGetString(j, "pluginsJson");
                        SavePluginsRaw(pj);
                    } else if (action == "plugins_reset") {
                        SavePluginsRaw(DefaultPluginsJson());
                        EmitEvent("toast", "\"text\":\"Плагины очищены\"");
                    } else if (action == "ext_list") {
                        EmitNativeExtensions(wv);
                    } else if (action == "ext_add_folder") {
                        PickAndAddNativeExtension(wv);
                    } else if (action == "ext_add_path") {
                        AddNativeExtensionFromPath(Utf8ToWide(JsonGetString(j, "path")), wv);
                    } else if (action == "ext_install_store") {
                        InstallExtensionFromStoreAsync(JsonGetString(j, "input"));
                    } else if (action == "ext_scan_browsers") {
                        ScanBrowserExtensions(wv);
                    } else if (action == "ext_toggle") {
                        ToggleNativeExtension(JsonGetString(j, "id"), JsonGetBool(j, "enabled", true), wv);
                    } else if (action == "ext_remove") {
                        RemoveNativeExtension(JsonGetString(j, "id"), wv);
                    } else if (action == "ext_open_popup") {
                        OpenNativeExtensionPopup(JsonGetString(j, "id"));
                    } else if (action == "update_check_now") {
                        std::string u = Trim(JsonGetString(j, "url"));
                        if (!u.empty()) {
                            update_feed_url = u;
                            SaveSessionAndSettingsSync();
                        }
                        TriggerUpdateCheck(true);
                    } else if (action == "import_browser") {
                        ImportFromBrowser(JsonGetString(j, "source"));
                    } else if (action == "import_firefox_full") {
                        ImportFirefoxFullWithConsent();
                    } else if (action == "import_bookmarks_raw") {
                        std::string bms_json = JsonGetString(j, "bookmarksJson");
                        if (!bms_json.empty() && bms_json.front() == '[') {
                            PostToChrome("{\"type\":\"imported_data\",\"source\":\"HTML-файл\",\"profiles\":1,\"bookmarks\":" + bms_json + ",\"history\":[],\"topSites\":[]}");
                        }
                    } else if (action == "backup_export_get") {
                        std::string st_raw = LoadStateFile();
                        if (st_raw.empty() || st_raw.front() != '{') st_raw = "{}";
                        std::string sess_raw = !session_file.empty() ? ReadFileUtf8(session_file) : "";
                        if (sess_raw.empty() || sess_raw.front() != '{') sess_raw = "{}";
                        std::string pl_raw = (!plugins_json.empty() && plugins_json.front() == '[') ? plugins_json : "[]";
                        std::ostringstream oss;
                        oss << "{\"type\":\"backup_native_state\",\"state\":" << st_raw
                            << ",\"session\":" << sess_raw
                            << ",\"plugins\":" << pl_raw << "}";
                        wv->PostWebMessageAsJson(Utf8ToWide(oss.str()).c_str());
                    } else if (action == "backup_import_apply") {
                        std::string st_raw = Trim(JsonGetString(j, "stateJson"));
                        std::string sess_raw = Trim(JsonGetString(j, "sessionJson"));
                        std::string pl_raw = Trim(JsonGetString(j, "pluginsJson"));
                        int restored_parts = 0;
                        if (!st_raw.empty() && st_raw.front() == '{' && st_raw.back() == '}') {
                            SaveStateFile(st_raw);
                            restored_parts++;
                            PostToChrome("{\"type\":\"state_reloaded\",\"data\":" + st_raw + "}");
                        }
                        if (!pl_raw.empty() && pl_raw.front() == '[' && pl_raw.back() == ']') {
                            SavePluginsRaw(pl_raw);
                            restored_parts++;
                        }
                        if (!sess_raw.empty() && sess_raw.front() == '{' && sess_raw.back() == '}' && !session_file.empty()) {
                            WriteFileAtomic(session_file, sess_raw);
                            restored_parts++;
                        }
                        PostToChrome("{\"type\":\"nt_layout_changed\"}");
                        BroadcastToLocalPages("{\"type\":\"nt_layout_changed\"}");
                        EmitEvent("toast", "\"text\":\"Профиль восстановлен (разделов: " + std::to_string(restored_parts) + ")\"");
                    } else if (action == "media_query") {
                        HandleMediaQuery(id);
                    } else if (action == "media_cmd") {
                        HandleMediaCmd(id, j);
                    } else if (action == "set_theme_from_page") {
                        std::string th = JsonGetString(j, "theme");
                        if (!th.empty()) {
                            current_theme = (th == "newyear" ? "obsidian" : th);
                            SaveSessionAndSettingsSync();
                            RefreshPluginsOnAllTabs();
                            std::string ev = "{\"type\":\"theme_changed\",\"theme\":\"" + JsonEscape(current_theme) + "\",\"clearCustomBg\":true}";
                            PostToChrome(ev);
                            BroadcastToLocalPages(ev);
                        }
                    }
                }
                return S_OK;
            });
        EventRegistrationToken nt_tok{};
        t->webview->add_WebMessageReceived(nt_msg, &nt_tok);
        nt_msg->Release();

        if (t->webview15) {
            auto* fav_cb = MakeCallback<ICoreWebView2FaviconChangedEventHandler, ICoreWebView2*, IUnknown*>(IID_ICoreWebView2FaviconChangedEventHandler, [this, id](ICoreWebView2*, IUnknown*) -> HRESULT {
                    Tab* tab = FindTab(id);
                    if (!tab || !tab->webview15) return S_OK;
                    LPWSTR fav = nullptr;
                    if (SUCCEEDED(tab->webview15->get_FaviconUri(&fav)) && fav) {
                        tab->favicon = fav;
                        CoTaskMemFree(fav);
                        EmitTabUpdate(*tab);
                    }
                    return S_OK;
                });
            t->webview15->add_FaviconChanged(fav_cb, &t->favicon_tok);
            fav_cb->Release();
        }

        if (t->webview8) {
            auto* aud_cb = MakeCallback<ICoreWebView2IsDocumentPlayingAudioChangedEventHandler, ICoreWebView2*, IUnknown*>(IID_ICoreWebView2IsDocumentPlayingAudioChangedEventHandler, [this, id](ICoreWebView2*, IUnknown*) -> HRESULT {
                    Tab* tab = FindTab(id);
                    if (!tab || !tab->webview8) return S_OK;
                    BOOL playing = FALSE;
                    tab->webview8->get_IsDocumentPlayingAudio(&playing);
                    tab->audio_playing = playing != FALSE;
                    EmitTabUpdate(*tab);
                    return S_OK;
                });
            t->webview8->add_IsDocumentPlayingAudioChanged(aud_cb, &t->audio_tok);
            aud_cb->Release();
        }

        if (t->webview4) {
            auto* dl_cb = MakeCallback<ICoreWebView2DownloadStartingEventHandler, ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs*>(IID_ICoreWebView2DownloadStartingEventHandler, [this](ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs* args) -> HRESULT {
                    ICoreWebView2DownloadOperation* raw_op = nullptr;
                    if (FAILED(args->get_DownloadOperation(&raw_op)) || !raw_op) return S_OK;

                    ComPtr<ICoreWebView2Deferral> deferral;
                    args->GetDeferral(deferral.put());

                    auto finalize_dl = [this](ICoreWebView2DownloadStartingEventArgs* dl_args, ICoreWebView2DownloadOperation* op_ptr, ICoreWebView2Deferral* def_ptr) {
                        dl_args->put_Handled(TRUE); // Hide slow native Edge bubble; show our instant minimal downloads popup!
                        auto entry = std::make_unique<DownloadEntry>();
                        entry->id = next_dl_id++;
                        op_ptr->AddRef();
                        entry->op.reset(op_ptr);
                        entry->speed_tick_ms = GetTickCount64();
                        entry->last_emit_ms = entry->speed_tick_ms;

                        int dl_id = entry->id;
                        DownloadEntry* d_ptr = entry.get();
                        downloads.push_back(std::move(entry));

                        auto* bytes_cb = MakeCallback<ICoreWebView2BytesReceivedChangedEventHandler, ICoreWebView2DownloadOperation*, IUnknown*>(IID_ICoreWebView2BytesReceivedChangedEventHandler, [this, dl_id](ICoreWebView2DownloadOperation*, IUnknown*) -> HRESULT {
                                if (DownloadEntry* d = FindDownload(dl_id)) {
                                    SyncDownloadFromOp(d, false);
                                }
                                return S_OK;
                            });
                        op_ptr->add_BytesReceivedChanged(bytes_cb, &d_ptr->bytes_tok);
                        bytes_cb->Release();

                        auto* state_cb = MakeCallback<ICoreWebView2StateChangedEventHandler, ICoreWebView2DownloadOperation*, IUnknown*>(IID_ICoreWebView2StateChangedEventHandler, [this, dl_id](ICoreWebView2DownloadOperation*, IUnknown*) -> HRESULT {
                                if (DownloadEntry* d = FindDownload(dl_id)) {
                                    SyncDownloadFromOp(d, true);
                                }
                                return S_OK;
                            });
                        op_ptr->add_StateChanged(state_cb, &d_ptr->state_tok);
                        state_cb->Release();

                        SyncDownloadFromOp(d_ptr, false, true);
                        if (def_ptr) def_ptr->Complete();

                        EmitDownloadUpdate(*d_ptr, true);
                        if (hwnd && HasActiveDownloads()) {
                            SetTimer(hwnd, kTimerDownloadPoll, 350, nullptr);
                        }
                    };

                    LPWSTR chk_path = nullptr;
                    std::wstring fname;
                    std::wstring ext_w;
                    bool risky = false;
                    bool dbl_ext = false;
                    bool has_rtlo = false;
                    if (SUCCEEDED(args->get_ResultFilePath(&chk_path)) && chk_path) {
                        fname = fs::path(chk_path).filename().wstring();
                        CoTaskMemFree(chk_path);
                        risky = IsRiskyDownloadName(fname, ext_w, dbl_ext, has_rtlo);
                    }
                    if (risky) {
                        std::string dl_uri_u8;
                        LPWSTR dl_uri_w = nullptr;
                        if (SUCCEEDED(raw_op->get_Uri(&dl_uri_w)) && dl_uri_w) {
                            dl_uri_u8 = WideToUtf8(dl_uri_w);
                            CoTaskMemFree(dl_uri_w);
                        }
                        auto to_lower_ascii = [](std::string s) {
                            for (char& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
                            return s;
                        };
                        std::string dl_uri_low = to_lower_ascii(dl_uri_u8);
                        std::string dl_host;
                        if (dl_uri_low.starts_with("http://") || dl_uri_low.starts_with("https://")) {
                            dl_host = ExtractHostUtf8(dl_uri_u8);
                        }
                        std::string tab_url_low;
                        if (auto* act = ActiveTab()) {
                            tab_url_low = to_lower_ascii(WideToUtf8(act->url));
                        }
                        std::string fname_u8 = WideToUtf8(fname);
                        std::string fname_low = to_lower_ascii(fname_u8);
                        bool from_official_mopsx =
                            !dbl_ext && !has_rtlo &&
                            dl_uri_low.starts_with("https://") &&
                            (dl_uri_low.find("github.com/mrmops020114-commits/mopsx-browser/") != std::string::npos ||
                             dl_uri_low.find("raw.githubusercontent.com/mrmops020114-commits/mopsx-browser/") != std::string::npos ||
                             ((dl_host == "objects.githubusercontent.com" ||
                               dl_host == "release-assets.githubusercontent.com" ||
                               dl_host == "github-releases.githubusercontent.com") &&
                              tab_url_low.find("github.com/mrmops020114-commits/mopsx-browser") != std::string::npos &&
                              fname_low.starts_with("mopsx")));
                        if (from_official_mopsx) {
                            finalize_dl(args, raw_op, deferral.get());
                            raw_op->Release();
                            return S_OK;
                        }
                        std::string ext_badge = WideToUtf8(ext_w);
                        if (!ext_badge.empty() && ext_badge[0] == '.') ext_badge.erase(0, 1);
                        for (char& c : ext_badge) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
                        std::string sub_label = !dl_host.empty()
                            ? dl_host
                            : (dl_uri_low.starts_with("data:") || dl_uri_low.starts_with("blob:")
                                ? "Локальная страница"
                                : "Неизвестный источник");
                        std::string body_u8 = has_rtlo
                            ? "ВНИМАНИЕ: в имени файла скрытые символы подмены расширения (RTLO)! Это частый признак вируса."
                            : (dbl_ext
                                ? "ВНИМАНИЕ: двойное расширение! Файл маскируется под документ/картинку, но является программой или скриптом."
                                : "Браузер не проверяет исполняемые файлы, скрипты, ярлыки и образы дисков. Скачивайте, только если полностью доверяете сайту.");
                        std::string meta_u8 = "\"sub\":\"" + JsonEscape(sub_label) + "\""
                            + ",\"file\":\"" + JsonEscape(fname_u8) + "\""
                            + ",\"ext\":\"" + JsonEscape(ext_badge) + "\"";
                        ComPtr<ICoreWebView2DownloadStartingEventArgs> args_keep;
                        args_keep.reset(args);
                        args_keep->AddRef();
                        ComPtr<ICoreWebView2DownloadOperation> op_keep;
                        op_keep.reset(raw_op);
                        RequestGlassConfirm(
                            "warn",
                            "Скачивание файла",
                            body_u8,
                            "Скачать",
                            "Отмена",
                            [this, args_keep, op_keep, deferral, finalize_dl](bool allow) {
                                if (!allow) {
                                    if (args_keep) {
                                        args_keep->put_Cancel(TRUE);
                                        args_keep->put_Handled(TRUE);
                                    }
                                    if (deferral) deferral->Complete();
                                    EmitEvent("toast", "\"text\":\"Загрузка отменена\"");
                                    return;
                                }
                                finalize_dl(args_keep.get(), op_keep.get(), deferral.get());
                            },
                            meta_u8);
                        return S_OK;
                    }
                    finalize_dl(args, raw_op, deferral.get());
                    raw_op->Release();
                    return S_OK;
                });
            t->webview4->add_DownloadStarting(dl_cb, &t->download_tok);
            dl_cb->Release();
        }

        auto* fs_cb = MakeCallback<ICoreWebView2ContainsFullScreenElementChangedEventHandler, ICoreWebView2*, IUnknown*>(IID_ICoreWebView2ContainsFullScreenElementChangedEventHandler, [this](ICoreWebView2* wv, IUnknown*) -> HRESULT {
                BOOL fs = FALSE;
                wv->get_ContainsFullScreenElement(&fs);
                SetFullscreen(fs != FALSE);
                return S_OK;
            });
        t->webview->add_ContainsFullScreenElementChanged(fs_cb, &t->fullscreen_tok);
        fs_cb->Release();

        auto* accel_cb = MakeCallback<ICoreWebView2AcceleratorKeyPressedEventHandler, ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs*>(IID_ICoreWebView2AcceleratorKeyPressedEventHandler, [this](ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* args) -> HRESULT {
                return HandleAccelerator(args);
            });
        t->controller->add_AcceleratorKeyPressed(accel_cb, &t->accel_tok);
        accel_cb->Release();
    }

    HRESULT HandleAccelerator(ICoreWebView2AcceleratorKeyPressedEventArgs* args) {
        COREWEBVIEW2_KEY_EVENT_KIND kind{};
        args->get_KeyEventKind(&kind);
        if (kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN) {
            return S_OK;
        }
        UINT vk = 0;
        args->get_VirtualKey(&vk);
        bool ctrl = (GetKeyState(VK_CONTROL) & 0x8000) != 0;
        bool shift = (GetKeyState(VK_SHIFT) & 0x8000) != 0;
        bool alt = (GetKeyState(VK_MENU) & 0x8000) != 0;

        if (ctrl && shift && !alt && vk == 'N') {
            args->put_Handled(TRUE);
            LaunchIncognitoWindow();
            return S_OK;
        }
        if (ctrl && shift && !alt && vk == 'T') {
            args->put_Handled(TRUE);
            ReopenClosedTab();
            return S_OK;
        }
        if (ctrl && !shift && !alt && vk == 'Z') {
            if (skip_ctrl_z_count.load() > 0) {
                skip_ctrl_z_count.fetch_sub(1);
                return S_OK;
            }
            Tab* act = ActiveTab();
            if (act && act->url.starts_with(L"https://aether.local/")) {
                if (!closed_tabs_stack.empty()) {
                    args->put_Handled(TRUE);
                    ReopenClosedTab();
                    return S_OK;
                }
            } else if (act && act->webview && !closed_tabs_stack.empty()) {
                args->put_Handled(TRUE);
                auto* cb = MakeCallback<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
                    IID_ICoreWebView2ExecuteScriptCompletedHandler,
                    [this](HRESULT hr, LPCWSTR result) -> HRESULT {
                        std::wstring r = (SUCCEEDED(hr) && result) ? result : L"false";
                        if (r == L"true") {
                            ReopenClosedTab();
                        } else {
                            skip_ctrl_z_count.fetch_add(1);
                            INPUT in[4]{};
                            in[0].type = INPUT_KEYBOARD; in[0].ki.wVk = VK_CONTROL;
                            in[1].type = INPUT_KEYBOARD; in[1].ki.wVk = 'Z';
                            in[2].type = INPUT_KEYBOARD; in[2].ki.wVk = 'Z'; in[2].ki.dwFlags = KEYEVENTF_KEYUP;
                            in[3].type = INPUT_KEYBOARD; in[3].ki.wVk = VK_CONTROL; in[3].ki.dwFlags = KEYEVENTF_KEYUP;
                            SendInput(4, in, sizeof(INPUT));
                        }
                        return S_OK;
                    });
                act->webview->ExecuteScript(
                    L"(() => { const a = document.activeElement; if (!a) return true; const t = (a.tagName || '').toUpperCase(); return !(t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || a.isContentEditable || (a.closest && a.closest('[contenteditable=\"true\"],[contenteditable=\"\"]'))); })()",
                    cb);
                cb->Release();
                return S_OK;
            }
        }
        if (ctrl && !shift && !alt && vk == VK_OEM_COMMA) {
            args->put_Handled(TRUE);
            CreateTab(kSettingsUrl, true);
            return S_OK;
        }
        if (ctrl && !shift && !alt && vk == 'T') {
            args->put_Handled(TRUE);
            CreateTab(kNewTabUrl, true);
            EmitEvent("focus_omnibox");
            return S_OK;
        }
        if (ctrl && !shift && !alt && vk == 'W') {
            args->put_Handled(TRUE);
            CloseTab(active_tab_id);
            return S_OK;
        }
        if (ctrl && vk == VK_TAB) {
            args->put_Handled(TRUE);
            CycleTab(shift ? -1 : 1);
            return S_OK;
        }
        if (ctrl && !shift && !alt && vk == 'L') {
            args->put_Handled(TRUE);
            EmitEvent("focus_omnibox");
            return S_OK;
        }
        if ((ctrl && !shift && vk == 'R') || vk == VK_F5) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab(); t && t->webview) {
                ResumeTab(t);
                t->webview->Reload();
            }
            return S_OK;
        }
        if (ctrl && !shift && vk == 'F') {
            args->put_Handled(TRUE);
            EmitEvent("toggle_find");
            return S_OK;
        }
        if (ctrl && !shift && vk == 'B') {
            args->put_Handled(TRUE);
            EmitEvent("toggle_bookmarks_bar");
            return S_OK;
        }
        if (ctrl && !shift && vk == 'H') {
            args->put_Handled(TRUE);
            EmitEvent("open_panel", "\"panel\":\"history\"");
            return S_OK;
        }
        if (ctrl && !shift && vk == 'J') {
            args->put_Handled(TRUE);
            EmitEvent("open_panel", "\"panel\":\"downloads\"");
            return S_OK;
        }
        if (ctrl && !shift && vk == 'D') {
            args->put_Handled(TRUE);
            EmitEvent("bookmark_current");
            return S_OK;
        }
        if (ctrl && shift && vk == 'S') {
            args->put_Handled(TRUE);
            EmitEvent("toggle_vertical_tabs");
            return S_OK;
        }
        if (ctrl && (vk == VK_OEM_PLUS || vk == VK_ADD)) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab()) SetTabZoom(t, t->zoom + 0.1);
            return S_OK;
        }
        if (ctrl && (vk == VK_OEM_MINUS || vk == VK_SUBTRACT)) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab()) SetTabZoom(t, t->zoom - 0.1);
            return S_OK;
        }
        if (ctrl && (vk == '0' || vk == VK_NUMPAD0)) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab()) SetTabZoom(t, 1.0);
            return S_OK;
        }
        if (vk == VK_F11) {
            args->put_Handled(TRUE);
            SetFullscreen(!is_fullscreen);
            return S_OK;
        }
        if (vk == VK_F12) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab(); t && t->webview) t->webview->OpenDevToolsWindow();
            return S_OK;
        }
        if (alt && vk == VK_LEFT) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab(); t && t->webview) t->webview->GoBack();
            return S_OK;
        }
        if (alt && vk == VK_RIGHT) {
            args->put_Handled(TRUE);
            if (auto* t = ActiveTab(); t && t->webview) t->webview->GoForward();
            return S_OK;
        }
        return S_OK;
    }

    void BroadcastToLocalPages(const std::string& json_utf8) {
        std::wstring wmsg = Utf8ToWide(json_utf8);
        for (auto& pt : tabs) {
            if (pt->webview && pt->url.starts_with(L"https://aether.local/")) {
                pt->webview->PostWebMessageAsJson(wmsg.c_str());
            }
        }
        if (spare_tab && spare_tab->webview && spare_tab->url.starts_with(L"https://aether.local/")) {
            spare_tab->webview->PostWebMessageAsJson(wmsg.c_str());
        }
    }

    void ScheduleSessionSave() {
        if (is_incognito || !hwnd) return;
        SetTimer(hwnd, kTimerSaveSession, 1200, nullptr);
    }

    void SwitchTab(int id) {
        if (active_tab_id == id) return;
        Tab* target = FindTab(id);
        if (!target) return;
        Tab* prev = ActiveTab();
        if (prev) {
            prev->last_active_ms = GetTickCount64();
        }
        active_tab_id = id;
        target->last_active_ms = GetTickCount64();

        bool was_suspended = target->suspended;
        if (target->deferred_load && !target->controller) {
            target->deferred_load = false;
            target->suspended = false;
            MaterializeTab(target, true);
        } else {
            if (was_suspended) {
                ResumeTab(target);
            }
            SetTabMemoryLow(target, false);
            if (target->controller) {
                ApplyTabBounds(target);
                target->controller->put_IsVisible(TRUE);
                if (prev && prev != target && !was_suspended && !target->suspended && target->webview) {
                    int prev_idx = -1, tgt_idx = -1;
                    for (size_t i = 0; i < tabs.size(); ++i) {
                        if (tabs[i]->id == prev->id) prev_idx = static_cast<int>(i);
                        if (tabs[i]->id == target->id) tgt_idx = static_cast<int>(i);
                    }
                    const wchar_t* dir_s = (tgt_idx >= prev_idx) ? L"1" : L"-1";
                    const wchar_t* veil = (current_theme == "snow")
                        ? L"rgba(248,250,252,0.34)"
                        : L"rgba(9,13,24,0.40)";
                    const wchar_t* edge_col = (current_theme == "snow")
                        ? L"rgba(15,23,42,0.06)"
                        : L"rgba(255,255,255,0.075)";
                    std::wstring fx_js =
                        L"(()=>{try{"
                        L"if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;"
                        L"const d=document.documentElement;if(!d)return;"
                        L"let el=document.getElementById('mopsx-tab-fx');"
                        L"if(!el){el=document.createElement('div');el.id='mopsx-tab-fx';d.appendChild(el);}"
                        L"clearTimeout(el._t);"
                        L"const dir=" + std::wstring(dir_s) + L";"
                        L"const grad=dir>0?'linear-gradient(90deg,transparent 0%," + std::wstring(edge_col) + L" 68%,transparent 100%)':'linear-gradient(270deg,transparent 0%," + std::wstring(edge_col) + L" 68%,transparent 100%)';"
                        L"el.style.cssText='position:fixed;inset:0;z-index:2147483645;pointer-events:none;background:" + std::wstring(veil) + L";opacity:1;transform:translate3d('+(dir*16)+'px,0,0);transition:none;background-image:'+grad+';';"
                        L"void el.offsetWidth;"
                        L"el.style.transition='opacity 195ms cubic-bezier(0.22,1,0.36,1),transform 225ms cubic-bezier(0.22,1,0.36,1)';"
                        L"el.style.opacity='0';el.style.transform='translate3d(0,0,0)';"
                        L"el._t=setTimeout(()=>{try{el.remove();}catch(_){}},260);"
                        L"}catch(_){}})();";
                    target->webview->ExecuteScript(fx_js.c_str(), nullptr);
                }
            }
        }
        if (prev && prev != target) {
            if (prev->controller) prev->controller->put_IsVisible(FALSE);
            if (!prev->audio_playing) SetTabMemoryLow(prev, true);
        }

        std::ostringstream oss;
        oss << "{\"type\":\"tab_activated\",\"id\":" << id << "}";
        PostToChrome(oss.str());
        if (was_suspended) {
            EmitTabUpdate(*target);
        }
        ScheduleSessionSave();
    }

    void ReopenClosedTab() {
        if (closed_tabs_stack.empty()) return;
        SavedTabEntry last = std::move(closed_tabs_stack.back());
        closed_tabs_stack.pop_back();
        if (!last.url.empty()) {
            CreateTab(Utf8ToWide(last.url), true, last.pinned, Utf8ToWide(last.title), false, false, Utf8ToWide(last.favicon));
        }
    }

    void CloseTab(int id) {
        auto it = std::find_if(tabs.begin(), tabs.end(), [id](const auto& t) { return t->id == id; });
        if (it == tabs.end()) return;
        std::string closed_url = WideToUtf8((*it)->url);
        if (!closed_url.empty() && closed_url != "https://aether.local/newtab.html" && closed_url != "https://aether.local/settings.html") {
            closed_tabs_stack.push_back({ closed_url, WideToUtf8((*it)->title), WideToUtf8((*it)->favicon), (*it)->pinned });
            if (closed_tabs_stack.size() > 25) {
                closed_tabs_stack.erase(closed_tabs_stack.begin());
            }
        }
        size_t idx = static_cast<size_t>(std::distance(tabs.begin(), it));
        bool was_active = ((*it)->id == active_tab_id);
        if ((*it)->controller) {
            (*it)->controller->Close();
        }
        tabs.erase(it);

        std::ostringstream oss;
        oss << "{\"type\":\"tab_closed\",\"id\":" << id << "}";
        PostToChrome(oss.str());

        if (tabs.empty()) {
            CreateTab(kNewTabUrl, true);
            return;
        }
        if (was_active) {
            size_t next_idx = idx < tabs.size() ? idx : tabs.size() - 1;
            SwitchTab(tabs[next_idx]->id);
        }
        SaveSessionAndSettingsSync();
        if (!HasActiveMediaPlayback()) TrimWebViewWorkingSets(true);
    }

    void CycleTab(int dir) {
        if (tabs.size() <= 1) return;
        auto it = std::find_if(tabs.begin(), tabs.end(), [this](const auto& t) { return t->id == active_tab_id; });
        size_t idx = it == tabs.end() ? 0 : static_cast<size_t>(std::distance(tabs.begin(), it));
        size_t next = (idx + tabs.size() + (dir > 0 ? 1 : -1)) % tabs.size();
        SwitchTab(tabs[next]->id);
    }

    bool HasActiveMediaPlayback() const {
        for (const auto& t : tabs) {
            if (!t || t->suspended) continue;
            if (t->audio_playing) return true;
            if (t->id == active_tab_id && IsLikelyMediaUrl(t->url)) return true;
        }
        return false;
    }

    void TrimWebViewWorkingSets(bool force = false) {
        ULONGLONG now = GetTickCount64();
        // Never page out active video/GPU decode buffers while watching media unless minimized.
        if (!force && ((now - last_ws_trim_ms) < 90000ULL || HasActiveMediaPlayback())) return;
        last_ws_trim_ms = now;
        SetProcessWorkingSetSize(GetCurrentProcess(), static_cast<SIZE_T>(-1), static_cast<SIZE_T>(-1));
        DWORD root_pid = GetCurrentProcessId();
        HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snap == INVALID_HANDLE_VALUE) return;
        std::vector<PROCESSENTRY32W> procs;
        PROCESSENTRY32W pe{};
        pe.dwSize = sizeof(pe);
        if (Process32FirstW(snap, &pe)) {
            do { procs.push_back(pe); } while (Process32NextW(snap, &pe));
        }
        CloseHandle(snap);
        std::unordered_set<DWORD> tree;
        tree.insert(root_pid);
        bool added = true;
        while (added) {
            added = false;
            for (const auto& p : procs) {
                if (tree.count(p.th32ParentProcessID) && !tree.count(p.th32ProcessID) &&
                    _wcsicmp(p.szExeFile, L"msedgewebview2.exe") == 0) {
                    tree.insert(p.th32ProcessID);
                    added = true;
                }
            }
        }
        for (DWORD pid : tree) {
            if (pid == root_pid) continue;
            HANDLE h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
            if (h) {
                SetProcessWorkingSetSize(h, static_cast<SIZE_T>(-1), static_cast<SIZE_T>(-1));
                CloseHandle(h);
            }
        }
    }

    void DiscardTabController(Tab* t) {
        if (!t || t->id == active_tab_id || t->audio_playing || t->pinned || !t->controller || t->url == kSettingsUrl) return;
        t->controller->put_IsVisible(FALSE);
        t->controller->Close();
        t->controller.reset();
        t->webview.reset();
        t->webview3.reset();
        t->webview4.reset();
        t->webview8.reset();
        t->webview15.reset();
        t->webview19.reset();
        t->plugin_script_id.clear();
        t->applied_bounds = { -1, -1, -1, -1 };
        t->loading = false;
        t->deferred_load = true;
        t->suspended = true;
        EmitTabUpdate(*t);
        ScheduleSessionSave();
        if (!HasActiveMediaPlayback()) TrimWebViewWorkingSets(true);
    }

    void SuspendTab(Tab* t) {
        if (!t || !t->webview3 || t->id == active_tab_id || t->suspended) return;
        SetTabMemoryLow(t, true);
        t->controller->put_IsVisible(FALSE);
        auto* cb = MakeCallback<ICoreWebView2TrySuspendCompletedHandler, HRESULT, BOOL>(IID_ICoreWebView2TrySuspendCompletedHandler, [this, id = t->id](HRESULT hr, BOOL ok) -> HRESULT {
                Tab* tab = FindTab(id);
                if (!tab || tab->id == active_tab_id) return S_OK;
                if (SUCCEEDED(hr) && ok) {
                    tab->suspended = true;
                    EmitTabUpdate(*tab);
                    if (!HasActiveMediaPlayback()) TrimWebViewWorkingSets(true);
                } else if (!tab->pinned && !tab->audio_playing && tab->url != kSettingsUrl) {
                    DiscardTabController(tab);
                }
                return S_OK;
            });
        t->webview3->TrySuspend(cb);
        cb->Release();
    }

    void ResumeTab(Tab* t) {
        if (!t) return;
        if (t->deferred_load && !t->controller) {
            t->deferred_load = false;
            t->suspended = false;
            MaterializeTab(t, t->id == active_tab_id);
            EmitTabUpdate(*t);
            return;
        }
        if (!t->webview3 || !t->suspended) return;
        SetTabMemoryLow(t, false);
        t->webview3->Resume();
        t->suspended = false;
        EmitTabUpdate(*t);
    }

    static std::string ExtractHostUtf8(const std::string& url) {
        size_t pos = url.find("://");
        size_t start = (pos == std::string::npos) ? 0 : pos + 3;
        size_t end = url.find_first_of(":/?#", start);
        std::string h = (end == std::string::npos) ? url.substr(start) : url.substr(start, end - start);
        for (char& c : h) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
        return h;
    }

    std::wstring ExtPopupsPath() const { return data_dir + L"\\ext_popups.json"; }

    static bool IsBuiltinSystemExtId(std::string_view id) {
        return id == "dgiklkfkllikcanfonkcabmbdfmgleag" || id == "mhjfbmdgcfjbbpaeojofohoefgiehjai";
    }

    static bool IsValidExtId(std::string_view id) {
        if (id.size() != 32) return false;
        for (char c : id) if (c < 'a' || c > 'p') return false;
        return true;
    }

    static std::string NormalizeExtRelPath(std::string rel) {
        for (char& c : rel) if (c == '\\') c = '/';
        while (rel.starts_with("./")) rel.erase(0, 2);
        while (!rel.empty() && rel.front() == '/') rel.erase(0, 1);
        return rel;
    }

    static bool IsSafeExtRelPath(const std::string& rel) {
        if (rel.empty() || rel.size() > 200) return false;
        if (rel.find(':') != std::string::npos || rel.find('?') != std::string::npos ||
            rel.find('#') != std::string::npos || rel.find('\\') != std::string::npos) return false;
        size_t pos = 0;
        while (pos < rel.size()) {
            size_t slash = rel.find('/', pos);
            std::string_view seg(rel.data() + pos, (slash == std::string::npos ? rel.size() : slash) - pos);
            if (seg.empty() || seg == "..") return false;
            for (unsigned char ch : seg) if (ch < 0x20 || ch == 0x7F) return false;
            if (slash == std::string::npos) break;
            pos = slash + 1;
        }
        return true;
    }

    static std::string_view ExtractJsonObjectAt(std::string_view s, size_t open_brace) {
        if (open_brace >= s.size() || s[open_brace] != '{') return {};
        int depth = 0;
        bool in_str = false;
        bool esc = false;
        for (size_t i = open_brace; i < s.size(); ++i) {
            char c = s[i];
            if (in_str) {
                if (esc) { esc = false; continue; }
                if (c == '\\') { esc = true; continue; }
                if (c == '"') in_str = false;
                continue;
            }
            if (c == '"') { in_str = true; continue; }
            if (c == '{') ++depth;
            else if (c == '}') {
                --depth;
                if (depth == 0) return s.substr(open_brace, i - open_brace + 1);
            }
        }
        return {};
    }

    static std::string_view FindJsonObjectValue(std::string_view s, std::string_view key_token) {
        size_t pos = 0;
        while ((pos = s.find(key_token, pos)) != std::string_view::npos) {
            size_t j = pos + key_token.size();
            while (j < s.size() && (s[j] == ' ' || s[j] == '\t' || s[j] == '\r' || s[j] == '\n')) ++j;
            if (j < s.size() && s[j] == ':') {
                ++j;
                while (j < s.size() && (s[j] == ' ' || s[j] == '\t' || s[j] == '\r' || s[j] == '\n')) ++j;
                if (j < s.size() && s[j] == '{') return ExtractJsonObjectAt(s, j);
            }
            pos += key_token.size();
        }
        return {};
    }

    static std::string Base64Encode(const std::string& in) {
        static constexpr char kTbl[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        std::string out;
        out.reserve(((in.size() + 2) / 3) * 4);
        size_t i = 0;
        while (i + 3 <= in.size()) {
            uint32_t v = (static_cast<uint32_t>(static_cast<unsigned char>(in[i])) << 16) |
                         (static_cast<uint32_t>(static_cast<unsigned char>(in[i + 1])) << 8) |
                         static_cast<uint32_t>(static_cast<unsigned char>(in[i + 2]));
            out.push_back(kTbl[(v >> 18) & 63]);
            out.push_back(kTbl[(v >> 12) & 63]);
            out.push_back(kTbl[(v >> 6) & 63]);
            out.push_back(kTbl[v & 63]);
            i += 3;
        }
        if (i < in.size()) {
            uint32_t v = static_cast<uint32_t>(static_cast<unsigned char>(in[i])) << 16;
            if (i + 1 < in.size()) v |= static_cast<uint32_t>(static_cast<unsigned char>(in[i + 1])) << 8;
            out.push_back(kTbl[(v >> 18) & 63]);
            out.push_back(kTbl[(v >> 12) & 63]);
            out.push_back(i + 1 < in.size() ? kTbl[(v >> 6) & 63] : '=');
            out.push_back('=');
        }
        return out;
    }

    static std::string ExtractManifestPopup(const fs::path& folder) {
        std::string mf = ReadFileUtf8((folder / L"manifest.json").wstring());
        if (mf.empty()) return {};
        // Match balanced JSON objects so nested "default_icon": {...} does not truncate "action".
        for (std::string_view sec_key : { std::string_view("\"action\""), std::string_view("\"browser_action\"") }) {
            std::string_view obj = FindJsonObjectValue(mf, sec_key);
            if (obj.empty()) continue;
            std::string pop = NormalizeExtRelPath(JsonGetString(obj, "default_popup"));
            if (IsSafeExtRelPath(pop)) return pop;
        }
        return {};
    }

    static std::string ReadExtIconDataUri(const fs::path& folder) {
        std::string mf = ReadFileUtf8((folder / L"manifest.json").wstring());
        if (mf.empty()) return {};
        std::string rel;
        auto pick_from_obj = [&](std::string_view obj) {
            if (obj.empty() || !rel.empty()) return;
            for (const char* sz : { "48", "128", "32", "64", "16" }) {
                std::string cand = NormalizeExtRelPath(JsonGetString(obj, sz));
                if (IsSafeExtRelPath(cand)) { rel = std::move(cand); return; }
            }
        };
        pick_from_obj(FindJsonObjectValue(mf, "\"icons\""));
        if (rel.empty()) {
            for (std::string_view sec_key : { std::string_view("\"action\""), std::string_view("\"browser_action\"") }) {
                std::string_view act = FindJsonObjectValue(mf, sec_key);
                if (act.empty()) continue;
                pick_from_obj(FindJsonObjectValue(act, "\"default_icon\""));
                if (rel.empty()) {
                    std::string cand = NormalizeExtRelPath(JsonGetString(act, "default_icon"));
                    if (IsSafeExtRelPath(cand)) rel = std::move(cand);
                }
                if (!rel.empty()) break;
            }
        }
        if (rel.empty()) return {};
        fs::path icon_p = folder / Utf8ToWide(rel);
        std::error_code ec;
        auto sz = fs::file_size(icon_p, ec);
        if (ec || sz == 0 || sz > 32768u) return {};
        std::string ext = icon_p.extension().string();
        for (char& c : ext) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
        const char* mime = nullptr;
        if (ext == ".png") mime = "image/png";
        else if (ext == ".jpg" || ext == ".jpeg") mime = "image/jpeg";
        else if (ext == ".webp") mime = "image/webp";
        if (!mime) return {};
        std::ifstream ifs(icon_p, std::ios::binary);
        if (!ifs) return {};
        std::string bytes(static_cast<size_t>(sz), '\0');
        if (!ifs.read(bytes.data(), static_cast<std::streamsize>(sz))) return {};
        return std::string("data:") + mime + ";base64," + Base64Encode(bytes);
    }

    static std::string ResolveExtName(const fs::path& folder, const std::string& raw_name) {
        if (!raw_name.starts_with("__MSG_") || !raw_name.ends_with("__")) return raw_name;
        std::string key = raw_name.substr(6, raw_name.size() - 8);
        for (const wchar_t* loc : { L"ru", L"en", L"en_US", L"en_GB" }) {
            fs::path msg_p = folder / L"_locales" / loc / L"messages.json";
            std::error_code ec;
            if (!fs::exists(msg_p, ec)) continue;
            std::string data = ReadFileUtf8(msg_p.wstring());
            std::string_view obj = FindJsonObjectValue(data, "\"" + key + "\"");
            if (obj.empty()) continue;
            std::string val = JsonGetString(obj, "message");
            if (!val.empty()) return val;
        }
        return raw_name;
    }

    std::unordered_map<std::string, std::string> LoadExtPopups() const {
        std::unordered_map<std::string, std::string> out;
        std::string raw = ReadFileUtf8(ExtPopupsPath());
        size_t i = 0;
        if (!SkipJsonWs(raw, i) || raw[i] != '{') return out;
        ++i;
        while (SkipJsonWs(raw, i)) {
            if (raw[i] == '}') break;
            if (raw[i] == ',') { ++i; continue; }
            std::string k, v;
            if (!ReadJsonString(raw, i, k)) break;
            if (!SkipJsonWs(raw, i) || raw[i] != ':') break;
            ++i;
            if (!ReadJsonString(raw, i, v)) break;
            if (!k.empty() && !v.empty()) out[k] = v;
        }
        return out;
    }

    void SaveExtPopups(const std::unordered_map<std::string, std::string>& m) const {
        std::ostringstream oss;
        oss << "{";
        bool first = true;
        for (const auto& [k, v] : m) {
            if (!first) oss << ",";
            first = false;
            oss << "\"" << JsonEscape(k) << "\":\"" << JsonEscape(v) << "\"";
        }
        oss << "}";
        WriteFileAtomic(ExtPopupsPath(), oss.str());
    }

    ComPtr<ICoreWebView2Profile7> GetProfile7() const {
        ComPtr<ICoreWebView2Profile7> p7;
        if (!chrome_wv) return p7;
        ComPtr<ICoreWebView2_13> wv13;
        if (FAILED(chrome_wv->QueryInterface(IID_ICoreWebView2_13, reinterpret_cast<void**>(wv13.put()))) || !wv13) return p7;
        ComPtr<ICoreWebView2Profile> prof;
        if (FAILED(wv13->get_Profile(prof.put())) || !prof) return p7;
        prof->QueryInterface(IID_ICoreWebView2Profile7, reinterpret_cast<void**>(p7.put()));
        return p7;
    }

    void EmitNativeExtensions(ICoreWebView2* target_wv) {
        auto p7 = GetProfile7();
        if (!p7) {
            const wchar_t* unsup = L"{\"type\":\"native_ext_list\",\"supported\":false,\"items\":[]}";
            if (target_wv) target_wv->PostWebMessageAsJson(unsup);
            if (chrome_wv && target_wv != chrome_wv.get()) chrome_wv->PostWebMessageAsJson(unsup);
            return;
        }
        ComPtr<ICoreWebView2> keep_wv;
        if (target_wv) { keep_wv.reset(target_wv); keep_wv->AddRef(); }
        auto* cb = MakeCallback<ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler, HRESULT, ICoreWebView2BrowserExtensionList*>(
            IID_ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler,
            [this, keep_wv](HRESULT hr, ICoreWebView2BrowserExtensionList* list) -> HRESULT {
                std::ostringstream oss;
                auto popups = LoadExtPopups();
                bool popups_dirty = false;
                oss << "{\"type\":\"native_ext_list\",\"supported\":true,\"items\":[";
                if (SUCCEEDED(hr) && list) {
                    UINT32 cnt = 0;
                    list->get_Count(&cnt);
                    bool first = true;
                    std::error_code ec;
                    for (UINT32 idx = 0; idx < cnt; ++idx) {
                        ComPtr<ICoreWebView2BrowserExtension> ext;
                        if (FAILED(list->GetValueAtIndex(idx, ext.put())) || !ext) continue;
                        LPWSTR id_w = nullptr, nm_w = nullptr;
                        BOOL en = FALSE;
                        ext->get_Id(&id_w);
                        ext->get_Name(&nm_w);
                        ext->get_IsEnabled(&en);
                        std::string id_u8 = id_w ? WideToUtf8(id_w) : "";
                        std::string nm_u8 = nm_w ? WideToUtf8(nm_w) : "";
                        if (id_w) CoTaskMemFree(id_w);
                        if (nm_w) CoTaskMemFree(nm_w);
                        if (IsBuiltinSystemExtId(id_u8)) continue;
                        std::string pop = popups.count(id_u8) ? NormalizeExtRelPath(popups[id_u8]) : "";
                        if (!pop.empty() && !IsSafeExtRelPath(pop)) pop.clear();
                        std::string icon_uri;
                        if (IsValidExtId(id_u8)) {
                            fs::path ext_dir = fs::path(data_dir) / L"extensions" / Utf8ToWide(id_u8);
                            if (fs::exists(ext_dir / L"manifest.json", ec)) {
                                if (pop.empty()) {
                                    std::string detected = ExtractManifestPopup(ext_dir);
                                    if (!detected.empty()) {
                                        pop = detected;
                                        popups[id_u8] = detected;
                                        popups_dirty = true;
                                    }
                                }
                                if (nm_u8.empty() || nm_u8.starts_with("__MSG_")) {
                                    nm_u8 = ResolveExtName(ext_dir, nm_u8);
                                }
                                icon_uri = ReadExtIconDataUri(ext_dir);
                            }
                        }
                        if (!first) oss << ",";
                        first = false;
                        oss << "{\"id\":\"" << JsonEscape(id_u8) << "\",\"name\":\"" << JsonEscape(nm_u8)
                            << "\",\"enabled\":" << (en ? "true" : "false")
                            << ",\"popup\":\"" << JsonEscape(pop) << "\""
                            << ",\"icon\":\"" << JsonEscape(icon_uri) << "\"}";
                    }
                }
                oss << "]}";
                if (popups_dirty) SaveExtPopups(popups);
                std::wstring payload = Utf8ToWide(oss.str());
                if (keep_wv) keep_wv->PostWebMessageAsJson(payload.c_str());
                if (chrome_wv && keep_wv.get() != chrome_wv.get()) chrome_wv->PostWebMessageAsJson(payload.c_str());
                for (auto& t : tabs) {
                    if (t && t->webview && t->url == kSettingsUrl && t->webview.get() != keep_wv.get()) {
                        t->webview->PostWebMessageAsJson(payload.c_str());
                    }
                }
                return S_OK;
            });
        p7->GetBrowserExtensions(cb);
        cb->Release();
    }

    void AddNativeExtensionFromPath(const std::wstring& folder, ICoreWebView2* target_wv) {
        std::error_code ec;
        fs::path fp(folder);
        if (folder.empty() || !fs::exists(fp / L"manifest.json", ec)) {
            EmitEvent("toast", "\"text\":\"В выбранной папке нет manifest.json\"");
            return;
        }
        auto p7 = GetProfile7();
        if (!p7) {
            EmitEvent("toast", "\"text\":\"Расширения недоступны в этой версии WebView2\"");
            return;
        }
        std::string popup_rel = ExtractManifestPopup(fp);
        ComPtr<ICoreWebView2> keep_wv;
        if (target_wv) { keep_wv.reset(target_wv); keep_wv->AddRef(); }
        auto* cb = MakeCallback<ICoreWebView2ProfileAddBrowserExtensionCompletedHandler, HRESULT, ICoreWebView2BrowserExtension*>(
            IID_ICoreWebView2ProfileAddBrowserExtensionCompletedHandler,
            [this, keep_wv, popup_rel](HRESULT hr, ICoreWebView2BrowserExtension* ext) -> HRESULT {
                if (FAILED(hr) || !ext) {
                    EmitEvent("toast", "\"text\":\"Не удалось установить расширение (нужен MV3/Chromium формат)\"");
                    return S_OK;
                }
                LPWSTR id_w = nullptr, nm_w = nullptr;
                ext->get_Id(&id_w);
                ext->get_Name(&nm_w);
                std::string id_u8 = id_w ? WideToUtf8(id_w) : "";
                std::string nm_u8 = nm_w ? WideToUtf8(nm_w) : "Расширение";
                if (id_w) CoTaskMemFree(id_w);
                if (nm_w) CoTaskMemFree(nm_w);
                if (!id_u8.empty() && !popup_rel.empty()) {
                    auto popups = LoadExtPopups();
                    popups[id_u8] = popup_rel;
                    SaveExtPopups(popups);
                }
                EmitEvent("toast", "\"text\":\"Установлено: " + JsonEscape(nm_u8) + "\"");
                if (keep_wv) EmitNativeExtensions(keep_wv.get());
                if (id_u8 == kExtMandatoryPinId) {
                    PostToChrome("{\"type\":\"ext_pin_set\",\"id\":\"" + JsonEscape(id_u8) + "\",\"pinned\":true}");
                } else if (!id_u8.empty() && !popup_rel.empty()) {
                    RequestGlassConfirm(
                        "perm",
                        "Закрепить на панели?",
                        "Добавить кнопку «" + nm_u8 + "» на верхнюю панель плагинов, чтобы открывать меню в один клик?",
                        "Закрепить",
                        "В меню",
                        [this, id_u8](bool pin) {
                            PostToChrome("{\"type\":\"ext_pin_set\",\"id\":\"" + JsonEscape(id_u8) + "\",\"pinned\":" + (pin ? "true" : "false") + "}");
                        });
                }
                return S_OK;
            });
        p7->AddBrowserExtension(folder.c_str(), cb);
        cb->Release();
    }

    void PickAndAddNativeExtension(ICoreWebView2* target_wv) {
        ComPtr<IFileOpenDialog> dlg;
        if (FAILED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(dlg.put()))) || !dlg) {
            EmitEvent("toast", "\"text\":\"Не удалось открыть выбор папки\"");
            return;
        }
        DWORD opts = 0;
        if (SUCCEEDED(dlg->GetOptions(&opts))) {
            dlg->SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
        }
        dlg->SetTitle(L"Выберите папку с расширением (где лежит manifest.json)");
        if (SUCCEEDED(dlg->Show(hwnd))) {
            ComPtr<IShellItem> item;
            if (SUCCEEDED(dlg->GetResult(item.put())) && item) {
                LPWSTR path_w = nullptr;
                if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path_w)) && path_w) {
                    std::wstring folder(path_w);
                    CoTaskMemFree(path_w);
                    AddNativeExtensionFromPath(folder, target_wv);
                }
            }
        }
    }

    void ScanBrowserExtensions(ICoreWebView2* target_wv) {
        if (!target_wv) return;
        wchar_t* locald_raw = nullptr;
        if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &locald_raw)) || !locald_raw) return;
        fs::path locald = locald_raw;
        CoTaskMemFree(locald_raw);
        std::error_code ec;
        struct Cand { std::string browser, name, version, path; };
        std::vector<Cand> cands;
        const std::pair<const char*, fs::path> roots[] = {
            { "Chrome", locald / L"Google" / L"Chrome" / L"User Data" },
            { "Edge", locald / L"Microsoft" / L"Edge" / L"User Data" },
            { "Brave", locald / L"BraveSoftware" / L"Brave-Browser" / L"User Data" },
            { "Yandex", locald / L"Yandex" / L"YandexBrowser" / L"User Data" },
            { "Vivaldi", locald / L"Vivaldi" / L"User Data" }
        };
        for (const auto& [bname, ud] : roots) {
            if (!fs::is_directory(ud, ec)) continue;
            for (const auto& prof : fs::directory_iterator(ud, ec)) {
                if (!prof.is_directory(ec)) continue;
                std::wstring pn = prof.path().filename().wstring();
                if (pn != L"Default" && !pn.starts_with(L"Profile ")) continue;
                fs::path ext_root = prof.path() / L"Extensions";
                if (!fs::is_directory(ext_root, ec)) continue;
                for (const auto& ext_dir : fs::directory_iterator(ext_root, ec)) {
                    if (!ext_dir.is_directory(ec)) continue;
                    fs::path best_ver;
                    for (const auto& vdir : fs::directory_iterator(ext_dir.path(), ec)) {
                        if (vdir.is_directory(ec) && fs::exists(vdir.path() / L"manifest.json", ec)) {
                            if (best_ver.empty() || vdir.path().filename() > best_ver.filename()) best_ver = vdir.path();
                        }
                    }
                    if (best_ver.empty()) continue;
                    std::string mf = ReadFileUtf8((best_ver / L"manifest.json").wstring());
                    if (mf.empty()) continue;
                    std::string raw_name = JsonGetString(mf, "name");
                    std::string ver = JsonGetString(mf, "version");
                    std::string nm = ResolveExtName(best_ver, raw_name);
                    if (nm.empty()) nm = WideToUtf8(ext_dir.path().filename().wstring());
                    cands.push_back({ bname, nm, ver, WideToUtf8(best_ver.wstring()) });
                }
            }
        }
        std::ostringstream oss;
        oss << "{\"type\":\"browser_ext_candidates\",\"items\":[";
        for (size_t i = 0; i < cands.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{\"browser\":\"" << JsonEscape(cands[i].browser)
                << "\",\"name\":\"" << JsonEscape(cands[i].name)
                << "\",\"version\":\"" << JsonEscape(cands[i].version)
                << "\",\"path\":\"" << JsonEscape(cands[i].path) << "\"}";
        }
        oss << "]}";
        target_wv->PostWebMessageAsJson(Utf8ToWide(oss.str()).c_str());
    }

    void ToggleNativeExtension(const std::string& id, bool enabled, ICoreWebView2* target_wv) {
        auto p7 = GetProfile7();
        if (!p7 || id.empty()) return;
        ComPtr<ICoreWebView2> keep_wv;
        if (target_wv) { keep_wv.reset(target_wv); keep_wv->AddRef(); }
        auto* cb = MakeCallback<ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler, HRESULT, ICoreWebView2BrowserExtensionList*>(
            IID_ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler,
            [this, id, enabled, keep_wv](HRESULT hr, ICoreWebView2BrowserExtensionList* list) -> HRESULT {
                if (FAILED(hr) || !list) return S_OK;
                UINT32 cnt = 0; list->get_Count(&cnt);
                for (UINT32 idx = 0; idx < cnt; ++idx) {
                    ComPtr<ICoreWebView2BrowserExtension> ext;
                    if (FAILED(list->GetValueAtIndex(idx, ext.put())) || !ext) continue;
                    LPWSTR id_w = nullptr; ext->get_Id(&id_w);
                    std::string cur = id_w ? WideToUtf8(id_w) : "";
                    if (id_w) CoTaskMemFree(id_w);
                    if (cur == id) {
                        auto* done = MakeCallback<ICoreWebView2BrowserExtensionEnableCompletedHandler, HRESULT>(
                            IID_ICoreWebView2BrowserExtensionEnableCompletedHandler,
                            [this, keep_wv](HRESULT) -> HRESULT {
                                if (keep_wv) EmitNativeExtensions(keep_wv.get());
                                return S_OK;
                            });
                        ext->Enable(enabled ? TRUE : FALSE, done);
                        done->Release();
                        break;
                    }
                }
                return S_OK;
            });
        p7->GetBrowserExtensions(cb);
        cb->Release();
    }

    void RemoveNativeExtension(const std::string& id, ICoreWebView2* target_wv) {
        auto p7 = GetProfile7();
        if (!p7 || id.empty()) return;
        ComPtr<ICoreWebView2> keep_wv;
        if (target_wv) { keep_wv.reset(target_wv); keep_wv->AddRef(); }
        auto* cb = MakeCallback<ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler, HRESULT, ICoreWebView2BrowserExtensionList*>(
            IID_ICoreWebView2ProfileGetBrowserExtensionsCompletedHandler,
            [this, id, keep_wv](HRESULT hr, ICoreWebView2BrowserExtensionList* list) -> HRESULT {
                if (FAILED(hr) || !list) return S_OK;
                UINT32 cnt = 0; list->get_Count(&cnt);
                for (UINT32 idx = 0; idx < cnt; ++idx) {
                    ComPtr<ICoreWebView2BrowserExtension> ext;
                    if (FAILED(list->GetValueAtIndex(idx, ext.put())) || !ext) continue;
                    LPWSTR id_w = nullptr; ext->get_Id(&id_w);
                    std::string cur = id_w ? WideToUtf8(id_w) : "";
                    if (id_w) CoTaskMemFree(id_w);
                    if (cur == id) {
                        auto* done = MakeCallback<ICoreWebView2BrowserExtensionRemoveCompletedHandler, HRESULT>(
                            IID_ICoreWebView2BrowserExtensionRemoveCompletedHandler,
                            [this, id, keep_wv](HRESULT rhr) -> HRESULT {
                                if (FAILED(rhr)) {
                                    EmitEvent("toast", "\"text\":\"Не удалось удалить это расширение (системное)\"");
                                } else {
                                    if (ext_popup_id == id) CloseNativeExtensionPopup();
                                    auto popups = LoadExtPopups();
                                    if (popups.erase(id)) SaveExtPopups(popups);
                                    if (IsValidExtId(id)) {
                                        std::error_code rm_ec;
                                        fs::remove_all(fs::path(data_dir) / L"extensions" / Utf8ToWide(id), rm_ec);
                                    }
                                    EmitEvent("toast", "\"text\":\"Расширение удалено\"");
                                }
                                if (keep_wv) EmitNativeExtensions(keep_wv.get());
                                return S_OK;
                            });
                        ext->Remove(done);
                        done->Release();
                        break;
                    }
                }
                return S_OK;
            });
        p7->GetBrowserExtensions(cb);
        cb->Release();
    }

    struct ExtInstallResult {
        bool ok = false;
        std::string id;
        std::wstring folder;
        std::string error;
    };

    static std::string ExtractCrxId(const std::string& raw) {
        std::string s = Trim(raw);
        auto is_id32 = [](std::string_view sv) {
            if (sv.size() != 32) return false;
            for (char c : sv) if (c < 'a' || c > 'p') return false;
            return true;
        };
        if (is_id32(s)) return s;
        size_t pos = 0;
        while (pos < s.size()) {
            size_t next = s.find_first_of("/?&=#: \t\r\n", pos);
            size_t len = (next == std::string::npos) ? (s.size() - pos) : (next - pos);
            if (len == 32 && is_id32(std::string_view(s.data() + pos, 32))) {
                return s.substr(pos, 32);
            }
            if (next == std::string::npos) break;
            pos = next + 1;
        }
        return {};
    }

    static bool StripCrxToZip(const std::string& crx, size_t& out_zip_off) {
        out_zip_off = 0;
        if (crx.size() < 16) return false;
        const auto* b = reinterpret_cast<const uint8_t*>(crx.data());
        if (std::memcmp(b, "Cr24", 4) != 0) return false;
        auto le32 = [&](size_t off) -> uint32_t {
            return static_cast<uint32_t>(b[off]) |
                   (static_cast<uint32_t>(b[off + 1]) << 8) |
                   (static_cast<uint32_t>(b[off + 2]) << 16) |
                   (static_cast<uint32_t>(b[off + 3]) << 24);
        };
        uint32_t ver = le32(4);
        if (ver == 3) {
            uint32_t hdr_len = le32(8);
            if (12ull + hdr_len >= crx.size()) return false;
            out_zip_off = 12u + hdr_len;
        } else if (ver == 2) {
            uint32_t pk_len = le32(8);
            uint32_t sig_len = le32(12);
            if (16ull + pk_len + sig_len >= crx.size()) return false;
            out_zip_off = 16u + pk_len + sig_len;
        } else {
            return false;
        }
        if (out_zip_off + 4 > crx.size()) return false;
        return b[out_zip_off] == 'P' && b[out_zip_off + 1] == 'K';
    }

    void InstallExtensionFromStoreAsync(const std::string& raw_input) {
        std::string id = ExtractCrxId(raw_input);
        if (id.empty()) {
            EmitEvent("toast", "\"text\":\"Неверная ссылка или ID расширения\"");
            return;
        }
        EmitEvent("toast", "\"text\":\"Скачиваем расширение из Chrome Web Store...\"");
        std::wstring base_ext_dir = data_dir + L"\\extensions\\" + Utf8ToWide(id);
        HWND target_hwnd = hwnd;
        std::thread([id, base_ext_dir, target_hwnd]() {
            auto* res = new ExtInstallResult();
            res->id = id;
            res->folder = base_ext_dir;
            std::wstring url =
                L"https://clients2.google.com/service/update2/crx?response=redirect&prodversion=131.0.6778.0&acceptformat=crx2,crx3&x=id%3D" +
                Utf8ToWide(id) + L"%26installsource%3Dondemand%26uc";
            std::string crx, err;
            if (!HttpFetchUrlBytes(url, crx, err, nullptr, 10000, 60000)) {
                res->error = "Не удалось скачать CRX из Google Store";
                if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                return;
            }
            if (crx.size() > 64u * 1024u * 1024u) {
                res->error = "Пакет расширения слишком большой";
                if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                return;
            }
            size_t zip_off = 0;
            if (!StripCrxToZip(crx, zip_off)) {
                res->error = "Некорректный формат CRX (проверьте ID)";
                if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                return;
            }
            wchar_t tmp[MAX_PATH]{};
            GetTempPathW(MAX_PATH, tmp);
            std::wstring zip_path = std::wstring(tmp) + L"mopsx_crx_" + Utf8ToWide(id) + L".zip";
            {
                std::ofstream ofs(fs::path(zip_path), std::ios::binary | std::ios::trunc);
                if (!ofs) {
                    res->error = "Ошибка записи временного файла";
                    if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                    return;
                }
                ofs.write(crx.data() + zip_off, static_cast<std::streamsize>(crx.size() - zip_off));
            }
            std::error_code ec;
            fs::remove_all(fs::path(base_ext_dir), ec);
            fs::create_directories(fs::path(base_ext_dir), ec);

            wchar_t sys_dir[MAX_PATH]{};
            GetSystemDirectoryW(sys_dir, MAX_PATH);
            std::wstring tar_exe = std::wstring(sys_dir) + L"\\tar.exe";
            std::wstring cmd = L"\"" + tar_exe + L"\" -xf \"" + zip_path + L"\" -C \"" + base_ext_dir + L"\"";
            STARTUPINFOW si{}; si.cb = sizeof(si);
            PROCESS_INFORMATION pi{};
            BOOL started = CreateProcessW(tar_exe.c_str(), cmd.data(), nullptr, nullptr, FALSE,
                                          CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi);
            DWORD exit_code = 1;
            if (started) {
                WaitForSingleObject(pi.hProcess, 30000);
                GetExitCodeProcess(pi.hProcess, &exit_code);
                CloseHandle(pi.hThread);
                CloseHandle(pi.hProcess);
            }
            fs::remove(fs::path(zip_path), ec);
            if (!started || exit_code != 0 || !fs::exists(fs::path(base_ext_dir) / L"manifest.json", ec)) {
                res->error = "Не удалось распаковать расширение";
                if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
                return;
            }
            fs::remove_all(fs::path(base_ext_dir) / L"_metadata", ec);
            res->ok = true;
            if (!PostMessageW(target_hwnd, WM_APP_EXT_INSTALL_DONE, 0, reinterpret_cast<LPARAM>(res))) delete res;
        }).detach();
    }

    static LRESULT CALLBACK ExtPopupWndProc(HWND p_hwnd, UINT msg, WPARAM wp, LPARAM lp) {
        BrowserApp* self = nullptr;
        if (msg == WM_NCCREATE) {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
            self = reinterpret_cast<BrowserApp*>(cs->lpCreateParams);
            SetWindowLongPtrW(p_hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
        } else {
            self = reinterpret_cast<BrowserApp*>(GetWindowLongPtrW(p_hwnd, GWLP_USERDATA));
        }
        if (self) {
            if (msg == WM_ACTIVATE && LOWORD(wp) == WA_INACTIVE) {
                HWND new_fg = reinterpret_cast<HWND>(lp);
                if (new_fg != p_hwnd && (!new_fg || !IsChild(p_hwnd, new_fg))) {
                    if (!self->ext_popup_closing && self->ext_popup_hwnd == p_hwnd) {
                        self->CloseNativeExtensionPopup();
                    }
                }
                return 0;
            }
            if (msg == WM_SIZE && self->ext_popup_hwnd == p_hwnd && self->ext_popup_ctrl) {
                RECT rc{};
                GetClientRect(p_hwnd, &rc);
                self->ext_popup_ctrl->put_Bounds(rc);
                return 0;
            }
            if (msg == WM_CLOSE) {
                self->CloseNativeExtensionPopup();
                return 0;
            }
            if (msg == WM_DESTROY && self->ext_popup_hwnd == p_hwnd) {
                self->ext_popup_hwnd = nullptr;
            }
        }
        return DefWindowProcW(p_hwnd, msg, wp, lp);
    }

    void CloseNativeExtensionPopup() {
        if (ext_popup_closing) return;
        ext_popup_closing = true;
        bool had = (ext_popup_hwnd != nullptr || !ext_popup_id.empty());
        if (!ext_popup_id.empty()) {
            ext_popup_last_id = ext_popup_id;
            ext_popup_closed_ms = GetTickCount64();
        }
        ext_popup_id.clear();
        if (ext_popup_ctrl) {
            ext_popup_ctrl->Close();
            ext_popup_ctrl.reset();
        }
        ext_popup_wv.reset();
        if (ext_popup_hwnd) {
            HWND h = ext_popup_hwnd;
            ext_popup_hwnd = nullptr;
            DestroyWindow(h);
        }
        ext_popup_closing = false;
        if (had && chrome_wv) {
            PostToChrome("{\"type\":\"ext_popup_state\",\"openId\":\"\"}");
        }
    }

    void OpenNativeExtensionPopup(const std::string& id, double anchor_x_css = -1.0, double anchor_y_css = -1.0, double anchor_w_css = 0.0, double anchor_h_css = 0.0) {
        if (!IsValidExtId(id)) {
            EmitEvent("toast", "\"text\":\"Некорректный ID расширения\"");
            return;
        }
        if (ext_popup_hwnd && ext_popup_id == id) {
            CloseNativeExtensionPopup();
            return;
        }
        if (ext_popup_last_id == id && (GetTickCount64() - ext_popup_closed_ms) < 280) {
            ext_popup_last_id.clear();
            return;
        }
        auto popups = LoadExtPopups();
        std::string pop;
        auto it = popups.find(id);
        if (it != popups.end()) pop = NormalizeExtRelPath(it->second);
        if (!IsSafeExtRelPath(pop)) pop.clear();
        if (pop.empty()) {
            fs::path ext_dir = fs::path(data_dir) / L"extensions" / Utf8ToWide(id);
            std::error_code ec;
            if (fs::exists(ext_dir / L"manifest.json", ec)) {
                std::string detected = ExtractManifestPopup(ext_dir);
                if (!detected.empty()) {
                    pop = detected;
                    popups[id] = detected;
                    SaveExtPopups(popups);
                }
            }
        }
        if (pop.empty()) {
            EmitEvent("toast", "\"text\":\"У этого расширения нет всплывающего окна\"");
            return;
        }
        std::wstring url = L"chrome-extension://" + Utf8ToWide(id) + L"/" + Utf8ToWide(pop);
        if (!env || !hwnd) {
            CreateTab(url, true);
            return;
        }
        CloseNativeExtensionPopup();
        EmitEvent("dismiss_popovers", "");

        static bool cls_reg = false;
        if (!cls_reg) {
            WNDCLASSEXW wc{};
            wc.cbSize = sizeof(WNDCLASSEXW);
            wc.style = CS_DROPSHADOW;
            wc.lpfnWndProc = &BrowserApp::ExtPopupWndProc;
            wc.hInstance = GetModuleHandleW(nullptr);
            wc.hbrBackground = CreateSolidBrush(RGB(17, 14, 24));
            wc.lpszClassName = L"MopsXExtPopupClass";
            RegisterClassExW(&wc);
            cls_reg = true;
        }

        const double s = GetDpiScale();
        HMONITOR mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        MONITORINFO mi{ sizeof(MONITORINFO) };
        GetMonitorInfoW(mon, &mi);
        int max_w = std::max(320, static_cast<int>(mi.rcWork.right - mi.rcWork.left) - 16);
        int max_h = std::max(320, static_cast<int>(mi.rcWork.bottom - mi.rcWork.top) - 16);
        int pw = std::min(max_w, static_cast<int>(std::lround(400.0 * s)));
        int ph = std::min(max_h, static_cast<int>(std::lround(600.0 * s)));
        int px = 0, py = 0;
        if (anchor_x_css >= 0.0 && anchor_y_css >= 0.0) {
            POINT pt{
                static_cast<LONG>(std::lround((anchor_x_css + anchor_w_css) * s)),
                static_cast<LONG>(std::lround((anchor_y_css + anchor_h_css + 6.0) * s))
            };
            ClientToScreen(hwnd, &pt);
            px = pt.x - pw;
            py = pt.y;
        } else {
            RECT wr{};
            GetWindowRect(hwnd, &wr);
            px = wr.right - pw - static_cast<int>(std::lround(16.0 * s));
            py = wr.top + static_cast<int>(std::lround(92.0 * s));
        }
        px = std::clamp(px, static_cast<int>(mi.rcWork.left) + 8, static_cast<int>(mi.rcWork.right) - pw - 8);
        py = std::clamp(py, static_cast<int>(mi.rcWork.top) + 8, static_cast<int>(mi.rcWork.bottom) - ph - 8);

        HWND p_hwnd = CreateWindowExW(
            WS_EX_TOOLWINDOW,
            L"MopsXExtPopupClass",
            L"",
            WS_POPUP | WS_CLIPCHILDREN,
            px, py, pw, ph,
            hwnd, nullptr, GetModuleHandleW(nullptr), this);
        if (!p_hwnd) {
            CreateTab(url, true);
            return;
        }
        BOOL dark = TRUE;
        if (FAILED(DwmSetWindowAttribute(p_hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark)))) {
            DwmSetWindowAttribute(p_hwnd, 19, &dark, sizeof(dark));
        }
        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(p_hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner, sizeof(corner));
        COLORREF bcol = RGB(82, 62, 128);
        DwmSetWindowAttribute(p_hwnd, 34, &bcol, sizeof(bcol));

        ext_popup_hwnd = p_hwnd;
        ext_popup_id = id;
        ShowWindow(p_hwnd, SW_SHOW);
        SetForegroundWindow(p_hwnd);
        PostToChrome("{\"type\":\"ext_popup_state\",\"openId\":\"" + JsonEscape(id) + "\"}");

        auto* ctrl_cb = MakeCallback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT, ICoreWebView2Controller*>(
            IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,
            [this, p_hwnd, url](HRESULT hr, ICoreWebView2Controller* ctrl) -> HRESULT {
                if (p_hwnd != ext_popup_hwnd) {
                    if (ctrl) ctrl->Close();
                    return S_OK;
                }
                if (FAILED(hr) || !ctrl) {
                    CloseNativeExtensionPopup();
                    CreateTab(url, true);
                    return S_OK;
                }
                ext_popup_ctrl.reset(ctrl);
                ext_popup_ctrl->AddRef();
                ICoreWebView2Controller2* ctrl2 = nullptr;
                if (SUCCEEDED(ctrl->QueryInterface(IID_ICoreWebView2Controller2, reinterpret_cast<void**>(&ctrl2))) && ctrl2) {
                    COREWEBVIEW2_COLOR bg{ 255, 17, 14, 24 };
                    ctrl2->put_DefaultBackgroundColor(bg);
                    ctrl2->Release();
                }
                RECT rc{};
                GetClientRect(p_hwnd, &rc);
                ctrl->put_Bounds(rc);
                ctrl->put_IsVisible(TRUE);

                EventRegistrationToken acc_tok{};
                auto* acc_cb = MakeCallback<ICoreWebView2AcceleratorKeyPressedEventHandler, ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs*>(
                    IID_ICoreWebView2AcceleratorKeyPressedEventHandler,
                    [this](ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* args) -> HRESULT {
                        COREWEBVIEW2_KEY_EVENT_KIND kind{};
                        UINT vk = 0;
                        if (SUCCEEDED(args->get_KeyEventKind(&kind)) && SUCCEEDED(args->get_VirtualKey(&vk)) &&
                            (kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN) &&
                            vk == VK_ESCAPE) {
                            args->put_Handled(TRUE);
                            CloseNativeExtensionPopup();
                        }
                        return S_OK;
                    });
                ctrl->add_AcceleratorKeyPressed(acc_cb, &acc_tok);
                acc_cb->Release();

                ICoreWebView2* wv = nullptr;
                if (SUCCEEDED(ctrl->get_CoreWebView2(&wv)) && wv) {
                    ext_popup_wv.reset(wv);
                    ext_popup_wv->AddRef();
                    EventRegistrationToken nw_tok{};
                    auto* nw_cb = MakeCallback<ICoreWebView2NewWindowRequestedEventHandler, ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs*>(
                        IID_ICoreWebView2NewWindowRequestedEventHandler,
                        [this](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
                            args->put_Handled(TRUE);
                            LPWSTR uri_w = nullptr;
                            if (SUCCEEDED(args->get_Uri(&uri_w)) && uri_w) {
                                std::wstring u(uri_w);
                                CoTaskMemFree(uri_w);
                                std::wstring low = u;
                                for (auto& ch : low) ch = static_cast<wchar_t>(std::towlower(ch));
                                if (!IsDangerousScheme(low)) {
                                    CloseNativeExtensionPopup();
                                    CreateTab(u, true);
                                }
                            }
                            return S_OK;
                        });
                    wv->add_NewWindowRequested(nw_cb, &nw_tok);
                    nw_cb->Release();
                    wv->Navigate(url.c_str());
                    wv->Release();
                }
                ctrl->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                return S_OK;
            });
        env->CreateCoreWebView2Controller(p_hwnd, ctrl_cb);
        ctrl_cb->Release();
    }

    static std::wstring CopyDbSnapshot(const std::wstring& db_src) {
        static uint64_t seq = 0;
        wchar_t tmp[MAX_PATH]{};
        GetTempPathW(MAX_PATH, tmp);
        std::wstring copy_p = std::wstring(tmp) + L"mopsx_imp_" + std::to_wstring(GetTickCount64()) + L"_" + std::to_wstring(++seq) + L".sqlite";
        // Open with full share flags so copying succeeds even while Chrome/Edge/Brave/Opera/Firefox hold locks.
        HANDLE h_in = CreateFileW(db_src.c_str(), GENERIC_READ,
                                  FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                                  nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h_in == INVALID_HANDLE_VALUE) return {};
        HANDLE h_out = CreateFileW(copy_p.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h_out == INVALID_HANDLE_VALUE) {
            CloseHandle(h_in);
            return {};
        }
        char buf[65536];
        DWORD nread = 0, nwritten = 0;
        bool ok = true;
        while (ReadFile(h_in, buf, sizeof(buf), &nread, nullptr) && nread > 0) {
            if (!WriteFile(h_out, buf, nread, &nwritten, nullptr) || nwritten != nread) {
                ok = false;
                break;
            }
        }
        CloseHandle(h_out);
        CloseHandle(h_in);
        if (!ok) {
            std::error_code ec;
            fs::remove(fs::path(copy_p), ec);
            return {};
        }
        return copy_p;
    }

    static bool SkipJsonWs(const std::string& s, size_t& i) {
        while (i < s.size() && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n')) ++i;
        return i < s.size();
    }

    static void AppendUtf8Cp(std::string& out, unsigned int cp) {
        if (cp <= 0x7Fu) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FFu) {
            out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else if (cp <= 0xFFFFu) {
            out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else if (cp <= 0x10FFFFu) {
            out.push_back(static_cast<char>(0xF0u | (cp >> 18)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        }
    }

    static bool ReadJsonString(const std::string& s, size_t& i, std::string& out) {
        out.clear();
        if (!SkipJsonWs(s, i) || s[i] != '"') return false;
        ++i;
        while (i < s.size()) {
            char c = s[i++];
            if (c == '"') return true;
            if (c == '\\' && i < s.size()) {
                char e = s[i++];
                switch (e) {
                    case '"': case '\\': case '/': out.push_back(e); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    case 'u': {
                        unsigned int cp = 0;
                        if (detail::ParseHex4(s, i, cp)) {
                            i += 4;
                            if (cp >= 0xD800u && cp <= 0xDBFFu && i + 6 <= s.size() && s[i] == '\\' && s[i + 1] == 'u') {
                                unsigned int lo = 0;
                                if (detail::ParseHex4(s, i + 2, lo) && lo >= 0xDC00u && lo <= 0xDFFFu) {
                                    i += 6;
                                    cp = 0x10000u + (((cp - 0xD800u) << 10) | (lo - 0xDC00u));
                                }
                            }
                            AppendUtf8Cp(out, cp);
                        }
                        break;
                    }
                    default: out.push_back(e); break;
                }
            } else {
                out.push_back(c);
            }
        }
        return false;
    }

    static void ParseChromiumBookmarkNode(const std::string& s, size_t& i, int depth,
                                          std::vector<std::pair<std::string, std::string>>& out,
                                          std::unordered_set<std::string>& seen, size_t max_items) {
        if (!SkipJsonWs(s, i) || depth > 32 || out.size() >= max_items) return;
        char ch = s[i];
        if (ch == '{') {
            ++i;
            std::string type_val, name_val, url_val;
            std::string key;
            while (SkipJsonWs(s, i)) {
                if (s[i] == '}') { ++i; break; }
                if (s[i] == ',') { ++i; continue; }
                if (!ReadJsonString(s, i, key)) break;
                if (!SkipJsonWs(s, i) || s[i] != ':') break;
                ++i;
                if (!SkipJsonWs(s, i)) break;
                if ((key == "type" || key == "name" || key == "url") && s[i] == '"') {
                    std::string val;
                    ReadJsonString(s, i, val);
                    if (key == "type") type_val = std::move(val);
                    else if (key == "name") name_val = std::move(val);
                    else url_val = std::move(val);
                } else {
                    ParseChromiumBookmarkNode(s, i, depth + 1, out, seen, max_items);
                }
            }
            if (type_val == "url" && (url_val.starts_with("http://") || url_val.starts_with("https://"))) {
                if (out.size() < max_items && seen.insert(url_val).second) {
                    out.emplace_back(name_val.empty() ? url_val : name_val, url_val);
                }
            }
        } else if (ch == '[') {
            ++i;
            while (SkipJsonWs(s, i)) {
                if (s[i] == ']') { ++i; break; }
                if (s[i] == ',') { ++i; continue; }
                ParseChromiumBookmarkNode(s, i, depth + 1, out, seen, max_items);
            }
        } else if (ch == '"') {
            std::string dummy;
            ReadJsonString(s, i, dummy);
        } else {
            while (i < s.size() && s[i] != ',' && s[i] != '}' && s[i] != ']' &&
                   s[i] != ' ' && s[i] != '\t' && s[i] != '\r' && s[i] != '\n') ++i;
        }
    }

    static void CollectChromiumBookmarks(const std::string& json,
                                         std::vector<std::pair<std::string, std::string>>& out,
                                         std::unordered_set<std::string>& seen,
                                         size_t max_items = 5000) {
        size_t i = 0;
        ParseChromiumBookmarkNode(json, i, 0, out, seen, max_items);
    }

    static bool DecompressMozLz4(const std::string& raw, std::string& out) {
        out.clear();
        // Format: "mozLz40\0" (8 bytes) + uint32 LE uncompressed size + raw LZ4 block.
        if (raw.size() < 12 || std::memcmp(raw.data(), "mozLz40\0", 8) != 0) return false;
        const auto* src = reinterpret_cast<const uint8_t*>(raw.data());
        uint32_t out_len = static_cast<uint32_t>(src[8]) |
                           (static_cast<uint32_t>(src[9]) << 8) |
                           (static_cast<uint32_t>(src[10]) << 16) |
                           (static_cast<uint32_t>(src[11]) << 24);
        if (out_len == 0 || out_len > 64u * 1024u * 1024u) return false;
        out.reserve(out_len);
        size_t pos = 12;
        const size_t n = raw.size();
        while (pos < n) {
            uint8_t token = src[pos++];
            size_t lit_len = token >> 4;
            if (lit_len == 15) {
                while (pos < n) {
                    uint8_t ext = src[pos++];
                    lit_len += ext;
                    if (ext != 255) break;
                }
            }
            if (pos + lit_len > n || out.size() + lit_len > out_len) return false;
            out.append(reinterpret_cast<const char*>(src + pos), lit_len);
            pos += lit_len;
            if (pos >= n) break; // end of block
            if (pos + 2 > n) return false;
            size_t offset = static_cast<size_t>(src[pos]) | (static_cast<size_t>(src[pos + 1]) << 8);
            pos += 2;
            if (offset == 0 || offset > out.size()) return false;
            size_t match_len = (token & 0x0F) + 4;
            if ((token & 0x0F) == 15) {
                while (pos < n) {
                    uint8_t ext = src[pos++];
                    match_len += ext;
                    if (ext != 255) break;
                }
            }
            if (out.size() + match_len > out_len) return false;
            size_t copy_from = out.size() - offset;
            for (size_t k = 0; k < match_len; ++k) {
                out.push_back(out[copy_from + k]);
            }
        }
        return !out.empty();
    }

    static void SkipSessionJsonValue(const std::string& s, size_t& i, int depth) {
        if (!SkipJsonWs(s, i) || depth > 64) return;
        char c = s[i];
        if (c == '"') {
            std::string dummy;
            ReadJsonString(s, i, dummy);
        } else if (c == '{') {
            ++i;
            while (SkipJsonWs(s, i)) {
                if (s[i] == '}') { ++i; break; }
                if (s[i] == ',') { ++i; continue; }
                std::string k;
                if (!ReadJsonString(s, i, k)) break;
                if (!SkipJsonWs(s, i) || s[i] != ':') break;
                ++i;
                SkipSessionJsonValue(s, i, depth + 1);
            }
        } else if (c == '[') {
            ++i;
            while (SkipJsonWs(s, i)) {
                if (s[i] == ']') { ++i; break; }
                if (s[i] == ',') { ++i; continue; }
                SkipSessionJsonValue(s, i, depth + 1);
            }
        } else {
            while (i < s.size() && s[i] != ',' && s[i] != '}' && s[i] != ']' &&
                   s[i] != ' ' && s[i] != '\t' && s[i] != '\r' && s[i] != '\n') ++i;
        }
    }

    static void ParseFirefoxOpenTabs(const std::string& json,
                                     std::vector<std::pair<std::string, std::string>>& out_tabs,
                                     size_t max_tabs = 40) {
        std::unordered_set<std::string> seen;
        size_t i = 0;
        if (!SkipJsonWs(json, i) || json[i] != '{') return;
        ++i;
        while (SkipJsonWs(json, i) && out_tabs.size() < max_tabs) {
            if (json[i] == '}') { ++i; break; }
            if (json[i] == ',') { ++i; continue; }
            std::string key;
            if (!ReadJsonString(json, i, key)) break;
            if (!SkipJsonWs(json, i) || json[i] != ':') break;
            ++i;
            if (key != "windows" || !SkipJsonWs(json, i) || json[i] != '[') {
                SkipSessionJsonValue(json, i, 1);
                continue;
            }
            ++i; // windows [
            while (SkipJsonWs(json, i) && out_tabs.size() < max_tabs) {
                if (json[i] == ']') { ++i; break; }
                if (json[i] == ',') { ++i; continue; }
                if (json[i] != '{') { SkipSessionJsonValue(json, i, 2); continue; }
                ++i; // window {
                while (SkipJsonWs(json, i) && out_tabs.size() < max_tabs) {
                    if (json[i] == '}') { ++i; break; }
                    if (json[i] == ',') { ++i; continue; }
                    std::string wk;
                    if (!ReadJsonString(json, i, wk)) break;
                    if (!SkipJsonWs(json, i) || json[i] != ':') break;
                    ++i;
                    if (wk != "tabs" || !SkipJsonWs(json, i) || json[i] != '[') {
                        SkipSessionJsonValue(json, i, 3);
                        continue;
                    }
                    ++i; // tabs [
                    while (SkipJsonWs(json, i) && out_tabs.size() < max_tabs) {
                        if (json[i] == ']') { ++i; break; }
                        if (json[i] == ',') { ++i; continue; }
                        if (json[i] != '{') { SkipSessionJsonValue(json, i, 4); continue; }
                        ++i; // tab {
                        std::vector<std::pair<std::string, std::string>> entries;
                        int tab_idx = 0;
                        while (SkipJsonWs(json, i)) {
                            if (json[i] == '}') { ++i; break; }
                            if (json[i] == ',') { ++i; continue; }
                            std::string tk;
                            if (!ReadJsonString(json, i, tk)) break;
                            if (!SkipJsonWs(json, i) || json[i] != ':') break;
                            ++i;
                            if (tk == "index") {
                                SkipJsonWs(json, i);
                                bool neg = (i < json.size() && json[i] == '-');
                                if (neg) ++i;
                                int v = 0;
                                while (i < json.size() && json[i] >= '0' && json[i] <= '9') {
                                    v = v * 10 + (json[i++] - '0');
                                }
                                tab_idx = neg ? -v : v;
                            } else if (tk == "entries" && SkipJsonWs(json, i) && json[i] == '[') {
                                ++i;
                                while (SkipJsonWs(json, i)) {
                                    if (json[i] == ']') { ++i; break; }
                                    if (json[i] == ',') { ++i; continue; }
                                    if (json[i] != '{') { SkipSessionJsonValue(json, i, 6); continue; }
                                    ++i;
                                    std::string eu, et;
                                    while (SkipJsonWs(json, i)) {
                                        if (json[i] == '}') { ++i; break; }
                                        if (json[i] == ',') { ++i; continue; }
                                        std::string ek;
                                        if (!ReadJsonString(json, i, ek)) break;
                                        if (!SkipJsonWs(json, i) || json[i] != ':') break;
                                        ++i;
                                        if ((ek == "url" || ek == "title") && SkipJsonWs(json, i) && json[i] == '"') {
                                            std::string ev;
                                            ReadJsonString(json, i, ev);
                                            if (ek == "url") eu = std::move(ev);
                                            else et = std::move(ev);
                                        } else {
                                            SkipSessionJsonValue(json, i, 7);
                                        }
                                    }
                                    entries.emplace_back(std::move(et), std::move(eu));
                                }
                            } else {
                                SkipSessionJsonValue(json, i, 5);
                            }
                        }
                        if (!entries.empty()) {
                            size_t pick = (tab_idx >= 1 && static_cast<size_t>(tab_idx) <= entries.size())
                                ? static_cast<size_t>(tab_idx - 1) : (entries.size() - 1);
                            const auto& chosen = entries[pick];
                            if ((chosen.second.starts_with("http://") || chosen.second.starts_with("https://")) &&
                                seen.insert(chosen.second).second) {
                                out_tabs.push_back(chosen);
                            }
                        }
                    }
                }
            }
        }
    }

    void ImportFirefoxFullWithConsent() {
        // First import bookmarks, history (with dates), and top sites from all Firefox/Zen/LibreWolf profiles.
        ImportFromBrowser("firefox");

        wchar_t* roam_raw = nullptr;
        if (FAILED(SHGetKnownFolderPath(FOLDERID_RoamingAppData, 0, nullptr, &roam_raw)) || !roam_raw) return;
        fs::path roamd = roam_raw;
        CoTaskMemFree(roam_raw);

        std::error_code ec;
        std::vector<fs::path> profs;
        for (const fs::path& root : {
            roamd / L"Mozilla" / L"Firefox" / L"Profiles",
            roamd / L"zen" / L"Profiles",
            roamd / L"librewolf" / L"Profiles"
        }) {
            if (!fs::is_directory(root, ec)) continue;
            for (const auto& entry : fs::directory_iterator(root, ec)) {
                if (entry.is_directory(ec)) profs.push_back(entry.path());
            }
        }
        if (profs.empty()) {
            EmitEvent("toast", "\"text\":\"Профиль Firefox не найден\"");
            return;
        }

        // Pick most recently active profile by cookies.sqlite / recovery.jsonlz4 last_write_time.
        fs::path best_prof;
        fs::file_time_type best_time{};
        bool have_best = false;
        for (const auto& p : profs) {
            for (const wchar_t* marker : { L"cookies.sqlite", L"places.sqlite", L"sessionstore-backups\\recovery.jsonlz4" }) {
                fs::path mp = p / marker;
                if (!fs::exists(mp, ec)) continue;
                auto ft = fs::last_write_time(mp, ec);
                if (!ec && (!have_best || ft > best_time)) {
                    best_time = ft;
                    best_prof = p;
                    have_best = true;
                }
            }
        }
        if (!have_best) return;

        bool wal_active = false;
        fs::path wal_p = best_prof / L"cookies.sqlite-wal";
        if (fs::exists(wal_p, ec)) {
            auto wsz = fs::file_size(wal_p, ec);
            if (!ec && wsz > 0) wal_active = true;
        }

        int cookies_added = 0;
        if (chrome_wv3) {
            ComPtr<ICoreWebView2CookieManager> mgr;
            if (SUCCEEDED(chrome_wv3->get_CookieManager(mgr.put())) && mgr) {
                fs::path ck_p = best_prof / L"cookies.sqlite";
                if (fs::exists(ck_p, ec)) {
                    std::wstring snap = CopyDbSnapshot(ck_p.wstring());
                    if (!snap.empty()) {
                        FILETIME ft_now{};
                        GetSystemTimeAsFileTime(&ft_now);
                        ULARGE_INTEGER ui{};
                        ui.LowPart = ft_now.dwLowDateTime;
                        ui.HighPart = ft_now.dwHighDateTime;
                        int64_t now_sec = static_cast<int64_t>(ui.QuadPart / 10000000ULL) - 11644473600LL;

                        auto cookies = sqlite_mini::ReadFirefoxCookies(fs::path(snap), now_sec, 5000);
                        fs::remove(fs::path(snap), ec);

                        for (const auto& c : cookies) {
                            std::string dom = c.host;
                            std::string path = c.path.empty() ? "/" : c.path;
                            bool is_sec = c.is_secure;
                            if (c.name.starts_with("__Secure-")) is_sec = true;
                            if (c.name.starts_with("__Host-")) {
                                is_sec = true;
                                if (!dom.empty() && dom.front() == '.') dom.erase(0, 1);
                                path = "/";
                            }
                            if (dom.empty()) continue;
                            ComPtr<ICoreWebView2Cookie> ck;
                            if (FAILED(mgr->CreateCookie(
                                    Utf8ToWide(c.name).c_str(),
                                    Utf8ToWide(c.value).c_str(),
                                    Utf8ToWide(dom).c_str(),
                                    Utf8ToWide(path).c_str(),
                                    ck.put())) || !ck) {
                                continue;
                            }
                            ck->put_IsSecure(is_sec ? TRUE : FALSE);
                            ck->put_IsHttpOnly(c.is_http_only ? TRUE : FALSE);
                            if (c.expiry_sec > 0) {
                                ck->put_Expires(static_cast<double>(c.expiry_sec));
                            }
                            COREWEBVIEW2_COOKIE_SAME_SITE_KIND ss_kind = COREWEBVIEW2_COOKIE_SAME_SITE_KIND_LAX;
                            if (c.same_site == 0 && is_sec) ss_kind = COREWEBVIEW2_COOKIE_SAME_SITE_KIND_NONE;
                            else if (c.same_site == 2) ss_kind = COREWEBVIEW2_COOKIE_SAME_SITE_KIND_STRICT;
                            ck->put_SameSite(ss_kind);
                            if (SUCCEEDED(mgr->AddOrUpdateCookie(ck.get()))) {
                                cookies_added++;
                            }
                        }
                    }
                }
            }
        }

        // Restore currently open tabs from sessionstore-backups/recovery.jsonlz4 (or sessionstore.jsonlz4 / previous.jsonlz4).
        int tabs_added = 0;
        std::vector<std::pair<std::string, std::string>> open_tabs;
        for (const wchar_t* rel : {
            L"sessionstore-backups\\recovery.jsonlz4",
            L"sessionstore.jsonlz4",
            L"sessionstore-backups\\previous.jsonlz4"
        }) {
            fs::path sp = best_prof / rel;
            if (!fs::exists(sp, ec)) continue;
            std::string raw = ReadFileUtf8(sp.wstring());
            std::string json;
            if (DecompressMozLz4(raw, json)) {
                ParseFirefoxOpenTabs(json, open_tabs, 40);
                if (!open_tabs.empty()) break;
            }
        }
        std::unordered_set<std::wstring> existing_urls;
        for (const auto& t : tabs) existing_urls.insert(t->url);
        for (const auto& p : open_tabs) {
            std::wstring wurl = Utf8ToWide(p.second);
            if (wurl.empty() || existing_urls.count(wurl)) continue;
            existing_urls.insert(wurl);
            CreateTab(wurl, false, false, Utf8ToWide(p.first), false, true);
            tabs_added++;
        }

        std::string msg = "Firefox перенесён: +" + std::to_string(cookies_added) +
                          " входов, +" + std::to_string(tabs_added) + " вкладок";
        if (wal_active) msg += " (закрой Firefox для самых свежих)";
        EmitEvent("toast", "\"text\":\"" + JsonEscape(msg) + "\"");
    }

    void ImportFromBrowser(const std::string& src) {
        constexpr size_t kMaxBms = 5000;
        constexpr size_t kMaxHist = 2000;
        constexpr size_t kMaxTop = 16;

        std::vector<std::pair<std::string, std::string>> bms;
        std::vector<sqlite_mini::HistoryRecord> hist;
        std::vector<std::pair<std::string, std::string>> top_sites;
        std::unordered_set<std::string> seen_bm, seen_hist, seen_top;
        int profiles_scanned = 0;
        std::error_code ec;

        auto merge_hist = [&](const std::vector<sqlite_mini::HistoryRecord>& rows) {
            for (const auto& r : rows) {
                if (r.url.empty() || !seen_hist.insert(r.url).second) continue;
                hist.push_back(r);
            }
        };
        auto merge_top = [&](const std::vector<std::pair<std::string, std::string>>& rows) {
            for (const auto& p : rows) {
                if (top_sites.size() >= kMaxTop) break;
                if (p.second.empty() || !seen_top.insert(p.second).second) continue;
                top_sites.push_back(p);
            }
        };

        auto scan_chromium_profile = [&](const fs::path& prof_dir) {
            if (!fs::is_directory(prof_dir, ec)) return;
            bool touched = false;
            fs::path bm_p = prof_dir / L"Bookmarks";
            if (fs::exists(bm_p, ec)) {
                std::wstring snap = CopyDbSnapshot(bm_p.wstring());
                if (!snap.empty()) {
                    std::string data = ReadFileUtf8(snap);
                    fs::remove(fs::path(snap), ec);
                    if (!data.empty()) {
                        CollectChromiumBookmarks(data, bms, seen_bm, kMaxBms);
                        touched = true;
                    }
                }
            }
            fs::path hs_p = prof_dir / L"History";
            if (fs::exists(hs_p, ec)) {
                std::wstring snap = CopyDbSnapshot(hs_p.wstring());
                if (!snap.empty()) {
                    merge_hist(sqlite_mini::ReadChromiumHistoryRich(fs::path(snap), kMaxHist));
                    fs::remove(fs::path(snap), ec);
                    touched = true;
                }
            }
            fs::path ts_p = prof_dir / L"Top Sites";
            if (fs::exists(ts_p, ec)) {
                std::wstring snap = CopyDbSnapshot(ts_p.wstring());
                if (!snap.empty()) {
                    merge_top(sqlite_mini::ReadChromiumTopSites(fs::path(snap), kMaxTop));
                    fs::remove(fs::path(snap), ec);
                    touched = true;
                }
            }
            if (touched) profiles_scanned++;
        };

        auto scan_chromium_root = [&](const fs::path& user_data, bool root_is_profile) {
            if (!fs::is_directory(user_data, ec)) return;
            if (root_is_profile) {
                scan_chromium_profile(user_data);
                return;
            }
            scan_chromium_profile(user_data / L"Default");
            for (const auto& entry : fs::directory_iterator(user_data, ec)) {
                if (!entry.is_directory(ec)) continue;
                std::wstring nm = entry.path().filename().wstring();
                if (nm.starts_with(L"Profile ")) {
                    scan_chromium_profile(entry.path());
                }
            }
        };

        auto scan_gecko_profiles = [&](const fs::path& prof_root) {
            if (!fs::is_directory(prof_root, ec)) return;
            for (const auto& entry : fs::directory_iterator(prof_root, ec)) {
                if (!entry.is_directory(ec)) continue;
                fs::path db = entry.path() / L"places.sqlite";
                if (!fs::exists(db, ec)) continue;
                std::wstring snap = CopyDbSnapshot(db.wstring());
                if (snap.empty()) continue;
                auto fb = sqlite_mini::ReadFirefoxBookmarks(fs::path(snap), kMaxBms);
                for (auto& p : fb) {
                    if (bms.size() < kMaxBms && seen_bm.insert(p.second).second) bms.push_back(std::move(p));
                }
                merge_hist(sqlite_mini::ReadFirefoxHistoryRich(fs::path(snap), kMaxHist));
                merge_top(sqlite_mini::ReadFirefoxTopSites(fs::path(snap), kMaxTop));
                fs::remove(fs::path(snap), ec);
                profiles_scanned++;
            }
        };

        wchar_t* locald_raw = nullptr;
        wchar_t* roam_raw = nullptr;
        fs::path locald, roamd;
        if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &locald_raw)) && locald_raw) {
            locald = locald_raw;
            CoTaskMemFree(locald_raw);
        }
        if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_RoamingAppData, 0, nullptr, &roam_raw)) && roam_raw) {
            roamd = roam_raw;
            CoTaskMemFree(roam_raw);
        }

        const bool all = (src == "all");
        if (!locald.empty()) {
            if (all || src == "chrome")  scan_chromium_root(locald / L"Google" / L"Chrome" / L"User Data", false);
            if (all || src == "edge")    scan_chromium_root(locald / L"Microsoft" / L"Edge" / L"User Data", false);
            if (all || src == "brave")   scan_chromium_root(locald / L"BraveSoftware" / L"Brave-Browser" / L"User Data", false);
            if (all || src == "yandex")  scan_chromium_root(locald / L"Yandex" / L"YandexBrowser" / L"User Data", false);
            if (all || src == "vivaldi") scan_chromium_root(locald / L"Vivaldi" / L"User Data", false);
        }
        if (!roamd.empty()) {
            if (all || src == "opera")   scan_chromium_root(roamd / L"Opera Software" / L"Opera Stable", true);
            if (all || src == "operagx") scan_chromium_root(roamd / L"Opera Software" / L"Opera GX Stable", true);
            if (all || src == "firefox") {
                scan_gecko_profiles(roamd / L"Mozilla" / L"Firefox" / L"Profiles");
                scan_gecko_profiles(roamd / L"zen" / L"Profiles");
                scan_gecko_profiles(roamd / L"librewolf" / L"Profiles");
            }
        }

        if (hist.size() > kMaxHist) {
            std::partial_sort(hist.begin(), hist.begin() + static_cast<ptrdiff_t>(kMaxHist), hist.end(),
                [](const sqlite_mini::HistoryRecord& a, const sqlite_mini::HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
            hist.resize(kMaxHist);
        } else {
            std::sort(hist.begin(), hist.end(),
                [](const sqlite_mini::HistoryRecord& a, const sqlite_mini::HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
        }

        if (bms.empty() && hist.empty() && top_sites.empty()) {
            EmitEvent("toast", "\"text\":\"Данные не найдены: " + JsonEscape(src == "all" ? "ни один браузер" : src) + "\"");
            return;
        }
        std::ostringstream oss;
        oss << "{\"type\":\"imported_data\",\"source\":\"" << JsonEscape(src) << "\",\"profiles\":" << profiles_scanned << ",\"bookmarks\":[";
        for (size_t i = 0; i < bms.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{\"title\":\"" << JsonEscape(bms[i].first) << "\",\"url\":\"" << JsonEscape(bms[i].second) << "\"}";
        }
        oss << "],\"history\":[";
        for (size_t i = 0; i < hist.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{\"title\":\"" << JsonEscape(hist[i].title) << "\",\"url\":\"" << JsonEscape(hist[i].url) << "\",\"ts\":" << hist[i].ts_ms << "}";
        }
        oss << "],\"topSites\":[";
        for (size_t i = 0; i < top_sites.size(); ++i) {
            if (i > 0) oss << ",";
            oss << "{\"title\":\"" << JsonEscape(top_sites[i].first) << "\",\"url\":\"" << JsonEscape(top_sites[i].second) << "\"}";
        }
        oss << "]}";
        PostToChrome(oss.str());
    }

    void FetchOmniboxSuggestionsAsync(int seq, const std::string& raw_q) {
        std::string q = Trim(raw_q);
        if (q.empty()) return;
        HWND target_hwnd = hwnd;
        std::thread([seq, q, target_hwnd]() {
            auto* res = new SuggestResult{ seq, q, {} };
            std::string bytes, err;
            std::wstring url = L"https://suggestqueries.google.com/complete/search?client=firefox&q=" + Utf8ToWide(UrlEncode(q));
            if (HttpFetchUrlBytes(url, bytes, err)) {
                size_t first = bytes.find('[');
                size_t second = (first != std::string::npos) ? bytes.find('[', first + 1) : std::string::npos;
                if (second != std::string::npos) {
                    size_t end = bytes.find(']', second);
                    if (end != std::string::npos) {
                        res->items = JsonParseStringArray(bytes.substr(second, end - second + 1));
                        if (res->items.size() > 6) res->items.resize(6);
                    }
                }
            }
            if (!target_hwnd || !PostMessageW(target_hwnd, WM_APP_SUGGEST_DONE, 0, reinterpret_cast<LPARAM>(res))) {
                delete res;
            }
        }).detach();
    }

    void SetTabZoom(Tab* t, double zoom) {
        if (!t || !t->controller) return;
        if (!t->url.empty() && t->url.starts_with(L"https://aether.local/")) {
            t->zoom = 1.0;
            t->controller->put_ZoomFactor(1.0);
            EmitTabUpdate(*t);
            return;
        }
        zoom = std::clamp(std::round(zoom * 10.0) / 10.0, 0.25, 3.0);
        t->zoom = zoom;
        t->controller->put_ZoomFactor(zoom);
        if (!t->url.empty() && !t->url.starts_with(L"https://aether.local/")) {
            std::string host = ExtractHostUtf8(WideToUtf8(t->url));
            if (!host.empty()) {
                if (std::abs(zoom - default_zoom) < 0.01) domain_zooms.erase(host);
                else domain_zooms[host] = zoom;
                SaveSessionAndSettingsSync();
            }
        }
        EmitTabUpdate(*t);
    }

    void SetFullscreen(bool fs) {
        if (is_fullscreen == fs) return;
        is_fullscreen = fs;
        if (fs) {
            GetWindowPlacement(hwnd, &saved_placement);
            LONG_PTR style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            SetWindowLongPtrW(hwnd, GWL_STYLE, style & ~WS_THICKFRAME);
            MONITORINFO mi{};
            mi.cbSize = sizeof(mi);
            GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY), &mi);
            SetWindowPos(hwnd, HWND_TOP,
                         mi.rcMonitor.left, mi.rcMonitor.top,
                         mi.rcMonitor.right - mi.rcMonitor.left,
                         mi.rcMonitor.bottom - mi.rcMonitor.top,
                         SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
        } else {
            LONG_PTR style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            SetWindowLongPtrW(hwnd, GWL_STYLE, style | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX);
            SetWindowPlacement(hwnd, &saved_placement);
            SetWindowPos(hwnd, nullptr, 0, 0, 0, 0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
        }
        EmitEvent("fullscreen_changed", std::string("\"fullscreen\":") + (fs ? "true" : "false"));
        ResizeAll();
    }

    void RaiseContentHost() {
        if (!content_host || !chrome_host) return;
        RECT rc{};
        GetClientRect(hwnd, &rc);
        if (content_hidden_by_ui) {
            ShowWindow(chrome_host, SW_SHOWNA);
            SetWindowPos(chrome_host, HWND_TOP, 0, 0, rc.right, rc.bottom, SWP_NOACTIVATE);
            SetWindowRgn(chrome_host, nullptr, TRUE);
            ShowWindow(content_host, SW_HIDE);
            SetWindowRgn(content_host, nullptr, TRUE);
            return;
        }
        if (is_fullscreen) {
            ShowWindow(chrome_host, SW_HIDE);
            SetWindowPos(content_host, HWND_TOP, 0, 0, rc.right, rc.bottom, SWP_NOACTIVATE | SWP_SHOWWINDOW);
            return;
        }
        ShowWindow(chrome_host, SW_SHOWNA);
        SetWindowPos(chrome_host, HWND_BOTTOM, 0, 0, rc.right, rc.bottom, SWP_NOACTIVATE);
        if (content_rect_css.valid) {
            double s = GetDpiScale();
            int x = static_cast<int>(std::lround(content_rect_css.x * s));
            int y = static_cast<int>(std::lround(content_rect_css.y * s));
            int w = static_cast<int>(std::lround(content_rect_css.w * s));
            int h = static_cast<int>(std::lround(content_rect_css.h * s));
            x = std::clamp<int>(x, 0, rc.right);
            y = std::clamp<int>(y, 0, rc.bottom);
            w = std::clamp<int>(w, 1, std::max<int>(1, rc.right - x));
            h = std::clamp<int>(h, 1, std::max<int>(1, rc.bottom - y));

            HRGN rgn_full = CreateRectRgn(0, 0, rc.right, rc.bottom);
            HRGN rgn_hole = CreateRectRgn(x, y, x + w, y + h);
            if (popover_rect_css.valid) {
                int px = std::clamp<int>(static_cast<int>(std::lround(popover_rect_css.x * s)), 0, rc.right);
                int py = std::clamp<int>(static_cast<int>(std::lround(popover_rect_css.y * s)), 0, rc.bottom);
                int pw = std::clamp<int>(static_cast<int>(std::lround(popover_rect_css.w * s)), 1, std::max<int>(1, rc.right - px));
                int ph = std::clamp<int>(static_cast<int>(std::lround(popover_rect_css.h * s)), 1, std::max<int>(1, rc.bottom - py));
                int rad = std::max<int>(2, static_cast<int>(std::lround(std::max<int>(2, popover_radius_css) * 2.0 * s)));
                HRGN rgn_pop = CreateRoundRectRgn(px, py, px + pw + 1, py + ph + 1, rad, rad);
                CombineRgn(rgn_hole, rgn_hole, rgn_pop, RGN_DIFF);
                DeleteObject(rgn_pop);

                HRGN rgn_ch = CreateRectRgn(0, 0, w, h);
                HRGN rgn_ch_pop = CreateRoundRectRgn(px - x, py - y, (px - x) + pw + 1, (py - y) + ph + 1, rad, rad);
                CombineRgn(rgn_ch, rgn_ch, rgn_ch_pop, RGN_DIFF);
                DeleteObject(rgn_ch_pop);
                SetWindowRgn(content_host, rgn_ch, TRUE);
            } else {
                SetWindowRgn(content_host, nullptr, TRUE);
            }
            CombineRgn(rgn_full, rgn_full, rgn_hole, RGN_DIFF);
            DeleteObject(rgn_hole);
            SetWindowRgn(chrome_host, rgn_full, TRUE);

            SetWindowPos(content_host, HWND_TOP, x, y, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        } else {
            SetWindowRgn(chrome_host, nullptr, TRUE);
            SetWindowRgn(content_host, nullptr, TRUE);
        }
    }

    void ApplyTabBounds(Tab* t) {
        if (!t || !t->controller || !content_host) return;
        RECT crc{};
        GetClientRect(content_host, &crc);
        if (crc.left == t->applied_bounds.left && crc.top == t->applied_bounds.top &&
            crc.right == t->applied_bounds.right && crc.bottom == t->applied_bounds.bottom) {
            return;
        }
        t->applied_bounds = crc;
        t->controller->put_Bounds(crc);
    }

    void ResizeAll() {
        RECT rc{};
        GetClientRect(hwnd, &rc);
        if (chrome_host) {
            SetWindowPos(chrome_host, HWND_BOTTOM, 0, 0, rc.right, rc.bottom, SWP_NOACTIVATE);
        }
        if (chrome_ctrl) {
            chrome_ctrl->put_Bounds(rc);
        }
        RaiseContentHost();
        if (auto* act = ActiveTab()) {
            ApplyTabBounds(act);
        }
    }

    void SaveStateFile(const std::string& payload) {
        if (is_incognito) return;
        std::ofstream ofs(fs::path(state_file), std::ios::binary | std::ios::trunc);
        if (ofs) {
            ofs.write(payload.data(), static_cast<std::streamsize>(payload.size()));
        }
    }

    std::string LoadStateFile() {
        std::ifstream ifs(fs::path(state_file), std::ios::binary);
        if (!ifs) return "{}";
        std::ostringstream oss;
        oss << ifs.rdbuf();
        std::string s = oss.str();
        return s.empty() ? "{}" : s;
    }

    void EmitRecentDownloads() {
        if (is_incognito) return;
        wchar_t* dl = nullptr;
        if (FAILED(SHGetKnownFolderPath(FOLDERID_Downloads, 0, nullptr, &dl)) || !dl) return;
        fs::path dir(dl);
        CoTaskMemFree(dl);
        std::error_code ec;
        if (!fs::exists(dir, ec) || !fs::is_directory(dir, ec)) return;
        struct Item { std::wstring name; std::wstring path; uintmax_t size; fs::file_time_type mt; };
        std::vector<Item> items;
        for (const auto& entry : fs::directory_iterator(dir, fs::directory_options::skip_permission_denied, ec)) {
            if (ec) { ec.clear(); continue; }
            if (!entry.is_regular_file(ec)) continue;
            std::wstring fn = entry.path().filename().wstring();
            std::wstring low = fn;
            for (auto& ch : low) ch = static_cast<wchar_t>(std::towlower(ch));
            if (low.empty() || low == L"desktop.ini" || low.starts_with(L".") ||
                low.ends_with(L".crdownload") || low.ends_with(L".part") || low.ends_with(L".tmp")) {
                continue;
            }
            DWORD attrs = GetFileAttributesW(entry.path().c_str());
            if (attrs != INVALID_FILE_ATTRIBUTES && (attrs & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM))) continue;
            uintmax_t sz = entry.file_size(ec);
            if (ec) { ec.clear(); sz = 0; }
            auto mt = entry.last_write_time(ec);
            if (ec) { ec.clear(); continue; }
            items.push_back({ fn, entry.path().wstring(), sz, mt });
        }
        std::sort(items.begin(), items.end(), [](const Item& a, const Item& b) { return a.mt > b.mt; });
        if (items.size() > 10) items.resize(10);
        std::ostringstream oss;
        oss << "{\"type\":\"downloads_recent\",\"items\":[";
        for (size_t i = 0; i < items.size(); ++i) {
            if (i) oss << ",";
            oss << "{\"name\":\"" << JsonEscape(WideToUtf8(items[i].name))
                << "\",\"path\":\"" << JsonEscape(WideToUtf8(items[i].path))
                << "\",\"size\":" << items[i].size << "}";
        }
        oss << "]}";
        PostToChrome(oss.str());
    }

    void HandleChromeMessage(const std::string& json) {
        const std::string action = JsonGetString(json, "action");
        if (action == "ui_ready") {
            ui_is_ready = true;
            std::string saved = LoadStateFile();
            std::string msg = "{\"type\":\"state_loaded\",\"data\":" + saved +
                ",\"hostConfig\":{\"theme\":\"" + JsonEscape(current_theme) +
                "\",\"winterMode\":" + (winter_mode ? "true" : "false") +
                ",\"searchEngine\":\"" + JsonEscape(search_engine) +
                "\",\"shield\":" + (adblock.enabled() ? "true" : "false") +
                ",\"restoreSession\":" + (restore_session ? "true" : "false") +
                ",\"autoSleep\":" + std::to_string(auto_sleep_minutes) +
                ",\"prewarm\":" + (prewarm_enabled ? "true" : "false") +
                ",\"incognito\":" + (is_incognito ? "true" : "false") +
                ",\"httpsOnly\":" + (https_only ? "true" : "false") +
                ",\"clearOnExit\":" + (clear_on_exit ? "true" : "false") +
                ",\"alwaysOnTop\":" + (always_on_top ? "true" : "false") +
                ",\"isDefaultBrowser\":" + (IsDefaultBrowser() ? "true" : "false") +
                ",\"appVersion\":\"" + std::string(kAppVersion) + "\"" +
                ",\"uiLang\":\"" + JsonEscape(ui_lang) + "\"" +
                ",\"updateUrl\":\"" + JsonEscape(update_feed_url) + "\"" +
                ",\"autoUpdateOnLaunch\":" + (auto_update_on_launch ? "true" : "false") +
                ",\"defaultPromptDismissed\":" + (default_prompt_dismissed ? "true" : "false") +
                "}}";
            PostToChrome(msg);
            if (tabs.empty()) {
                CreateTab(pending_start_url_, true);
            } else {
                for (auto& t : tabs) {
                    std::ostringstream oss;
                    oss << "{\"type\":\"tab_created\",\"id\":" << t->id
                        << ",\"url\":\"" << JsonEscape(WideToUtf8(t->url)) << "\""
                        << ",\"active\":" << (t->id == active_tab_id ? "true" : "false") << "}";
                    PostToChrome(oss.str());
                    t->last_emit_json.clear();
                    EmitTabUpdate(*t);
                }
            }
            EmitPluginsState();
            EmitNativeExtensions(chrome_wv.get());
            EmitRecentDownloads();
            SetTimer(hwnd, kTimerPrewarm, 500, nullptr);
            return;
        }
        if (action == "open_settings") {
            CreateTab(kSettingsUrl, true);
            return;
        }
        if (action == "open_incognito") {
            LaunchIncognitoWindow();
            return;
        }
        if (action == "set_default_browser") {
            OpenDefaultBrowserSettings();
            return;
        }
        if (action == "dismiss_default_prompt") {
            default_prompt_dismissed = true;
            SaveSessionAndSettingsSync();
            return;
        }
        if (action == "dl_pause") {
            if (auto* d = FindDownload(JsonGetInt(json, "id", 0)); d && d->op) {
                d->op->Pause();
                d->state = "paused";
                d->speed_bps = 0.0;
                EmitDownloadUpdate(*d, false);
            }
            return;
        }
        if (action == "dl_resume") {
            if (auto* d = FindDownload(JsonGetInt(json, "id", 0)); d && d->op) {
                d->op->Resume();
                d->state = "in_progress";
                d->speed_tick_ms = GetTickCount64();
                d->last_bytes = d->received;
                EmitDownloadUpdate(*d, false);
                if (hwnd) SetTimer(hwnd, kTimerDownloadPoll, 350, nullptr);
            }
            return;
        }
        if (action == "dl_cancel") {
            if (auto* d = FindDownload(JsonGetInt(json, "id", 0)); d && d->op) {
                d->op->Cancel();
                d->state = "cancelled";
                d->speed_bps = 0.0;
                EmitDownloadUpdate(*d, false);
            }
            return;
        }
        if (action == "dl_open") {
            std::wstring target_path;
            if (auto* d = FindDownload(JsonGetInt(json, "id", 0))) {
                RefreshDownloadMetadata(*d);
                target_path = d->path;
            } else {
                std::string p_u8 = JsonGetString(json, "path");
                if (!p_u8.empty()) target_path = Utf8ToWide(p_u8);
            }
            if (target_path.empty() || GetFileAttributesW(target_path.c_str()) == INVALID_FILE_ATTRIBUTES) {
                EmitEvent("toast", "\"text\":\"Файл не найден на диске\"");
            } else {
                auto open_checked = [this, target_path]() {
                    EnsureMarkOfTheWeb(target_path);
                    INT_PTR rc = reinterpret_cast<INT_PTR>(ShellExecuteW(hwnd, L"open", target_path.c_str(), nullptr, nullptr, SW_SHOWNORMAL));
                    if (rc <= 32 && rc == SE_ERR_NOASSOC) {
                        rc = reinterpret_cast<INT_PTR>(ShellExecuteW(hwnd, L"openas", target_path.c_str(), nullptr, nullptr, SW_SHOWNORMAL));
                    }
                    if (rc <= 32) {
                        std::wstring arg = L"/select,\"" + target_path + L"\"";
                        ShellExecuteW(hwnd, L"open", L"explorer.exe", arg.c_str(), nullptr, SW_SHOWNORMAL);
                        EmitEvent("toast", "\"text\":\"Не удалось открыть напрямую — показан в папке\"");
                    }
                };
                std::wstring ext_w;
                bool dbl_ext = false, has_rtlo = false;
                std::wstring fname = fs::path(target_path).filename().wstring();
                if (IsRiskyDownloadName(fname, ext_w, dbl_ext, has_rtlo)) {
                    std::string ext_badge = WideToUtf8(ext_w);
                    if (!ext_badge.empty() && ext_badge[0] == '.') ext_badge.erase(0, 1);
                    for (char& c : ext_badge) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
                    std::string body_u8 = has_rtlo
                        ? "ОПАСНО: в имени файла скрытые символы подмены расширения (RTLO)! Лучше не запускайте этот файл."
                        : (dbl_ext
                            ? "ОПАСНО: файл с двойным расширением маскируется под документ или картинку. Уверены, что хотите открыть?"
                            : "Это исполняемый файл, скрипт, ярлык или образ диска. Запускайте, только если уверены в источнике.");
                    std::string meta_u8 = "\"sub\":\"Запуск из загрузок\",\"file\":\"" + JsonEscape(WideToUtf8(fname)) + "\",\"ext\":\"" + JsonEscape(ext_badge) + "\"";
                    RequestGlassConfirm("warn", "Запустить файл?", body_u8, "Запустить", "Отмена", [open_checked](bool allow) {
                        if (allow) open_checked();
                    }, meta_u8);
                } else {
                    open_checked();
                }
            }
            return;
        }
        if (action == "dl_reveal") {
            std::wstring target_path;
            if (auto* d = FindDownload(JsonGetInt(json, "id", 0))) {
                RefreshDownloadMetadata(*d);
                target_path = d->path;
            } else {
                std::string p_u8 = JsonGetString(json, "path");
                if (!p_u8.empty()) target_path = Utf8ToWide(p_u8);
            }
            if (!target_path.empty() && GetFileAttributesW(target_path.c_str()) != INVALID_FILE_ATTRIBUTES) {
                std::wstring arg = L"/select,\"" + target_path + L"\"";
                ShellExecuteW(hwnd, L"open", L"explorer.exe", arg.c_str(), nullptr, SW_SHOWNORMAL);
            } else {
                EmitEvent("toast", "\"text\":\"Файл не найден на диске\"");
            }
            return;
        }
        if (action == "dl_remove") {
            int id = JsonGetInt(json, "id", 0);
            downloads.erase(std::remove_if(downloads.begin(), downloads.end(), [id](const auto& d) { return d->id == id; }), downloads.end());
            return;
        }
        if (action == "dl_clear_done") {
            downloads.erase(std::remove_if(downloads.begin(), downloads.end(), [](const auto& d) {
                return d->state == "completed" || d->state == "cancelled";
            }), downloads.end());
            return;
        }
        if (action == "set_perf") {
            auto_sleep_minutes = JsonGetInt(json, "autoSleep", auto_sleep_minutes);
            prewarm_enabled = JsonGetBool(json, "prewarm", prewarm_enabled);
            if (!prewarm_enabled && spare_tab) {
                if (spare_tab->controller) spare_tab->controller->Close();
                spare_tab.reset();
            } else if (prewarm_enabled && !spare_tab) {
                SetTimer(hwnd, kTimerPrewarm, 300, nullptr);
            }
            SaveSessionAndSettingsSync();
            return;
        }
        if (action == "state_save") {
            std::string payload = JsonGetString(json, "data");
            if (!payload.empty()) {
                SaveStateFile(payload);
            }
            return;
        }
        if (action == "layout_rect") {
            content_rect_css.x = JsonGetInt(json, "x", 0);
            content_rect_css.y = JsonGetInt(json, "y", 0);
            content_rect_css.w = JsonGetInt(json, "w", 0);
            content_rect_css.h = JsonGetInt(json, "h", 0);
            content_rect_css.valid = (content_rect_css.w > 0 && content_rect_css.h > 0);
            RaiseContentHost();
            for (auto& t : tabs) {
                ApplyTabBounds(t.get());
            }
            return;
        }
        if (action == "popover_rect") {
            bool was_valid = popover_rect_css.valid;
            popover_rect_css.x = JsonGetInt(json, "x", 0);
            popover_rect_css.y = JsonGetInt(json, "y", 0);
            popover_rect_css.w = JsonGetInt(json, "w", 0);
            popover_rect_css.h = JsonGetInt(json, "h", 0);
            popover_radius_css = JsonGetInt(json, "r", 18);
            popover_rect_css.valid = (popover_rect_css.w > 0 && popover_rect_css.h > 0);
            if (popover_rect_css.valid && !was_valid && hwnd) {
                outside_prev_down = ((GetAsyncKeyState(VK_LBUTTON) | GetAsyncKeyState(VK_RBUTTON) | GetAsyncKeyState(VK_MBUTTON)) & 0x8000) != 0;
                SetTimer(hwnd, kTimerOutsideClick, 35, nullptr);
            } else if (!popover_rect_css.valid && was_valid && hwnd) {
                KillTimer(hwnd, kTimerOutsideClick);
                outside_prev_down = false;
            }
            RaiseContentHost();
            return;
        }
        if (action == "content_visible") {
            bool vis = JsonGetBool(json, "visible", true);
            content_hidden_by_ui = !vis;
            if (auto* t = ActiveTab(); t && t->controller) {
                t->controller->put_IsVisible(vis && !t->suspended);
            }
            RaiseContentHost();
            return;
        }
        if (action == "tab_new" || action == "new_tab") {
            std::string u = JsonGetString(json, "url");
            bool ap = JsonGetBool(json, "autoplay", false);
            CreateTab(u.empty() ? kNewTabUrl : ResolveInputToUrl(u), true, false, L"", ap);
            return;
        }
        if (action == "restore_backup_session") {
            RestoreBackupSessionTabs();
            return;
        }
        if (action == "tab_switch") {
            SwitchTab(JsonGetInt(json, "id", -1));
            return;
        }
        if (action == "tab_close") {
            CloseTab(JsonGetInt(json, "id", active_tab_id));
            return;
        }
        if (action == "tab_pin") {
            if (auto* t = FindTab(JsonGetInt(json, "id", active_tab_id))) {
                t->pinned = !t->pinned;
                EmitTabUpdate(*t);
            }
            return;
        }
        if (action == "tab_reorder") {
            std::string ord = JsonGetString(json, "order");
            if (!ord.empty()) {
                std::vector<int> want;
                std::stringstream ss(ord);
                std::string tok;
                while (std::getline(ss, tok, ',')) {
                    try { want.push_back(std::stoi(tok)); } catch (...) {}
                }
                if (!want.empty()) {
                    std::vector<std::unique_ptr<Tab>> next_tabs;
                    for (int wid : want) {
                        for (auto& pt : tabs) {
                            if (pt && pt->id == wid) {
                                next_tabs.push_back(std::move(pt));
                                break;
                            }
                        }
                    }
                    for (auto& pt : tabs) {
                        if (pt) next_tabs.push_back(std::move(pt));
                    }
                    tabs = std::move(next_tabs);
                    SaveSessionAndSettingsSync();
                }
            }
            return;
        }
        if (action == "omnibox_suggest") {
            int seq = JsonGetInt(json, "seq", 0);
            std::string q = JsonGetString(json, "q");
            FetchOmniboxSuggestionsAsync(seq, q);
            return;
        }
        if (action == "import_browser") {
            ImportFromBrowser(JsonGetString(json, "source"));
            return;
        }
        if (action == "tab_mute") {
            if (auto* t = FindTab(JsonGetInt(json, "id", active_tab_id))) {
                if (!t->audio_playing && !t->muted) return;
                t->muted = !t->muted;
                if (t->webview8) t->webview8->put_IsMuted(t->muted ? TRUE : FALSE);
                EmitTabUpdate(*t);
            }
            return;
        }
        if (action == "tab_suspend") {
            if (auto* t = FindTab(JsonGetInt(json, "id", -1))) {
                if (t->suspended) ResumeTab(t);
                else SuspendTab(t);
            }
            return;
        }
        if (action == "tab_suspend_others") {
            int started = 0;
            int already_sleeping = 0;
            for (auto& t : tabs) {
                if (t->id != active_tab_id && !t->pinned && !t->audio_playing) {
                    if (t->suspended) {
                        ++already_sleeping;
                    } else {
                        ++started;
                        SuspendTab(t.get());
                    }
                }
            }
            if (started > 0) {
                EmitEvent("toast", "\"text\":\"Усыплено вкладок: " + std::to_string(started) + "\"");
            } else if (already_sleeping > 0) {
                EmitEvent("toast", "\"text\":\"Все фоновые вкладки уже спят\"");
            } else {
                EmitEvent("toast", "\"text\":\"Нет фоновых вкладок для сна\"");
            }
            return;
        }
        if (action == "tab_duplicate") {
            if (auto* t = FindTab(JsonGetInt(json, "id", active_tab_id))) {
                CreateTab(t->url, true);
            }
            return;
        }
        if (action == "tab_reopen_closed") {
            ReopenClosedTab();
            return;
        }
        if (action == "nav_go") {
            std::string raw = JsonGetString(json, "url");
            if (auto* t = ActiveTab()) {
                std::wstring target = ResolveInputToUrl(raw);
                t->url = target;
                if (t->deferred_load && !t->controller) {
                    ResumeTab(t);
                } else if (t->webview) {
                    if (t->suspended) ResumeTab(t);
                    t->webview->Navigate(target.c_str());
                    if (t->controller) t->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                }
            }
            return;
        }
        if (action == "nav_back") {
            if (auto* t = ActiveTab()) {
                ResumeTab(t);
                if (t->webview) t->webview->GoBack();
            }
            return;
        }
        if (action == "nav_forward") {
            if (auto* t = ActiveTab()) {
                ResumeTab(t);
                if (t->webview) t->webview->GoForward();
            }
            return;
        }
        if (action == "nav_reload") {
            if (auto* t = ActiveTab()) {
                ResumeTab(t);
                if (t->webview) t->webview->Reload();
            }
            return;
        }
        if (action == "nav_stop") {
            if (auto* t = ActiveTab(); t && t->webview) t->webview->Stop();
            return;
        }
        if (action == "nav_home") {
            if (auto* t = ActiveTab()) {
                std::wstring dest = (home_url == "aether://newtab" || home_url.empty())
                    ? kNewTabUrl
                    : ResolveInputToUrl(home_url);
                t->url = dest;
                if (t->deferred_load && !t->controller) {
                    ResumeTab(t);
                } else if (t->webview) {
                    ResumeTab(t);
                    t->webview->Navigate(dest.c_str());
                }
            }
            return;
        }
        if (action == "shield_toggle") {
            adblock.set_enabled(!adblock.enabled());
            SaveSessionAndSettingsSync();
            EmitEvent("shield_state", std::string("\"enabled\":") + (adblock.enabled() ? "true" : "false") +
                                      ",\"totalBlocked\":" + std::to_string(total_blocked));
            return;
        }
        if (action == "set_search_engine") {
            std::string eng = JsonGetString(json, "engine");
            if (!eng.empty()) {
                search_engine = eng;
                SaveSessionAndSettingsSync();
                std::string sev = "{\"type\":\"setting_sync\",\"key\":\"searchEngine\",\"value\":\"" + JsonEscape(eng) + "\"}";
                PostToChrome(sev);
                BroadcastToLocalPages(sev);
            }
            return;
        }
        if (action == "update_check_now") {
            TriggerUpdateCheck(true);
            return;
        }
        if (action == "set_auto_update") {
            auto_update_on_launch = JsonGetBool(json, "enabled", false);
            SaveSessionAndSettingsSync();
            std::string sev = std::string("{\"type\":\"setting_sync\",\"key\":\"autoUpdateOnLaunch\",\"value\":") + (auto_update_on_launch ? "true" : "false") + "}";
            PostToChrome(sev);
            BroadcastToLocalPages(sev);
            return;
        }
        if (action == "update_download") {
            std::string u = Trim(JsonGetString(json, "url"));
            if (!u.empty() && u.starts_with("https://")) {
                update_latest_url = u;
            }
            StartUpdateDownload();
            return;
        }
        if (action == "update_dismiss") {
            std::string rid = JsonGetString(json, "releaseId");
            if (!rid.empty()) update_dismissed_id = rid;
            else if (!update_latest_release_id.empty()) update_dismissed_id = update_latest_release_id;
            SaveSessionAndSettingsSync();
            return;
        }
        if (action == "set_theme") {
            std::string th = JsonGetString(json, "theme");
            if (!th.empty()) {
                current_theme = (th == "newyear" ? "obsidian" : th);
                SaveSessionAndSettingsSync();
                RefreshPluginsOnAllTabs();
                BroadcastToLocalPages("{\"type\":\"theme_changed\",\"theme\":\"" + JsonEscape(current_theme) + "\",\"clearCustomBg\":true}");
            }
            return;
        }
        if (action == "set_winter_mode") {
            winter_mode = JsonGetBool(json, "enabled", false);
            SaveSessionAndSettingsSync();
            RefreshPluginsOnAllTabs();
            std::string ev = std::string("{\"type\":\"winter_mode_changed\",\"enabled\":") + (winter_mode ? "true" : "false") + "}";
            PostToChrome(ev);
            BroadcastToLocalPages(ev);
            return;
        }
        if (action == "set_lang") {
            std::string lng = JsonGetString(json, "lang");
            if (!lng.empty()) {
                ui_lang = lng;
                SaveSessionAndSettingsSync();
                std::string ev = "{\"type\":\"lang_changed\",\"lang\":\"" + JsonEscape(ui_lang) + "\"}";
                PostToChrome(ev);
                BroadcastToLocalPages(ev);
            }
            return;
        }
        if (action == "nt_layout_sync") {
            PostToChrome("{\"type\":\"nt_layout_changed\"}");
            BroadcastToLocalPages("{\"type\":\"nt_layout_changed\"}");
            return;
        }
        if (action == "open_newtab_edit") {
            if (auto* act = ActiveTab(); act && act->url == kNewTabUrl && act->webview) {
                act->webview->PostWebMessageAsJson(L"{\"type\":\"nt_enter_edit\"}");
            } else {
                CreateTab(kNewTabUrl, true);
            }
            return;
        }
        if (action == "find_text") {
            std::string q = JsonGetString(json, "query");
            bool back = JsonGetBool(json, "backward", false);
            bool match_case = JsonGetBool(json, "matchCase", false);
            bool reset_idx = JsonGetBool(json, "reset", false);
            if (auto* t = ActiveTab(); t && t->webview) {
                std::ostringstream js;
                js << R"JS((() => {
  const query = )JS" << "\"" << SanitizeJsString(q) << "\"" << R"JS(;
  const back = )JS" << (back ? "true" : "false") << R"JS(;
  const matchCase = )JS" << (match_case ? "true" : "false") << R"JS(;
  const resetIdx = )JS" << (reset_idx ? "true" : "false") << R"JS(;
  function clearMarks() {
    document.querySelectorAll('mark.__mopsx_hl').forEach((m) => {
      const p = m.parentNode;
      if (p) {
        p.replaceChild(document.createTextNode(m.textContent || ''), m);
        p.normalize();
      }
    });
    const st = document.getElementById('__mopsx_find_style');
    if (st) st.remove();
  }
  if (!query) {
    clearMarks();
    window.__mopsxFindState = null;
    return { total: 0, current: 0 };
  }
  if (!document.getElementById('__mopsx_find_style')) {
    const st = document.createElement('style');
    st.id = '__mopsx_find_style';
    st.textContent = 'mark.__mopsx_hl{background:rgba(250,204,21,0.38)!important;color:inherit!important;border-radius:3px!important;padding:0 1px!important;box-shadow:0 0 0 1px rgba(250,204,21,0.55)!important;}mark.__mopsx_hl.__mopsx_cur{background:#a78bfa!important;color:#fff!important;box-shadow:0 0 0 2px rgba(167,139,250,0.8),0 2px 10px rgba(167,139,250,0.55)!important;}';
    (document.head || document.documentElement).appendChild(st);
  }
  const prev = window.__mopsxFindState;
  const needRebuild = resetIdx || !prev || prev.query !== query || prev.matchCase !== matchCase || document.querySelectorAll('mark.__mopsx_hl').length === 0;
  let marks;
  let idx = prev ? prev.idx : -1;
  if (needRebuild) {
    clearMarks();
    const st = document.createElement('style');
    st.id = '__mopsx_find_style';
    st.textContent = 'mark.__mopsx_hl{background:rgba(250,204,21,0.38)!important;color:inherit!important;border-radius:3px!important;padding:0 1px!important;box-shadow:0 0 0 1px rgba(250,204,21,0.55)!important;}mark.__mopsx_hl.__mopsx_cur{background:#a78bfa!important;color:#fff!important;box-shadow:0 0 0 2px rgba(167,139,250,0.8),0 2px 10px rgba(167,139,250,0.55)!important;}';
    (document.head || document.documentElement).appendChild(st);
    const root = document.body || document.documentElement;
    if (!root) return { total: 0, current: 0 };
    const needle = matchCase ? query : query.toLowerCase();
    const nLen = query.length;
    const skip = new Set(['SCRIPT','STYLE','NOSCRIPT','TEXTAREA','INPUT','SELECT','SVG','CANVAS']);
    const nodes = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = w.nextNode())) {
      const p = node.parentElement;
      if (!p || skip.has(p.tagName) || p.closest('#__mopsx_reader_overlay') || p.isContentEditable) continue;
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (node.nodeValue && node.nodeValue.length >= nLen) nodes.push(node);
    }
    let count = 0;
    for (const tn of nodes) {
      if (count >= 1200) break;
      const text = tn.nodeValue;
      const hay = matchCase ? text : text.toLowerCase();
      let pos = hay.indexOf(needle);
      if (pos < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (pos >= 0 && count < 1200) {
        if (pos > last) frag.appendChild(document.createTextNode(text.slice(last, pos)));
        const mk = document.createElement('mark');
        mk.className = '__mopsx_hl';
        mk.textContent = text.slice(pos, pos + nLen);
        frag.appendChild(mk);
        count++;
        last = pos + nLen;
        pos = hay.indexOf(needle, last);
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      tn.parentNode.replaceChild(frag, tn);
    }
    marks = Array.from(document.querySelectorAll('mark.__mopsx_hl'));
    idx = marks.length > 0 ? 0 : -1;
  } else {
    marks = Array.from(document.querySelectorAll('mark.__mopsx_hl'));
    if (marks.length === 0) {
      idx = -1;
    } else {
      idx = back ? (idx - 1 + marks.length) % marks.length : (idx + 1) % marks.length;
    }
  }
  marks.forEach((m, i) => m.classList.toggle('__mopsx_cur', i === idx));
  if (idx >= 0 && marks[idx]) {
    try { marks[idx].scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); } catch {}
  }
  window.__mopsxFindState = { query, matchCase, idx };
  return { total: marks.length, current: idx >= 0 ? idx + 1 : 0 };
})();)JS";
                auto* cb = MakeCallback<ICoreWebView2ExecuteScriptCompletedHandler, HRESULT, LPCWSTR>(
                    IID_ICoreWebView2ExecuteScriptCompletedHandler,
                    [this](HRESULT hr, LPCWSTR json_w) -> HRESULT {
                        int total = 0, current = 0;
                        if (SUCCEEDED(hr) && json_w) {
                            std::string out = WideToUtf8(json_w);
                            total = JsonGetInt(out, "total", 0);
                            current = JsonGetInt(out, "current", 0);
                        }
                        EmitEvent("find_result", "\"total\":" + std::to_string(total) + ",\"current\":" + std::to_string(current));
                        return S_OK;
                    });
                t->webview->ExecuteScript(Utf8ToWide(js.str()).c_str(), cb);
                cb->Release();
            } else {
                EmitEvent("find_result", "\"total\":0,\"current\":0");
            }
            return;
        }
        if (action == "find_clear") {
            if (auto* t = ActiveTab(); t && t->webview) {
                t->webview->ExecuteScript(LR"JS((() => {
  document.querySelectorAll('mark.__mopsx_hl').forEach((m) => {
    const p = m.parentNode;
    if (p) { p.replaceChild(document.createTextNode(m.textContent || ''), m); p.normalize(); }
  });
  const st = document.getElementById('__mopsx_find_style');
  if (st) st.remove();
  window.__mopsxFindState = null;
})();)JS", nullptr);
            }
            return;
        }
        if (action == "zoom_set") {
            if (auto* t = ActiveTab()) {
                SetTabZoom(t, JsonGetDouble(json, "zoom", 1.0));
            }
            return;
        }
        if (action == "devtools_open") {
            if (auto* t = ActiveTab(); t && t->webview) t->webview->OpenDevToolsWindow();
            return;
        }
        if (action == "confirm_reply") {
            int cid = JsonGetInt(json, "id", -1);
            bool ok = JsonGetBool(json, "ok", false);
            auto it = pending_confirms.find(cid);
            if (it != pending_confirms.end()) {
                auto cb = std::move(it->second);
                pending_confirms.erase(it);
                if (cb) cb(ok);
            }
            return;
        }
        if (action == "page_ctx_cmd") {
            std::string cmd = JsonGetString(json, "cmd");
            std::string val = JsonGetString(json, "value");
            auto send_ctrl_key = [this](WORD vk) {
                if (auto* act = ActiveTab(); act && act->controller) {
                    act->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
                }
                INPUT in[4]{};
                in[0].type = INPUT_KEYBOARD; in[0].ki.wVk = VK_CONTROL;
                in[1].type = INPUT_KEYBOARD; in[1].ki.wVk = vk;
                in[2].type = INPUT_KEYBOARD; in[2].ki.wVk = vk; in[2].ki.dwFlags = KEYEVENTF_KEYUP;
                in[3].type = INPUT_KEYBOARD; in[3].ki.wVk = VK_CONTROL; in[3].ki.dwFlags = KEYEVENTF_KEYUP;
                SendInput(4, in, sizeof(INPUT));
            };
            auto copy_utf8 = [this](const std::string& s) {
                std::wstring w = Utf8ToWide(s);
                if (!OpenClipboard(hwnd)) return;
                EmptyClipboard();
                size_t bytes = (w.size() + 1) * sizeof(wchar_t);
                HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, bytes);
                if (hMem) {
                    void* dst = GlobalLock(hMem);
                    if (dst) {
                        memcpy(dst, w.c_str(), bytes);
                        GlobalUnlock(hMem);
                        SetClipboardData(CF_UNICODETEXT, hMem);
                    } else {
                        GlobalFree(hMem);
                    }
                }
                CloseClipboard();
            };
            if (cmd == "back") {
                if (auto* t = ActiveTab(); t && t->webview) t->webview->GoBack();
            } else if (cmd == "forward") {
                if (auto* t = ActiveTab(); t && t->webview) t->webview->GoForward();
            } else if (cmd == "reload") {
                if (auto* t = ActiveTab(); t && t->webview) t->webview->Reload();
            } else if (cmd == "open_new_tab" && !val.empty()) {
                CreateTab(Utf8ToWide(val), true);
            } else if (cmd == "open_bg_tab" && !val.empty()) {
                CreateTab(Utf8ToWide(val), false);
            } else if (cmd == "search_text" && !val.empty()) {
                CreateTab(ResolveInputToUrl(val), true);
            } else if (cmd == "copy_text" && !val.empty()) {
                copy_utf8(val);
                EmitEvent("toast", "\"text\":\"Скопировано\"");
            } else if (cmd == "copy") {
                if (!val.empty()) { copy_utf8(val); EmitEvent("toast", "\"text\":\"Скопировано\""); }
                else send_ctrl_key('C');
            } else if (cmd == "cut") {
                send_ctrl_key('X');
            } else if (cmd == "paste") {
                send_ctrl_key('V');
            } else if (cmd == "select_all") {
                send_ctrl_key('A');
            } else if (cmd == "print") {
                if (auto* t = ActiveTab(); t && t->webview) t->webview->ExecuteScript(L"window.print()", nullptr);
            } else if (cmd == "save_page") {
                send_ctrl_key('S');
            } else if (cmd == "copy_image" && !val.empty()) {
                HWND h_tgt = hwnd;
                std::wstring img_url = Utf8ToWide(val);
                EmitEvent("toast", "\"text\":\"Копирую изображение...\"");
                std::thread([h_tgt, img_url]() {
                    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
                    bool ok = false;
                    auto raw = image_tools::FetchUrlBytes(img_url);
                    UINT w = 0, h = 0;
                    std::vector<uint8_t> bgra;
                    if (!raw.empty() && image_tools::DecodeToBgra(raw, w, h, bgra)) {
                        ok = image_tools::PutBgraToClipboard(h_tgt, w, h, bgra);
                    }
                    CoUninitialize();
                    PostMessageW(h_tgt, WM_APP_TOAST, 0, reinterpret_cast<LPARAM>(
                        new std::string(ok ? "Изображение скопировано" : "Не удалось скопировать фото")));
                }).detach();
            } else if ((cmd == "save_image" || cmd == "save_image_png") && !val.empty()) {
                const bool as_png = (cmd == "save_image_png");
                std::wstring img_url = Utf8ToWide(val);
                std::wstring suggested = image_tools::SuggestFilenameFromUrl(img_url, as_png ? L".png" : nullptr);
                wchar_t file_buf[MAX_PATH * 2]{};
                wcsncpy_s(file_buf, suggested.c_str(), _TRUNCATE);
                OPENFILENAMEW ofn{};
                ofn.lStructSize = sizeof(ofn);
                ofn.hwndOwner = hwnd;
                ofn.lpstrFile = file_buf;
                ofn.nMaxFile = static_cast<DWORD>(std::size(file_buf));
                ofn.lpstrFilter = as_png
                    ? L"PNG изображение (*.png)\0*.png\0Все файлы (*.*)\0*.*\0\0"
                    : L"Изображения\0*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg\0Все файлы (*.*)\0*.*\0\0";
                ofn.lpstrDefExt = as_png ? L"png" : nullptr;
                ofn.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST;
                if (GetSaveFileNameW(&ofn)) {
                    std::wstring out_path = file_buf;
                    HWND h_tgt = hwnd;
                    std::thread([h_tgt, img_url, out_path, as_png]() {
                        CoInitializeEx(nullptr, COINIT_MULTITHREADED);
                        bool ok = false;
                        auto raw = image_tools::FetchUrlBytes(img_url);
                        if (!raw.empty()) {
                            if (as_png) {
                                UINT w = 0, h = 0;
                                std::vector<uint8_t> bgra;
                                if (image_tools::DecodeToBgra(raw, w, h, bgra)) {
                                    ok = image_tools::SaveBgraAsPng(out_path, w, h, bgra);
                                }
                            } else {
                                std::ofstream ofs(fs::path(out_path), std::ios::binary);
                                if (ofs) {
                                    ofs.write(reinterpret_cast<const char*>(raw.data()), static_cast<std::streamsize>(raw.size()));
                                    ok = ofs.good();
                                }
                            }
                        }
                        CoUninitialize();
                        PostMessageW(h_tgt, WM_APP_TOAST, 0, reinterpret_cast<LPARAM>(
                            new std::string(ok ? "Изображение сохранено" : "Не удалось сохранить фото")));
                    }).detach();
                }
            } else if (cmd == "inspect") {
                if (auto* t = ActiveTab(); t && t->webview) t->webview->OpenDevToolsWindow();
            }
            return;
        }
        if (action == "win_drag") {
            ReleaseCapture();
            SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
            return;
        }
        if (action == "win_resize") {
            if (IsZoomed(hwnd) || is_fullscreen) return;
            std::string edge = JsonGetString(json, "edge");
            WPARAM ht = 0;
            if (edge == "left") ht = HTLEFT;
            else if (edge == "right") ht = HTRIGHT;
            else if (edge == "top") ht = HTTOP;
            else if (edge == "bottom") ht = HTBOTTOM;
            else if (edge == "topleft") ht = HTTOPLEFT;
            else if (edge == "topright") ht = HTTOPRIGHT;
            else if (edge == "bottomleft") ht = HTBOTTOMLEFT;
            else if (edge == "bottomright") ht = HTBOTTOMRIGHT;
            if (ht != 0) {
                ReleaseCapture();
                SendMessageW(hwnd, WM_NCLBUTTONDOWN, ht, 0);
            }
            return;
        }
        if (action == "win_min") {
            ShowWindow(hwnd, SW_MINIMIZE);
            return;
        }
        if (action == "win_max") {
            if (IsZoomed(hwnd)) ShowWindow(hwnd, SW_RESTORE);
            else ShowWindow(hwnd, SW_MAXIMIZE);
            return;
        }
        if (action == "win_close") {
            PostMessageW(hwnd, WM_CLOSE, 0, 0);
            return;
        }
        if (action == "win_fullscreen") {
            SetFullscreen(!is_fullscreen);
            return;
        }
        if (action == "open_downloads_folder") {
            wchar_t* dl = nullptr;
            if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Downloads, 0, nullptr, &dl)) && dl) {
                ShellExecuteW(hwnd, L"open", dl, nullptr, nullptr, SW_SHOWNORMAL);
                CoTaskMemFree(dl);
            }
            return;
        }
        if (action == "set_https_only") {
            https_only = JsonGetBool(json, "enabled", false);
            SaveSessionAndSettingsSync();
            EmitEvent("toast", std::string("\"text\":\"") + (https_only ? "HTTPS-Only включён" : "HTTPS-Only выключен") + "\"");
            return;
        }
        if (action == "set_always_on_top") {
            always_on_top = JsonGetBool(json, "enabled", false);
            SetAlwaysOnTop(always_on_top);
            SaveSessionAndSettingsSync();
            EmitEvent("toast", std::string("\"text\":\"") + (always_on_top ? "Окно закреплено поверх" : "Обычный режим окна") + "\"");
            return;
        }
        if (action == "reader_mode") {
            ToggleReaderModeOnActiveTab();
            return;
        }
        if (action == "capture_screenshot") {
            CaptureActiveTabScreenshot();
            return;
        }
        if (action == "page_print") {
            if (auto* t = ActiveTab(); t && t->webview) {
                t->webview->ExecuteScript(L"window.print()", nullptr);
            }
            return;
        }
        if (action == "mute_background") {
            MuteBackgroundTabs();
            return;
        }
        if (action == "reload_all") {
            for (auto& t : tabs) {
                if (!t->suspended && t->webview) t->webview->Reload();
            }
            EmitEvent("toast", "\"text\":\"Все вкладки обновлены\"");
            return;
        }
        if (action == "translate_page") {
            std::string lang = JsonGetString(json, "lang");
            if (lang.empty()) lang = "ru";
            TranslateActiveTab(lang);
            return;
        }
        if (action == "translate_web") {
            std::string lang = JsonGetString(json, "lang");
            if (lang.empty()) lang = "ru";
            if (auto* t = ActiveTab(); t && t->webview && !t->url.empty() && !t->url.starts_with(L"https://aether.local/")) {
                std::string proxy = "https://translate.google.com/translate?sl=auto&tl=" + lang + "&u=" + UrlEncode(WideToUtf8(t->url));
                t->webview->Navigate(Utf8ToWide(proxy).c_str());
            }
            return;
        }
        if (action == "plugins_get") {
            EmitPluginsState();
            return;
        }
        if (action == "plugins_save") {
            SavePluginsRaw(JsonGetString(json, "pluginsJson"));
            return;
        }
        if (action == "plugins_reset") {
            SavePluginsRaw(DefaultPluginsJson());
            EmitEvent("toast", "\"text\":\"Плагины очищены\"");
            return;
        }
        if (action == "ext_list") {
            EmitNativeExtensions(chrome_wv.get());
            return;
        }
        if (action == "ext_toggle") {
            ToggleNativeExtension(JsonGetString(json, "id"), JsonGetBool(json, "enabled", true), chrome_wv.get());
            return;
        }
        if (action == "ext_remove") {
            RemoveNativeExtension(JsonGetString(json, "id"), chrome_wv.get());
            return;
        }
        if (action == "ext_open_popup") {
            OpenNativeExtensionPopup(
                JsonGetString(json, "id"),
                JsonGetDouble(json, "anchorX", -1.0),
                JsonGetDouble(json, "anchorY", -1.0),
                JsonGetDouble(json, "anchorW", 0.0),
                JsonGetDouble(json, "anchorH", 0.0));
            return;
        }
        if (action == "plugin_volume") {
            int pct = std::clamp(JsonGetInt(json, "percent", 100), 0, 600);
            int tab_id = JsonGetInt(json, "tabId", active_tab_id);
            Tab* t = FindTab(tab_id);
            if (!t) t = ActiveTab();
            if (t && t->webview && !t->suspended && !t->url.empty() && !t->url.starts_with(L"https://aether.local/")) {
                std::wstring js = L"(function(pct){"
                    L"window.__mopsxGainPct=pct;window.__mopsxGainVal=pct/100;"
                    L"if(typeof window.__mopsxGainSet==='function'){window.__mopsxGainSet(pct,false);return;}"
                    L"if(!window.__mopsxGainCtx){try{window.__mopsxGainCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(_){}}"
                    L"const c=window.__mopsxGainCtx;if(!c)return;"
                    L"if(c.state==='suspended')c.resume().catch(()=>{});"
                    L"if(!window.__mopsxGainLim||window.__mopsxGainLim.context!==c){"
                    L"const l=c.createDynamicsCompressor();l.threshold.value=-3;l.knee.value=6;l.ratio.value=12;l.attack.value=0.003;l.release.value=0.15;l.connect(c.destination);window.__mopsxGainLim=l;}"
                    L"const lim=window.__mopsxGainLim;"
                    L"const w=window.__mopsxGainWired=window.__mopsxGainWired||new WeakSet();"
                    L"document.querySelectorAll('video,audio').forEach(m=>{"
                    L"if(!w.has(m)){try{const s=c.createMediaElementSource(m);const g=c.createGain();s.connect(g);g.connect(lim);m.__mxGain=g;w.add(m);}catch(_){}}"
                    L"if(m.__mxGain){try{m.__mxGain.gain.setTargetAtTime(pct/100,c.currentTime,0.015);}catch(_){m.__mxGain.gain.value=pct/100;}}"
                    L"});"
                    L"})(" + std::to_wstring(pct) + L");";
                t->webview->ExecuteScript(js.c_str(), nullptr);
            }
            return;
        }
        if (action == "plugin_speed") {
            int tid = JsonGetInt(json, "tabId", active_tab_id);
            double rate = std::clamp(JsonGetDouble(json, "rate", 1.0), 0.25, 4.0);
            Tab* t = FindTab(tid);
            if (t && t->webview && !t->suspended && !t->url.empty() && !t->url.starts_with(L"https://aether.local/")) {
                std::wostringstream oss;
                oss.precision(2);
                oss << std::fixed << rate;
                std::wstring rstr = oss.str();
                std::wstring js =
                    L"(function(r){"
                    L"window.__mopsxVidSpd=r;"
                    L"document.querySelectorAll('video').forEach(v=>{try{v.playbackRate=r;}catch(_){}});"
                    L"let o=document.getElementById('mopsx-spd-osd');"
                    L"if(!o){o=document.createElement('div');o.id='mopsx-spd-osd';o.style.cssText='position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.82);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.2);transition:opacity 200ms;pointer-events:none';document.documentElement.appendChild(o);}"
                    L"o.textContent='Скорость: '+r.toFixed(2).replace(/\\.00$/,'')+'x';o.style.opacity='1';"
                    L"clearTimeout(o._t);o._t=setTimeout(()=>{o.style.opacity='0';},1000);"
                    L"})(" + rstr + L");";
                t->webview->ExecuteScript(js.c_str(), nullptr);
            }
            return;
        }
        if (action == "plugin_trigger") {
            std::string pid = JsonGetString(json, "id");
            if (pid == "cat-focus-read") {
                ToggleReaderModeOnActiveTab();
                return;
            }
            Tab* t = ActiveTab();
            if (!t || !t->webview || t->suspended || t->url.empty() || t->url.starts_with(L"https://aether.local/")) {
                EmitEvent("toast", "\"text\":\"Откройте сайт для работы плагина\"");
                return;
            }
            auto run_js = [t](const wchar_t* code) {
                t->webview->ExecuteScript(code, nullptr);
            };
            if (pid == "cat-chess-assist") {
                run_js(LR"JS((function(){
                    if (window.__mopsxChessToggle) { window.__mopsxChessToggle(); }
                    else if (window.__mopsxChessEnsure) { window.__mopsxChessEnsure(); }
                    else {
                        const h = document.getElementById('mopsx-chess-hud');
                        const o = document.getElementById('mopsx-chess-arrow-layer');
                        if (h) { const hide = h.style.display !== 'none'; h.style.display = hide ? 'none' : ''; if (o) o.style.display = hide ? 'none' : ''; }
                    }
                })();)JS");
            } else if (pid == "cat-pip-video") {
                run_js(LR"JS((async function(){
                    const showOsd = (msg) => {
                        let o = document.getElementById('mopsx-pip-osd');
                        if (!o) {
                            o = document.createElement('div');
                            o.id = 'mopsx-pip-osd';
                            o.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483645;padding:7px 13px;border-radius:11px;background:rgba(15,18,32,0.9);backdrop-filter:blur(12px);color:#f8fafc;font:600 12.5px system-ui,sans-serif;border:1px solid rgba(139,92,246,0.45);box-shadow:0 10px 26px rgba(0,0,0,0.42);pointer-events:none;transition:opacity 180ms ease;opacity:0';
                            (document.documentElement || document.body).appendChild(o);
                        }
                        o.textContent = msg;
                        o.style.opacity = '1';
                        clearTimeout(o._t);
                        o._t = setTimeout(() => { o.style.opacity = '0'; }, 1300);
                    };
                    if (!document.pictureInPictureEnabled) { showOsd('PiP недоступен'); return; }
                    try {
                        if (document.pictureInPictureElement) {
                            await document.exitPictureInPicture();
                            showOsd('PiP выключен');
                            return;
                        }
                        let best = null, bestScore = -1;
                        document.querySelectorAll('video').forEach(v => {
                            if (v.readyState === 0) return;
                            const r = v.getBoundingClientRect();
                            if (r.width < 120 || r.height < 80) return;
                            const s = ((!v.paused && !v.ended) ? 1e9 : 0) + (v.muted ? 0 : 1e6) + Math.round(r.width * r.height);
                            if (s > bestScore) { bestScore = s; best = v; }
                        });
                        if (!best) { showOsd('Видео не найдено'); return; }
                        best.removeAttribute('disablePictureInPicture');
                        best.disablePictureInPicture = false;
                        await best.requestPictureInPicture();
                        showOsd('PiP включён');
                    } catch (_) {
                        showOsd('Не удалось открыть PiP');
                    }
                })();)JS");
            } else if (pid == "cat-vid-speed") {
                run_js(LR"JS((function(){
                    const steps = [1, 1.25, 1.5, 2, 2.5, 3];
                    const cur = Number(window.__mopsxVidSpd || 1);
                    const idx = steps.findIndex(x => Math.abs(x - cur) < 0.05);
                    const next = steps[(idx + 1) % steps.length];
                    window.__mopsxVidSpd = next;
                    document.querySelectorAll('video').forEach(v => { v.playbackRate = next; });
                    let o = document.getElementById('mopsx-spd-osd');
                    if (!o) {
                        o = document.createElement('div');
                        o.id = 'mopsx-spd-osd';
                        o.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.88);color:#fff;font:600 12.5px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.18);pointer-events:none;transition:opacity 180ms';
                        document.documentElement.appendChild(o);
                    }
                    o.textContent = 'Скорость: ' + next.toFixed(2).replace(/\.00$/, '') + 'x';
                    o.style.opacity = '1';
                    clearTimeout(o._t);
                    o._t = setTimeout(() => { o.style.opacity = '0'; }, 1200);
                })();)JS");
            } else if (pid == "cat-audio-boost") {
                run_js(LR"JS((function(){
                    const steps = [100, 200, 300, 450, 600];
                    const cur = Math.round(Number(window.__mopsxGainPct || ((window.__mopsxGainVal || 1) * 100)));
                    const idx = steps.findIndex(x => Math.abs(x - cur) < 15);
                    const next = steps[(idx + 1) % steps.length];
                    if (typeof window.__mopsxGainSet === 'function') { window.__mopsxGainSet(next, true); return; }
                    window.__mopsxGainPct = next; window.__mopsxGainVal = next / 100;
                    if (!window.__mopsxGainCtx) {
                        try { window.__mopsxGainCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}
                    }
                    const c = window.__mopsxGainCtx;
                    if (c) {
                        if (c.state === 'suspended') c.resume().catch(()=>{});
                        if (!window.__mopsxGainLim || window.__mopsxGainLim.context !== c) {
                            const l = c.createDynamicsCompressor(); l.threshold.value=-3; l.knee.value=6; l.ratio.value=12; l.attack.value=0.003; l.release.value=0.15; l.connect(c.destination); window.__mopsxGainLim = l;
                        }
                        const lim = window.__mopsxGainLim;
                        window.__mopsxGainWired = window.__mopsxGainWired || new WeakSet();
                        document.querySelectorAll('video,audio').forEach(m => {
                            if (!window.__mopsxGainWired.has(m)) {
                                try {
                                    const s = c.createMediaElementSource(m);
                                    const g = c.createGain();
                                    s.connect(g); g.connect(lim);
                                    m.__mxGain = g; window.__mopsxGainWired.add(m);
                                } catch (_) {}
                            }
                            if (m.__mxGain) m.__mxGain.gain.value = next / 100;
                        });
                    }
                    let o = document.getElementById('mopsx-gain-osd');
                    if (!o) {
                        o = document.createElement('div');
                        o.id = 'mopsx-gain-osd';
                        o.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 13px;border-radius:10px;background:rgba(15,18,30,0.9);color:#f8fafc;font:600 12.5px system-ui,sans-serif;border:1px solid rgba(56,189,248,0.38);pointer-events:none;transition:opacity 180ms';
                        (document.documentElement||document.body).appendChild(o);
                    }
                    o.textContent = 'Громкость: ' + next + '%';
                    o.style.opacity = '1';
                    clearTimeout(o._t);
                    o._t = setTimeout(() => { o.style.opacity = '0'; }, 1200);
                })();)JS");
            } else if (pid == "cat-yt-frame-shot") {
                run_js(LR"JS((function(){
                    const v = [...document.querySelectorAll('video')].find(x => x.videoWidth > 0);
                    if (!v) return;
                    try {
                        const c = document.createElement('canvas');
                        c.width = v.videoWidth; c.height = v.videoHeight;
                        c.getContext('2d').drawImage(v, 0, 0);
                        const a = document.createElement('a');
                        a.download = 'mopsx-frame-' + Date.now() + '.png';
                        a.href = c.toDataURL('image/png');
                        a.click();
                    } catch (_) {}
                })();)JS");
            } else if (pid == "cat-media-loop") {
                run_js(LR"JS((function(){
                    window.dispatchEvent(new KeyboardEvent('keydown', {
                        altKey: true,
                        key: window.__mopsxLoopSt === 1 ? ']' : (window.__mopsxLoopSt === 2 ? '\\' : '['),
                        bubbles: true
                    }));
                    window.__mopsxLoopSt = ((window.__mopsxLoopSt || 0) + 1) % 3;
                    const msgs = ['Повтор A–B сброшен', 'Точка A задана', 'Точка B задана'];
                    let o = document.getElementById('mopsx-spd-osd');
                    if (!o) {
                        o = document.createElement('div');
                        o.id = 'mopsx-spd-osd';
                        o.style.cssText = 'position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.88);color:#fff;font:600 12.5px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.18);pointer-events:none;transition:opacity 180ms';
                        document.documentElement.appendChild(o);
                    }
                    o.textContent = msgs[window.__mopsxLoopSt];
                    o.style.opacity = '1';
                    clearTimeout(o._t);
                    o._t = setTimeout(() => { o.style.opacity = '0'; }, 1200);
                })();)JS");
            } else if (pid == "cat-color-picker") {
                run_js(LR"JS((async function(){
                    if (!window.EyeDropper) return;
                    try {
                        const r = await new EyeDropper().open();
                        if (r && r.sRGBHex) {
                            await navigator.clipboard?.writeText(r.sRGBHex);
                            const o = document.createElement('div');
                            o.textContent = 'Цвет: ' + r.sRGBHex;
                            o.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483645;padding:7px 12px;border-radius:10px;background:rgba(15,18,30,0.92);color:#fff;font:600 12px system-ui;border:1px solid rgba(255,255,255,0.2);pointer-events:none';
                            document.documentElement.appendChild(o);
                            setTimeout(() => o.remove(), 1600);
                        }
                    } catch (_) {}
                })();)JS");
            } else if (pid == "cat-blur-spoilers") {
                run_js(LR"JS((function(){
                    if (!document.getElementById('mopsx-plg-cat-blur-spoilers')) {
                        const st = document.createElement('style');
                        st.id = 'mopsx-blur-fb';
                        st.textContent = 'html.mx-blur-media img,html.mx-blur-media video{filter:blur(22px)!important;transition:filter 120ms!important;}';
                        (document.head || document.documentElement).appendChild(st);
                    }
                    document.documentElement.classList.toggle('mx-blur-media');
                })();)JS");
            } else if (pid == "cat-pomodoro") {
                run_js(LR"JS((function(){
                    window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'KeyF', key: 'f', bubbles: true }));
                })();)JS");
            } else if (pid == "cat-word-counter") {
                run_js(LR"JS((function(){
                    const sel = (window.getSelection()?.toString() || '').trim();
                    const txt = sel || (document.body?.innerText || '').trim();
                    const w = txt ? txt.split(/\s+/).filter(Boolean).length : 0;
                    const sec = Math.max(1, Math.round(w / 3.2));
                    const min = Math.floor(sec / 60);
                    const tstr = min > 0 ? (min + ' мин ' + (sec % 60) + ' с') : (sec + ' с');
                    const o = document.createElement('div');
                    o.textContent = (sel ? 'Выделено: ' : 'Страница: ') + w + ' слов · ' + txt.length + ' симв · ~' + tstr;
                    o.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483645;padding:7px 12px;border-radius:10px;background:rgba(15,18,30,0.92);color:#fff;font:600 12px system-ui;border:1px solid rgba(255,255,255,0.2);pointer-events:none';
                    document.documentElement.appendChild(o);
                    setTimeout(() => o.remove(), 2200);
                })();)JS");
            } else if (pid == "cat-clean-print") {
                run_js(L"window.print();");
            } else if (pid == "cat-unlock-scroll") {
                run_js(LR"JS((function(){
                    document.documentElement.style.setProperty('overflow', 'auto', 'important');
                    if (document.body) document.body.style.setProperty('overflow', 'auto', 'important');
                })();)JS");
                EmitEvent("toast", "\"text\":\"Скролл разблокирован\"");
            } else if (pid == "cat-warm-night" || pid == "cat-cinema-dim" || pid == "cat-hide-cookies" || pid == "cat-yt-shorts-hide") {
                std::wstring sid = L"mopsx-plg-" + Utf8ToWide(pid);
                std::wstring code = L"(function(){const s=document.getElementById('" + sid + L"');if(!s)return;s.disabled=!s.disabled;})();";
                run_js(code.c_str());
            }
            return;
        }
        if (action == "open_settings_plugins" || action == "open_settings_section") {
            std::string sec = (action == "open_settings_plugins") ? "plugins" : JsonGetString(json, "section");
            if (sec != "general" && sec != "home" && sec != "search" && sec != "privacy" &&
                sec != "performance" && sec != "plugins" && sec != "configs") {
                sec = "general";
            }
            bool found = false;
            for (auto& pt : tabs) {
                if (pt->url == kSettingsUrl) {
                    SwitchTab(pt->id);
                    if (pt->webview) {
                        std::string msg = "{\"type\":\"open_section\",\"section\":\"" + sec + "\"}";
                        pt->webview->PostWebMessageAsJson(Utf8ToWide(msg).c_str());
                    }
                    found = true;
                    break;
                }
            }
            if (!found) {
                pending_settings_section = sec;
                CreateTab(kSettingsUrl, true);
            }
            return;
        }
        if (action == "clear_cache") {
            if (auto* t = ActiveTab(); t && t->webview) {
                t->webview->ExecuteScript(L"caches.keys().then(ks=>ks.forEach(k=>caches.delete(k)))", nullptr);
            }
            EmitEvent("toast", "\"text\":\"Cache cleared\"");
            return;
        }
    }

    static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
        BrowserApp* self = nullptr;
        if (msg == WM_NCCREATE) {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
            self = reinterpret_cast<BrowserApp*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
            self->hwnd = hwnd;
        } else {
            self = reinterpret_cast<BrowserApp*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        }

        if (!self) return DefWindowProcW(hwnd, msg, wp, lp);

        switch (msg) {
            case WM_NCCALCSIZE:
                // Always return 0 so Windows never draws a native caption bar.
                return 0;

            case WM_GETMINMAXINFO: {
                // Keep maximized frameless window from covering the Windows taskbar.
                auto* mmi = reinterpret_cast<MINMAXINFO*>(lp);
                HMONITOR mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                MONITORINFO mi{};
                mi.cbSize = sizeof(mi);
                if (GetMonitorInfoW(mon, &mi)) {
                    mmi->ptMaxPosition.x = mi.rcWork.left - mi.rcMonitor.left;
                    mmi->ptMaxPosition.y = mi.rcWork.top - mi.rcMonitor.top;
                    mmi->ptMaxSize.x = mi.rcWork.right - mi.rcWork.left;
                    mmi->ptMaxSize.y = mi.rcWork.bottom - mi.rcWork.top;
                }
                mmi->ptMinTrackSize.x = 760;
                mmi->ptMinTrackSize.y = 480;
                return 0;
            }

            case WM_NCHITTEST: {
                if (self->is_fullscreen || IsZoomed(hwnd)) return HTCLIENT;
                POINT pt{ GET_X_LPARAM(lp), GET_Y_LPARAM(lp) };
                RECT rc{};
                GetWindowRect(hwnd, &rc);
                constexpr int kBorder = 6;
                bool left = pt.x >= rc.left && pt.x < rc.left + kBorder;
                bool right = pt.x <= rc.right && pt.x > rc.right - kBorder;
                bool top = pt.y >= rc.top && pt.y < rc.top + kBorder;
                bool bottom = pt.y <= rc.bottom && pt.y > rc.bottom - kBorder;
                if (top && left) return HTTOPLEFT;
                if (top && right) return HTTOPRIGHT;
                if (bottom && left) return HTBOTTOMLEFT;
                if (bottom && right) return HTBOTTOMRIGHT;
                if (top) return HTTOP;
                if (bottom) return HTBOTTOM;
                if (left) return HTLEFT;
                if (right) return HTRIGHT;
                return HTCLIENT;
            }

            case WM_ACTIVATE:
                if (LOWORD(wp) == WA_INACTIVE && self->ui_is_ready && self->popover_rect_css.valid) {
                    self->EmitEvent("dismiss_popovers", "");
                } else if (LOWORD(wp) != WA_INACTIVE && self->ui_is_ready) {
                    std::string ev = std::string("{\"type\":\"default_browser_status\",\"isDefault\":") + (self->IsDefaultBrowser() ? "true" : "false") + "}";
                    self->PostToChrome(ev);
                    self->BroadcastToLocalPages(ev);
                }
                break;

            case WM_APP_TRANSLATE_DONE: {
                std::unique_ptr<TranslateResult> res(reinterpret_cast<TranslateResult*>(lp));
                self->ApplyTranslateResult(std::move(res));
                return 0;
            }

            case WM_APP_UPDATE_CHECK_DONE: {
                std::unique_ptr<UpdateCheckResult> res(reinterpret_cast<UpdateCheckResult*>(lp));
                self->HandleUpdateCheckResult(std::move(res));
                return 0;
            }

            case WM_APP_UPDATE_PROGRESS: {
                std::unique_ptr<UpdateProgressMsg> msg_p(reinterpret_cast<UpdateProgressMsg*>(lp));
                self->HandleUpdateProgress(std::move(msg_p));
                return 0;
            }

            case WM_APP_TOAST: {
                std::unique_ptr<std::string> msg_t(reinterpret_cast<std::string*>(lp));
                if (msg_t && !msg_t->empty()) {
                    self->EmitEvent("toast", "\"text\":\"" + JsonEscape(*msg_t) + "\"");
                }
                return 0;
            }

            case WM_APP_EXT_INSTALL_DONE: {
                std::unique_ptr<BrowserApp::ExtInstallResult> res(reinterpret_cast<BrowserApp::ExtInstallResult*>(lp));
                if (res) {
                    if (!res->ok) {
                        self->EmitEvent("toast", "\"text\":\"" + JsonEscape(res->error) + "\"");
                    } else {
                        ICoreWebView2* settings_wv = nullptr;
                        for (auto& t : self->tabs) {
                            if (t && t->webview && t->url == kSettingsUrl) { settings_wv = t->webview.get(); break; }
                        }
                        self->AddNativeExtensionFromPath(res->folder, settings_wv ? settings_wv : self->chrome_wv.get());
                    }
                }
                return 0;
            }

            case WM_APP_SUGGEST_DONE: {
                std::unique_ptr<SuggestResult> sr(reinterpret_cast<SuggestResult*>(lp));
                if (sr) {
                    std::ostringstream oss;
                    oss << "{\"type\":\"omnibox_suggestions\",\"seq\":" << sr->seq << ",\"items\":[";
                    for (size_t i = 0; i < sr->items.size(); ++i) {
                        if (i > 0) oss << ",";
                        oss << "\"" << JsonEscape(sr->items[i]) << "\"";
                    }
                    oss << "]}";
                    self->PostToChrome(oss.str());
                }
                return 0;
            }

            case WM_APP_SYS_MEDIA: {
                std::unique_ptr<std::string> sm(reinterpret_cast<std::string*>(lp));
                if (sm && !sm->empty()) {
                    {
                        std::lock_guard<std::mutex> lk(self->sys_media_cache_mu);
                        self->sys_media_cache_json = *sm;
                    }
                    bool tab_override = self->last_tab_media_active && (GetTickCount64() - self->last_tab_media_ms) < 1500;
                    if (!tab_override) {
                        self->BroadcastToLocalPages(*sm);
                    }
                }
                return 0;
            }

            case WM_MOVE:
                if (self->ext_popup_hwnd) self->CloseNativeExtensionPopup();
                break;

            case WM_SIZE:
                if (self->ext_popup_hwnd) self->CloseNativeExtensionPopup();
                self->ResizeAll();
                if (wp == SIZE_MINIMIZED) {
                    for (auto& t : self->tabs) {
                        if (!t->audio_playing) BrowserApp::SetTabMemoryLow(t.get(), true);
                    }
                    self->TrimWebViewWorkingSets(true);
                } else if (wp == SIZE_MAXIMIZED || wp == SIZE_RESTORED) {
                    if (auto* act = self->ActiveTab()) BrowserApp::SetTabMemoryLow(act, false);
                    self->EmitEvent("win_state", std::string("\"maximized\":") + (IsZoomed(hwnd) ? "true" : "false"));
                }
                return 0;

            case WM_DPICHANGED: {
                auto* suggested = reinterpret_cast<RECT*>(lp);
                SetWindowPos(hwnd, nullptr,
                             suggested->left, suggested->top,
                             suggested->right - suggested->left,
                             suggested->bottom - suggested->top,
                             SWP_NOZORDER | SWP_NOACTIVATE);
                self->ResizeAll();
                return 0;
            }

            case WM_TIMER:
                if (wp == kTimerPrewarm) {
                    KillTimer(hwnd, kTimerPrewarm);
                    self->PrewarmSpareTab();
                    return 0;
                }
                if (wp == kTimerDefaultCheck) {
                    bool is_def = self->IsDefaultBrowser();
                    if (is_def || --self->default_check_ticks <= 0) {
                        KillTimer(hwnd, kTimerDefaultCheck);
                    }
                    if (self->ui_is_ready && is_def) {
                        std::string ev = "{\"type\":\"default_browser_status\",\"isDefault\":true}";
                        self->PostToChrome(ev);
                        self->BroadcastToLocalPages(ev);
                    }
                    return 0;
                }
                if (wp == kTimerSaveSession) {
                    KillTimer(hwnd, kTimerSaveSession);
                    self->SaveSessionAndSettingsSync();
                    return 0;
                }
                if (wp == kTimerUpdatePoll) {
                    self->TriggerUpdateCheck(false);
                    return 0;
                }
                if (wp == kTimerOutsideClick) {
                    if (!self->popover_rect_css.valid) {
                        KillTimer(hwnd, kTimerOutsideClick);
                        self->outside_prev_down = false;
                        return 0;
                    }
                    HWND fg = GetForegroundWindow();
                    if (fg != hwnd && !IsChild(hwnd, fg)) return 0;
                    bool down = ((GetAsyncKeyState(VK_LBUTTON) | GetAsyncKeyState(VK_RBUTTON) | GetAsyncKeyState(VK_MBUTTON)) & 0x8000) != 0;
                    if (down && !self->outside_prev_down) {
                        POINT pt{};
                        if (GetCursorPos(&pt) && ScreenToClient(hwnd, &pt) && self->content_rect_css.valid) {
                            double s = self->GetDpiScale();
                            int cx = static_cast<int>(std::lround(self->content_rect_css.x * s));
                            int cy = static_cast<int>(std::lround(self->content_rect_css.y * s));
                            int cw = static_cast<int>(std::lround(self->content_rect_css.w * s));
                            int ch = static_cast<int>(std::lround(self->content_rect_css.h * s));
                            int px = static_cast<int>(std::lround(self->popover_rect_css.x * s)) - 3;
                            int py = static_cast<int>(std::lround(self->popover_rect_css.y * s)) - 3;
                            int pw = static_cast<int>(std::lround(self->popover_rect_css.w * s)) + 6;
                            int ph = static_cast<int>(std::lround(self->popover_rect_css.h * s)) + 6;
                            bool in_content = (pt.x >= cx && pt.x < cx + cw && pt.y >= cy && pt.y < cy + ch);
                            bool in_pop = (pt.x >= px && pt.x < px + pw && pt.y >= py && pt.y < py + ph);
                            if (in_content && !in_pop) {
                                self->EmitEvent("dismiss_popovers", "");
                            }
                        }
                    }
                    self->outside_prev_down = down;
                    return 0;
                }
                if (wp == kTimerDownloadPoll) {
                    std::vector<int> active_ids;
                    for (const auto& d : self->downloads) {
                        if (d && d->state == "in_progress") active_ids.push_back(d->id);
                    }
                    for (int dl_id : active_ids) {
                        if (DownloadEntry* d = self->FindDownload(dl_id)) {
                            self->SyncDownloadFromOp(d, false);
                        }
                    }
                    if (!self->HasActiveDownloads()) {
                        KillTimer(hwnd, kTimerDownloadPoll);
                    }
                    return 0;
                }
                if (wp == kTimerAutoSleep) {
                    ULONGLONG now = GetTickCount64();
                    if (self->spare_tab && self->spare_tab->last_active_ms > 0 &&
                        (now - self->spare_tab->last_active_ms) >= 30000ULL) {
                        if (self->spare_tab->controller) self->spare_tab->controller->Close();
                        self->spare_tab.reset();
                    }
                    ULONGLONG cutoff = (self->auto_sleep_minutes > 0)
                        ? static_cast<ULONGLONG>(self->auto_sleep_minutes) * 60000ULL
                        : 0ULL;
                    for (auto& t : self->tabs) {
                        if (t->id != self->active_tab_id && !t->audio_playing) {
                            BrowserApp::SetTabMemoryLow(t.get(), true);
                            if (cutoff > 0 && !t->pinned && !t->suspended &&
                                t->last_active_ms > 0 && (now - t->last_active_ms) >= cutoff) {
                                self->SuspendTab(t.get());
                            }
                        }
                    }
                    self->TrimWebViewWorkingSets(false);
                    return 0;
                }
                break;

            case WM_COPYDATA: {
                auto* cds = reinterpret_cast<const COPYDATASTRUCT*>(lp);
                if (cds && cds->dwData == kCopyDataOpenUrl && cds->lpData && cds->cbData >= sizeof(wchar_t)) {
                    size_t wlen = cds->cbData / sizeof(wchar_t);
                    const wchar_t* wptr = static_cast<const wchar_t*>(cds->lpData);
                    std::wstring url(wptr, wlen);
                    while (!url.empty() && url.back() == L'\0') url.pop_back();
                    if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
                    SetForegroundWindow(hwnd);
                    if (!url.empty()) {
                        if (self->env) {
                            self->CreateTab(self->ResolveInputToUrl(WideToUtf8(url)), true);
                        } else {
                            self->pending_start_url_ = url;
                        }
                    }
                    return TRUE;
                }
                return FALSE;
            }

            case WM_CLOSE:
                if (!self->is_incognito && self->clear_on_exit) {
                    self->ClearAllSiteData();
                    self->tabs.clear();
                }
                self->SaveSessionAndSettingsSync();
                DestroyWindow(hwnd);
                return 0;

            case WM_DESTROY:
                self->CloseNativeExtensionPopup();
                RemovePropW(hwnd, L"MopsX_MainWindow");
                self->StopSysMediaWorker();
                self->SaveSessionAndSettingsSync();
                KillTimer(hwnd, kTimerAutoSleep);
                KillTimer(hwnd, kTimerPrewarm);
                KillTimer(hwnd, kTimerDefaultCheck);
                KillTimer(hwnd, kTimerSaveSession);
                KillTimer(hwnd, kTimerUpdatePoll);
                KillTimer(hwnd, kTimerDownloadPoll);
                KillTimer(hwnd, kTimerOutsideClick);
                if (self->spare_tab) {
                    if (self->spare_tab->controller) self->spare_tab->controller->Close();
                    self->spare_tab.reset();
                }
                for (auto& d : self->downloads) {
                    if (d->op) {
                        d->op->remove_BytesReceivedChanged(d->bytes_tok);
                        d->op->remove_StateChanged(d->state_tok);
                    }
                }
                self->downloads.clear();
                for (auto& t : self->tabs) {
                    if (t->controller) t->controller->Close();
                }
                self->tabs.clear();
                if (self->chrome_ctrl) self->chrome_ctrl->Close();
                self->chrome_wv3.reset();
                self->chrome_wv.reset();
                self->chrome_ctrl.reset();
                self->env.reset();
                PostQuitMessage(0);
                return 0;
        }
        return DefWindowProcW(hwnd, msg, wp, lp);
    }
};

} // namespace aether

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, LPWSTR lpCmdLine, int) {
    // Process & DLL hardening against planting/heap corruption.
    SetSearchPathMode(BASE_SEARCH_PATH_ENABLE_SAFE_SEARCHMODE | BASE_SEARCH_PATH_PERMANENT);
    HeapSetInformation(nullptr, HeapEnableTerminationOnCorruption, nullptr, 0);
    if (HMODULE k32 = GetModuleHandleW(L"kernel32.dll")) {
        using SetDllDirsFn = BOOL(WINAPI*)(DWORD);
        using SetDepFn = BOOL(WINAPI*)(DWORD);
        if (auto pDirs = reinterpret_cast<SetDllDirsFn>(GetProcAddress(k32, "SetDefaultDllDirectories"))) {
            pDirs(LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
        }
        if (auto pDep = reinterpret_cast<SetDepFn>(GetProcAddress(k32, "SetProcessDEPPolicy"))) {
            pDep(PROCESS_DEP_ENABLE);
        }
    }
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    auto app = std::make_unique<aether::BrowserApp>();
    std::wstring start_url;
    if (lpCmdLine && wcslen(lpCmdLine) > 0) {
        std::wstring raw = lpCmdLine;
        const std::wstring flag = L"--incognito";
        auto pos = raw.find(flag);
        if (pos != std::wstring::npos) {
            app->is_incognito = true;
            raw.erase(pos, flag.size());
        }
        // Trim whitespace/quotes
        size_t a = raw.find_first_not_of(L" \t\"");
        size_t b = raw.find_last_not_of(L" \t\"");
        if (a != std::wstring::npos && b != std::wstring::npos && b >= a) {
            start_url = raw.substr(a, b - a + 1);
        }
    }
    if (!app->is_incognito) {
        HWND existing = nullptr;
        EnumWindows([](HWND w, LPARAM lp) -> BOOL {
            wchar_t cls[64]{};
            if (GetClassNameW(w, cls, static_cast<int>(std::size(cls))) &&
                wcscmp(cls, aether::kWindowClassName) == 0 &&
                GetPropW(w, L"MopsX_MainWindow") == reinterpret_cast<HANDLE>(1)) {
                *reinterpret_cast<HWND*>(lp) = w;
                return FALSE;
            }
            return TRUE;
        }, reinterpret_cast<LPARAM>(&existing));
        if (existing) {
            if (IsIconic(existing)) ShowWindow(existing, SW_RESTORE);
            SetForegroundWindow(existing);
            if (!start_url.empty()) {
                COPYDATASTRUCT cds{};
                cds.dwData = aether::kCopyDataOpenUrl;
                cds.cbData = static_cast<DWORD>((start_url.size() + 1) * sizeof(wchar_t));
                cds.lpData = const_cast<wchar_t*>(start_url.c_str());
                SendMessageTimeoutW(existing, WM_COPYDATA, 0, reinterpret_cast<LPARAM>(&cds), SMTO_ABORTIFHUNG, 3000, nullptr);
            }
            CoUninitialize();
            return 0;
        }
    }
    if (!app->Init(hInstance, start_url)) {
        int code = app->exiting_for_update ? 0 : 1;
        CoUninitialize();
        return code;
    }

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    std::wstring cleanup_incognito = app->is_incognito ? app->incognito_profile_dir : L"";
    app.reset();
    CoUninitialize();
    if (!cleanup_incognito.empty()) {
        for (int attempt = 0; attempt < 15; ++attempt) {
            std::error_code ec;
            std::filesystem::remove_all(cleanup_incognito, ec);
            if (!std::filesystem::exists(cleanup_incognito, ec)) break;
            Sleep(80);
        }
    }
    return 0;
}
