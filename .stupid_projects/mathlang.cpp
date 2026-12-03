// MathLang - a small C++11 interpreter
// Designed for 32-bit Windows and older machines.
// Build with a Win32 MinGW-w64 toolchain:
// g++ -std=c++11 -O2 -s -static -static-libgcc -static-libstdc++ mathlang.cpp -o MathLang.exe

#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <map>
#include <cmath>
#include <cstdlib>
#include <cctype>
#include <stdexcept>
#include <ctime>
#include <iomanip>

struct Value {
    enum Type { NIL, NUMBER, STRING, BOOLEAN } type;
    double number;
    std::string string;
    bool boolean;
    std::string rawNumber;

    Value() : type(NIL), number(0), boolean(false) {}
    Value(double n) : type(NUMBER), number(n), boolean(false) {}
    static Value numberLiteral(double n, const std::string& raw) {
        Value v(n); v.rawNumber = raw; return v;
    }
    Value(const std::string& s) : type(STRING), number(0), string(s), boolean(false) {}
    Value(const char* s) : type(STRING), number(0), string(s), boolean(false) {}
    Value(bool b) : type(BOOLEAN), number(0), boolean(b) {}

    std::string toString() const {
        std::ostringstream out;
        if (type == NIL) return "null";
        if (type == STRING) return string;
        if (type == BOOLEAN) return boolean ? "true" : "false";
        if (!rawNumber.empty()) return rawNumber;
        out << std::setprecision(12) << number;
        std::string s = out.str();
        if (s.find('.') != std::string::npos) {
            while (!s.empty() && s[s.size()-1] == '0') s.erase(s.size()-1);
            if (!s.empty() && s[s.size()-1] == '.') s.erase(s.size()-1);
        }
        return s;
    }

    double toNumber() const {
        if (type == NUMBER) return number;
        if (type == BOOLEAN) return boolean ? 1.0 : 0.0;
        if (type == STRING) {
            char* end = 0;
            double n = std::strtod(string.c_str(), &end);
            if (end == string.c_str() || *end != '\0') throw std::runtime_error("Cannot convert string to number: " + string);
            return n;
        }
        return 0.0;
    }

    bool truthy() const {
        if (type == NIL) return false;
        if (type == BOOLEAN) return boolean;
        if (type == NUMBER) return number != 0.0;
        return !string.empty();
    }
};

enum TokenType {
    T_END, T_NUMBER, T_STRING, T_ID,
    T_LPAREN, T_RPAREN, T_LBRACE, T_RBRACE, T_COMMA, T_SEMI,
    T_PLUS, T_MINUS, T_STAR, T_SLASH, T_PERCENT, T_CARET,
    T_ASSIGN, T_EQ, T_NE, T_LT, T_LE, T_GT, T_GE,
    T_BANG, T_AND, T_OR
};

struct Token {
    TokenType type;
    std::string text;
    int line;
    Token(TokenType t = T_END, const std::string& s = "", int l = 1) : type(t), text(s), line(l) {}
};

class Lexer {
    std::string source;
    size_t pos;
    int line;

    char peek() const { return pos < source.size() ? source[pos] : '\0'; }
    char advance() {
        char c = peek();
        if (c) ++pos;
        if (c == '\n') ++line;
        return c;
    }
    bool match(char c) {
        if (peek() != c) return false;
        advance();
        return true;
    }

public:
    Lexer(const std::string& s) : source(s), pos(0), line(1) {}

