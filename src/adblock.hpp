#pragma once

#include <algorithm>
#include <array>
#include <cstdint>
#include <string_view>

namespace aether {

namespace adblock_detail {

inline constexpr size_t kTableSize = 256; // power of two, load factor ~0.33
inline constexpr size_t kTableMask = kTableSize - 1;

inline constexpr std::array<std::string_view, 84> kDomains = {
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "google-analytics.com",
    "googletagmanager.com",
    "googletagservices.com",
    "adservice.google.com",
    "pagead2.googlesyndication.com",
    "tpc.googlesyndication.com",
    "securepubads.g.doubleclick.net",
    "stats.g.doubleclick.net",
    "analytics.google.com",
    "adnxs.com",
    "adsrvr.org",
    "advertising.com",
    "amazon-adsystem.com",
    "criteo.com",
    "criteo.net",
    "taboola.com",
    "outbrain.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "casalemedia.com",
    "moatads.com",
    "quantserve.com",
    "scorecardresearch.com",
    "zedo.com",
    "popads.net",
    "popcash.net",
    "propellerads.com",
    "exoclick.com",
    "trafficjunky.net",
    "mgid.com",
    "revcontent.com",
    "smartadserver.com",
    "serving-sys.com",
    "media.net",
    "sharethrough.com",
    "triplelift.com",
    "indexww.com",
    "yieldmo.com",
    "bidswitch.net",
    "demdex.net",
    "krxd.net",
    "bluekai.com",
    "agkn.com",
    "hotjar.com",
    "fullstory.com",
    "mixpanel.com",
    "segment.io",
    "segment.com",
    "amplitude.com",
    "branch.io",
    "appsflyer.com",
    "adjust.com",
    "clarity.ms",
    "bat.bing.com",
    "ads.linkedin.com",
    "snap.licdn.com",
    "connect.facebook.net",
    "pixel.facebook.com",
    "an.facebook.com",
    "ads.twitter.com",
    "analytics.twitter.com",
    "analytics.tiktok.com",
    "ads.tiktok.com",
    "mc.yandex.ru",
    "an.yandex.ru",
    "adfox.ru",
    "top-fwz1.mail.ru",
    "counter.yadro.ru",
    "tns-counter.ru",
    "coinhive.com",
    "coin-hive.com",
    "jsecoin.com",
    "cryptoloot.pro",
    "minero.cc",
    "sentry.io",
    "bugsnag.com",
    "newrelic.com",
    "nr-data.net",
    "omtrdc.net",
    "2o7.net"
};

constexpr uint64_t fnv1a_64(std::string_view sv) noexcept {
    uint64_t h = 14695981039346656037ull;
    for (char c : sv) {
        h ^= static_cast<unsigned char>(c);
        h *= 1099511628211ull;
    }
    return h;
}

constexpr std::array<std::string_view, kTableSize> build_table() noexcept {
    std::array<std::string_view, kTableSize> tbl{};
    for (std::string_view d : kDomains) {
        size_t slot = static_cast<size_t>(fnv1a_64(d)) & kTableMask;
        while (!tbl[slot].empty()) {
            slot = (slot + 1) & kTableMask;
        }
        tbl[slot] = d;
    }
    return tbl;
}

inline constexpr auto kDomainTable = build_table();

} // namespace adblock_detail

// Zero-allocation built-in ad, tracker, telemetry, and crypto-miner blocker.
// Uses a compile-time FNV-1a open-addressed domain table and stack lowercase buffers.
class AdBlocker {
public:
    static constexpr size_t kTableSize = adblock_detail::kTableSize;
    static constexpr size_t kTableMask = adblock_detail::kTableMask;
    static constexpr const auto& kDomains = adblock_detail::kDomains;
    static constexpr const auto& kDomainTable = adblock_detail::kDomainTable;

    static constexpr uint64_t fnv1a_64(std::string_view sv) noexcept {
        return adblock_detail::fnv1a_64(sv);
    }

    constexpr AdBlocker() noexcept = default;

    bool enabled() const noexcept { return enabled_; }
    void set_enabled(bool e) noexcept { enabled_ = e; }

    bool should_block(std::string_view url) const noexcept {
        if (!enabled_) return false;
        if (url.starts_with("https://aether.local") || url.starts_with("http://aether.local") ||
            url.starts_with("about:") || url.starts_with("data:") || url.starts_with("blob:")) {
            return false;
        }
        return match_impl(url);
    }

