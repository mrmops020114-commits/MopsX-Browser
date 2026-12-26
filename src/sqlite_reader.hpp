#pragma once

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <functional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace aether::sqlite_mini {

// Pure C++20 read-only SQLite v3 B-tree file reader (zero external DLL dependencies).
// Handles page sizes 512..65536, interior/leaf table B-trees, overflow chains,
// UTF-8 / UTF-16LE / UTF-16BE text decoding, and sqlite_schema column mapping.
class Reader {
public:
    enum class ValueType : uint8_t { Null, Int, Float, Text, Blob };

    struct Value {
        ValueType type = ValueType::Null;
        int64_t i = 0;
        double d = 0.0;
        std::string s;

        bool is_null() const { return type == ValueType::Null; }
        int64_t as_int(int64_t fallback = 0) const {
            if (type == ValueType::Int) return i;
            if (type == ValueType::Float) return static_cast<int64_t>(d);
            return fallback;
        }
        const std::string& as_text() const { return s; }
    };

    struct TableInfo {
        uint32_t root_page = 0;
        int rowid_alias_col = -1;
        std::unordered_map<std::string, size_t> columns; // lowercased col name -> index
    };

    bool open(const std::filesystem::path& path) {
        close();
        std::error_code ec;
        const auto sz = std::filesystem::file_size(path, ec);
        if (ec || sz < 100) return false;
        file_size_ = static_cast<uint64_t>(sz);

        ifs_.open(path, std::ios::binary);
        if (!ifs_) return false;

        uint8_t hdr[100]{};
        ifs_.read(reinterpret_cast<char*>(hdr), 100);
        if (ifs_.gcount() != 100) {
            close();
            return false;
        }
        static constexpr char kMagic[16] = {
            'S','Q','L','i','t','e',' ','f','o','r','m','a','t',' ','3','\0'
        };
        if (std::memcmp(hdr, kMagic, 16) != 0) {
            close();
            return false;
        }

        uint32_t raw_ps = read_u16_be(hdr + 16);
        page_size_ = (raw_ps == 1u) ? 65536u : raw_ps;
        if (page_size_ < 512u || page_size_ > 65536u || (page_size_ & (page_size_ - 1u)) != 0u) {
            close();
            return false;
        }
        uint32_t reserved = hdr[20];
        if (reserved >= page_size_ || (page_size_ - reserved) < 480u) {
            close();
            return false;
        }
        usable_size_ = page_size_ - reserved;
        text_encoding_ = read_u32_be(hdr + 56);
        if (text_encoding_ == 0u) text_encoding_ = 1u;
        if (text_encoding_ > 3u) {
            close();
            return false;
        }

        page_count_ = static_cast<uint32_t>(file_size_ / page_size_);
        if (page_count_ == 0u) {
            close();
            return false;
        }

        // Fast path: keep DBs <= 64 MiB in memory to eliminate per-page read syscalls.
        if (file_size_ <= 64ull * 1024ull * 1024ull) {
            mem_.resize(static_cast<size_t>(file_size_));
            ifs_.seekg(0, std::ios::beg);
            if (!ifs_.read(reinterpret_cast<char*>(mem_.data()), static_cast<std::streamsize>(file_size_))) {
                mem_.clear();
                close();
                return false;
            }
            ifs_.close();
        }

        valid_ = load_schema();
        return valid_;
    }

    void close() {
        if (ifs_.is_open()) ifs_.close();
        mem_.clear();
        cache_.clear();
        tables_.clear();
        valid_ = false;
        file_size_ = 0;
        page_size_ = 0;
        usable_size_ = 0;
        page_count_ = 0;
        text_encoding_ = 1;
    }

    bool is_open() const { return valid_; }

    const TableInfo* find_table(std::string_view name) const {
        auto it = tables_.find(to_lower(name));
        return (it == tables_.end()) ? nullptr : &it->second;
    }

    static int col_index(const TableInfo& ti, std::string_view col_name) {
        auto it = ti.columns.find(to_lower(col_name));
        return (it == ti.columns.end()) ? -1 : static_cast<int>(it->second);
    }

    void scan_table(const TableInfo& ti, const std::function<bool(int64_t rowid, const std::vector<Value>& cols)>& cb) {
        if (!valid_ || ti.root_page == 0 || ti.root_page > page_count_) return;
        std::unordered_set<uint32_t> visited;
        visited.reserve(256);
        scan_page(ti.root_page, ti.rowid_alias_col, 0, visited, cb);
    }

private:
    static uint16_t read_u16_be(const uint8_t* p) {
        return static_cast<uint16_t>((static_cast<uint16_t>(p[0]) << 8) | p[1]);
    }

    static uint32_t read_u32_be(const uint8_t* p) {
        return (static_cast<uint32_t>(p[0]) << 24) |
               (static_cast<uint32_t>(p[1]) << 16) |
               (static_cast<uint32_t>(p[2]) << 8) |
               static_cast<uint32_t>(p[3]);
    }

    static int64_t read_i64_be(const uint8_t* p, size_t n) {
        if (n == 0) return 0;
        uint64_t u = (p[0] & 0x80u) ? ~uint64_t{0} : uint64_t{0};
        for (size_t i = 0; i < n; ++i) {
            u = (u << 8) | p[i];
        }
        return static_cast<int64_t>(u);
    }

    static bool read_varint(const uint8_t* data, size_t size, size_t& pos, uint64_t& out) {
        if (pos >= size) return false;
        uint64_t val = 0;
        for (int i = 0; i < 8; ++i) {
            if (pos >= size) return false;
            uint8_t b = data[pos++];
            val = (val << 7) | (b & 0x7Fu);
            if ((b & 0x80u) == 0) {
                out = val;
                return true;
            }
        }
        if (pos >= size) return false;
        val = (val << 8) | data[pos++];
        out = val;
        return true;
    }

    static std::string to_lower(std::string_view s) {
        std::string out;
        out.reserve(s.size());
        for (unsigned char c : s) {
            out.push_back(static_cast<char>(std::tolower(c)));
        }
        return out;
    }

    static void append_utf8(std::string& out, uint32_t cp) {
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

    std::string decode_text(const uint8_t* p, size_t len) const {
        if (len == 0) return {};
        if (text_encoding_ == 1u) {
            return std::string(reinterpret_cast<const char*>(p), len);
        }
        const bool le = (text_encoding_ == 2u);
        std::string out;
        out.reserve(len);
        size_t i = 0;
        while (i + 1 < len) {
            uint16_t u1 = le
                ? static_cast<uint16_t>(p[i] | (p[i + 1] << 8))
                : static_cast<uint16_t>((p[i] << 8) | p[i + 1]);
            i += 2;
            uint32_t cp = u1;
            if (u1 >= 0xD800u && u1 <= 0xDBFFu && i + 1 < len) {
                uint16_t u2 = le
                    ? static_cast<uint16_t>(p[i] | (p[i + 1] << 8))
                    : static_cast<uint16_t>((p[i] << 8) | p[i + 1]);
                if (u2 >= 0xDC00u && u2 <= 0xDFFFu) {
                    i += 2;
                    cp = 0x10000u + (((u1 - 0xD800u) << 10) | (u2 - 0xDC00u));
                }
            }
            append_utf8(out, cp);
        }
        return out;
    }

    const uint8_t* get_page(uint32_t page_no) {
        if (page_no == 0 || page_no > page_count_) return nullptr;
        const uint64_t off = static_cast<uint64_t>(page_no - 1u) * page_size_;
        if (!mem_.empty()) {
            if (off + page_size_ > mem_.size()) return nullptr;
            return mem_.data() + off;
        }
        auto it = cache_.find(page_no);
        if (it != cache_.end()) return it->second.data();
        if (cache_.size() >= 2048) cache_.clear();
        std::vector<uint8_t> buf(page_size_);
        ifs_.clear();
        ifs_.seekg(static_cast<std::streamoff>(off), std::ios::beg);
        if (!ifs_.read(reinterpret_cast<char*>(buf.data()), static_cast<std::streamsize>(page_size_))) {
            return nullptr;
        }
        auto [ins, _] = cache_.emplace(page_no, std::move(buf));
        return ins->second.data();
    }

    bool read_payload(const uint8_t* page, size_t cell_payload_off, uint64_t payload_size, std::vector<uint8_t>& out) {
        if (payload_size > 16ull * 1024ull * 1024ull) return false;
        const uint64_t U = usable_size_;
        const uint64_t X = U - 35ull;
        const uint64_t M = ((U - 12ull) * 32ull / 255ull) - 23ull;
        uint64_t local = payload_size;
        if (payload_size > X) {
            const uint64_t K = M + ((payload_size - M) % (U - 4ull));
            local = (K <= X) ? K : M;
        }
        if (cell_payload_off + local > page_size_) return false;
        out.clear();
        out.reserve(static_cast<size_t>(payload_size));
        out.insert(out.end(), page + cell_payload_off, page + cell_payload_off + local);

        if (payload_size == local) return true;
        if (cell_payload_off + local + 4ull > page_size_) return false;
        uint32_t next_pg = read_u32_be(page + cell_payload_off + local);
        uint64_t remaining = payload_size - local;
        uint32_t steps = 0;
        while (remaining > 0 && next_pg != 0 && next_pg <= page_count_ && steps++ < page_count_) {
            const uint8_t* ov = get_page(next_pg);
            if (!ov) return false;
            next_pg = read_u32_be(ov);
            const uint64_t take = std::min<uint64_t>(remaining, U - 4ull);
            out.insert(out.end(), ov + 4, ov + 4 + take);
            remaining -= take;
        }
        return remaining == 0;
    }

    bool decode_record(const uint8_t* data, size_t size, int64_t rowid, int rowid_alias_col, std::vector<Value>& out) const {
        out.clear();
        size_t pos = 0;
        uint64_t hdr_size = 0;
        if (!read_varint(data, size, pos, hdr_size) || hdr_size > size || hdr_size < pos) return false;
        std::vector<uint64_t> serials;
        serials.reserve(16);
        const size_t hdr_end = static_cast<size_t>(hdr_size);
        while (pos < hdr_end) {
            uint64_t st = 0;
            if (!read_varint(data, hdr_end, pos, st)) return false;
            serials.push_back(st);
        }
        size_t body = hdr_end;
        out.reserve(serials.size());
        for (size_t idx = 0; idx < serials.size(); ++idx) {
            const uint64_t st = serials[idx];
            Value v;
            switch (st) {
                case 0:
                    v.type = ValueType::Null;
                    break;
                case 1:
                    if (body + 1 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 1);
                    body += 1;
                    break;
                case 2:
                    if (body + 2 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 2);
                    body += 2;
                    break;
                case 3:
                    if (body + 3 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 3);
                    body += 3;
                    break;
                case 4:
                    if (body + 4 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 4);
                    body += 4;
                    break;
                case 5:
                    if (body + 6 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 6);
                    body += 6;
                    break;
                case 6:
                    if (body + 8 > size) return false;
                    v.type = ValueType::Int;
                    v.i = read_i64_be(data + body, 8);
                    body += 8;
                    break;
                case 7: {
                    if (body + 8 > size) return false;
                    uint64_t bits = static_cast<uint64_t>(read_i64_be(data + body, 8));
                    v.type = ValueType::Float;
                    std::memcpy(&v.d, &bits, sizeof(double));
                    body += 8;
                    break;
                }
                case 8:
                    v.type = ValueType::Int;
                    v.i = 0;
                    break;
                case 9:
                    v.type = ValueType::Int;
                    v.i = 1;
                    break;
                case 10:
                case 11:
                    v.type = ValueType::Null;
                    break;
                default: {
                    const uint64_t nbytes = (st - 12ull) / 2ull;
                    if (nbytes > size - body) return false;
                    if ((st & 1ull) == 1ull) {
                        v.type = ValueType::Text;
                        v.s = decode_text(data + body, static_cast<size_t>(nbytes));
                    } else {
                        v.type = ValueType::Blob;
                    }
                    body += static_cast<size_t>(nbytes);
                    break;
                }
            }
            if (rowid_alias_col >= 0 && static_cast<int>(idx) == rowid_alias_col && v.type == ValueType::Null) {
                v.type = ValueType::Int;
                v.i = rowid;
            }
            out.push_back(std::move(v));
        }
        return true;
    }

    bool scan_page(
        uint32_t page_no,
        int rowid_alias_col,
        int depth,
        std::unordered_set<uint32_t>& visited,
        const std::function<bool(int64_t, const std::vector<Value>&)>& cb) {
        if (depth > 64 || page_no == 0 || page_no > page_count_) return true;
        if (!visited.insert(page_no).second) return true;

        const uint8_t* page = get_page(page_no);
        if (!page) return true;
        const size_t hdr_off = (page_no == 1u) ? 100u : 0u;
        const uint8_t page_type = page[hdr_off];
        const uint16_t cell_count = read_u16_be(page + hdr_off + 3);

        if (page_type == 0x05u) {
            const uint32_t right_child = read_u32_be(page + hdr_off + 8);
            const size_t ptr_base = hdr_off + 12u;
            if (ptr_base + static_cast<size_t>(cell_count) * 2u > page_size_) return true;
            std::vector<uint32_t> children;
            children.reserve(static_cast<size_t>(cell_count) + 1u);
            for (uint16_t i = 0; i < cell_count; ++i) {
                const uint16_t cell_off = read_u16_be(page + ptr_base + static_cast<size_t>(i) * 2u);
                if (static_cast<size_t>(cell_off) + 4u <= page_size_) {
                    children.push_back(read_u32_be(page + cell_off));
                }
            }
            children.push_back(right_child);
            for (uint32_t ch : children) {
                if (!scan_page(ch, rowid_alias_col, depth + 1, visited, cb)) return false;
            }
            return true;
        }

        if (page_type == 0x0Du) {
            const size_t ptr_base = hdr_off + 8u;
            if (ptr_base + static_cast<size_t>(cell_count) * 2u > page_size_) return true;
            std::vector<uint8_t> payload;
            std::vector<Value> cols;
            for (uint16_t i = 0; i < cell_count; ++i) {
                // Re-fetch page pointer in case reading overflow pages invalidated cache entries.
                page = get_page(page_no);
                if (!page) return true;
                const uint16_t cell_off = read_u16_be(page + ptr_base + static_cast<size_t>(i) * 2u);
                if (cell_off >= page_size_) continue;
                size_t pos = cell_off;
                uint64_t payload_size = 0;
                uint64_t rowid_u = 0;
                if (!read_varint(page, page_size_, pos, payload_size)) continue;
                if (!read_varint(page, page_size_, pos, rowid_u)) continue;
                const int64_t rowid = static_cast<int64_t>(rowid_u);

                // Inline zero-copy fast path when cell fits completely on leaf page.
                const uint64_t X = static_cast<uint64_t>(usable_size_) - 35ull;
                if (payload_size <= X && pos + payload_size <= page_size_) {
                    if (!decode_record(page + pos, static_cast<size_t>(payload_size), rowid, rowid_alias_col, cols)) continue;
                } else {
                    if (!read_payload(page, pos, payload_size, payload)) continue;
                    if (!decode_record(payload.data(), payload.size(), rowid, rowid_alias_col, cols)) continue;
                }
                if (!cb(rowid, cols)) return false;
            }
        }
        return true;
    }

    static std::string unquote_ident(std::string_view s) {
        while (!s.empty() && std::isspace(static_cast<unsigned char>(s.front()))) s.remove_prefix(1);
        while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back()))) s.remove_suffix(1);
        if (s.size() >= 2) {
            const char f = s.front(), b = s.back();
            if ((f == '"' && b == '"') || (f == '`' && b == '`') || (f == '\'' && b == '\'') || (f == '[' && b == ']')) {
                s.remove_prefix(1);
                s.remove_suffix(1);
            }
        }
        return to_lower(s);
    }

    static void parse_create_table_sql(const std::string& sql, TableInfo& ti) {
        // Locate opening '(' after table name, skipping quotes/comments.
        size_t i = 0;
        const size_t n = sql.size();
        auto skip_str_or_comment = [&]() {
            if (sql[i] == '\'' || sql[i] == '"' || sql[i] == '`') {
                char q = sql[i++];
                while (i < n) {
                    if (sql[i] == q) {
                        ++i;
                        if (i < n && sql[i] == q) { ++i; continue; }
                        break;
                    }
                    ++i;
                }
                return true;
            }
            if (sql[i] == '[') {
                ++i;
                while (i < n && sql[i] != ']') ++i;
                if (i < n) ++i;
                return true;
            }
            if (sql[i] == '-' && i + 1 < n && sql[i + 1] == '-') {
                i += 2;
                while (i < n && sql[i] != '\n') ++i;
                return true;
            }
            if (sql[i] == '/' && i + 1 < n && sql[i + 1] == '*') {
                i += 2;
                while (i + 1 < n && !(sql[i] == '*' && sql[i + 1] == '/')) ++i;
                i = std::min(n, i + 2);
                return true;
            }
            return false;
        };

        while (i < n && sql[i] != '(') {
            if (!skip_str_or_comment()) ++i;
        }
        if (i >= n) return;
        ++i;

        // Split top-level comma-separated definitions inside outer parentheses.
        std::vector<std::string_view> defs;
        int depth = 1;
        size_t start = i;
        while (i < n && depth > 0) {
            if (skip_str_or_comment()) continue;
            if (sql[i] == '(') { ++depth; ++i; }
            else if (sql[i] == ')') {
                --depth;
                if (depth == 0) defs.emplace_back(sql.data() + start, i - start);
                ++i;
            } else if (sql[i] == ',' && depth == 1) {
                defs.emplace_back(sql.data() + start, i - start);
                ++i;
                start = i;
            } else {
                ++i;
            }
        }

        size_t col_idx = 0;
        for (std::string_view def : defs) {
            while (!def.empty() && std::isspace(static_cast<unsigned char>(def.front()))) def.remove_prefix(1);
            while (!def.empty() && std::isspace(static_cast<unsigned char>(def.back()))) def.remove_suffix(1);
            if (def.empty()) continue;

            // Strip leading line comments.
            while (def.size() >= 2 && def[0] == '-' && def[1] == '-') {
                auto nl = def.find('\n');
                if (nl == std::string_view::npos) { def = {}; break; }
                def.remove_prefix(nl + 1);
                while (!def.empty() && std::isspace(static_cast<unsigned char>(def.front()))) def.remove_prefix(1);
            }
            if (def.empty()) continue;

            // Extract first identifier token.
            size_t tok_end = 0;
            bool quoted = false;
            if (def[0] == '"' || def[0] == '`' || def[0] == '\'' || def[0] == '[') {
                quoted = true;
                char close_ch = (def[0] == '[') ? ']' : def[0];
                tok_end = 1;
                while (tok_end < def.size() && def[tok_end] != close_ch) ++tok_end;
                if (tok_end < def.size()) ++tok_end;
            } else {
                while (tok_end < def.size() && !std::isspace(static_cast<unsigned char>(def[tok_end])) && def[tok_end] != '(') {
                    ++tok_end;
                }
            }
            std::string first_tok = unquote_ident(def.substr(0, tok_end));
            if (first_tok.empty()) continue;
            if (!quoted && (first_tok == "primary" || first_tok == "unique" || first_tok == "check" ||
                            first_tok == "foreign" || first_tok == "constraint")) {
                continue;
            }
            ti.columns.emplace(first_tok, col_idx);

            // Detect INTEGER PRIMARY KEY (rowid alias in SQLite, excluding DESC edge cases).
            std::string rest_low = to_lower(def.substr(tok_end));
            if (ti.rowid_alias_col < 0 &&
                rest_low.find("integer") != std::string::npos &&
                rest_low.find("primary") != std::string::npos &&
                rest_low.find("key") != std::string::npos &&
                rest_low.find("primary key desc") == std::string::npos) {
                // Ensure "integer" is the actual declared type right after column name.
                size_t sp = 0;
                while (sp < rest_low.size() && std::isspace(static_cast<unsigned char>(rest_low[sp]))) ++sp;
                if (rest_low.compare(sp, 7, "integer") == 0) {
                    const size_t after = sp + 7;
                    if (after >= rest_low.size() || !std::isalnum(static_cast<unsigned char>(rest_low[after]))) {
                        ti.rowid_alias_col = static_cast<int>(col_idx);
                    }
                }
            }
            ++col_idx;
        }
    }

    bool load_schema() {
        std::unordered_set<uint32_t> visited;
        valid_ = true;
        scan_page(1u, -1, 0, visited, [this](int64_t, const std::vector<Value>& cols) {
            if (cols.size() < 5) return true;
            if (to_lower(cols[0].as_text()) != "table") return true;
            const uint32_t root = static_cast<uint32_t>(std::max<int64_t>(0, cols[3].as_int(0)));
            if (root == 0 || root > page_count_) return true;
            TableInfo ti;
            ti.root_page = root;
            parse_create_table_sql(cols[4].as_text(), ti);
            tables_[to_lower(cols[1].as_text())] = std::move(ti);
            return true;
        });
        return !tables_.empty();
    }

    std::ifstream ifs_;
    std::vector<uint8_t> mem_;
    std::unordered_map<uint32_t, std::vector<uint8_t>> cache_;
    std::unordered_map<std::string, TableInfo> tables_;
    uint64_t file_size_ = 0;
    uint32_t page_size_ = 0;
    uint32_t usable_size_ = 0;
    uint32_t page_count_ = 0;
    uint32_t text_encoding_ = 1;
    bool valid_ = false;
};

