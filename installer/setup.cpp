#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN

#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <objbase.h>
#include <tlhelp32.h>

#include <cstdint>
#include <cwctype>
#include <filesystem>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

constexpr int ID_BTN_INSTALL = 1001;
constexpr int ID_CHK_DESKTOP = 1002;
constexpr int ID_CHK_LAUNCH = 1003;
constexpr int ID_PROGRESS = 1004;
constexpr UINT WM_APP_DONE = WM_APP + 1;
constexpr UINT WM_APP_STATUS = WM_APP + 2;

static std::wstring Utf8ToWide(const char* data, size_t len) {
    if (!data || len == 0) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring out(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, data, static_cast<int>(len), out.data(), n);
    return out;
}

static bool DecompressLzms(const uint8_t* comp_data, size_t comp_size, uint64_t raw_size, std::vector<uint8_t>& out_raw) {
    HMODULE cab = LoadLibraryW(L"cabinet.dll");
    if (!cab) return false;
    using CreateDecompFn = BOOL(WINAPI*)(DWORD, void*, HANDLE*);
    using DecompFn = BOOL(WINAPI*)(HANDLE, const void*, SIZE_T, void*, SIZE_T, SIZE_T*);
    using CloseDecompFn = BOOL(WINAPI*)(HANDLE);
    auto create_fn = reinterpret_cast<CreateDecompFn>(GetProcAddress(cab, "CreateDecompressor"));
    auto decomp_fn = reinterpret_cast<DecompFn>(GetProcAddress(cab, "Decompress"));
    auto close_fn = reinterpret_cast<CloseDecompFn>(GetProcAddress(cab, "CloseDecompressor"));
    if (!create_fn || !decomp_fn || !close_fn) {
        FreeLibrary(cab);
        return false;
    }
    HANDLE dec = nullptr;
    if (!create_fn(5 /* COMPRESS_ALGORITHM_LZMS */, nullptr, &dec) || !dec) {
        FreeLibrary(cab);
        return false;
    }
    out_raw.resize(static_cast<size_t>(raw_size));
    SIZE_T got = 0;
    BOOL ok = decomp_fn(dec, comp_data, comp_size, out_raw.data(), out_raw.size(), &got);
    close_fn(dec);
    FreeLibrary(cab);
    if (!ok || got != raw_size) return false;
    return true;
}

static std::wstring LowerStr(std::wstring s) {
    for (auto& ch : s) ch = static_cast<wchar_t>(std::towlower(ch));
    while (!s.empty() && (s.back() == L'\\' || s.back() == L'/')) s.pop_back();
    return s;
}

static bool IsPidRunningInDir(DWORD pid, const std::wstring& norm_dir) {
    HANDLE hp = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!hp) return false;
    wchar_t path[MAX_PATH * 4]{};
    DWORD sz = static_cast<DWORD>(std::size(path));
    bool match = false;
    if (QueryFullProcessImageNameW(hp, 0, path, &sz) && sz > 0) {
        std::wstring p = LowerStr(std::wstring(path, sz));
        match = (p.size() > norm_dir.size() && p.starts_with(norm_dir) && p[norm_dir.size()] == L'\\');
    }
    CloseHandle(hp);
    return match;
}

static void CloseRunningMopsX(const std::wstring& target_dir, bool only_matching_dir) {
    std::wstring norm_dir = LowerStr(target_dir);
    std::vector<DWORD> pids;
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap != INVALID_HANDLE_VALUE) {
        PROCESSENTRY32W pe{};
        pe.dwSize = sizeof(pe);
        if (Process32FirstW(snap, &pe)) {
            do {
                if (_wcsicmp(pe.szExeFile, L"MopsX.exe") == 0) {
                    if (!only_matching_dir || IsPidRunningInDir(pe.th32ProcessID, norm_dir)) {
                        pids.push_back(pe.th32ProcessID);
                    }
                }
            } while (Process32NextW(snap, &pe));
        }
        CloseHandle(snap);
    }
    if (pids.empty()) return;

    struct EnumCtx { const std::vector<DWORD>* pids; };
    EnumCtx ctx{ &pids };
    EnumWindows([](HWND w, LPARAM lp) -> BOOL {
        wchar_t cls[64]{};
        if (GetClassNameW(w, cls, static_cast<int>(std::size(cls))) && wcscmp(cls, L"MopsXWindowClass") == 0) {
            DWORD wpid = 0;
            GetWindowThreadProcessId(w, &wpid);
            auto* c = reinterpret_cast<EnumCtx*>(lp);
            for (DWORD pid : *c->pids) {
                if (pid == wpid) {
                    PostMessageW(w, WM_CLOSE, 0, 0);
                    break;
                }
            }
        }
        return TRUE;
    }, reinterpret_cast<LPARAM>(&ctx));

    for (DWORD pid : pids) {
        HANDLE hp = OpenProcess(SYNCHRONIZE | PROCESS_TERMINATE, FALSE, pid);
        if (hp) {
            if (WaitForSingleObject(hp, 3500) == WAIT_TIMEOUT) {
                TerminateProcess(hp, 0);
                WaitForSingleObject(hp, 1500);
            }
            CloseHandle(hp);
        }
    }
}

static bool CreateShortcut(const std::wstring& lnk_path, const std::wstring& target_exe, const std::wstring& work_dir, const std::wstring& icon_path) {
    IShellLinkW* psl = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_IShellLinkW, reinterpret_cast<void**>(&psl));
    if (FAILED(hr) || !psl) return false;
    psl->SetPath(target_exe.c_str());
    psl->SetWorkingDirectory(work_dir.c_str());
    psl->SetDescription(L"MopsX Browser");
    if (!icon_path.empty()) psl->SetIconLocation(icon_path.c_str(), 0);
    IPersistFile* ppf = nullptr;
    hr = psl->QueryInterface(IID_IPersistFile, reinterpret_cast<void**>(&ppf));
    bool ok = false;
    if (SUCCEEDED(hr) && ppf) {
        ok = SUCCEEDED(ppf->Save(lnk_path.c_str(), TRUE));
        ppf->Release();
    }
    psl->Release();
    return ok;
}