    std::vector<Token> scan() {
        std::vector<Token> tokens;
        while (peek()) {
            char c = peek();
            if (std::isspace((unsigned char)c)) { advance(); continue; }

            int tokenLine = line;
            if (c == '#' || (c == '/' && pos + 1 < source.size() && source[pos+1] == '/')) {
                while (peek() && peek() != '\n') advance();
                continue;
            }

            if (std::isdigit((unsigned char)c) || (c == '.' && pos+1 < source.size() && std::isdigit((unsigned char)source[pos+1]))) {
                std::string n;
                bool dot = false;
                while (std::isdigit((unsigned char)peek()) || (peek() == '.' && !dot)) {
                    if (peek() == '.') dot = true;
                    n += advance();
                }
                tokens.push_back(Token(T_NUMBER, n, tokenLine));
                continue;
            }

            if (std::isalpha((unsigned char)c) || c == '_') {
                std::string id;
                while (std::isalnum((unsigned char)peek()) || peek() == '_') id += advance();
                if (id == "and") tokens.push_back(Token(T_AND, id, tokenLine));
                else if (id == "or") tokens.push_back(Token(T_OR, id, tokenLine));
                else tokens.push_back(Token(T_ID, id, tokenLine));
                continue;
            }

            if (c == '"' || c == '\'') {
                char quote = advance();
                std::string value;
                bool closed = false;
                while (peek()) {
                    char ch = advance();
                    if (ch == quote) { closed = true; break; }
                    if (ch == '\\') {
                        char e = advance();
                        if (!e) break;
                        if (e == 'n') value += '\n';
                        else if (e == 't') value += '\t';
                        else if (e == 'r') value += '\r';
                        else value += e;
                    } else value += ch;
                }
                if (!closed) throw std::runtime_error("Line " + numberString(tokenLine) + ": unterminated string");
                tokens.push_back(Token(T_STRING, value, tokenLine));
                continue;
            }

            advance();
            switch (c) {
                case '(': tokens.push_back(Token(T_LPAREN, "(", tokenLine)); break;
                case ')': tokens.push_back(Token(T_RPAREN, ")", tokenLine)); break;
                case '{': tokens.push_back(Token(T_LBRACE, "{", tokenLine)); break;
                case '}': tokens.push_back(Token(T_RBRACE, "}", tokenLine)); break;
                case ',': tokens.push_back(Token(T_COMMA, ",", tokenLine)); break;
                case ';': tokens.push_back(Token(T_SEMI, ";", tokenLine)); break;
                case '+': tokens.push_back(Token(T_PLUS, "+", tokenLine)); break;
                case '-': tokens.push_back(Token(T_MINUS, "-", tokenLine)); break;
                case '*': tokens.push_back(Token(T_STAR, "*", tokenLine)); break;
                case '/': tokens.push_back(Token(T_SLASH, "/", tokenLine)); break;
                case '%': tokens.push_back(Token(T_PERCENT, "%", tokenLine)); break;
                case '^': tokens.push_back(Token(T_CARET, "^", tokenLine)); break;
                case '!': tokens.push_back(Token(match('=') ? T_NE : T_BANG, c == '!' && pos && source[pos-1] == '=' ? "!=" : "!", tokenLine)); break;
                case '=': tokens.push_back(Token(match('=') ? T_EQ : T_ASSIGN, pos && source[pos-1] == '=' ? "==" : "=", tokenLine)); break;
                case '<': tokens.push_back(Token(match('=') ? T_LE : T_LT, pos && source[pos-1] == '=' ? "<=" : "<", tokenLine)); break;
                case '>': tokens.push_back(Token(match('=') ? T_GE : T_GT, pos && source[pos-1] == '=' ? ">=" : ">", tokenLine)); break;
                case '&':
                    if (match('&')) tokens.push_back(Token(T_AND, "&&", tokenLine));
                    else throw std::runtime_error("Line " + numberString(tokenLine) + ": expected &&");
                    break;
                case '|':
                    if (match('|')) tokens.push_back(Token(T_OR, "||", tokenLine));
                    else throw std::runtime_error("Line " + numberString(tokenLine) + ": expected ||");
                    break;
                default: throw std::runtime_error("Line " + numberString(tokenLine) + ": unexpected character '" + c + "'");
            }
        }
        tokens.push_back(Token(T_END, "", line));
        return tokens;
    }

    static std::string numberString(int n) {
        std::ostringstream o; o << n; return o.str();
    }
};

struct UserFunction {
    std::vector<std::string> params;
    std::vector<Token> body;
};
struct ReturnSignal {
    Value value;
    ReturnSignal(const Value& v) : value(v) {}
};

class Interpreter {
    std::vector<Token> tokens;
    size_t current;
    std::map<std::string, Value> vars;
    std::map<std::string, UserFunction> functions;

    Token& peek() { return tokens[current]; }
    Token& previous() { return tokens[current-1]; }
    bool check(TokenType t) { return peek().type == t; }
    bool match(TokenType t) { if (!check(t)) return false; ++current; return true; }