inline bool IsHttpUrl(std::string_view url) {
    return url.starts_with("http://") || url.starts_with("https://");
}

inline std::vector<std::pair<std::string, std::string>> ReadChromiumHistory(
    const std::filesystem::path& db_path, size_t limit = 180) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* urls = r.find_table("urls");
    if (!urls) return {};
    const int c_title = Reader::col_index(*urls, "title");
    const int c_url = Reader::col_index(*urls, "url");
    const int c_time = Reader::col_index(*urls, "last_visit_time");
    if (c_url < 0) return {};

    struct Entry {
        int64_t ts = 0;
        std::string title;
        std::string url;
    };
    std::vector<Entry> rows;
    r.scan_table(*urls, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text()
            : std::string{};
        int64_t ts = (c_time >= 0 && static_cast<size_t>(c_time) < cols.size())
            ? cols[static_cast<size_t>(c_time)].as_int(0)
            : 0;
        rows.push_back(Entry{ ts, std::move(title), url });
        return true;
    });

    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
    }
    std::vector<std::pair<std::string, std::string>> out;
    out.reserve(rows.size());
    for (auto& e : rows) out.emplace_back(std::move(e.title), std::move(e.url));
    return out;
}

inline std::vector<std::pair<std::string, std::string>> ReadFirefoxHistory(
    const std::filesystem::path& db_path, size_t limit = 180) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* places = r.find_table("moz_places");
    if (!places) return {};
    const int c_title = Reader::col_index(*places, "title");
    const int c_url = Reader::col_index(*places, "url");
    const int c_visit = Reader::col_index(*places, "last_visit_date");
    if (c_url < 0 || c_visit < 0) return {};

    struct Entry {
        int64_t ts = 0;
        std::string title;
        std::string url;
    };
    std::vector<Entry> rows;
    r.scan_table(*places, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size() || static_cast<size_t>(c_visit) >= cols.size()) return true;
        if (cols[static_cast<size_t>(c_visit)].is_null()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text()
            : std::string{};
        rows.push_back(Entry{ cols[static_cast<size_t>(c_visit)].as_int(0), std::move(title), url });
        return true;
    });

    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
    }
    std::vector<std::pair<std::string, std::string>> out;
    out.reserve(rows.size());
    for (auto& e : rows) out.emplace_back(std::move(e.title), std::move(e.url));
    return out;
}

