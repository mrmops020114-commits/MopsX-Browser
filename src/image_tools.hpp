#pragma once

#include <windows.h>
#include <objbase.h>
#include <wincodec.h>
#include <winhttp.h>

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <string>
#include <string_view>
#include <vector>

#include "com_helpers.hpp"
#include "json_mini.hpp"

namespace aether::image_tools {

inline constexpr size_t kMaxImageBytes = 25ull * 1024ull * 1024ull;

inline std::vector<uint8_t> DecodeBase64(std::string_view b64) {
    static constexpr int8_t kTab[256] = {
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,62,-1,-1,-1,63,
        52,53,54,55,56,57,58,59,60,61,-1,-1,-1,-2,-1,-1,
        -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10,11,12,13,14,
        15,16,17,18,19,20,21,22,23,24,25,-1,-1,-1,-1,-1,
        -1,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,
        41,42,43,44,45,46,47,48,49,50,51,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,
        -1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1
    };
    std::vector<uint8_t> out;
    out.reserve((b64.size() * 3) / 4);
    uint32_t acc = 0;
    int bits = 0;
    for (unsigned char c : b64) {
        int8_t v = kTab[c];
        if (v == -1) continue;
        if (v == -2) break;
        acc = (acc << 6) | static_cast<uint32_t>(v);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<uint8_t>((acc >> bits) & 0xFFu));
            if (out.size() > kMaxImageBytes) return {};
        }
    }
    return out;
}

inline std::vector<uint8_t> FetchUrlBytes(const std::wstring& url) {
    if (url.starts_with(L"data:")) {
        const auto comma = url.find(L',');
        if (comma == std::wstring::npos) return {};
        const std::wstring meta = url.substr(0, comma);
        if (meta.find(L";base64") != std::wstring::npos) {
            return DecodeBase64(WideToUtf8(url.substr(comma + 1)));
        }
        return {};
    }
    URL_COMPONENTSW uc{};
    uc.dwStructSize = sizeof(uc);
    wchar_t host[512]{};
    wchar_t path[4096]{};
    uc.lpszHostName = host;
    uc.dwHostNameLength = static_cast<DWORD>(std::size(host));
    uc.lpszUrlPath = path;
    uc.dwUrlPathLength = static_cast<DWORD>(std::size(path));
    if (!WinHttpCrackUrl(url.c_str(), static_cast<DWORD>(url.size()), 0, &uc)) return {};
    if (uc.nScheme != INTERNET_SCHEME_HTTP && uc.nScheme != INTERNET_SCHEME_HTTPS) return {};

    HINTERNET hSess = WinHttpOpen(L"MopsX/2.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!hSess) return {};
    DWORD redir = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
    WinHttpSetOption(hSess, WINHTTP_OPTION_REDIRECT_POLICY, &redir, sizeof(redir));
    WinHttpSetTimeouts(hSess, 6000, 6000, 12000, 15000);

    HINTERNET hConn = WinHttpConnect(hSess, host, uc.nPort, 0);
    std::vector<uint8_t> bytes;
    if (hConn) {
        DWORD flags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET hReq = WinHttpOpenRequest(hConn, L"GET", path, nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
        if (hReq) {
            if (WinHttpSendRequest(hReq, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) &&
                WinHttpReceiveResponse(hReq, nullptr)) {
                DWORD status = 0, stSz = sizeof(status);
                WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &stSz, WINHTTP_NO_HEADER_INDEX);
                if (status >= 200 && status < 300) {
                    DWORD avail = 0;
                    uint8_t buf[16384];
                    while (WinHttpQueryDataAvailable(hReq, &avail) && avail > 0) {
                        DWORD toRead = std::min<DWORD>(avail, static_cast<DWORD>(sizeof(buf)));
                        DWORD got = 0;
                        if (!WinHttpReadData(hReq, buf, toRead, &got) || got == 0) break;
                        if (bytes.size() + got > kMaxImageBytes) { bytes.clear(); break; }
                        bytes.insert(bytes.end(), buf, buf + got);
                    }
                }
            }
            WinHttpCloseHandle(hReq);
        }
        WinHttpCloseHandle(hConn);
    }
    WinHttpCloseHandle(hSess);
    return bytes;
}

inline bool DecodeToBgra(const std::vector<uint8_t>& raw, UINT& out_w, UINT& out_h, std::vector<uint8_t>& out_bgra) {
    if (raw.empty()) return false;
    ComPtr<IWICImagingFactory> factory;
    if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(factory.put()))) || !factory) {
        return false;
    }
    ComPtr<IWICStream> stream;
    if (FAILED(factory->CreateStream(stream.put())) || !stream) return false;
    if (FAILED(stream->InitializeFromMemory(const_cast<BYTE*>(raw.data()), static_cast<DWORD>(raw.size())))) return false;

    ComPtr<IWICBitmapDecoder> dec;
    if (FAILED(factory->CreateDecoderFromStream(stream.get(), nullptr, WICDecodeMetadataCacheOnDemand, dec.put())) || !dec) return false;
    ComPtr<IWICBitmapFrameDecode> frame;
    if (FAILED(dec->GetFrame(0, frame.put())) || !frame) return false;
    ComPtr<IWICFormatConverter> conv;
    if (FAILED(factory->CreateFormatConverter(conv.put())) || !conv) return false;
    if (FAILED(conv->Initialize(frame.get(), GUID_WICPixelFormat32bppBGRA, WICBitmapDitherTypeNone, nullptr, 0.0, WICBitmapPaletteTypeCustom))) {
        return false;
    }
    UINT w = 0, h = 0;
    if (FAILED(conv->GetSize(&w, &h)) || w == 0 || h == 0 || w > 16384 || h > 16384) return false;
    const uint64_t stride64 = static_cast<uint64_t>(w) * 4ull;
    const uint64_t total64 = stride64 * static_cast<uint64_t>(h);
    if (total64 > 256ull * 1024ull * 1024ull) return false;

    out_bgra.resize(static_cast<size_t>(total64));
    if (FAILED(conv->CopyPixels(nullptr, static_cast<UINT>(stride64), static_cast<UINT>(total64), out_bgra.data()))) {
        out_bgra.clear();
        return false;
    }
    out_w = w;
    out_h = h;
    return true;
}