static bool IsWebView2Installed() {
    static constexpr const wchar_t* kKeys[] = {
        L"SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        L"SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    };
    for (HKEY root : { HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER }) {
        for (const wchar_t* sub : kKeys) {
            HKEY hk = nullptr;
            if (RegOpenKeyExW(root, sub, 0, KEY_READ, &hk) == ERROR_SUCCESS) {
                wchar_t ver[64]{};
                DWORD cb = sizeof(ver);
                LONG q = RegQueryValueExW(hk, L"pv", nullptr, nullptr, reinterpret_cast<LPBYTE>(ver), &cb);
                RegCloseKey(hk);
                if (q == ERROR_SUCCESS && wcslen(ver) > 0 && wcscmp(ver, L"0.0.0.0") != 0) return true;
            }
        }
    }
    return false;
}

static bool EnsureWebView2Runtime() {
    if (IsWebView2Installed()) return true;
    HMODULE urlmon = LoadLibraryW(L"urlmon.dll");
    if (!urlmon) return false;
    using UrlDlFn = HRESULT(WINAPI*)(LPUNKNOWN, LPCWSTR, LPCWSTR, DWORD, LPUNKNOWN);
    auto dl = reinterpret_cast<UrlDlFn>(GetProcAddress(urlmon, "URLDownloadToFileW"));
    if (dl) {
        wchar_t tmp[MAX_PATH]{};
        GetTempPathW(MAX_PATH, tmp);
        std::wstring setup = std::wstring(tmp) + L"MicrosoftEdgeWebView2Setup.exe";
        if (SUCCEEDED(dl(nullptr, L"https://go.microsoft.com/fwlink/p/?LinkId=2124703", setup.c_str(), 0, nullptr))) {
            SHELLEXECUTEINFOW sei{};
            sei.cbSize = sizeof(sei);
            sei.fMask = SEE_MASK_NOCLOSEPROCESS;
            sei.lpFile = setup.c_str();
            sei.lpParameters = L"/silent /install";
            sei.nShow = SW_HIDE;
            if (ShellExecuteExW(&sei) && sei.hProcess) {
                WaitForSingleObject(sei.hProcess, 120000);
                CloseHandle(sei.hProcess);
            }
            DeleteFileW(setup.c_str());
        }
    }
    FreeLibrary(urlmon);
    return IsWebView2Installed();
}