inline std::vector<std::pair<std::string, std::string>> ReadFirefoxBookmarks(
    const std::filesystem::path& db_path, size_t limit = 250) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* places = r.find_table("moz_places");
    const auto* bms = r.find_table("moz_bookmarks");
    if (!places || !bms) return {};

    const int p_id = Reader::col_index(*places, "id");
    const int p_title = Reader::col_index(*places, "title");
    const int p_url = Reader::col_index(*places, "url");
    const int b_type = Reader::col_index(*bms, "type");
    const int b_fk = Reader::col_index(*bms, "fk");
    const int b_title = Reader::col_index(*bms, "title");
    const int b_added = Reader::col_index(*bms, "dateAdded");
    if (p_url < 0 || b_type < 0 || b_fk < 0) return {};

    struct PlaceInfo {
        std::string title;
        std::string url;
    };
    std::unordered_map<int64_t, PlaceInfo> place_map;
    r.scan_table(*places, [&](int64_t rowid, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(p_url) >= cols.size()) return true;
        const auto& url = cols[static_cast<size_t>(p_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        int64_t id = (p_id >= 0 && static_cast<size_t>(p_id) < cols.size() && !cols[static_cast<size_t>(p_id)].is_null())
            ? cols[static_cast<size_t>(p_id)].as_int(rowid)
            : rowid;
        std::string title = (p_title >= 0 && static_cast<size_t>(p_title) < cols.size() && !cols[static_cast<size_t>(p_title)].is_null())
            ? cols[static_cast<size_t>(p_title)].as_text()
            : std::string{};
        place_map.emplace(id, PlaceInfo{ std::move(title), url });
        return true;
    });

    struct Entry {
        int64_t ts = 0;
        std::string title;
        std::string url;
    };
    std::vector<Entry> rows;
    r.scan_table(*bms, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(b_type) >= cols.size() || static_cast<size_t>(b_fk) >= cols.size()) return true;
        if (cols[static_cast<size_t>(b_type)].as_int(0) != 1) return true;
        if (cols[static_cast<size_t>(b_fk)].is_null()) return true;
        auto it = place_map.find(cols[static_cast<size_t>(b_fk)].as_int(-1));
        if (it == place_map.end()) return true;
        std::string title;
        if (b_title >= 0 && static_cast<size_t>(b_title) < cols.size() && !cols[static_cast<size_t>(b_title)].is_null()) {
            title = cols[static_cast<size_t>(b_title)].as_text();
        } else {
            title = it->second.title;
        }
        int64_t ts = (b_added >= 0 && static_cast<size_t>(b_added) < cols.size())
            ? cols[static_cast<size_t>(b_added)].as_int(0)
            : 0;
        rows.push_back(Entry{ ts, std::move(title), it->second.url });
        return true;
    });

    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const Entry& a, const Entry& b) { return a.ts > b.ts; });
    }
    std::vector<std::pair<std::string, std::string>> out;
    out.reserve(rows.size());
    for (auto& e : rows) out.emplace_back(std::move(e.title), std::move(e.url));
    return out;
}