    bool should_block(std::wstring_view url) const noexcept {
        if (!enabled_) return false;
        if (url.starts_with(L"https://aether.local") || url.starts_with(L"http://aether.local") ||
            url.starts_with(L"about:") || url.starts_with(L"data:") || url.starts_with(L"blob:")) {
            return false;
        }
        // Fold ASCII/URL bytes into stack buffer with zero heap allocations.
        char buf[256];
        const size_t n = std::min<size_t>(url.size(), sizeof(buf));
        for (size_t i = 0; i < n; ++i) {
            const wchar_t wc = url[i];
            if (wc < 128) {
                char c = static_cast<char>(wc);
                if (c >= 'A' && c <= 'Z') c = static_cast<char>(c + 32);
                buf[i] = c;
            } else {
                buf[i] = '?';
            }
        }
        return match_lowered(std::string_view(buf, n));
    }

private:
    static bool contains_domain(std::string_view sv) noexcept {
        size_t slot = static_cast<size_t>(fnv1a_64(sv)) & kTableMask;
        for (;;) {
            const std::string_view entry = kDomainTable[slot];
            if (entry.empty()) return false;
            if (entry == sv) return true;
            slot = (slot + 1) & kTableMask;
        }
    }

    static bool match_lowered(std::string_view lower_url) noexcept {
        const auto scheme_pos = lower_url.find("://");
        if (scheme_pos != std::string_view::npos) {
            auto host = lower_url.substr(scheme_pos + 3);
            const auto slash = host.find_first_of("/?#");
            if (slash != std::string_view::npos) host = host.substr(0, slash);
            const auto at = host.rfind('@');
            if (at != std::string_view::npos) host = host.substr(at + 1);
            const auto colon = host.find(':');
            if (colon != std::string_view::npos) host = host.substr(0, colon);

            while (!host.empty()) {
                if (contains_domain(host)) return true;
                const auto dot = host.find('.');
                if (dot == std::string_view::npos) break;
                host.remove_prefix(dot + 1);
            }
        }

        static constexpr std::array<std::string_view, 6> kPathPatterns = {
            "/pagead/",
            "/adserver/",
            "/doubleclick/",
            "/telemetry/",
            "/g/collect?",
            "/pixel.gif?"
        };
        for (std::string_view pat : kPathPatterns) {
            if (lower_url.find(pat) != std::string_view::npos) return true;
        }
        return false;
    }

    static bool match_impl(std::string_view url) noexcept {
        char buf[256];
        const size_t n = std::min<size_t>(url.size(), sizeof(buf));
        for (size_t i = 0; i < n; ++i) {
            unsigned char c = static_cast<unsigned char>(url[i]);
            if (c >= 'A' && c <= 'Z') c = static_cast<unsigned char>(c + 32);
            buf[i] = static_cast<char>(c);
        }
        // If host extends past byte 256, lowercase host separately on stack too.
        const auto scheme_pos = url.find("://");
        if (scheme_pos != std::string_view::npos) {
            auto raw_host = url.substr(scheme_pos + 3);
            const auto slash = raw_host.find_first_of("/?#");
            if (slash != std::string_view::npos) raw_host = raw_host.substr(0, slash);
            const auto at = raw_host.rfind('@');
            if (at != std::string_view::npos) raw_host = raw_host.substr(at + 1);
            const auto colon = raw_host.find(':');
            if (colon != std::string_view::npos) raw_host = raw_host.substr(0, colon);
            if (!raw_host.empty() && raw_host.size() <= 255) {
                char hbuf[256];
                for (size_t i = 0; i < raw_host.size(); ++i) {
                    unsigned char c = static_cast<unsigned char>(raw_host[i]);
                    if (c >= 'A' && c <= 'Z') c = static_cast<unsigned char>(c + 32);
                    hbuf[i] = static_cast<char>(c);
                }
                std::string_view hv(hbuf, raw_host.size());
                while (!hv.empty()) {
                    if (contains_domain(hv)) return true;
                    const auto dot = hv.find('.');
                    if (dot == std::string_view::npos) break;
                    hv.remove_prefix(dot + 1);
                }
                // Check path patterns only on first 256 bytes (matches original limit).
                std::string_view lv(buf, n);
                static constexpr std::array<std::string_view, 6> kPathPatterns = {
                    "/pagead/",
                    "/adserver/",
                    "/doubleclick/",
                    "/telemetry/",
                    "/g/collect?",
                    "/pixel.gif?"
                };
                for (std::string_view pat : kPathPatterns) {
                    if (lv.find(pat) != std::string_view::npos) return true;
                }
                return false;
            }
        }
        return match_lowered(std::string_view(buf, n));
    }

    bool enabled_ = true;
};

} // namespace aether
