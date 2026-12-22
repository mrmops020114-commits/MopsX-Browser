#pragma once

#include <charconv>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <string_view>
#ifdef _WIN32
#include <windows.h>
#endif

namespace aether {

#ifdef _WIN32
inline std::string WideToUtf8(std::wstring_view ws) {
    if (ws.empty()) return {};
    const int size = WideCharToMultiByte(CP_UTF8, 0, ws.data(), static_cast<int>(ws.size()), nullptr, 0, nullptr, nullptr);
    if (size <= 0) return {};
    std::string out(static_cast<size_t>(size), '\0');
    WideCharToMultiByte(CP_UTF8, 0, ws.data(), static_cast<int>(ws.size()), out.data(), size, nullptr, nullptr);
    return out;
}

inline std::wstring Utf8ToWide(std::string_view s) {
    if (s.empty()) return {};
    const int size = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
    if (size <= 0) return {};
    std::wstring out(static_cast<size_t>(size), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), size);
    return out;
}
#endif

inline std::string JsonEscape(std::string_view s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    return out;
}

inline std::string JsonQuoteUtf8(std::string_view utf8) {
    std::string q;
    q.reserve(utf8.size() + 10);
    q.push_back('"');
    q += JsonEscape(utf8);
    q.push_back('"');
    return q;
}

#ifdef _WIN32
inline std::wstring JsonQuote(std::string_view utf8) {
    return Utf8ToWide(JsonQuoteUtf8(utf8));
}

inline std::wstring JsonQuote(std::wstring_view ws) {
    return JsonQuote(WideToUtf8(ws));
}
#endif

namespace detail {

inline bool IsJsonWs(char c) noexcept {
    return c == ' ' || c == '\t' || c == '\r' || c == '\n';
}

// Zero-allocation value locator for flat IPC JSON messages.
inline size_t JsonFindValuePos(std::string_view json, std::string_view key) noexcept {
    const size_t klen = key.size();
    const size_t n = json.size();
    if (klen + 3 > n) return std::string_view::npos;
    size_t pos = 0;
    while (pos + klen + 2 <= n) {
        const size_t q = json.find('"', pos);
        if (q == std::string_view::npos || q + klen + 1 >= n) return std::string_view::npos;
        if (json[q + klen + 1] == '"' && std::memcmp(json.data() + q + 1, key.data(), klen) == 0) {
            size_t colon = q + klen + 2;
            while (colon < n && IsJsonWs(json[colon])) ++colon;
            if (colon < n && json[colon] == ':') {
                size_t val = colon + 1;
                while (val < n && IsJsonWs(json[val])) ++val;
                return (val < n) ? val : std::string_view::npos;
            }
        }
        pos = q + 1;
    }
    return std::string_view::npos;
}

inline int HexDigitVal(char c) noexcept {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

inline bool ParseHex4(std::string_view json, size_t pos, unsigned int& out) noexcept {
    if (pos + 4 > json.size()) return false;
    unsigned int v = 0;
    for (int i = 0; i < 4; ++i) {
        int d = HexDigitVal(json[pos + static_cast<size_t>(i)]);
        if (d < 0) return false;
        v = (v << 4) | static_cast<unsigned int>(d);
    }
    out = v;
    return true;
}

} // namespace detail

// Lightweight zero-alloc key scanner for flat IPC JSON messages.
inline std::string JsonGetString(std::string_view json, std::string_view key) {
    size_t val = detail::JsonFindValuePos(json, key);
    if (val == std::string_view::npos || json[val] != '"') return {};
    ++val;
    std::string out;
    while (val < json.size()) {
        char c = json[val++];
        if (c == '"') return out;
        if (c == '\\' && val < json.size()) {
            char e = json[val++];
            switch (e) {
                case '"':  out.push_back('"'); break;
                case '\\': out.push_back('\\'); break;
                case '/':  out.push_back('/'); break;
                case 'b':  out.push_back('\b'); break;
                case 'f':  out.push_back('\f'); break;
                case 'n':  out.push_back('\n'); break;
                case 'r':  out.push_back('\r'); break;
                case 't':  out.push_back('\t'); break;
                case 'u': {
                    unsigned int cp = 0;
                    if (detail::ParseHex4(json, val, cp)) {
                        val += 4;
                        if (cp < 0x80u) {
                            out.push_back(static_cast<char>(cp));
                        } else if (cp < 0x800u) {
                            out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
                            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
                        } else {
                            out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
                            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
                            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
                        }
                    }
                    break;
                }
                default:
                    out.push_back(e);
                    break;
            }
        } else {
            out.push_back(c);
        }
    }
    return out;
}

inline int JsonGetInt(std::string_view json, std::string_view key, int fallback = 0) noexcept {
    size_t val = detail::JsonFindValuePos(json, key);
    if (val == std::string_view::npos) return fallback;
    int out = fallback;
    auto [ptr, ec] = std::from_chars(json.data() + val, json.data() + json.size(), out);
    return (ec == std::errc{} && ptr != json.data() + val) ? out : fallback;
}

inline double JsonGetDouble(std::string_view json, std::string_view key, double fallback = 0.0) noexcept {
    size_t val = detail::JsonFindValuePos(json, key);
    if (val == std::string_view::npos) return fallback;
    char buf[64];
    const size_t avail = json.size() - val;
    const size_t copy_n = avail < (sizeof(buf) - 1) ? avail : (sizeof(buf) - 1);
    std::memcpy(buf, json.data() + val, copy_n);
    buf[copy_n] = '\0';
    char* end = nullptr;
    double v = std::strtod(buf, &end);
    return (end != buf) ? v : fallback;
}

inline bool JsonGetBool(std::string_view json, std::string_view key, bool fallback = false) noexcept {
    size_t val = detail::JsonFindValuePos(json, key);
    if (val == std::string_view::npos) return fallback;
    if (json.substr(val, 4) == "true") return true;
    if (json.substr(val, 5) == "false") return false;
    return fallback;
}

} // namespace aether