inline bool PutBgraToClipboard(HWND hwnd, UINT w, UINT h, const std::vector<uint8_t>& bgra) {
    if (w == 0 || h == 0 || bgra.size() != static_cast<size_t>(w) * h * 4) return false;
    const size_t stride = static_cast<size_t>(w) * 4;
    const size_t px_bytes = stride * h;
    const size_t mem_bytes = sizeof(BITMAPINFOHEADER) + px_bytes;

    HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, mem_bytes);
    if (!hMem) return false;
    uint8_t* dst = static_cast<uint8_t*>(GlobalLock(hMem));
    if (!dst) {
        GlobalFree(hMem);
        return false;
    }
    BITMAPINFOHEADER bih{};
    bih.biSize = sizeof(BITMAPINFOHEADER);
    bih.biWidth = static_cast<LONG>(w);
    bih.biHeight = static_cast<LONG>(h); // bottom-up DIB for max app compatibility
    bih.biPlanes = 1;
    bih.biBitCount = 32;
    bih.biCompression = BI_RGB;
    bih.biSizeImage = static_cast<DWORD>(px_bytes);
    std::memcpy(dst, &bih, sizeof(bih));

    uint8_t* out_px = dst + sizeof(bih);
    for (UINT row = 0; row < h; ++row) {
        const uint8_t* src_row = bgra.data() + static_cast<size_t>(h - 1 - row) * stride;
        std::memcpy(out_px + static_cast<size_t>(row) * stride, src_row, stride);
    }
    GlobalUnlock(hMem);

    if (!OpenClipboard(hwnd)) {
        GlobalFree(hMem);
        return false;
    }
    EmptyClipboard();
    if (!SetClipboardData(CF_DIB, hMem)) {
        CloseClipboard();
        GlobalFree(hMem);
        return false;
    }
    CloseClipboard();
    return true;
}

inline bool SaveBgraAsPng(const std::wstring& path, UINT w, UINT h, const std::vector<uint8_t>& bgra) {
    ComPtr<IWICImagingFactory> factory;
    if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(factory.put()))) || !factory) {
        return false;
    }
    ComPtr<IWICStream> stream;
    if (FAILED(factory->CreateStream(stream.put())) || !stream) return false;
    if (FAILED(stream->InitializeFromFilename(path.c_str(), GENERIC_WRITE))) return false;

    ComPtr<IWICBitmapEncoder> enc;
    if (FAILED(factory->CreateEncoder(GUID_ContainerFormatPng, nullptr, enc.put())) || !enc) return false;
    if (FAILED(enc->Initialize(stream.get(), WICBitmapEncoderNoCache))) return false;

    ComPtr<IWICBitmapFrameEncode> frame;
    if (FAILED(enc->CreateNewFrame(frame.put(), nullptr)) || !frame) return false;
    if (FAILED(frame->Initialize(nullptr))) return false;
    if (FAILED(frame->SetSize(w, h))) return false;
    WICPixelFormatGUID pf = GUID_WICPixelFormat32bppBGRA;
    if (FAILED(frame->SetPixelFormat(&pf))) return false;
    const UINT stride = w * 4;
    if (FAILED(frame->WritePixels(h, stride, stride * h, const_cast<BYTE*>(bgra.data())))) return false;
    if (FAILED(frame->Commit())) return false;
    return SUCCEEDED(enc->Commit());
}

inline std::wstring SuggestFilenameFromUrl(const std::wstring& url, const wchar_t* force_ext = nullptr) {
    std::wstring name = L"image";
    if (!url.starts_with(L"data:")) {
        auto end = url.find_first_of(L"?#");
        std::wstring clean = (end == std::wstring::npos) ? url : url.substr(0, end);
        auto slash = clean.rfind(L'/');
        if (slash != std::wstring::npos && slash + 1 < clean.size()) {
            name = clean.substr(slash + 1);
        }
        for (wchar_t& ch : name) {
            if (ch == L'<' || ch == L'>' || ch == L':' || ch == L'"' || ch == L'/' ||
                ch == L'\\' || ch == L'|' || ch == L'?' || ch == L'*' || ch < 32) {
                ch = L'_';
            }
        }
        if (name.empty()) name = L"image";
        if (name.size() > 80) name.resize(80);
    }
    if (force_ext) {
        auto dot = name.rfind(L'.');
        if (dot != std::wstring::npos && name.size() - dot <= 6) {
            name.resize(dot);
        }
        name += force_ext;
    } else if (name.find(L'.') == std::wstring::npos) {
        name += L".png";
    }
    return name;
}

} // namespace aether::image_tools