static bool RunInstall(const std::wstring& target_dir, bool desktop_lnk, bool start_menu_lnk, bool register_uninstall,
                       std::wstring& err_out, HWND notify_hwnd = nullptr, bool only_matching_dir = true) {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    CloseRunningMopsX(target_dir, only_matching_dir);

    HRSRC res = FindResourceW(nullptr, MAKEINTRESOURCEW(201), RT_RCDATA);
    if (!res) { err_out = L"Не найден ресурс установки."; CoUninitialize(); return false; }
    HGLOBAL hg = LoadResource(nullptr, res);
    DWORD sz = SizeofResource(nullptr, res);
    const auto* ptr = static_cast<const uint8_t*>(LockResource(hg));
    if (!ptr || sz < 12) { err_out = L"Повреждён пакет установки."; CoUninitialize(); return false; }

    uint64_t raw_size = *reinterpret_cast<const uint64_t*>(ptr);
    std::vector<uint8_t> raw;
    if (notify_hwnd) PostMessageW(notify_hwnd, WM_APP_STATUS, 20, reinterpret_cast<LPARAM>(_wcsdup(L"Распаковка файлов MopsX...")));
    if (!DecompressLzms(ptr + 8, sz - 8, raw_size, raw) || raw.size() < 4) {
        err_out = L"Ошибка распаковки LZMS.";
        CoUninitialize();
        return false;
    }

    size_t pos = 0;
    auto read_u32 = [&](uint32_t& v) -> bool {
        if (pos + 4 > raw.size()) return false;
        memcpy(&v, raw.data() + pos, 4);
        pos += 4;
        return true;
    };
    auto read_u64 = [&](uint64_t& v) -> bool {
        if (pos + 8 > raw.size()) return false;
        memcpy(&v, raw.data() + pos, 8);
        pos += 8;
        return true;
    };

    uint32_t count = 0;
    if (!read_u32(count)) { err_out = L"Неверный заголовок пакета."; CoUninitialize(); return false; }

    std::error_code ec;
    fs::create_directories(target_dir, ec);

    for (uint32_t i = 0; i < count; ++i) {
        uint32_t path_len = 0;
        uint64_t file_size = 0;
        if (!read_u32(path_len) || !read_u64(file_size) || pos + path_len + file_size > raw.size()) {
            err_out = L"Ошибка чтения файла из пакета.";
            CoUninitialize();
            return false;
        }
        std::wstring rel = Utf8ToWide(reinterpret_cast<const char*>(raw.data() + pos), path_len);
        pos += path_len;
        fs::path out_p = fs::path(target_dir) / fs::path(rel);
        fs::create_directories(out_p.parent_path(), ec);
        {
            std::ofstream ofs;
            for (int attempt = 0; attempt < 10; ++attempt) {
                ofs.open(out_p, std::ios::binary | std::ios::trunc);
                if (ofs.is_open()) break;
                Sleep(150);
            }
            if (!ofs) {
                err_out = L"Не удалось записать файл (закройте MopsX): " + rel;
                CoUninitialize();
                return false;
            }
            if (file_size > 0) {
                ofs.write(reinterpret_cast<const char*>(raw.data() + pos), static_cast<std::streamsize>(file_size));
            }
        }
        pos += static_cast<size_t>(file_size);
        if (notify_hwnd) {
            int pct = 25 + static_cast<int>(((i + 1) * 55) / (count ? count : 1));
            PostMessageW(notify_hwnd, WM_APP_STATUS, pct, 0);
        }
    }

    std::wstring exe_path = target_dir + L"\\MopsX.exe";
    std::wstring ico_path = target_dir + L"\\mopsx.ico";

    if (desktop_lnk) {
        wchar_t desk[MAX_PATH]{};
        if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_DESKTOPDIRECTORY, nullptr, 0, desk))) {
            CreateShortcut(std::wstring(desk) + L"\\MopsX.lnk", exe_path, target_dir, ico_path);
        }
    } else if (!register_uninstall) {
        wchar_t desk[MAX_PATH]{};
        if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_DESKTOPDIRECTORY, nullptr, 0, desk))) {
            std::wstring lnk = std::wstring(desk) + L"\\MopsX.lnk";
            if (GetFileAttributesW(lnk.c_str()) != INVALID_FILE_ATTRIBUTES) {
                CreateShortcut(lnk, exe_path, target_dir, ico_path);
            }
        }
    }
    if (start_menu_lnk) {
        wchar_t sm[MAX_PATH]{};
        if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_PROGRAMS, nullptr, 0, sm))) {
            CreateShortcut(std::wstring(sm) + L"\\MopsX.lnk", exe_path, target_dir, ico_path);
        }
    } else if (!register_uninstall) {
        wchar_t sm[MAX_PATH]{};
        if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_PROGRAMS, nullptr, 0, sm))) {
            std::wstring lnk = std::wstring(sm) + L"\\MopsX.lnk";
            if (GetFileAttributesW(lnk.c_str()) != INVALID_FILE_ATTRIBUTES) {
                CreateShortcut(lnk, exe_path, target_dir, ico_path);
            }
        }
    }
    SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW, ico_path.c_str(), nullptr);
    SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW, exe_path.c_str(), nullptr);
    SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, nullptr, nullptr);
    if (register_uninstall) {
        HKEY hk = nullptr;
        if (RegCreateKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MopsX",
                            0, nullptr, 0, KEY_WRITE, nullptr, &hk, nullptr) == ERROR_SUCCESS) {
            auto put_sz = [&](const wchar_t* n, const std::wstring& val) {
                RegSetValueExW(hk, n, 0, REG_SZ, reinterpret_cast<const BYTE*>(val.c_str()),
                               static_cast<DWORD>((val.size() + 1) * sizeof(wchar_t)));
            };
            put_sz(L"DisplayName", L"MopsX Browser");
            put_sz(L"DisplayVersion", L"2.4.0");
            put_sz(L"Publisher", L"Hentai Studios");
            put_sz(L"InstallLocation", target_dir);
            put_sz(L"DisplayIcon", ico_path);
            put_sz(L"UninstallString", L"cmd.exe /c rmdir /s /q \"" + target_dir + L"\"");
            RegCloseKey(hk);
        }
        if (notify_hwnd) PostMessageW(notify_hwnd, WM_APP_STATUS, 88, reinterpret_cast<LPARAM>(_wcsdup(L"Проверка WebView2 Runtime...")));
        if (!EnsureWebView2Runtime()) {
            err_out = L"Не удалось установить Microsoft Edge WebView2 Runtime.\nПроверьте подключение к интернету и повторите установку.";
            CoUninitialize();
            return false;
        }
    }
    if (notify_hwnd) PostMessageW(notify_hwnd, WM_APP_STATUS, 100, reinterpret_cast<LPARAM>(_wcsdup(L"Готово!")));
    CoUninitialize();
    return true;
}

static std::wstring DefaultInstallDir() {
    wchar_t lad[MAX_PATH]{};
    if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_LOCAL_APPDATA, nullptr, 0, lad))) {
        return std::wstring(lad) + L"\\Programs\\MopsX";
    }
    return L"C:\\MopsX";
}

#ifndef DWMWA_WINDOW_CORNER_PREFERENCE
#define DWMWA_WINDOW_CORNER_PREFERENCE 33
#endif
#ifndef DWMWCP_ROUND
#define DWMWCP_ROUND 2
#endif
#ifndef DWMWA_BORDER_COLOR
#define DWMWA_BORDER_COLOR 34
#endif

static std::wstring PickInstallFolder(HWND owner, const std::wstring& initial) {
    BROWSEINFOW bi{};
    bi.hwndOwner = owner;
    bi.lpszTitle = L"Выберите папку для установки MopsX Browser:";
    bi.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE | BIF_EDITBOX;
    bi.lpfn = [](HWND hwnd, UINT uMsg, LPARAM, LPARAM lpData) -> int {
        if (uMsg == BFFM_INITIALIZED && lpData) {
            SendMessageW(hwnd, BFFM_SETSELECTIONW, TRUE, lpData);
        }
        return 0;
    };
    bi.lParam = reinterpret_cast<LPARAM>(initial.c_str());
    PIDLIST_ABSOLUTE pidl = SHBrowseForFolderW(&bi);
    if (!pidl) return L"";
    wchar_t buf[MAX_PATH]{};
    bool ok = SHGetPathFromIDListW(pidl, buf) != FALSE;
    CoTaskMemFree(pidl);
    return ok ? std::wstring(buf) : L"";
}

enum class HitId { None, Min, Close, Browse, ChkDesk, ChkLaunch, Primary };

enum class InstallPhase { Ready, Installing, Done, Error };

struct UiState {
    HWND hwnd = nullptr;
    double scale = 1.0;
    int W = 520;
    int H = 376;

    HFONT f_title = nullptr;
    HFONT f_ver = nullptr;
    HFONT f_sub = nullptr;
    HFONT f_body = nullptr;
    HFONT f_small = nullptr;
    HFONT f_btn = nullptr;
    HICON icon = nullptr;

    std::wstring install_dir = DefaultInstallDir();
    std::wstring status = L"Установка в профиль пользователя — права администратора не требуются";
    std::wstring error_msg;
    bool opt_desk = true;
    bool opt_launch = true;
    int progress = 0;
    InstallPhase phase = InstallPhase::Ready;