    std::string lineError(const std::string& message) {
        std::ostringstream o; o << "Line " << peek().line << ": " << message; return o.str();
    }
    Token consume(TokenType t, const std::string& message) {
        if (check(t)) return tokens[current++];
        throw std::runtime_error(lineError(message));
    }

    bool keyword(const std::string& s) { return check(T_ID) && peek().text == s; }
    bool matchKeyword(const std::string& s) { if (keyword(s)) { ++current; return true; } return false; }

    void optionalSemi() { match(T_SEMI); }

    Value getVar(const std::string& name) {
        if (name == "pi" || name == "PI") return Value(3.14159265358979323846);
        if (name == "e" || name == "E") return Value(2.71828182845904523536);
        if (name == "true") return Value(true);
        if (name == "false") return Value(false);
        if (name == "null") return Value();
        std::map<std::string, Value>::iterator it = vars.find(name);
        if (it == vars.end()) throw std::runtime_error(lineError("undefined variable '" + name + "'"));
        return it->second;
    }

    static bool equalValues(const Value& a, const Value& b) {
        if (a.type == b.type) {
            if (a.type == Value::NIL) return true;
            if (a.type == Value::NUMBER) return a.number == b.number;
            if (a.type == Value::STRING) return a.string == b.string;
            return a.boolean == b.boolean;
        }
        if ((a.type == Value::NUMBER || a.type == Value::BOOLEAN) &&
            (b.type == Value::NUMBER || b.type == Value::BOOLEAN))
            return a.toNumber() == b.toNumber();
        return a.toString() == b.toString();
    }

    Value callFunction(const std::string& name, const std::vector<Value>& a) {
        std::map<std::string, UserFunction>::iterator fit = functions.find(name);
        if (fit != functions.end()) {
            if (a.size() != fit->second.params.size())
                throw std::runtime_error(name + "() expects " + Lexer::numberString((int)fit->second.params.size()) + " argument(s)");
            std::vector<Token> savedTokens = tokens;
            size_t savedCurrent = current;
            std::map<std::string, Value> savedVars = vars;
            tokens = fit->second.body;
            current = 0;
            for (size_t i=0; i<a.size(); ++i) vars[fit->second.params[i]] = a[i];
            Value result;
            try {
                while (!check(T_END)) statement();
            } catch (const ReturnSignal& r) {
                result = r.value;
            }
            tokens = savedTokens;
            current = savedCurrent;
            vars = savedVars;
            return result;
        }
        if (name == "input") {
            if (a.size() > 1) throw std::runtime_error("input() accepts zero or one argument");
            if (a.size()) std::cout << a[0].toString();
            std::string s;
            std::getline(std::cin, s);
            return Value(s);
        }
        if (name == "print") {
            for (size_t i=0; i<a.size(); ++i) {
                if (i) std::cout << " ";
                std::cout << a[i].toString();
            }
            std::cout << std::endl;
            return Value();
        }
        if (name == "str") { if (a.size()!=1) throw std::runtime_error("str() needs one argument"); return Value(a[0].toString()); }
        if (name == "int") { if (a.size()!=1) throw std::runtime_error("int() needs one argument"); return Value(std::floor(a[0].toNumber())); }
        if (name == "float") { if (a.size()!=1) throw std::runtime_error("float() needs one argument"); return Value(a[0].toNumber()); }
        if (name == "sqrt") { if (a.size()!=1) throw std::runtime_error("sqrt() needs one argument"); if (a[0].toNumber()<0) throw std::runtime_error("sqrt() cannot use a negative number"); return Value(std::sqrt(a[0].toNumber())); }
        if (name == "abs") { if (a.size()!=1) throw std::runtime_error("abs() needs one argument"); return Value(std::fabs(a[0].toNumber())); }
        if (name == "floor") { if (a.size()!=1) throw std::runtime_error("floor() needs one argument"); return Value(std::floor(a[0].toNumber())); }
        if (name == "ceil") { if (a.size()!=1) throw std::runtime_error("ceil() needs one argument"); return Value(std::ceil(a[0].toNumber())); }
        if (name == "round") { if (a.size()!=1) throw std::runtime_error("round() needs one argument"); return Value(std::floor(a[0].toNumber()+0.5)); }
        if (name == "pow") { if (a.size()!=2) throw std::runtime_error("pow() needs two arguments"); return Value(std::pow(a[0].toNumber(),a[1].toNumber())); }
        if (name == "min" || name == "max") {
            if (a.empty()) throw std::runtime_error(name + "() needs at least one argument");
            double n = a[0].toNumber();
            for (size_t i=1;i<a.size();++i) n = name=="min" ? std::min(n,a[i].toNumber()) : std::max(n,a[i].toNumber());
            return Value(n);
        }
        if (name == "random") {
            if (a.size()==0) return Value((double)std::rand()/RAND_MAX);
            if (a.size()==2) {
                int lo=(int)a[0].toNumber(), hi=(int)a[1].toNumber();
                if (hi<lo) throw std::runtime_error("random(min, max): max must be >= min");
                return Value((double)(lo + std::rand() % (hi-lo+1)));
            }
            throw std::runtime_error("random() accepts zero or two arguments");
        }
        if (name == "len") {
            if (a.size()!=1 || a[0].type!=Value::STRING) throw std::runtime_error("len() needs one string argument");
            return Value((double)a[0].string.size());
        }
        throw std::runtime_error(lineError("unknown function '" + name + "'"));
    }

