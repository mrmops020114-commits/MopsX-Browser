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
    }
    if (start_menu_lnk) {
        wchar_t sm[MAX_PATH]{};
        if (SUCCEEDED(SHGetFolderPathW(nullptr, CSIDL_PROGRAMS, nullptr, 0, sm))) {
            CreateShortcut(std::wstring(sm) + L"\\MopsX.lnk", exe_path, target_dir, ico_path);
        }
    }
    if (register_uninstall) {
        HKEY hk = nullptr;
        if (RegCreateKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MopsX",
                            0, nullptr, 0, KEY_WRITE, nullptr, &hk, nullptr) == ERROR_SUCCESS) {
            auto put_sz = [&](const wchar_t* n, const std::wstring& val) {
                RegSetValueExW(hk, n, 0, REG_SZ, reinterpret_cast<const BYTE*>(val.c_str()),
                               static_cast<DWORD>((val.size() + 1) * sizeof(wchar_t)));
            };
            put_sz(L"DisplayName", L"MopsX Browser");
            put_sz(L"DisplayVersion", L"1.5.4");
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

struct UiState {
    HWND hwnd = nullptr;
    HWND btn = nullptr;
    HWND chk_desk = nullptr;
    HWND chk_launch = nullptr;
    HWND prog = nullptr;
    HFONT f_title = nullptr;
    HFONT f_body = nullptr;
    HBRUSH bg_brush = nullptr;
    HICON icon = nullptr;
    std::wstring status = L"Быстрый приватный браузер · Установка в AppData (без прав администратора)";
    std::wstring install_dir = DefaultInstallDir();
    bool installing = false;
};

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
            st->f_title = CreateFontW(24, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->f_body = CreateFontW(15, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
            st->bg_brush = CreateSolidBrush(RGB(17, 19, 30));
            st->icon = LoadIconW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(101));

            st->chk_desk = CreateWindowW(L"BUTTON", L"Создать ярлык на рабочем столе",
                                         WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, 28, 128, 300, 22,
                                         hwnd, reinterpret_cast<HMENU>(ID_CHK_DESKTOP), nullptr, nullptr);
            SendMessageW(st->chk_desk, BM_SETCHECK, BST_CHECKED, 0);
            SendMessageW(st->chk_desk, WM_SETFONT, reinterpret_cast<WPARAM>(st->f_body), TRUE);

            st->chk_launch = CreateWindowW(L"BUTTON", L"Запустить MopsX после установки",
                                           WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX, 28, 156, 300, 22,
                                           hwnd, reinterpret_cast<HMENU>(ID_CHK_LAUNCH), nullptr, nullptr);
            SendMessageW(st->chk_launch, BM_SETCHECK, BST_CHECKED, 0);
            SendMessageW(st->chk_launch, WM_SETFONT, reinterpret_cast<WPARAM>(st->f_body), TRUE);

            st->prog = CreateWindowW(PROGRESS_CLASSW, nullptr, WS_CHILD | PBS_SMOOTH,
                                     28, 192, 424, 14, hwnd, reinterpret_cast<HMENU>(ID_PROGRESS), nullptr, nullptr);
            SendMessageW(st->prog, PBM_SETRANGE, 0, MAKELPARAM(0, 100));

            st->btn = CreateWindowW(L"BUTTON", L"Установить MopsX",
                                    WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON, 28, 222, 424, 42,
                                    hwnd, reinterpret_cast<HMENU>(ID_BTN_INSTALL), nullptr, nullptr);
            SendMessageW(st->btn, WM_SETFONT, reinterpret_cast<WPARAM>(st->f_body), TRUE);
            return 0;
        }
        case WM_ERASEBKGND: {
            if (!st || !st->bg_brush) break;
            RECT rc; GetClientRect(hwnd, &rc);
            FillRect(reinterpret_cast<HDC>(wp), &rc, st->bg_brush);
            return 1;
        }
        case WM_CTLCOLORSTATIC:
        case WM_CTLCOLORBTN: {
            if (!st) break;
            HDC hdc = reinterpret_cast<HDC>(wp);
            SetTextColor(hdc, RGB(230, 236, 248));
            SetBkColor(hdc, RGB(17, 19, 30));
            return reinterpret_cast<LRESULT>(st->bg_brush);
        }
        case WM_PAINT: {
            if (!st) break;
            PAINTSTRUCT ps;
            HDC hdc = BeginPaint(hwnd, &ps);
            if (st->icon) DrawIconEx(hdc, 28, 26, st->icon, 48, 48, 0, nullptr, DI_NORMAL);
            SetBkMode(hdc, TRANSPARENT);
            SelectObject(hdc, st->f_title);
            SetTextColor(hdc, RGB(248, 250, 255));
            RECT tr{ 90, 28, 455, 58 };
            DrawTextW(hdc, L"MopsX Browser · Установка", -1, &tr, DT_LEFT | DT_SINGLELINE);
            SelectObject(hdc, st->f_body);
            SetTextColor(hdc, RGB(170, 182, 206));
            RECT sr{ 90, 60, 455, 106 };
            DrawTextW(hdc, st->status.c_str(), -1, &sr, DT_LEFT | DT_WORDBREAK);
            RECT dr{ 28, 102, 455, 122 };
            SetTextColor(hdc, RGB(125, 138, 165));
            std::wstring ptxt = L"Папка: " + st->install_dir;
            DrawTextW(hdc, ptxt.c_str(), -1, &dr, DT_LEFT | DT_PATH_ELLIPSIS | DT_SINGLELINE);
            EndPaint(hwnd, &ps);
            return 0;
        }
        case WM_COMMAND: {
            if (st && LOWORD(wp) == ID_BTN_INSTALL && !st->installing) {
                st->installing = true;
                EnableWindow(st->btn, FALSE);
                EnableWindow(st->chk_desk, FALSE);
                EnableWindow(st->chk_launch, FALSE);
                ShowWindow(st->prog, SW_SHOW);
                bool desk = (SendMessageW(st->chk_desk, BM_GETCHECK, 0, 0) == BST_CHECKED);
                bool launch = (SendMessageW(st->chk_launch, BM_GETCHECK, 0, 0) == BST_CHECKED);
                std::thread([hwnd, st, desk, launch]() {
                    std::wstring err;
                    bool ok = RunInstall(st->install_dir, desk, true, true, err, hwnd, false);
                    wchar_t* payload = ok ? nullptr : _wcsdup(err.c_str());
                    PostMessageW(hwnd, WM_APP_DONE, MAKEWPARAM(ok ? 1 : 0, launch ? 1 : 0), reinterpret_cast<LPARAM>(payload));
                }).detach();
            }
            return 0;
        }
        case WM_APP_STATUS: {
            if (st) {
                if (st->prog) SendMessageW(st->prog, PBM_SETPOS, wp, 0);
                if (lp) {
                    wchar_t* s = reinterpret_cast<wchar_t*>(lp);
                    st->status = s;
                    free(s);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
            }
            return 0;
        }
        case WM_APP_DONE: {
            if (st) {
                bool ok = LOWORD(wp) != 0;
                bool launch = HIWORD(wp) != 0;
                wchar_t* err = reinterpret_cast<wchar_t*>(lp);
                if (ok) {
                    if (launch) {
                        std::wstring exe = st->install_dir + L"\\MopsX.exe";
                        ShellExecuteW(nullptr, L"open", exe.c_str(), nullptr, st->install_dir.c_str(), SW_SHOWNORMAL);
                    } else {
                        MessageBoxW(hwnd, L"MopsX успешно установлен!", L"Установка завершена", MB_ICONINFORMATION);
                    }
                    DestroyWindow(hwnd);
                } else {
                    MessageBoxW(hwnd, err ? err : L"Ошибка установки", L"MopsX Installer", MB_ICONERROR);
                    st->installing = false;
                    EnableWindow(st->btn, TRUE);
                    EnableWindow(st->chk_desk, TRUE);
                    EnableWindow(st->chk_launch, TRUE);
                }
                if (err) free(err);
            }
            return 0;
        }
        case WM_DESTROY:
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

    INITCOMMONCONTROLSEX icc{ sizeof(icc), ICC_PROGRESS_CLASS };
    InitCommonControlsEx(&icc);

    UiState st;
    st.install_dir = custom_dir;

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = SetupWndProc;
    wc.hInstance = hInst;
    wc.hIcon = LoadIconW(hInst, MAKEINTRESOURCEW(101));
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = L"MopsXSetupClass";
    RegisterClassExW(&wc);

    RECT rc{ 0, 0, 480, 290 };
    AdjustWindowRect(&rc, WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX, FALSE);
    int w = rc.right - rc.left, h = rc.bottom - rc.top;
    int x = (GetSystemMetrics(SM_CXSCREEN) - w) / 2;
    int y = (GetSystemMetrics(SM_CYSCREEN) - h) / 2;

    HWND hwnd = CreateWindowExW(0, L"MopsXSetupClass", L"Установка MopsX Browser",
                                WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX,
                                x, y, w, h, nullptr, nullptr, hInst, &st);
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