    HitId hover = HitId::None;
    HitId pressed = HitId::None;
    bool tracking = false;

    int S(int v) const { return static_cast<int>(v * scale + 0.5); }
    RECT rc_min() const { return { W - S(78), S(12), W - S(46), S(40) }; }
    RECT rc_close() const { return { W - S(42), S(12), W - S(10), S(40) }; }
    RECT rc_path_card() const { return { S(26), S(148), W - S(26), S(198) }; }
    RECT rc_browse() const { return { W - S(112), S(159), W - S(38), S(187) }; }
    RECT rc_chk_desk() const { return { S(26), S(212), W - S(26), S(238) }; }
    RECT rc_chk_launch() const { return { S(26), S(242), W - S(26), S(268) }; }
    RECT rc_prog_track() const { return { S(26), S(286), W - S(72), S(293) }; }
    RECT rc_primary() const { return { S(26), S(308), W - S(26), S(352) }; }

    HitId HitTest(POINT pt) const {
        auto hit = [&](RECT r) { return PtInRect(&r, pt) != FALSE; };
        if (hit(rc_close())) return HitId::Close;
        if (hit(rc_min())) return HitId::Min;
        if (phase != InstallPhase::Installing) {
            if (phase == InstallPhase::Ready || phase == InstallPhase::Error) {
                if (hit(rc_browse())) return HitId::Browse;
                if (hit(rc_chk_desk())) return HitId::ChkDesk;
                if (hit(rc_chk_launch())) return HitId::ChkLaunch;
            }
            if (hit(rc_primary())) return HitId::Primary;
        }
        return HitId::None;
    }
};

static void FillRoundRectGdi(HDC hdc, const RECT& rc, int rad, COLORREF fill, COLORREF border, int border_w = 1) {
    HBRUSH br = CreateSolidBrush(fill);
    HPEN pen = border_w > 0 ? CreatePen(PS_SOLID, border_w, border) : reinterpret_cast<HPEN>(GetStockObject(NULL_PEN));
    HGDIOBJ ob = SelectObject(hdc, br);
    HGDIOBJ op = SelectObject(hdc, pen);
    RoundRect(hdc, rc.left, rc.top, rc.right, rc.bottom, rad, rad);
    SelectObject(hdc, ob);
    SelectObject(hdc, op);
    DeleteObject(br);
    if (border_w > 0) DeleteObject(pen);
}

static void FillGradRectGdi(HDC hdc, const RECT& rc, COLORREF c0, COLORREF c1, bool horizontal) {
    TRIVERTEX v[2]{};
    v[0].x = rc.left; v[0].y = rc.top;
    v[0].Red = static_cast<COLOR16>(GetRValue(c0) << 8);
    v[0].Green = static_cast<COLOR16>(GetGValue(c0) << 8);
    v[0].Blue = static_cast<COLOR16>(GetBValue(c0) << 8);
    v[1].x = rc.right; v[1].y = rc.bottom;
    v[1].Red = static_cast<COLOR16>(GetRValue(c1) << 8);
    v[1].Green = static_cast<COLOR16>(GetGValue(c1) << 8);
    v[1].Blue = static_cast<COLOR16>(GetBValue(c1) << 8);
    GRADIENT_RECT gr{ 0, 1 };
    GradientFill(hdc, v, 2, &gr, 1, horizontal ? GRADIENT_FILL_RECT_H : GRADIENT_FILL_RECT_V);
}

static void FillGradRoundRect(HDC hdc, const RECT& rc, int rad, COLORREF c0, COLORREF c1, bool horizontal, COLORREF rim) {
    HRGN rgn = CreateRoundRectRgn(rc.left, rc.top, rc.right + 1, rc.bottom + 1, rad, rad);
    int saved = SaveDC(hdc);
    SelectClipRgn(hdc, rgn);
    FillGradRectGdi(hdc, rc, c0, c1, horizontal);
    RestoreDC(hdc, saved);
    DeleteObject(rgn);
    if (rim != CLR_INVALID) {
        HPEN pen = CreatePen(PS_SOLID, 1, rim);
        HGDIOBJ op = SelectObject(hdc, pen);
        HGDIOBJ ob = SelectObject(hdc, GetStockObject(NULL_BRUSH));
        RoundRect(hdc, rc.left, rc.top, rc.right, rc.bottom, rad, rad);
        SelectObject(hdc, ob);
        SelectObject(hdc, op);
        DeleteObject(pen);
    }
}

static void DrawCheckMark(HDC hdc, const RECT& box, COLORREF col) {
    HPEN pen = CreatePen(PS_SOLID, 2, col);
    HGDIOBJ op = SelectObject(hdc, pen);
    int w = box.right - box.left;
    int h = box.bottom - box.top;
    MoveToEx(hdc, box.left + w * 24 / 100, box.top + h * 52 / 100, nullptr);
    LineTo(hdc, box.left + w * 44 / 100, box.top + h * 72 / 100);
    LineTo(hdc, box.left + w * 78 / 100, box.top + h * 30 / 100);
    SelectObject(hdc, op);
    DeleteObject(pen);
}

