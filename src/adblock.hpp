#pragma once

#include <algorithm>
#include <array>
#include <cctype>
#include <string>
#include <string_view>
#include <unordered_set>

namespace aether {

// Fast built-in ad, tracker, telemetry, and crypto-miner blocker.
class AdBlocker {
public:
    AdBlocker() {
        static constexpr std::array<const char*, 84> kDomains = {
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
        blocked_domains_.reserve(kDomains.size() * 2);
        for (const char* d : kDomains) {
            blocked_domains_.emplace(d);
        }
    }

    bool enabled() const { return enabled_; }
    void set_enabled(bool e) { enabled_ = e; }

    bool should_block(std::string_view url) const {
        if (!enabled_) return false;
        if (url.starts_with("https://aether.local") || url.starts_with("http://aether.local") ||
            url.starts_with("about:") || url.starts_with("data:") || url.starts_with("blob:")) {
            return false;
        }

        const auto host = extract_host(url);
        if (host.empty()) return false;

        std::string lower_host;
        lower_host.reserve(host.size());
        for (char c : host) {
            lower_host.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(c))));
        }

        std::string_view view = lower_host;
        while (!view.empty()) {
            if (blocked_domains_.find(std::string(view)) != blocked_domains_.end()) {
                return true;
            }
            const auto dot = view.find('.');
            if (dot == std::string_view::npos) break;
            view.remove_prefix(dot + 1);
        }

        std::string lower_url;
        const size_t limit = std::min<size_t>(url.size(), 256);
        lower_url.reserve(limit);
        for (size_t i = 0; i < limit; ++i) {
            lower_url.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(url[i]))));
        }

        static constexpr std::array<const char*, 6> kPathPatterns = {
            "/pagead/",
            "/adserver/",
            "/doubleclick/",
            "/telemetry/",
            "/g/collect?",
            "/pixel.gif?"
        };
        for (const char* pat : kPathPatterns) {
            if (lower_url.find(pat) != std::string::npos) {
                return true;
            }
        }
        return false;
    }

private:
    static std::string_view extract_host(std::string_view url) {
        const auto scheme_pos = url.find("://");
        if (scheme_pos == std::string_view::npos) return {};
        auto rest = url.substr(scheme_pos + 3);
        const auto slash = rest.find_first_of("/?#");
        if (slash != std::string_view::npos) {
            rest = rest.substr(0, slash);
        }
        const auto at = rest.rfind('@');
        if (at != std::string_view::npos) {
            rest = rest.substr(at + 1);
        }
        const auto colon = rest.find(':');
        if (colon != std::string_view::npos) {
            rest = rest.substr(0, colon);
        }
        return rest;
    }

    bool enabled_ = true;
    std::unordered_set<std::string> blocked_domains_;
};

} // namespace aether