inline int64_t WebKitToUnixMs(int64_t webkit_us) {
    // Chromium stores microseconds since 1601-01-01 UTC.
    if (webkit_us <= 11644473600000000LL) return 0;
    return (webkit_us - 11644473600000000LL) / 1000LL;
}

inline int64_t FirefoxToUnixMs(int64_t prtime_us) {
    if (prtime_us <= 0) return 0;
    return prtime_us / 1000LL;
}

struct HistoryRecord {
    std::string title;
    std::string url;
    int64_t ts_ms = 0;
    int64_t visits = 1;
};

inline std::vector<HistoryRecord> ReadChromiumHistoryRich(
    const std::filesystem::path& db_path, size_t limit = 2000) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* urls = r.find_table("urls");
    if (!urls) return {};
    const int c_title = Reader::col_index(*urls, "title");
    const int c_url = Reader::col_index(*urls, "url");
    const int c_time = Reader::col_index(*urls, "last_visit_time");
    const int c_visits = Reader::col_index(*urls, "visit_count");
    if (c_url < 0) return {};

    std::vector<HistoryRecord> rows;
    r.scan_table(*urls, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text()
            : std::string{};
        int64_t raw_ts = (c_time >= 0 && static_cast<size_t>(c_time) < cols.size())
            ? cols[static_cast<size_t>(c_time)].as_int(0)
            : 0;
        int64_t visits = (c_visits >= 0 && static_cast<size_t>(c_visits) < cols.size())
            ? std::max<int64_t>(1, cols[static_cast<size_t>(c_visits)].as_int(1))
            : 1;
        rows.push_back(HistoryRecord{ std::move(title), url, WebKitToUnixMs(raw_ts), visits });
        return true;
    });

    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const HistoryRecord& a, const HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const HistoryRecord& a, const HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
    }
    return rows;
}

