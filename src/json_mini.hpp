#pragma once

#include <cstdio>
#include <cstdlib>
#include <string>
#include <string_view>
#include <windows.h>

namespace aether {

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

inline std::wstring JsonQuote(std::string_view utf8) {
    std::string q = "\"";
    q += JsonEscape(utf8);
    q += "\"";
    return Utf8ToWide(q);
}

inline std::wstring JsonQuote(std::wstring_view ws) {
    return JsonQuote(WideToUtf8(ws));
}

// Lightweight top-level JSON field extractor for flat IPC messages.
inline std::string JsonGetString(std::string_view json, std::string_view key) {
    std::string needle = "\"";
    needle += key;
    needle += "\"";
    size_t pos = json.find(needle);
    while (pos != std::string_view::npos) {
        size_t colon = json.find_first_not_of(" \t\r\n", pos + needle.size());
        if (colon != std::string_view::npos && json[colon] == ':') {
            size_t val = json.find_first_not_of(" \t\r\n", colon + 1);
            if (val == std::string_view::npos || json[val] != '"') return {};
            std::string out;
            ++val;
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
                        case 'u':
                            if (val + 4 <= json.size()) {
                                char hex[5] = { json[val], json[val + 1], json[val + 2], json[val + 3], 0 };
                                unsigned int cp = static_cast<unsigned int>(std::strtoul(hex, nullptr, 16));
                                val += 4;
                                if (cp < 0x80) {
                                    out.push_back(static_cast<char>(cp));
                                } else if (cp < 0x800) {
                                    out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
                                    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
                                } else {
                                    out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
                                    out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
                                    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
                                }
                            }
                            break;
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
        pos = json.find(needle, pos + needle.size());
    }
    return {};
}

inline int JsonGetInt(std::string_view json, std::string_view key, int fallback = 0) {
    std::string needle = "\"";
    needle += key;
    needle += "\"";
    size_t pos = json.find(needle);
    while (pos != std::string_view::npos) {
        size_t colon = json.find_first_not_of(" \t\r\n", pos + needle.size());
        if (colon != std::string_view::npos && json[colon] == ':') {
            size_t val = json.find_first_not_of(" \t\r\n", colon + 1);
            if (val == std::string_view::npos) return fallback;
            std::string num(json.substr(val));
            char* end = nullptr;
            long v = std::strtol(num.c_str(), &end, 10);
            if (end != num.c_str()) return static_cast<int>(v);
            return fallback;
        }
        pos = json.find(needle, pos + needle.size());
    }
    return fallback;
}

inline double JsonGetDouble(std::string_view json, std::string_view key, double fallback = 0.0) {
    std::string needle = "\"";
    needle += key;
    needle += "\"";
    size_t pos = json.find(needle);
    while (pos != std::string_view::npos) {
        size_t colon = json.find_first_not_of(" \t\r\n", pos + needle.size());
        if (colon != std::string_view::npos && json[colon] == ':') {
            size_t val = json.find_first_not_of(" \t\r\n", colon + 1);
            if (val == std::string_view::npos) return fallback;
            std::string num(json.substr(val));
            char* end = nullptr;
            double v = std::strtod(num.c_str(), &end);
            if (end != num.c_str()) return v;
            return fallback;
        }
        pos = json.find(needle, pos + needle.size());
    }
    return fallback;
}

inline bool JsonGetBool(std::string_view json, std::string_view key, bool fallback = false) {
    std::string needle = "\"";
    needle += key;
    needle += "\"";
    size_t pos = json.find(needle);
    while (pos != std::string_view::npos) {
        size_t colon = json.find_first_not_of(" \t\r\n", pos + needle.size());
        if (colon != std::string_view::npos && json[colon] == ':') {
            size_t val = json.find_first_not_of(" \t\r\n", colon + 1);
            if (val == std::string_view::npos) return fallback;
            if (json.substr(val, 4) == "true") return true;
            if (json.substr(val, 5) == "false") return false;
            return fallback;
        }
        pos = json.find(needle, pos + needle.size());
    }
    return fallback;
}

} // namespace aether