    Value expression() { return logicalOr(); }

    Value logicalOr() {
        Value v=logicalAnd();
        while (match(T_OR)) { Value r=logicalAnd(); v=Value(v.truthy() || r.truthy()); }
        return v;
    }
    Value logicalAnd() {
        Value v=equality();
        while (match(T_AND)) { Value r=equality(); v=Value(v.truthy() && r.truthy()); }
        return v;
    }
    Value equality() {
        Value v=comparison();
        while (true) {
            if (match(T_EQ)) v=Value(equalValues(v,comparison()));
            else if (match(T_NE)) v=Value(!equalValues(v,comparison()));
            else break;
        }
        return v;
    }
    Value comparison() {
        Value v=term();
        while (true) {
            if (match(T_LT)) { Value r=term(); v=Value(v.toNumber()<r.toNumber()); }
            else if (match(T_LE)) { Value r=term(); v=Value(v.toNumber()<=r.toNumber()); }
            else if (match(T_GT)) { Value r=term(); v=Value(v.toNumber()>r.toNumber()); }
            else if (match(T_GE)) { Value r=term(); v=Value(v.toNumber()>=r.toNumber()); }
            else break;
        }
        return v;
    }
    Value term() {
        Value v=factor();
        while (true) {
            if (match(T_PLUS)) {
                Value r=factor();
                if (v.type==Value::STRING || r.type==Value::STRING) v=Value(v.toString()+r.toString());
                else v=Value(v.toNumber()+r.toNumber());
            } else if (match(T_MINUS)) v=Value(v.toNumber()-factor().toNumber());
            else break;
        }
        return v;
    }
    Value factor() {
        Value v=power();
        while (true) {
            if (match(T_STAR)) v=Value(v.toNumber()*power().toNumber());
            else if (match(T_SLASH)) {
                double d=power().toNumber(); if (d==0) throw std::runtime_error(lineError("division by zero"));
                v=Value(v.toNumber()/d);
            } else if (match(T_PERCENT)) {
                double d=power().toNumber(); if (d==0) throw std::runtime_error(lineError("division by zero"));
                v=Value(std::fmod(v.toNumber(),d));
            } else break;
        }
        return v;
    }
    Value power() {
        Value v=unary();
        if (match(T_CARET)) v=Value(std::pow(v.toNumber(),power().toNumber()));
        return v;
    }
    Value unary() {
        if (match(T_MINUS)) return Value(-unary().toNumber());
        if (match(T_PLUS)) return Value(unary().toNumber());
        if (match(T_BANG)) return Value(!unary().truthy());
        if (matchKeyword("not")) return Value(!unary().truthy());
        return primary();
    }
    Value primary() {
        if (match(T_NUMBER)) return Value::numberLiteral(std::strtod(previous().text.c_str(),0), previous().text);
        if (match(T_STRING)) return Value(previous().text);
        if (match(T_LPAREN)) {
            Value v=expression(); consume(T_RPAREN,"expected ')' after expression"); return v;
        }
        if (match(T_ID)) {
            std::string name=previous().text;
            if (match(T_LPAREN)) {
                std::vector<Value> args;
                if (!check(T_RPAREN)) {
                    do { args.push_back(expression()); } while (match(T_COMMA));
                }
                consume(T_RPAREN,"expected ')' after function arguments");
                return callFunction(name,args);
            }
            return getVar(name);
        }
        throw std::runtime_error(lineError("expected an expression"));
    }