inline std::vector<HistoryRecord> ReadFirefoxHistoryRich(
    const std::filesystem::path& db_path, size_t limit = 2000) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* places = r.find_table("moz_places");
    if (!places) return {};
    const int c_title = Reader::col_index(*places, "title");
    const int c_url = Reader::col_index(*places, "url");
    const int c_visit = Reader::col_index(*places, "last_visit_date");
    const int c_cnt = Reader::col_index(*places, "visit_count");
    if (c_url < 0 || c_visit < 0) return {};

    std::vector<HistoryRecord> rows;
    r.scan_table(*places, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size() || static_cast<size_t>(c_visit) >= cols.size()) return true;
        if (cols[static_cast<size_t>(c_visit)].is_null()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text()
            : std::string{};
        int64_t visits = (c_cnt >= 0 && static_cast<size_t>(c_cnt) < cols.size())
            ? std::max<int64_t>(1, cols[static_cast<size_t>(c_cnt)].as_int(1))
            : 1;
        rows.push_back(HistoryRecord{ std::move(title), url, FirefoxToUnixMs(cols[static_cast<size_t>(c_visit)].as_int(0)), visits });
        return true;
    });

    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const HistoryRecord& a, const HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const HistoryRecord& a, const HistoryRecord& b) { return a.ts_ms > b.ts_ms; });
    }
    return rows;
}

