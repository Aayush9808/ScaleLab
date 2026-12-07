#include "scalelab/json.hpp"

#include <cctype>
#include <cmath>
#include <iomanip>
#include <sstream>

namespace scalelab {

namespace {

class Parser {
public:
    explicit Parser(const std::string& s) : s_(s) {}

    JsonValue parse_root() {
        skip_ws();
        JsonValue v = parse_value();
        skip_ws();
        if (pos_ != s_.size()) {
            throw std::runtime_error("Trailing characters in JSON input");
        }
        return v;
    }

private:
    const std::string& s_;
    std::size_t pos_{0};

    void skip_ws() {
        while (pos_ < s_.size() && std::isspace(static_cast<unsigned char>(s_[pos_]))) {
            pos_++;
        }
    }

    char peek() const {
        if (pos_ >= s_.size()) throw std::runtime_error("Unexpected end of JSON");
        return s_[pos_];
    }

    JsonValue parse_value() {
        skip_ws();
        char c = peek();
        if (c == '{') return parse_object();
        if (c == '[') return parse_array();
        if (c == '"') return JsonValue(parse_string());
        if (c == 't') { expect("true"); return JsonValue(true); }
        if (c == 'f') { expect("false"); return JsonValue(false); }
        if (c == 'n') { expect("null"); return JsonValue(nullptr); }
        if (c == '-' || std::isdigit(static_cast<unsigned char>(c))) return parse_number();
        throw std::runtime_error(std::string("Unexpected character in JSON: ") + c);
    }

    void expect(const char* lit) {
        for (const char* p = lit; *p; ++p) {
            if (pos_ >= s_.size() || s_[pos_] != *p) {
                throw std::runtime_error(std::string("Expected literal ") + lit);
            }
            pos_++;
        }
    }

    std::string parse_string() {
        if (s_[pos_] != '"') throw std::runtime_error("Expected '\"'");
        pos_++;
        std::string out;
        while (pos_ < s_.size()) {
            char c = s_[pos_++];
            if (c == '"') return out;
            if (c == '\\') {
                if (pos_ >= s_.size()) throw std::runtime_error("Unterminated escape");
                char e = s_[pos_++];
                switch (e) {
                    case '"': out.push_back('"'); break;
                    case '\\': out.push_back('\\'); break;
                    case '/': out.push_back('/'); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    default: out.push_back(e); break;
                }
            } else {
                out.push_back(c);
            }
        }
        throw std::runtime_error("Unterminated string");
    }

    JsonValue parse_number() {
        std::size_t start = pos_;
        if (s_[pos_] == '-') pos_++;
        while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) pos_++;
        if (pos_ < s_.size() && s_[pos_] == '.') {
            pos_++;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) pos_++;
        }
        if (pos_ < s_.size() && (s_[pos_] == 'e' || s_[pos_] == 'E')) {
            pos_++;
            if (pos_ < s_.size() && (s_[pos_] == '+' || s_[pos_] == '-')) pos_++;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) pos_++;
        }
        double val = std::stod(s_.substr(start, pos_ - start));
        return JsonValue(val);
    }

    JsonValue parse_array() {
        pos_++;  // '['
        JsonValue::Array arr;
        skip_ws();
        if (peek() == ']') {
            pos_++;
            return JsonValue(std::move(arr));
        }
        while (true) {
            arr.push_back(parse_value());
            skip_ws();
            char c = peek();
            if (c == ']') { pos_++; break; }
            if (c != ',') throw std::runtime_error("Expected ',' or ']' in array");
            pos_++;
        }
        return JsonValue(std::move(arr));
    }

    JsonValue parse_object() {
        pos_++;  // '{'
        JsonValue::Object obj;
        skip_ws();
        if (peek() == '}') {
            pos_++;
            return JsonValue(std::move(obj));
        }
        while (true) {
            skip_ws();
            std::string key = parse_string();
            skip_ws();
            if (peek() != ':') throw std::runtime_error("Expected ':' in object");
            pos_++;
            obj[std::move(key)] = parse_value();
            skip_ws();
            char c = peek();
            if (c == '}') { pos_++; break; }
            if (c != ',') throw std::runtime_error("Expected ',' or '}' in object");
            pos_++;
        }
        return JsonValue(std::move(obj));
    }
};

void dump_string(std::ostringstream& oss, const std::string& s) {
    oss << '"';
    for (char c : s) {
        switch (c) {
            case '"': oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default: oss << c; break;
        }
    }
    oss << '"';
}

void dump_value(std::ostringstream& oss, const JsonValue& v) {
    if (v.is_null()) {
        oss << "null";
    } else if (v.is_bool()) {
        oss << (v.as_bool() ? "true" : "false");
    } else if (v.is_number()) {
        double num = v.as_number();
        if (!std::isfinite(num)) {
            oss << "0";
        } else if (std::floor(num) == num && std::fabs(num) < 1e15) {
            oss << static_cast<std::int64_t>(num);
        } else {
            oss << std::setprecision(10) << num;
        }
    } else if (v.is_string()) {
        dump_string(oss, v.as_string());
    } else if (v.is_array()) {
        oss << '[';
        const auto& arr = v.as_array();
        for (std::size_t i = 0; i < arr.size(); ++i) {
            if (i > 0) oss << ',';
            dump_value(oss, arr[i]);
        }
        oss << ']';
    } else if (v.is_object()) {
        oss << '{';
        const auto& obj = v.as_object();
        bool first = true;
        for (const auto& [k, val] : obj) {
            if (!first) oss << ',';
            first = false;
            dump_string(oss, k);
            oss << ':';
            dump_value(oss, val);
        }
        oss << '}';
    }
}

}  // namespace

std::string JsonValue::dump() const {
    std::ostringstream oss;
    dump_value(oss, *this);
    return oss.str();
}

JsonValue JsonValue::parse(const std::string& input) {
    Parser p(input);
    return p.parse_root();
}

}  // namespace scalelab