    void block() {
        consume(T_LBRACE,"expected '{'");
        while (!check(T_RBRACE) && !check(T_END)) statement();
        consume(T_RBRACE,"expected '}' after block");
    }

    void statement() {
        if (match(T_SEMI)) return;
        if (matchKeyword("return")) {
            Value result;
            if (!check(T_SEMI) && !check(T_RBRACE) && !check(T_END)) result = expression();
            optionalSemi();
            throw ReturnSignal(result);
        }
        // Function declaration: name(parameter, ...) { ... }
        if (check(T_ID) && current + 1 < tokens.size() && tokens[current+1].type == T_LPAREN) {
            size_t save = current;
            std::string fname = tokens[current++].text;
            ++current; // (
            std::vector<std::string> params;
            bool valid = true;
            if (!check(T_RPAREN)) {
                do {
                    if (!check(T_ID)) { valid = false; break; }
                    params.push_back(peek().text);
                    ++current;
                } while (match(T_COMMA));
            }
            if (valid && match(T_RPAREN) && check(T_LBRACE)) {
                ++current; // {
                size_t bodyStart = current;
                int depth = 1;
                while (!check(T_END) && depth > 0) {
                    if (match(T_LBRACE)) ++depth;
                    else if (match(T_RBRACE)) --depth;
                    else ++current;
                }
                if (depth != 0) throw std::runtime_error(lineError("missing '}' in function " + fname));
                size_t bodyEnd = current - 1;
                UserFunction fn;
                fn.params = params;
                fn.body.assign(tokens.begin() + bodyStart, tokens.begin() + bodyEnd);
                fn.body.push_back(Token(T_END, "", peek().line));
                functions[fname] = fn;
                return;
            }
            current = save;
        }
        if (matchKeyword("let") || matchKeyword("var")) {
            Token name=consume(T_ID,"expected variable name");
            consume(T_ASSIGN,"expected '=' after variable name");
            vars[name.text]=expression();
            optionalSemi();
            return;
        }
        if (matchKeyword("print")) {
            std::vector<Value> args;
            if (match(T_LPAREN)) {
                if (!check(T_RPAREN)) do { args.push_back(expression()); } while (match(T_COMMA));
                consume(T_RPAREN,"expected ')' after print arguments");
            } else args.push_back(expression());
            for (size_t i=0;i<args.size();++i) { if (i) std::cout << " "; std::cout << args[i].toString(); }
            std::cout << std::endl;
            optionalSemi();
            return;
        }
        if (matchKeyword("if")) {
            bool paren=match(T_LPAREN);
            Value condition=expression();
            if (paren) consume(T_RPAREN,"expected ')' after if condition");
            if (condition.truthy()) {
                block();
                if (matchKeyword("else")) { if (keyword("if")) statement(); else skipBlock(); }
            } else {
                skipBlock();
                if (matchKeyword("else")) { if (keyword("if")) statement(); else block(); }
            }
            return;
        }
        if (matchKeyword("while")) {
            bool paren=match(T_LPAREN);
            size_t conditionStart=current;
            Value condition=expression();
            if (paren) consume(T_RPAREN,"expected ')' after while condition");
            size_t bodyStart=current;
            // Find the matching block end, then replay the condition and body.
            size_t scan=bodyStart;
            if (tokens[scan].type!=T_LBRACE) throw std::runtime_error(lineError("expected '{' after while condition"));
            int depth=0;
            do {
                if (tokens[scan].type==T_LBRACE) ++depth;
                if (tokens[scan].type==T_RBRACE) --depth;
                ++scan;
            } while (scan<tokens.size() && depth>0);
            if (depth!=0) throw std::runtime_error(lineError("missing '}' in while block"));
            size_t after=scan;
            int iterations=0;
            while (true) {
                current=conditionStart;
                Value test=expression();
                if (paren) consume(T_RPAREN,"expected ')' after while condition");
                if (!test.truthy()) break;
                if (++iterations>1000000) throw std::runtime_error("while loop stopped: iteration limit exceeded");
                current=bodyStart;
                block();
            }
            current=after;
            return;
        }
        if (match(T_LBRACE)) {
            --current;
            block();
            return;
        }
        if (check(T_ID) && current+1<tokens.size() && tokens[current+1].type==T_ASSIGN) {
            std::string name=peek().text; ++current; ++current;
            Value v=expression();
            vars[name]=v;
            optionalSemi();
            return;
        }
        if (matchKeyword("clear")) { std::cout << "\033[2J\033[H"; optionalSemi(); return; }
        if (matchKeyword("exit")) { std::exit(0); }
        // Permit a function call or expression as a standalone statement.
        expression();
        optionalSemi();
    }