inline std::vector<std::pair<std::string, std::string>> ReadChromiumTopSites(
    const std::filesystem::path& db_path, size_t limit = 16) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* ts_tbl = r.find_table("top_sites");
    if (!ts_tbl) return {};
    const int c_url = Reader::col_index(*ts_tbl, "url");
    const int c_title = Reader::col_index(*ts_tbl, "title");
    const int c_rank = Reader::col_index(*ts_tbl, "url_rank");
    if (c_url < 0) return {};

    struct Entry { int64_t rank; std::string title; std::string url; };
    std::vector<Entry> rows;
    r.scan_table(*ts_tbl, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text() : std::string{};
        int64_t rank = (c_rank >= 0 && static_cast<size_t>(c_rank) < cols.size()) ? cols[static_cast<size_t>(c_rank)].as_int(999) : 999;
        rows.push_back(Entry{ rank, std::move(title), url });
        return true;
    });
    std::sort(rows.begin(), rows.end(), [](const Entry& a, const Entry& b) { return a.rank < b.rank; });
    if (rows.size() > limit) rows.resize(limit);
    std::vector<std::pair<std::string, std::string>> out;
    out.reserve(rows.size());
    for (auto& e : rows) out.emplace_back(std::move(e.title), std::move(e.url));
    return out;
}