static void PaintSetup(HDC out_dc, UiState* st) {
    HDC hdc = CreateCompatibleDC(out_dc);
    HBITMAP bmp = CreateCompatibleBitmap(out_dc, st->W, st->H);
    HGDIOBJ old_bmp = SelectObject(hdc, bmp);

    RECT full{ 0, 0, st->W, st->H };
    // Smooth dark obsidian vertical gradient
    FillGradRectGdi(hdc, full, RGB(13, 16, 24), RGB(17, 21, 32), false);

    // Subtle top accent sheen line
    RECT top_bar{ st->S(48), 0, st->W - st->S(48), st->S(2) };
    FillGradRectGdi(hdc, top_bar, RGB(58, 92, 185), RGB(114, 96, 210), true);

    // Soft top-right ambient tint band (crisp subtle glow)
    for (int i = 0; i < 6; ++i) {
        int r = st->S(190 - i * 24);
        int cx = st->W - st->S(60);
        int cy = st->S(24);
        HBRUSH gb = CreateSolidBrush(RGB(19 + i * 2, 24 + i * 3, 40 + i * 4));
        HGDIOBJ og = SelectObject(hdc, gb);
        HGDIOBJ op = SelectObject(hdc, GetStockObject(NULL_PEN));
        Ellipse(hdc, cx - r, cy - r, cx + r, cy + r);
        SelectObject(hdc, op);
        SelectObject(hdc, og);
        DeleteObject(gb);
    }

    // Re-draw clean top accent bar over ambient circle
    FillGradRectGdi(hdc, top_bar, RGB(78, 128, 244), RGB(138, 112, 242), true);

    // Subtle 1px outer frame border
    HPEN fpen = CreatePen(PS_SOLID, 1, RGB(42, 49, 68));
    HGDIOBJ ofp = SelectObject(hdc, fpen);
    HGDIOBJ ofb = SelectObject(hdc, GetStockObject(NULL_BRUSH));
    RoundRect(hdc, 0, 0, st->W, st->H, st->S(14), st->S(14));
    SelectObject(hdc, ofb);
    SelectObject(hdc, ofp);
    DeleteObject(fpen);

    SetBkMode(hdc, TRANSPARENT);

    // Window controls (minimize & close)
    RECT rmin = st->rc_min();
    if (st->hover == HitId::Min) {
        FillRoundRectGdi(hdc, rmin, st->S(8), RGB(34, 41, 58), RGB(54, 64, 88));
    }
    HPEN wp = CreatePen(PS_SOLID, st->S(1), st->hover == HitId::Min ? RGB(241, 245, 249) : RGB(154, 166, 188));
    HGDIOBJ owp = SelectObject(hdc, wp);
    int mcy = (rmin.top + rmin.bottom) / 2;
    MoveToEx(hdc, (rmin.left + rmin.right) / 2 - st->S(5), mcy, nullptr);
    LineTo(hdc, (rmin.left + rmin.right) / 2 + st->S(5), mcy);
    SelectObject(hdc, owp);
    DeleteObject(wp);

    RECT rcls = st->rc_close();
    if (st->hover == HitId::Close) {
        FillRoundRectGdi(hdc, rcls, st->S(8), RGB(212, 54, 72), RGB(236, 86, 102));
    }
    HPEN cp = CreatePen(PS_SOLID, st->S(1), st->hover == HitId::Close ? RGB(255, 255, 255) : RGB(154, 166, 188));
    HGDIOBJ ocp = SelectObject(hdc, cp);
    int ccx = (rcls.left + rcls.right) / 2;
    int ccy = (rcls.top + rcls.bottom) / 2;
    int d = st->S(4);
    MoveToEx(hdc, ccx - d, ccy - d, nullptr); LineTo(hdc, ccx + d + 1, ccy + d + 1);
    MoveToEx(hdc, ccx + d, ccy - d, nullptr); LineTo(hdc, ccx - d - 1, ccy + d + 1);
    SelectObject(hdc, ocp);
    DeleteObject(cp);

    // Brand squircle + MopsX icon
    RECT ic_box{ st->S(26), st->S(26), st->S(84), st->S(84) };
    FillRoundRectGdi(hdc, ic_box, st->S(16), RGB(24, 30, 46), RGB(54, 65, 92));
    if (st->icon) {
        DrawIconEx(hdc, ic_box.left + st->S(9), ic_box.top + st->S(9), st->icon, st->S(40), st->S(40), 0, nullptr, DI_NORMAL);
    }

    // Title + Version pill + Subtitle
    SelectObject(hdc, st->f_title);
    SetTextColor(hdc, RGB(245, 247, 252));
    RECT tr{ st->S(98), st->S(28), st->W - st->S(155), st->S(58) };
    DrawTextW(hdc, L"MopsX Browser", -1, &tr, DT_LEFT | DT_SINGLELINE | DT_VCENTER);

    // Measure title width to position version badge neatly next to it
    SIZE tsz{};
    GetTextExtentPoint32W(hdc, L"MopsX Browser", 13, &tsz);
    RECT vpill{ st->S(98) + tsz.cx + st->S(10), st->S(33), st->S(98) + tsz.cx + st->S(62), st->S(53) };
    FillRoundRectGdi(hdc, vpill, st->S(8), RGB(28, 39, 64), RGB(62, 92, 152));
    SelectObject(hdc, st->f_ver);
    SetTextColor(hdc, RGB(144, 186, 255));
    DrawTextW(hdc, L"v2.4.0", -1, &vpill, DT_CENTER | DT_SINGLELINE | DT_VCENTER);

    SelectObject(hdc, st->f_sub);
    SetTextColor(hdc, RGB(148, 160, 184));
    RECT sr{ st->S(98), st->S(59), st->W - st->S(26), st->S(80) };
    DrawTextW(hdc, L"Быстрый и приватный браузер нового поколения", -1, &sr, DT_LEFT | DT_SINGLELINE | DT_VCENTER);

    // Feature chips strip
    const wchar_t* chips[] = { L"Shield защита", L"Конфиги MX2", L"Темы и плагины" };
    int cx = st->S(26);
    SelectObject(hdc, st->f_small);
    for (const wchar_t* lbl : chips) {
        SIZE csz{};
        GetTextExtentPoint32W(hdc, lbl, static_cast<int>(wcslen(lbl)), &csz);
        int cw = csz.cx + st->S(20);
        RECT cr{ cx, st->S(102), cx + cw, st->S(126) };
        FillRoundRectGdi(hdc, cr, st->S(10), RGB(22, 27, 40), RGB(40, 48, 68));
        SetTextColor(hdc, RGB(186, 198, 222));
        DrawTextW(hdc, lbl, -1, &cr, DT_CENTER | DT_SINGLELINE | DT_VCENTER);
        cx += cw + st->S(8);
    }

    // Install folder card
    RECT pcard = st->rc_path_card();
    FillRoundRectGdi(hdc, pcard, st->S(12), RGB(20, 25, 37), RGB(39, 47, 66));
    SelectObject(hdc, st->f_small);
    SetTextColor(hdc, RGB(126, 138, 162));
    RECT plbl{ pcard.left + st->S(14), pcard.top + st->S(7), st->rc_browse().left - st->S(8), pcard.top + st->S(24) };
    DrawTextW(hdc, L"ПАПКА УСТАНОВКИ", -1, &plbl, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
    SelectObject(hdc, st->f_body);
    SetTextColor(hdc, RGB(226, 232, 245));
    RECT pval{ pcard.left + st->S(14), pcard.top + st->S(23), st->rc_browse().left - st->S(10), pcard.bottom - st->S(6) };
    DrawTextW(hdc, st->install_dir.c_str(), -1, &pval, DT_LEFT | DT_SINGLELINE | DT_VCENTER | DT_PATH_ELLIPSIS);

    // Browse button
    RECT rb = st->rc_browse();
    bool b_dis = (st->phase == InstallPhase::Installing || st->phase == InstallPhase::Done);
    COLORREF bfill = b_dis ? RGB(24, 29, 42) : (st->hover == HitId::Browse ? RGB(44, 53, 74) : RGB(31, 38, 54));
    FillRoundRectGdi(hdc, rb, st->S(8), bfill, b_dis ? RGB(36, 42, 58) : RGB(58, 70, 98));
    SelectObject(hdc, st->f_small);
    SetTextColor(hdc, b_dis ? RGB(100, 110, 130) : RGB(226, 234, 248));
    DrawTextW(hdc, L"Обзор…", -1, &rb, DT_CENTER | DT_SINGLELINE | DT_VCENTER);

    // Custom checkboxes
    auto draw_chk = [&](const RECT& row, bool checked, const wchar_t* text, HitId id) {
        bool dis = (st->phase == InstallPhase::Installing || st->phase == InstallPhase::Done);
        bool hov = (!dis && st->hover == id);
        int sz = st->S(18);
        int by = (row.top + row.bottom - sz) / 2;
        RECT box{ row.left, by, row.left + sz, by + sz };
        if (checked) {
            FillRoundRectGdi(hdc, box, st->S(6), dis ? RGB(54, 78, 128) : RGB(78, 128, 244), dis ? RGB(66, 94, 150) : RGB(114, 156, 252));
            DrawCheckMark(hdc, box, RGB(255, 255, 255));
        } else {
            FillRoundRectGdi(hdc, box, st->S(6), hov ? RGB(34, 41, 58) : RGB(22, 27, 40), hov ? RGB(88, 106, 146) : RGB(56, 66, 90));
        }
        SelectObject(hdc, st->f_body);
        SetTextColor(hdc, dis ? RGB(120, 130, 150) : (hov ? RGB(248, 250, 255) : RGB(214, 222, 238)));
        RECT tr2{ box.right + st->S(10), row.top, row.right, row.bottom };
        DrawTextW(hdc, text, -1, &tr2, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
    };
    draw_chk(st->rc_chk_desk(), st->opt_desk, L"Создать ярлык на рабочем столе", HitId::ChkDesk);
    draw_chk(st->rc_chk_launch(), st->opt_launch, L"Запустить MopsX после установки", HitId::ChkLaunch);

    // Status line + Progress bar
    SelectObject(hdc, st->f_small);
    if (st->phase == InstallPhase::Error) {
        SetTextColor(hdc, RGB(251, 113, 133));
        RECT st_r{ st->S(26), st->S(268), st->W - st->S(26), st->S(285) };
        DrawTextW(hdc, st->error_msg.c_str(), -1, &st_r, DT_LEFT | DT_SINGLELINE | DT_END_ELLIPSIS | DT_VCENTER);
    } else if (st->phase == InstallPhase::Done) {
        SetTextColor(hdc, RGB(52, 211, 153));
        RECT st_r{ st->S(26), st->S(268), st->W - st->S(26), st->S(285) };
        DrawTextW(hdc, L"MopsX успешно установлен!", -1, &st_r, DT_LEFT | DT_SINGLELINE | DT_VCENTER);
    } else {
        SetTextColor(hdc, RGB(148, 162, 186));
        RECT st_r{ st->S(26), st->S(268), st->W - st->S(26), st->S(285) };
        DrawTextW(hdc, st->status.c_str(), -1, &st_r, DT_LEFT | DT_SINGLELINE | DT_END_ELLIPSIS | DT_VCENTER);
    }

    RECT ptrack = st->rc_prog_track();
    int pr = st->S(7);
    FillRoundRectGdi(hdc, ptrack, pr, RGB(28, 34, 48), RGB(38, 46, 66));
    int pct = st->phase == InstallPhase::Done ? 100 : (st->progress < 0 ? 0 : (st->progress > 100 ? 100 : st->progress));
    if (pct > 0) {
        int fw = (ptrack.right - ptrack.left) * pct / 100;
        if (fw < pr) fw = pr;
        if (fw > ptrack.right - ptrack.left) fw = ptrack.right - ptrack.left;
        RECT pfill{ ptrack.left, ptrack.top, ptrack.left + fw, ptrack.bottom };
        COLORREF c0 = st->phase == InstallPhase::Done ? RGB(16, 185, 129) : RGB(78, 128, 244);
        COLORREF c1 = st->phase == InstallPhase::Done ? RGB(52, 211, 153) : RGB(34, 211, 238);
        FillGradRoundRect(hdc, pfill, pr, c0, c1, true, CLR_INVALID);
    }
    SelectObject(hdc, st->f_small);
    SetTextColor(hdc, st->phase == InstallPhase::Done ? RGB(110, 231, 183) : RGB(154, 168, 194));
    wchar_t pbuf[16];
    wsprintfW(pbuf, L"%d%%", pct);
    RECT pct_r{ ptrack.right + st->S(8), ptrack.top - st->S(6), st->W - st->S(26), ptrack.bottom + st->S(6) };
    DrawTextW(hdc, pbuf, -1, &pct_r, DT_RIGHT | DT_SINGLELINE | DT_VCENTER);

    // Primary CTA button
    RECT rp = st->rc_primary();
    if (st->pressed == HitId::Primary && st->phase != InstallPhase::Installing) {
        OffsetRect(&rp, 0, st->S(1));
    }
    const wchar_t* btn_lbl = L"Установить MopsX";
    COLORREF gc0 = RGB(76, 126, 244), gc1 = RGB(112, 98, 242), grim = RGB(130, 156, 255);
    if (st->phase == InstallPhase::Installing) {
        btn_lbl = L"Установка…";
        gc0 = RGB(44, 56, 86); gc1 = RGB(52, 60, 92); grim = RGB(68, 82, 118);
    } else if (st->phase == InstallPhase::Done) {
        btn_lbl = L"Запустить MopsX";
        gc0 = RGB(16, 168, 120); gc1 = RGB(22, 194, 148); grim = RGB(84, 232, 186);
    } else if (st->phase == InstallPhase::Error) {
        btn_lbl = L"Повторить установку";
        gc0 = RGB(214, 72, 92); gc1 = RGB(236, 98, 112); grim = RGB(252, 140, 152);
    } else if (st->hover == HitId::Primary) {
        gc0 = RGB(96, 142, 252); gc1 = RGB(130, 116, 250); grim = RGB(168, 190, 255);
    }
    FillGradRoundRect(hdc, rp, st->S(11), gc0, gc1, true, grim);
    SelectObject(hdc, st->f_btn);
    SetTextColor(hdc, st->phase == InstallPhase::Installing ? RGB(176, 188, 214) : RGB(255, 255, 255));
    DrawTextW(hdc, btn_lbl, -1, &rp, DT_CENTER | DT_SINGLELINE | DT_VCENTER);

    BitBlt(out_dc, 0, 0, st->W, st->H, hdc, 0, 0, SRCCOPY);
    SelectObject(hdc, old_bmp);
    DeleteObject(bmp);
    DeleteDC(hdc);
}

static LRESULT CALLBACK SetupWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    auto* st = reinterpret_cast<UiState*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    switch (msg) {
        case WM_CREATE: {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
            st = reinterpret_cast<UiState*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(st));
            BOOL dark = TRUE;
            if (FAILED(DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark)))) {
                DwmSetWindowAttribute(hwnd, 19, &dark, sizeof(dark));
            }
            DWORD corner = DWMWCP_ROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, &corner, sizeof(corner));
            COLORREF bcol = RGB(46, 54, 76);
            DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &bcol, sizeof(bcol));

            st->f_title = CreateFontW(-st->S(21), 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_ver   = CreateFontW(-st->S(11), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_sub   = CreateFontW(-st->S(13), 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_body  = CreateFontW(-st->S(13), 0, 0, 0, FW_MEDIUM, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_small = CreateFontW(-st->S(11), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_btn   = CreateFontW(-st->S(14), 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->icon    = LoadIconW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(101));

            // Match rounded region cleanly for older Windows 10 too
            HRGN rgn = CreateRoundRectRgn(0, 0, st->W + 1, st->H + 1, st->S(14), st->S(14));
            SetWindowRgn(hwnd, rgn, TRUE);
            return 0;
        }
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT: {
            if (!st) break;
            PAINTSTRUCT ps;
            HDC hdc = BeginPaint(hwnd, &ps);
            PaintSetup(hdc, st);
            EndPaint(hwnd, &ps);
            return 0;
        }
        case WM_NCHITTEST: {
            if (!st) break;
            POINT pt{ static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp)) };
            ScreenToClient(hwnd, &pt);
            if (st->HitTest(pt) != HitId::None) return HTCLIENT;
            return HTCAPTION;
        }
        case WM_SETCURSOR: {
            if (st && LOWORD(lp) == HTCLIENT) {
                POINT pt{};
                GetCursorPos(&pt);
                ScreenToClient(hwnd, &pt);
                bool hand = st->HitTest(pt) != HitId::None;
                SetCursor(LoadCursorW(nullptr, hand ? IDC_HAND : IDC_ARROW));
                return TRUE;
            }
            break;
        }
        case WM_MOUSEMOVE: {
            if (!st) break;
            if (!st->tracking) {
                TRACKMOUSEEVENT tme{ sizeof(tme), TME_LEAVE, hwnd, 0 };
                TrackMouseEvent(&tme);
                st->tracking = true;
            }
            POINT pt{ static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp)) };
            HitId h = st->HitTest(pt);
            if (h != st->hover) {
                st->hover = h;
                InvalidateRect(hwnd, nullptr, FALSE);
            }
            return 0;
        }
        case WM_MOUSELEAVE: {
            if (!st) break;
            st->tracking = false;
            if (st->hover != HitId::None || st->pressed != HitId::None) {
                st->hover = HitId::None;
                st->pressed = HitId::None;
                InvalidateRect(hwnd, nullptr, FALSE);
            }
            return 0;
        }
        case WM_LBUTTONDOWN: {
            if (!st) break;
            POINT pt{ static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp)) };
            st->pressed = st->HitTest(pt);
            SetCapture(hwnd);
            InvalidateRect(hwnd, nullptr, FALSE);
            return 0;
        }
        case WM_LBUTTONUP: {
            if (!st) break;
            ReleaseCapture();
            POINT pt{ static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp)) };
            HitId up = st->HitTest(pt);
            HitId act = (up == st->pressed) ? up : HitId::None;
            st->pressed = HitId::None;

            if (act == HitId::Min) {
                ShowWindow(hwnd, SW_MINIMIZE);
            } else if (act == HitId::Close) {
                if (st->phase != InstallPhase::Installing) DestroyWindow(hwnd);
            } else if (act == HitId::Browse && (st->phase == InstallPhase::Ready || st->phase == InstallPhase::Error)) {
                std::wstring chosen = PickInstallFolder(hwnd, st->install_dir);
                if (!chosen.empty()) {
                    if (chosen.size() > 3 && chosen.back() == L'\\') chosen.pop_back();
                    st->install_dir = chosen;
                }
            } else if (act == HitId::ChkDesk && (st->phase == InstallPhase::Ready || st->phase == InstallPhase::Error)) {
                st->opt_desk = !st->opt_desk;
            } else if (act == HitId::ChkLaunch && (st->phase == InstallPhase::Ready || st->phase == InstallPhase::Error)) {
                st->opt_launch = !st->opt_launch;
            } else if (act == HitId::Primary) {
                if (st->phase == InstallPhase::Done) {
                    std::wstring exe = st->install_dir + L"\\MopsX.exe";
                    ShellExecuteW(nullptr, L"open", exe.c_str(), nullptr, st->install_dir.c_str(), SW_SHOWNORMAL);
                    DestroyWindow(hwnd);
                } else if (st->phase == InstallPhase::Ready || st->phase == InstallPhase::Error) {
                    st->phase = InstallPhase::Installing;
                    st->error_msg.clear();
                    st->progress = 5;
                    st->status = L"Подготовка файлов…";
                    std::wstring target = st->install_dir;
                    bool desk = st->opt_desk;
                    bool launch = st->opt_launch;
                    std::thread([hwnd, target, desk, launch]() {
                        std::wstring err;
                        bool ok = RunInstall(target, desk, true, true, err, hwnd, false);
                        wchar_t* payload = ok ? nullptr : _wcsdup(err.c_str());
                        PostMessageW(hwnd, WM_APP_DONE, MAKEWPARAM(ok ? 1 : 0, launch ? 1 : 0), reinterpret_cast<LPARAM>(payload));
                    }).detach();
                }
            }
            InvalidateRect(hwnd, nullptr, FALSE);
            return 0;
        }
        case WM_APP_STATUS: {
            if (st) {
                st->progress = static_cast<int>(wp);
                if (lp) {
                    wchar_t* s = reinterpret_cast<wchar_t*>(lp);
                    st->status = s;
                    free(s);
                }
                InvalidateRect(hwnd, nullptr, FALSE);
            }
            return 0;
        }
        case WM_APP_DONE: {
            if (st) {
                bool ok = LOWORD(wp) != 0;
                bool launch = HIWORD(wp) != 0;
                wchar_t* err = reinterpret_cast<wchar_t*>(lp);
                if (ok) {
                    st->progress = 100;
                    st->phase = InstallPhase::Done;
                    st->status = L"MopsX успешно установлен!";
                    if (launch) {
                        std::wstring exe = st->install_dir + L"\\MopsX.exe";
                        ShellExecuteW(nullptr, L"open", exe.c_str(), nullptr, st->install_dir.c_str(), SW_SHOWNORMAL);
                        DestroyWindow(hwnd);
                    } else {
                        InvalidateRect(hwnd, nullptr, FALSE);
                    }
                } else {
                    st->phase = InstallPhase::Error;
                    st->error_msg = err ? err : L"Ошибка установки";
                    st->progress = 0;
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                if (err) free(err);
            }
            return 0;
        }
        case WM_DESTROY:
            if (st) {
                if (st->f_title) DeleteObject(st->f_title);
                if (st->f_ver) DeleteObject(st->f_ver);
                if (st->f_sub) DeleteObject(st->f_sub);
                if (st->f_body) DeleteObject(st->f_body);
                if (st->f_small) DeleteObject(st->f_small);
                if (st->f_btn) DeleteObject(st->f_btn);
            }
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, PWSTR, int) {
    SetProcessDPIAware();
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    bool silent = false;
    bool auto_launch = false;
    std::wstring custom_dir = DefaultInstallDir();
    for (int i = 1; i < argc; ++i) {
        if (wcscmp(argv[i], L"--silent") == 0) silent = true;
        else if (wcscmp(argv[i], L"--launch") == 0) auto_launch = true;
        else if (wcscmp(argv[i], L"--target") == 0 && i + 1 < argc) custom_dir = argv[++i];
    }
    if (argv) LocalFree(argv);

    if (silent) {
        std::wstring err;
        bool ok = RunInstall(custom_dir, false, false, false, err, nullptr, true);
        if (ok && auto_launch) {
            std::wstring exe = custom_dir + L"\\MopsX.exe";
            ShellExecuteW(nullptr, L"open", exe.c_str(), nullptr, custom_dir.c_str(), SW_SHOWNORMAL);
        }
        return ok ? 0 : 2;
    }

    UiState st;
    HDC sc = GetDC(nullptr);
    int dpi = sc ? GetDeviceCaps(sc, LOGPIXELSX) : 96;
    if (sc) ReleaseDC(nullptr, sc);
    st.scale = dpi / 96.0;
    if (st.scale < 1.0) st.scale = 1.0;
    st.W = st.S(520);
    st.H = st.S(376);
    st.install_dir = custom_dir;

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = SetupWndProc;
    wc.hInstance = hInst;
    wc.hIcon = LoadIconW(hInst, MAKEINTRESOURCEW(101));
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = L"MopsXSetupClass";
    RegisterClassExW(&wc);

    int x = (GetSystemMetrics(SM_CXSCREEN) - st.W) / 2;
    int y = (GetSystemMetrics(SM_CYSCREEN) - st.H) / 2;

    HWND hwnd = CreateWindowExW(
        WS_EX_APPWINDOW,
        L"MopsXSetupClass",
        L"Установка MopsX Browser",
        WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU,
        x, y, st.W, st.H,
        nullptr, nullptr, hInst, &st);
    st.hwnd = hwnd;
    ShowWindow(hwnd, SW_SHOW);
    UpdateWindow(hwnd);

    MSG m;
    while (GetMessageW(&m, nullptr, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    return 0;
}