    void skipBlock() {
        consume(T_LBRACE,"expected '{' after else");
        int depth=1;
        while (!check(T_END) && depth>0) {
            if (match(T_LBRACE)) ++depth;
            else if (match(T_RBRACE)) --depth;
            else ++current;
        }
        if (depth) throw std::runtime_error(lineError("missing '}'"));
    }

public:
    Interpreter(const std::vector<Token>& t) : tokens(t), current(0) {
        std::srand((unsigned int)std::time(0));
    }
    void run() {
        while (!check(T_END)) statement();
        if (functions.find("main") != functions.end()) callFunction("main", std::vector<Value>());
    }
};

static std::string normalizeSource(const std::string& source) {
    std::istringstream input(source);
    std::ostringstream output;
    std::vector<int> indents;
    std::string line;
    while (std::getline(input, line)) {
        size_t first = line.find_first_not_of(" \t\r");
        if (first == std::string::npos) {
            output << "\n";
            continue;
        }
        std::string trimmed = line.substr(first);
        if (trimmed[0] == '#') {
            output << line << "\n";
            continue;
        }
        
        int indent = 0;
        for (size_t i = 0; i < first; ++i) {
            indent += (line[i] == '\t' ? 4 : 1);
        }
        
        while (!indents.empty() && indent < indents.back()) {
            output << "}\n";
            indents.pop_back();
        }
        
        size_t end = trimmed.find_last_not_of(" \t\r");
        if (end != std::string::npos) trimmed.erase(end + 1);
        
        if (!trimmed.empty() && trimmed[trimmed.size() - 1] == ':') {
            trimmed.erase(trimmed.size() - 1);
            size_t colEnd = trimmed.find_last_not_of(" \t\r");
            if (colEnd != std::string::npos) trimmed.erase(colEnd + 1);
            
            output << trimmed << " {\n";
            indents.push_back(indent + 4);
        } else {
            if (trimmed == "}" || (!trimmed.empty() && trimmed[trimmed.size() - 1] == '{') ||
                (trimmed.size() >= 2 && trimmed.substr(0, 2) == "//")) {
                output << trimmed << "\n";
            } else {
                if (!trimmed.empty() && trimmed[trimmed.size() - 1] != ';')
                    trimmed += ";";
                output << trimmed << "\n";
            }
        }
    }
    while (!indents.empty()) {
        output << "}\n";
        indents.pop_back();
    }
    return output.str();
}

static std::string readFile(const std::string& path) {
    std::ifstream file(path.c_str(), std::ios::binary);
    if (!file) throw std::runtime_error("Cannot open file: " + path);
    std::ostringstream contents;
    contents << file.rdbuf();
    return contents.str();
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cout << "MathLang - programming language interpreter\n";
        std::cout << "https://github.com/mtleont/mtleont.github.io/blob/main/.stupid_projects/mathlang.cpp\n";
        std::cout << "Usage: MathLang.exe <script.math>\n";
        std::cout << "Example: MathLang.exe hello.math\n";
        return 0;
    }
    try {
        std::string source = normalizeSource(readFile(argv[1]));
        Lexer lexer(source);
        std::vector<Token> tokens = lexer.scan();
        Interpreter interpreter(tokens);
        interpreter.run();
    } catch (const std::exception& e) {
        std::cerr << "MathLang error: " << e.what() << std::endl;
        return 1;
    }
    return 0;
}