inline std::vector<std::pair<std::string, std::string>> ReadFirefoxTopSites(
    const std::filesystem::path& db_path, size_t limit = 16) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* places = r.find_table("moz_places");
    if (!places) return {};
    const int c_url = Reader::col_index(*places, "url");
    const int c_title = Reader::col_index(*places, "title");
    const int c_cnt = Reader::col_index(*places, "visit_count");
    if (c_url < 0 || c_cnt < 0) return {};

    struct Entry { int64_t visits; std::string title; std::string url; };
    std::vector<Entry> rows;
    r.scan_table(*places, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (static_cast<size_t>(c_url) >= cols.size() || static_cast<size_t>(c_cnt) >= cols.size()) return true;
        const auto& url = cols[static_cast<size_t>(c_url)].as_text();
        if (!IsHttpUrl(url)) return true;
        int64_t visits = cols[static_cast<size_t>(c_cnt)].as_int(0);
        if (visits <= 0) return true;
        std::string title = (c_title >= 0 && static_cast<size_t>(c_title) < cols.size() && !cols[static_cast<size_t>(c_title)].is_null())
            ? cols[static_cast<size_t>(c_title)].as_text() : std::string{};
        rows.push_back(Entry{ visits, std::move(title), url });
        return true;
    });
    if (rows.size() > limit) {
        std::partial_sort(rows.begin(), rows.begin() + static_cast<ptrdiff_t>(limit), rows.end(),
            [](const Entry& a, const Entry& b) { return a.visits > b.visits; });
        rows.resize(limit);
    } else {
        std::sort(rows.begin(), rows.end(), [](const Entry& a, const Entry& b) { return a.visits > b.visits; });
    }
    std::vector<std::pair<std::string, std::string>> out;
    out.reserve(rows.size());
    for (auto& e : rows) out.emplace_back(std::move(e.title), std::move(e.url));
    return out;
}

struct CookieRecord {
    std::string host;
    std::string name;
    std::string value;
    std::string path;
    int64_t expiry_sec = 0;
    bool is_secure = false;
    bool is_http_only = false;
    int same_site = 1; // 0=None, 1=Lax, 2=Strict
};

inline std::vector<CookieRecord> ReadFirefoxCookies(
    const std::filesystem::path& db_path, int64_t now_unix_sec, size_t limit = 5000) {
    Reader r;
    if (!r.open(db_path)) return {};
    const auto* tbl = r.find_table("moz_cookies");
    if (!tbl) return {};
    const int c_host = Reader::col_index(*tbl, "host");
    const int c_name = Reader::col_index(*tbl, "name");
    const int c_val = Reader::col_index(*tbl, "value");
    const int c_path = Reader::col_index(*tbl, "path");
    const int c_exp = Reader::col_index(*tbl, "expiry");
    const int c_sec = Reader::col_index(*tbl, "issecure");
    const int c_http = Reader::col_index(*tbl, "ishttponly");
    const int c_ss = Reader::col_index(*tbl, "samesite");
    if (c_host < 0 || c_name < 0 || c_val < 0) return {};

    std::vector<CookieRecord> rows;
    r.scan_table(*tbl, [&](int64_t, const std::vector<Reader::Value>& cols) {
        if (rows.size() >= limit) return false;
        if (static_cast<size_t>(c_host) >= cols.size() || static_cast<size_t>(c_name) >= cols.size() ||
            static_cast<size_t>(c_val) >= cols.size()) return true;
        const std::string& host = cols[static_cast<size_t>(c_host)].as_text();
        const std::string& name = cols[static_cast<size_t>(c_name)].as_text();
        if (host.empty() || name.empty()) return true;
        int64_t exp = (c_exp >= 0 && static_cast<size_t>(c_exp) < cols.size())
            ? cols[static_cast<size_t>(c_exp)].as_int(0) : 0;
        if (exp > 100000000000LL) exp /= 1000LL; // newer Firefox may store expiry in ms
        if (exp > 0 && now_unix_sec > 0 && exp < now_unix_sec) return true;
        std::string path = (c_path >= 0 && static_cast<size_t>(c_path) < cols.size() && !cols[static_cast<size_t>(c_path)].is_null())
            ? cols[static_cast<size_t>(c_path)].as_text() : "/";
        if (path.empty()) path = "/";
        bool is_sec = (c_sec >= 0 && static_cast<size_t>(c_sec) < cols.size()) && (cols[static_cast<size_t>(c_sec)].as_int(0) != 0);
        bool is_http = (c_http >= 0 && static_cast<size_t>(c_http) < cols.size()) && (cols[static_cast<size_t>(c_http)].as_int(0) != 0);
        int ss = (c_ss >= 0 && static_cast<size_t>(c_ss) < cols.size()) ? static_cast<int>(cols[static_cast<size_t>(c_ss)].as_int(1)) : 1;
        if (ss < 0 || ss > 2) ss = 1; // Firefox 256 (unset) -> Lax
        rows.push_back(CookieRecord{
            host, name, cols[static_cast<size_t>(c_val)].as_text(),
            std::move(path), exp, is_sec, is_http, ss
        });
        return true;
    });
    return rows;
}

} // namespace aether::sqlite_mini
