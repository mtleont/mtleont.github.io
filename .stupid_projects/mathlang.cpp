// MathLang - a small C++11 interpreter
// Designed for 32-bit Windows and older machines.
// Build with a Win32 MinGW-w64 toolchain:
// g++ -std=c++11 -O2 -s -static -static-libgcc -static-libstdc++ mathlang.cpp -o MathLang.exe -luser32 -lgdi32

#include <algorithm>
#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <map>
#include <cmath>
#include <cstdlib>
#include <cctype>
#include <climits>
#include <stdexcept>
#include <ctime>
#include <iomanip>
#include <set>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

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

enum MathLangTokenType {
    T_END, T_NUMBER, T_STRING, T_FSTRING, T_ID,
    T_LPAREN, T_RPAREN, T_LBRACE, T_RBRACE, T_COMMA, T_SEMI,
    T_PLUS, T_PLUS_ASSIGN, T_MINUS, T_MINUS_ASSIGN,
    T_STAR, T_STAR_ASSIGN, T_SLASH, T_SLASH_ASSIGN,
    T_PERCENT, T_PERCENT_ASSIGN, T_CARET, T_CARET_ASSIGN,
    T_ASSIGN, T_EQ, T_NE, T_LT, T_LE, T_GT, T_GE,
    T_BANG, T_AND, T_OR
};

struct Token {
    MathLangTokenType type;
    std::string text;
    int line;
    Token(MathLangTokenType t = T_END, const std::string& s = "", int l = 1) : type(t), text(s), line(l) {}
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

            if ((c == 'f' || c == 'F') && pos + 1 < source.size() &&
                (source[pos+1] == '"' || source[pos+1] == '\'')) {
                advance();
                char quote=advance();
                std::string value;
                bool closed=false;
                int braces=0;
                char expressionQuote=0;
                bool escaped=false;
                while (peek()) {
                    char ch=advance();
                    if (braces==0) {
                        if (ch==quote) { closed=true; break; }
                        if (ch=='{') {
                            value+=ch;
                            if (peek()=='{') value+=advance();
                            else braces=1;
                        } else if (ch=='\\') {
                            char e=advance();
                            if (!e) break;
                            if (e=='n') value+='\n';
                            else if (e=='t') value+='\t';
                            else if (e=='r') value+='\r';
                            else value+=e;
                        } else value+=ch;
                    } else {
                        value+=ch;
                        if (expressionQuote) {
                            if (escaped) escaped=false;
                            else if (ch=='\\') escaped=true;
                            else if (ch==expressionQuote) expressionQuote=0;
                        } else if (ch=='"' || ch=='\'') expressionQuote=ch;
                        else if (ch=='{') ++braces;
                        else if (ch=='}') --braces;
                    }
                }
                if (!closed) throw std::runtime_error("Line " + numberString(tokenLine) + ": unterminated formatted string");
                tokens.push_back(Token(T_FSTRING,value,tokenLine));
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
                while (peek()=='.' && pos+1<source.size() &&
                       (std::isalpha((unsigned char)source[pos+1]) || source[pos+1]=='_')) {
                    id+=advance();
                    while (std::isalnum((unsigned char)peek()) || peek()=='_') id+=advance();
                }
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
                case '+': tokens.push_back(Token(match('=') ? T_PLUS_ASSIGN : T_PLUS, pos && source[pos-1] == '=' ? "+=" : "+", tokenLine)); break;
                case '-': {
                    bool assignment=match('=');
                    tokens.push_back(Token(assignment ? T_MINUS_ASSIGN : T_MINUS, assignment ? "-=" : "-", tokenLine));
                    break;
                }
                case '*': {
                    bool assignment=match('=');
                    tokens.push_back(Token(assignment ? T_STAR_ASSIGN : T_STAR, assignment ? "*=" : "*", tokenLine));
                    break;
                }
                case '/': {
                    bool assignment=match('=');
                    tokens.push_back(Token(assignment ? T_SLASH_ASSIGN : T_SLASH, assignment ? "/=" : "/", tokenLine));
                    break;
                }
                case '%': {
                    bool assignment=match('=');
                    tokens.push_back(Token(assignment ? T_PERCENT_ASSIGN : T_PERCENT, assignment ? "%=" : "%", tokenLine));
                    break;
                }
                case '^': {
                    bool assignment=match('=');
                    tokens.push_back(Token(assignment ? T_CARET_ASSIGN : T_CARET, assignment ? "^=" : "^", tokenLine));
                    break;
                }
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

#ifdef _WIN32
static std::wstring toWideString(const std::string& value) {
    if (value.empty()) return std::wstring();
    if (value.size()>(size_t)INT_MAX) throw std::runtime_error("GUI text is too long");
    int size=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.c_str(),(int)value.size(),0,0);
    if (size<=0) throw std::runtime_error("GUI text must be valid UTF-8");
    std::vector<wchar_t> buffer((size_t)size);
    if (MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,value.c_str(),(int)value.size(),&buffer[0],size)!=size)
        throw std::runtime_error("Could not convert GUI text to UTF-16");
    return std::wstring(buffer.begin(),buffer.end());
}
#endif

#ifdef _WIN32
enum GameDrawKind { GAME_CLEAR, GAME_RECT, GAME_CIRCLE, GAME_TEXT };

struct GameDrawCommand {
    GameDrawKind kind;
    int x, y, width, height;
    COLORREF color;
    std::wstring text;
    GameDrawCommand(GameDrawKind k) : kind(k), x(0), y(0), width(0), height(0), color(0) {}
};

struct GameWindowState {
    HWND window;
    bool running;
    int width, height;
    unsigned long frame;
    std::vector<GameDrawCommand> commands;
    GameWindowState() : window(0), running(false), width(0), height(0), frame(0) {}
};

static GameWindowState gameWindow;

static LRESULT CALLBACK mathLangGameWindowProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam) {
    if (message==WM_PAINT) {
        PAINTSTRUCT paint;
        HDC dc=BeginPaint(hwnd,&paint);
        RECT client;
        GetClientRect(hwnd,&client);
        HBRUSH background=CreateSolidBrush(RGB(0,0,0));
        FillRect(dc,&client,background);
        DeleteObject(background);

        for (size_t i=0;i<gameWindow.commands.size();++i) {
            const GameDrawCommand& command=gameWindow.commands[i];
            if (command.kind==GAME_CLEAR) {
                HBRUSH brush=CreateSolidBrush(command.color);
                FillRect(dc,&client,brush);
                DeleteObject(brush);
            } else if (command.kind==GAME_RECT || command.kind==GAME_CIRCLE) {
                HPEN pen=CreatePen(PS_SOLID,1,command.color);
                HBRUSH brush=CreateSolidBrush(command.color);
                HGDIOBJ oldPen=SelectObject(dc,pen);
                HGDIOBJ oldBrush=SelectObject(dc,brush);
                if (command.kind==GAME_RECT)
                    Rectangle(dc,command.x,command.y,command.x+command.width,command.y+command.height);
                else
                    Ellipse(dc,command.x,command.y,command.x+command.width,command.y+command.height);
                SelectObject(dc,oldPen);
                SelectObject(dc,oldBrush);
                DeleteObject(pen);
                DeleteObject(brush);
            } else if (command.kind==GAME_TEXT) {
                SetBkMode(dc,TRANSPARENT);
                SetTextColor(dc,command.color);
                TextOutW(dc,command.x,command.y,command.text.c_str(),(int)command.text.size());
            }
        }
        EndPaint(hwnd,&paint);
        return 0;
    }
    if (message==WM_CLOSE) {
        gameWindow.running=false;
        DestroyWindow(hwnd);
        return 0;
    }
    if (message==WM_DESTROY) {
        gameWindow.window=0;
        gameWindow.running=false;
        PostQuitMessage(0);
        return 0;
    }
    if (message==WM_ERASEBKGND) return 1;
    return DefWindowProcW(hwnd,message,wParam,lParam);
}

static int gameInteger(const Value& value, const std::string& name) {
    double number=value.toNumber();
    if (!std::isfinite(number) || std::floor(number)!=number ||
        number<(double)INT_MIN || number>(double)INT_MAX)
        throw std::runtime_error(name + " must be a whole number in range");
    return (int)number;
}

static COLORREF gameColor(const std::vector<Value>& args, size_t index) {
    int red=gameInteger(args[index],"red");
    int green=gameInteger(args[index+1],"green");
    int blue=gameInteger(args[index+2],"blue");
    if (red<0 || red>255 || green<0 || green>255 || blue<0 || blue>255)
        throw std::runtime_error("RGB color components must be between 0 and 255");
    return RGB(red,green,blue);
}
#endif

class Interpreter {
    std::vector<Token> tokens;
    size_t current;
    std::map<std::string, Value> vars;
    std::map<std::string, UserFunction> functions;
    bool persistentCalls;

    Token& peek() { return tokens[current]; }
    Token& previous() { return tokens[current-1]; }
    bool check(MathLangTokenType t) { return peek().type == t; }
    bool match(MathLangTokenType t) { if (!check(t)) return false; ++current; return true; }

    std::string lineError(const std::string& message) {
        std::ostringstream o; o << "Line " << peek().line << ": " << message; return o.str();
    }
    Token consume(MathLangTokenType t, const std::string& message) {
        if (check(t)) return tokens[current++];
        throw std::runtime_error(lineError(message));
    }

    bool keyword(const std::string& s) { return check(T_ID) && peek().text == s; }
    bool matchKeyword(const std::string& s) { if (keyword(s)) { ++current; return true; } return false; }

    bool canDeclareFunction() {
        if (!check(T_ID) || current+1>=tokens.size() || tokens[current+1].type!=T_LPAREN) return false;
        const std::string& name=peek().text;
        return name!="if" && name!="else" && name!="while" && name!="for" &&
            name!="return" && name!="let" && name!="var" && name!="print" &&
            name!="clear" && name!="exit";
    }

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
            } catch (...) {
                tokens = savedTokens;
                current = savedCurrent;
                vars = savedVars;
                throw;
            }
            tokens = savedTokens;
            current = savedCurrent;
            if (persistentCalls) {
                std::map<std::string, Value> updatedVars=vars;
                vars=savedVars;
                for (std::map<std::string, Value>::const_iterator it=savedVars.begin();it!=savedVars.end();++it) {
                    if (std::find(fit->second.params.begin(),fit->second.params.end(),it->first)!=fit->second.params.end())
                        continue;
                    std::map<std::string, Value>::const_iterator updated=updatedVars.find(it->first);
                    if (updated!=updatedVars.end()) vars[it->first]=updated->second;
                }
            } else vars = savedVars;
            return result;
        }
        if (name=="gui.alert" || name=="gui.info" || name=="gui.warning" ||
            name=="gui.error" || name=="gui.confirm") {
            if (a.empty() || a.size()>2)
                throw std::runtime_error(name + "() needs a message and optional title");
#ifdef _WIN32
            std::wstring message=toWideString(a[0].toString());
            std::wstring title=toWideString(a.size()==2 ? a[1].toString() : "MathLang");
            UINT flags=MB_OK;
            if (name=="gui.warning") flags|=MB_ICONWARNING;
            else if (name=="gui.error") flags|=MB_ICONERROR;
            else if (name=="gui.confirm") flags=MB_YESNO|MB_ICONQUESTION;
            else flags|=MB_ICONINFORMATION;
            int result=MessageBoxW(0,message.c_str(),title.c_str(),flags);
            if (!result) throw std::runtime_error(name + "() could not display a Windows dialog");
            return name=="gui.confirm" ? Value(result==IDYES) : Value();
#else
            throw std::runtime_error(name + "() is only available on Windows");
#endif
        }
        if (name=="gui.beep") {
            if (!a.empty()) throw std::runtime_error("gui.beep() accepts no arguments");
#ifdef _WIN32
            return Value(MessageBeep(MB_OK)!=0);
#else
            throw std::runtime_error("gui.beep() is only available on Windows");
#endif
        }
        if (name=="game.create") {
            if (a.size()!=3) throw std::runtime_error("game.create() needs title, width, and height");
#ifdef _WIN32
            if (gameWindow.window) throw std::runtime_error("a game window is already open");
            int width=gameInteger(a[1],"game width");
            int height=gameInteger(a[2],"game height");
            if (width<1 || width>8192 || height<1 || height>8192)
                throw std::runtime_error("game width and height must be between 1 and 8192");

            static const wchar_t* className=L"MathLangGameWindow";
            WNDCLASSW windowClass={};
            windowClass.lpfnWndProc=mathLangGameWindowProc;
            windowClass.hInstance=GetModuleHandleW(0);
            windowClass.hCursor=LoadCursorW(0,MAKEINTRESOURCEW(32512));
            windowClass.lpszClassName=className;
            if (!RegisterClassW(&windowClass) && GetLastError()!=ERROR_CLASS_ALREADY_EXISTS)
                throw std::runtime_error("could not register the game window class");

            RECT rect={0,0,width,height};
            DWORD style=WS_OVERLAPPEDWINDOW;
            if (!AdjustWindowRect(&rect,style,FALSE))
                throw std::runtime_error("could not size the game window");
            std::wstring title=toWideString(a[0].toString());
            HWND window=CreateWindowExW(0,className,title.c_str(),style,CW_USEDEFAULT,CW_USEDEFAULT,
                rect.right-rect.left,rect.bottom-rect.top,0,0,windowClass.hInstance,0);
            if (!window) throw std::runtime_error("could not create the game window");
            gameWindow.window=window;
            gameWindow.running=false;
            gameWindow.width=width;
            gameWindow.height=height;
            gameWindow.frame=0;
            gameWindow.commands.clear();
            ShowWindow(window,SW_SHOW);
            UpdateWindow(window);
            return Value(true);
#else
            throw std::runtime_error("game.create() is only available on Windows");
#endif
        }
        if (name=="game.run") {
            if (!a.empty()) throw std::runtime_error("game.run() accepts no arguments");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before game.run()");
            if (gameWindow.running) throw std::runtime_error("game.run() is already active");
            if (functions.find("update")==functions.end())
                throw std::runtime_error("game.run() needs a zero-argument update() function");

            gameWindow.running=true;
            gameWindow.frame=0;
            bool savedPersistence=persistentCalls;
            persistentCalls=true;
            try {
                while (gameWindow.running) {
                    MSG message;
                    while (PeekMessageW(&message,0,0,0,PM_REMOVE)) {
                        if (message.message==WM_QUIT) {
                            gameWindow.running=false;
                            break;
                        }
                        TranslateMessage(&message);
                        DispatchMessageW(&message);
                    }
                    if (!gameWindow.running) break;
                    gameWindow.commands.clear();
                    callFunction("update",std::vector<Value>());
                    ++gameWindow.frame;
                    if (gameWindow.window) InvalidateRect(gameWindow.window,0,FALSE);
                    Sleep(16);
                }
            } catch (...) {
                persistentCalls=savedPersistence;
                if (gameWindow.window) DestroyWindow(gameWindow.window);
                MSG message;
                while (PeekMessageW(&message,0,WM_QUIT,WM_QUIT,PM_REMOVE)) {}
                throw;
            }
            persistentCalls=savedPersistence;
            if (gameWindow.window) DestroyWindow(gameWindow.window);
            MSG message;
            while (PeekMessageW(&message,0,WM_QUIT,WM_QUIT,PM_REMOVE)) {}
            return Value();
#else
            throw std::runtime_error("game.run() is only available on Windows");
#endif
        }
        if (name=="game.clear") {
            if (a.size()!=3) throw std::runtime_error("game.clear() needs red, green, and blue values");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before drawing");
            GameDrawCommand command(GAME_CLEAR);
            command.color=gameColor(a,0);
            gameWindow.commands.push_back(command);
            return Value();
#else
            throw std::runtime_error("game.clear() is only available on Windows");
#endif
        }
        if (name=="game.rect") {
            if (a.size()!=7) throw std::runtime_error("game.rect() needs x, y, width, height, red, green, and blue");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before drawing");
            GameDrawCommand command(GAME_RECT);
            command.x=gameInteger(a[0],"x");
            command.y=gameInteger(a[1],"y");
            command.width=gameInteger(a[2],"width");
            command.height=gameInteger(a[3],"height");
            if (command.width<=0 || command.height<=0 ||
                (long long)command.x+command.width>INT_MAX || (long long)command.y+command.height>INT_MAX)
                throw std::runtime_error("rectangle dimensions must be positive and within coordinate range");
            command.color=gameColor(a,4);
            gameWindow.commands.push_back(command);
            return Value();
#else
            throw std::runtime_error("game.rect() is only available on Windows");
#endif
        }
        if (name=="game.circle") {
            if (a.size()!=6) throw std::runtime_error("game.circle() needs center x, center y, radius, red, green, and blue");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before drawing");
            int centerX=gameInteger(a[0],"center x");
            int centerY=gameInteger(a[1],"center y");
            int radius=gameInteger(a[2],"radius");
            if (radius<=0 || radius>INT_MAX/2 ||
                (long long)centerX-radius<INT_MIN || (long long)centerX+radius>INT_MAX ||
                (long long)centerY-radius<INT_MIN || (long long)centerY+radius>INT_MAX)
                throw std::runtime_error("circle radius must be positive and within coordinate range");
            GameDrawCommand command(GAME_CIRCLE);
            command.x=centerX-radius;
            command.y=centerY-radius;
            command.width=radius*2;
            command.height=radius*2;
            command.color=gameColor(a,3);
            gameWindow.commands.push_back(command);
            return Value();
#else
            throw std::runtime_error("game.circle() is only available on Windows");
#endif
        }
        if (name=="game.text") {
            if (a.size()!=6) throw std::runtime_error("game.text() needs x, y, text, red, green, and blue");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before drawing");
            GameDrawCommand command(GAME_TEXT);
            command.x=gameInteger(a[0],"x");
            command.y=gameInteger(a[1],"y");
            command.text=toWideString(a[2].toString());
            if (command.text.size()>(size_t)INT_MAX) throw std::runtime_error("game text is too long");
            command.color=gameColor(a,3);
            gameWindow.commands.push_back(command);
            return Value();
#else
            throw std::runtime_error("game.text() is only available on Windows");
#endif
        }
        if (name=="game.keyDown") {
            if (a.size()!=1 || a[0].type!=Value::STRING)
                throw std::runtime_error("game.keyDown() needs one key name");
#ifdef _WIN32
            if (!gameWindow.window) throw std::runtime_error("call game.create() before reading keyboard input");
            std::string key=a[0].string;
            for (size_t i=0;i<key.size();++i) key[i]=(char)std::tolower((unsigned char)key[i]);
            int code=0;
            if (key=="left") code=VK_LEFT;
            else if (key=="right") code=VK_RIGHT;
            else if (key=="up") code=VK_UP;
            else if (key=="down") code=VK_DOWN;
            else if (key=="space") code=VK_SPACE;
            else if (key=="enter") code=VK_RETURN;
            else if (key=="escape") code=VK_ESCAPE;
            else if (key=="shift") code=VK_SHIFT;
            else if (key=="control") code=VK_CONTROL;
            else if (key.size()==1 && (std::isalnum((unsigned char)key[0])))
                code=std::toupper((unsigned char)key[0]);
            else throw std::runtime_error("unsupported key name '" + a[0].string + "'");
            return Value(gameWindow.window==GetForegroundWindow() && (GetAsyncKeyState(code)&0x8000)!=0);
#else
            throw std::runtime_error("game.keyDown() is only available on Windows");
#endif
        }
        if (name=="game.frame" || name=="game.width" || name=="game.height" || name=="game.isOpen") {
            if (!a.empty()) throw std::runtime_error(name + "() accepts no arguments");
#ifdef _WIN32
            if (name=="game.isOpen") return Value(gameWindow.window!=0);
            if (!gameWindow.window) throw std::runtime_error("call game.create() before querying game state");
            if (name=="game.width") return Value((double)gameWindow.width);
            if (name=="game.height") return Value((double)gameWindow.height);
            return Value((double)gameWindow.frame);
#else
            throw std::runtime_error(name + "() is only available on Windows");
#endif
        }
        if (name=="game.quit") {
            if (!a.empty()) throw std::runtime_error("game.quit() accepts no arguments");
#ifdef _WIN32
            gameWindow.running=false;
            return Value();
#else
            throw std::runtime_error("game.quit() is only available on Windows");
#endif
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
        if (name == "asin" || name == "acos" || name == "atan") {
            if (a.size()!=1) throw std::runtime_error(name + "() needs one argument");
            double n=a[0].toNumber();
            if ((name=="asin" || name=="acos") && (n < -1 || n > 1))
                throw std::runtime_error(name + "() argument must be between -1 and 1");
            return Value(name=="asin" ? std::asin(n) : (name=="acos" ? std::acos(n) : std::atan(n)));
        }
        if (name == "atan2") {
            if (a.size()!=2) throw std::runtime_error("atan2() needs two arguments");
            return Value(std::atan2(a[0].toNumber(),a[1].toNumber()));
        }
        if (name == "sin" || name == "cos" || name == "tan") {
            if (a.size()!=1) throw std::runtime_error(name + "() needs one argument");
            double n = a[0].toNumber();
            return Value(name=="sin" ? std::sin(n) : (name=="cos" ? std::cos(n) : std::tan(n)));
        }
        if (name == "log") {
            if (a.size()!=1) throw std::runtime_error("log() needs one argument");
            double n = a[0].toNumber();
            if (n<=0) throw std::runtime_error("log() needs a positive number");
            return Value(std::log(n));
        }
        if (name == "log10" || name == "log2") {
            if (a.size()!=1) throw std::runtime_error(name + "() needs one argument");
            double n=a[0].toNumber();
            if (n<=0) throw std::runtime_error(name + "() needs a positive number");
            return Value(name=="log10" ? std::log10(n) : std::log(n)/std::log(2.0));
        }
        if (name == "exp") { if (a.size()!=1) throw std::runtime_error("exp() needs one argument"); return Value(std::exp(a[0].toNumber())); }
        if (name == "sign") {
            if (a.size()!=1) throw std::runtime_error("sign() needs one argument");
            double n=a[0].toNumber();
            return Value(std::isnan(n) ? n : (n>0 ? 1 : (n<0 ? -1 : 0)));
        }
        if (name == "degrees" || name == "radians") {
            if (a.size()!=1) throw std::runtime_error(name + "() needs one argument");
            double n=a[0].toNumber();
            return Value(name=="degrees" ? n*180.0/3.14159265358979323846 : n*3.14159265358979323846/180.0);
        }
        if (name == "isNaN" || name == "isFinite") {
            if (a.size()!=1) throw std::runtime_error(name + "() needs one argument");
            double n=a[0].toNumber();
            return Value(name=="isNaN" ? std::isnan(n) : std::isfinite(n));
        }
        if (name == "factorial") {
            if (a.size()!=1) throw std::runtime_error("factorial() needs one argument");
            double n=a[0].toNumber();
            if (n<0 || n>170 || std::floor(n)!=n)
                throw std::runtime_error("factorial() needs an integer from 0 to 170");
            double result=1;
            for (int i=2;i<=(int)n;++i) result*=i;
            return Value(result);
        }
        if (name == "gcd" || name == "lcm") {
            if (a.size()!=2) throw std::runtime_error(name + "() needs two integer arguments");
            double x=a[0].toNumber(), y=a[1].toNumber();
            if (!std::isfinite(x) || !std::isfinite(y) || std::floor(x)!=x || std::floor(y)!=y)
                throw std::runtime_error(name + "() needs finite integer arguments");
            x=std::fabs(x);
            y=std::fabs(y);
            double left=x, right=y;
            while (right!=0) {
                double remainder=std::fmod(left,right);
                left=right;
                right=remainder;
            }
            if (name=="gcd") return Value(left);
            return Value(left==0 ? 0 : (x/left)*y);
        }
        if (name == "clamp") {
            if (a.size()!=3) throw std::runtime_error("clamp() needs value, minimum, and maximum");
            double lo=a[1].toNumber(), hi=a[2].toNumber();
            if (lo>hi) throw std::runtime_error("clamp(): minimum must be <= maximum");
            return Value(std::max(lo,std::min(a[0].toNumber(),hi)));
        }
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
        if (name == "type") {
            if (a.size()!=1) throw std::runtime_error("type() needs one argument");
            const char* types[] = {"null", "number", "string", "boolean"};
            return Value(types[a[0].type]);
        }
        if (name == "upper" || name == "lower") {
            if (a.size()!=1 || a[0].type!=Value::STRING) throw std::runtime_error(name + "() needs one string argument");
            std::string text=a[0].string;
            for (size_t i=0;i<text.size();++i) {
                unsigned char ch=(unsigned char)text[i];
                text[i]=(char)(name=="upper" ? std::toupper(ch) : std::tolower(ch));
            }
            return Value(text);
        }
        if (name == "contains") {
            if (a.size()!=2 || a[0].type!=Value::STRING || a[1].type!=Value::STRING)
                throw std::runtime_error("contains() needs two strings");
            return Value(a[0].string.find(a[1].string)!=std::string::npos);
        }
        if (name == "startsWith" || name == "endsWith") {
            if (a.size()!=2 || a[0].type!=Value::STRING || a[1].type!=Value::STRING)
                throw std::runtime_error(name + "() needs two strings");
            bool matches=name=="startsWith"
                ? a[0].string.compare(0,a[1].string.size(),a[1].string)==0
                : a[0].string.size()>=a[1].string.size() &&
                  a[0].string.compare(a[0].string.size()-a[1].string.size(),a[1].string.size(),a[1].string)==0;
            return Value(matches);
        }
        if (name == "replace") {
            if (a.size()!=3 || a[0].type!=Value::STRING || a[1].type!=Value::STRING || a[2].type!=Value::STRING)
                throw std::runtime_error("replace() needs three strings");
            if (a[1].string.empty()) throw std::runtime_error("replace() search text cannot be empty");
            std::string result=a[0].string;
            size_t pos=0;
            while ((pos=result.find(a[1].string,pos))!=std::string::npos) {
                result.replace(pos,a[1].string.size(),a[2].string);
                pos+=a[2].string.size();
            }
            return Value(result);
        }
        if (name == "substring") {
            if ((a.size()!=2 && a.size()!=3) || a[0].type!=Value::STRING)
                throw std::runtime_error("substring() needs a string, start, and optional length");
            double startValue=a[1].toNumber();
            if (!std::isfinite(startValue) || startValue<0 || std::floor(startValue)!=startValue ||
                startValue>(double)a[0].string.size())
                throw std::runtime_error("substring() start must be a valid non-negative index");
            size_t start=(size_t)startValue;
            if (a.size()==2) return Value(a[0].string.substr(start));
            double lengthValue=a[2].toNumber();
            if (!std::isfinite(lengthValue) || lengthValue<0 || std::floor(lengthValue)!=lengthValue)
                throw std::runtime_error("substring() length must be a non-negative integer");
            return Value(a[0].string.substr(start,(size_t)lengthValue));
        }
        if (name == "assert") {
            if (a.empty() || a.size()>2) throw std::runtime_error("assert() needs a condition and optional message");
            if (!a[0].truthy()) throw std::runtime_error(a.size()==2 ? a[1].toString() : "assertion failed");
            return Value(true);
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
    Value evaluateFormattedString(const std::string& text) {
        std::string result;
        size_t pos=0;
        while (pos<text.size()) {
            if (text[pos]=='{' && pos+1<text.size() && text[pos+1]=='{') {
                result+='{';
                pos+=2;
                continue;
            }
            if (text[pos]=='}' && pos+1<text.size() && text[pos+1]=='}') {
                result+='}';
                pos+=2;
                continue;
            }
            if (text[pos]!='{') {
                result+=text[pos++];
                continue;
            }

            size_t start=++pos;
            size_t end=start;
            int depth=1;
            char quote=0;
            bool escaped=false;
            while (end<text.size() && depth>0) {
                char ch=text[end++];
                if (quote) {
                    if (escaped) escaped=false;
                    else if (ch=='\\') escaped=true;
                    else if (ch==quote) quote=0;
                } else if (ch=='"' || ch=='\'') quote=ch;
                else if (ch=='{') ++depth;
                else if (ch=='}') --depth;
            }
            if (depth!=0) throw std::runtime_error(lineError("unclosed expression in formatted string"));
            std::string expressionText=text.substr(start,end-start-1);
            size_t first=expressionText.find_first_not_of(" \t\r\n");
            if (first==std::string::npos) throw std::runtime_error(lineError("empty expression in formatted string"));
            size_t last=expressionText.find_last_not_of(" \t\r\n");
            expressionText=expressionText.substr(first,last-first+1);

            Lexer expressionLexer(expressionText);
            std::vector<Token> expressionTokens=expressionLexer.scan();
            std::vector<Token> savedTokens=tokens;
            size_t savedCurrent=current;
            tokens=expressionTokens;
            current=0;
            try {
                Value value=expression();
                if (!check(T_END)) throw std::runtime_error(lineError("unexpected text in formatted string expression"));
                result+=value.toString();
            } catch (...) {
                tokens=savedTokens;
                current=savedCurrent;
                throw;
            }
            tokens=savedTokens;
            current=savedCurrent;
            pos=end;
        }
        return Value(result);
    }
    Value primary() {
        if (match(T_NUMBER)) return Value::numberLiteral(std::strtod(previous().text.c_str(),0), previous().text);
        if (match(T_STRING)) return Value(previous().text);
        if (match(T_FSTRING)) return evaluateFormattedString(previous().text);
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

    void executeStatementRange(size_t start, size_t end) {
        std::vector<Token> savedTokens=tokens;
        size_t savedCurrent=current;
        int line=start<tokens.size() ? tokens[start].line : peek().line;
        tokens.assign(savedTokens.begin()+start,savedTokens.begin()+end);
        tokens.push_back(Token(T_END,"",line));
        current=0;
        try {
            if (!check(T_END)) statement();
            if (!check(T_END)) throw std::runtime_error(lineError("unexpected text in for-loop clause"));
        } catch (...) {
            tokens=savedTokens;
            current=savedCurrent;
            throw;
        }
        tokens=savedTokens;
        current=savedCurrent;
    }

    Value evaluateExpressionRange(size_t start, size_t end) {
        std::vector<Token> savedTokens=tokens;
        size_t savedCurrent=current;
        int line=start<tokens.size() ? tokens[start].line : peek().line;
        tokens.assign(savedTokens.begin()+start,savedTokens.begin()+end);
        tokens.push_back(Token(T_END,"",line));
        current=0;
        try {
            Value result=expression();
            if (!check(T_END)) throw std::runtime_error(lineError("unexpected text in for-loop condition"));
            tokens=savedTokens;
            current=savedCurrent;
            return result;
        } catch (...) {
            tokens=savedTokens;
            current=savedCurrent;
            throw;
        }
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
        if (canDeclareFunction()) {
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
            std::string newlineText="\n";
            bool newlineSpecified=false;
            bool colorSpecified=false;
            int red=0, green=0, blue=0;
            bool optionsStarted=false;
            if (match(T_LPAREN)) {
                while (!check(T_RPAREN)) {
                    if (check(T_ID) && current+1<tokens.size() && tokens[current+1].type==T_ASSIGN) {
                        std::string option=peek().text;
                        ++current;
                        ++current;
                        if (option=="newline") {
                            if (newlineSpecified) throw std::runtime_error(lineError("print newline option specified more than once"));
                            newlineText=expression().toString();
                            newlineSpecified=true;
                        } else if (option=="color") {
                            if (colorSpecified) throw std::runtime_error(lineError("print color option specified more than once"));
                            consume(T_LPAREN,"expected '(red, green, blue)' after color=");
                            double channels[3];
                            for (int i=0;i<3;++i) {
                                channels[i]=expression().toNumber();
                                if (i<2) consume(T_COMMA,"expected three color components");
                            }
                            consume(T_RPAREN,"expected ')' after color components");
                            for (int i=0;i<3;++i) {
                                if (!std::isfinite(channels[i]) || std::floor(channels[i])!=channels[i] ||
                                    channels[i]<0 || channels[i]>255)
                                    throw std::runtime_error(lineError("print color components must be integers from 0 to 255"));
                            }
                            red=(int)channels[0];
                            green=(int)channels[1];
                            blue=(int)channels[2];
                            colorSpecified=true;
                        } else throw std::runtime_error(lineError("unknown print option '" + option + "'"));
                        optionsStarted=true;
                    } else {
                        if (optionsStarted) throw std::runtime_error(lineError("positional arguments must come before print options"));
                        args.push_back(expression());
                    }
                    if (!match(T_COMMA)) break;
                }
                consume(T_RPAREN,"expected ')' after print arguments");
            } else args.push_back(expression());
            if (colorSpecified) std::cout << "\033[38;2;" << red << ";" << green << ";" << blue << "m";
            for (size_t i=0;i<args.size();++i) { if (i) std::cout << " "; std::cout << args[i].toString(); }
            if (colorSpecified) std::cout << "\033[0m";
            std::cout << newlineText;
            optionalSemi();
            return;
        }
        if (matchKeyword("for")) {
            consume(T_LPAREN,"expected '(' after for");

            size_t initStart=current;
            int nesting=0;
            while (!check(T_END)) {
                if (check(T_LPAREN)) ++nesting;
                else if (check(T_RPAREN)) {
                    if (nesting==0) throw std::runtime_error(lineError("expected ';' after for initializer"));
                    --nesting;
                }
                if (check(T_SEMI) && nesting==0) break;
                ++current;
            }
            size_t initEnd=current;
            consume(T_SEMI,"expected ';' after for initializer");

            size_t conditionStart=current;
            nesting=0;
            while (!check(T_END)) {
                if (check(T_LPAREN)) ++nesting;
                else if (check(T_RPAREN)) {
                    if (nesting==0) throw std::runtime_error(lineError("expected ';' after for condition"));
                    --nesting;
                }
                if (check(T_SEMI) && nesting==0) break;
                ++current;
            }
            size_t conditionEnd=current;
            consume(T_SEMI,"expected ';' after for condition");

            size_t incrementStart=current;
            nesting=0;
            while (!check(T_END)) {
                if (check(T_LPAREN)) ++nesting;
                else if (check(T_RPAREN)) {
                    if (nesting==0) break;
                    --nesting;
                }
                ++current;
            }
            size_t incrementEnd=current;
            consume(T_RPAREN,"expected ')' after for clauses");

            size_t bodyStart=current;
            if (bodyStart>=tokens.size() || tokens[bodyStart].type!=T_LBRACE)
                throw std::runtime_error(lineError("expected '{' after for clauses"));
            size_t scan=bodyStart;
            int depth=0;
            do {
                if (tokens[scan].type==T_LBRACE) ++depth;
                if (tokens[scan].type==T_RBRACE) --depth;
                ++scan;
            } while (scan<tokens.size() && depth>0);
            if (depth!=0) throw std::runtime_error(lineError("missing '}' in for block"));
            size_t after=scan;

            if (initStart<initEnd) executeStatementRange(initStart,initEnd);
            int iterations=0;
            while (conditionStart==conditionEnd || evaluateExpressionRange(conditionStart,conditionEnd).truthy()) {
                if (++iterations>1000000) throw std::runtime_error("for loop stopped: iteration limit exceeded");
                current=bodyStart;
                block();
                if (incrementStart<incrementEnd) executeStatementRange(incrementStart,incrementEnd);
            }
            current=after;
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
        if (check(T_ID) && current+1<tokens.size() &&
            (tokens[current+1].type==T_ASSIGN || tokens[current+1].type==T_PLUS_ASSIGN ||
             tokens[current+1].type==T_MINUS_ASSIGN || tokens[current+1].type==T_STAR_ASSIGN ||
             tokens[current+1].type==T_SLASH_ASSIGN || tokens[current+1].type==T_PERCENT_ASSIGN ||
             tokens[current+1].type==T_CARET_ASSIGN)) {
            std::string name=peek().text;
            MathLangTokenType assignment=tokens[current+1].type;
            current+=2;
            Value v=expression();
            if (assignment!=T_ASSIGN) {
                Value old=getVar(name);
                if (assignment==T_PLUS_ASSIGN && (old.type==Value::STRING || v.type==Value::STRING)) {
                    v=Value(old.toString()+v.toString());
                } else {
                    double left=old.toNumber(), right=v.toNumber(), result=0;
                    if (assignment==T_PLUS_ASSIGN) result=left+right;
                    else if (assignment==T_MINUS_ASSIGN) result=left-right;
                    else if (assignment==T_STAR_ASSIGN) result=left*right;
                    else if (assignment==T_SLASH_ASSIGN) {
                        if (right==0) throw std::runtime_error(lineError("division by zero"));
                        result=left/right;
                    } else if (assignment==T_PERCENT_ASSIGN) {
                        if (right==0) throw std::runtime_error(lineError("division by zero"));
                        result=std::fmod(left,right);
                    } else if (assignment==T_CARET_ASSIGN) result=std::pow(left,right);
                    v=Value(result);
                }
            }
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
    Interpreter(const std::vector<Token>& t) : tokens(t), current(0), persistentCalls(false) {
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

static std::string normalizePath(const std::string& path) {
    std::string input=path;
    for (size_t i=0;i<input.size();++i) if (input[i]=='\\') input[i]='/';
    std::string prefix;
    size_t pos=0;
    if (input.size()>=2 && std::isalpha((unsigned char)input[0]) && input[1]==':') {
        prefix=input.substr(0,2);
        pos=2;
        if (pos<input.size() && input[pos]=='/') { prefix+='/'; ++pos; }
    } else if (!input.empty() && input[0]=='/') {
        prefix="/";
        pos=1;
    }

    std::vector<std::string> parts;
    while (pos<=input.size()) {
        size_t end=input.find('/',pos);
        if (end==std::string::npos) end=input.size();
        std::string part=input.substr(pos,end-pos);
        if (!part.empty() && part!=".") {
            if (part==".." && !parts.empty() && parts.back()!="..") parts.pop_back();
            else if (part!=".." || prefix.empty()) parts.push_back(part);
        }
        if (end==input.size()) break;
        pos=end+1;
    }

    std::string result=prefix;
    for (size_t i=0;i<parts.size();++i) {
        if (!result.empty() && result[result.size()-1]!='/') result+='/';
        result+=parts[i];
    }
    return result.empty() ? "." : result;
}

static std::string directoryOf(const std::string& path) {
    size_t slash=path.find_last_of("/\\");
    if (slash==std::string::npos) return "";
    return path.substr(0,slash);
}

static std::string trim(const std::string& text) {
    size_t first=text.find_first_not_of(" \t\r");
    if (first==std::string::npos) return "";
    size_t last=text.find_last_not_of(" \t\r");
    return text.substr(first,last-first+1);
}

static void loadModule(const std::string& requestedPath, std::set<std::string>& loaded,
                       std::set<std::string>& active, std::string& combined) {
    std::string path=normalizePath(requestedPath);
    if (loaded.find(path)!=loaded.end()) return;
    if (active.find(path)!=active.end()) throw std::runtime_error("Circular include involving: " + path);
    active.insert(path);

    std::istringstream input(readFile(path));
    std::string line;
    int lineNumber=0;
    while (std::getline(input,line)) {
        ++lineNumber;
        std::string text=trim(line);
        if (text.compare(0,7,"include")==0 &&
            (text.size()==7 || std::isspace((unsigned char)text[7]) || text[7]=='"' || text[7]=='\'')) {
            size_t quotePos=text.find_first_not_of(" \t",7);
            if (quotePos==std::string::npos || (text[quotePos]!='"' && text[quotePos]!='\''))
                throw std::runtime_error(path + ":" + Lexer::numberString(lineNumber) + ": expected include \"path\"");
            char quote=text[quotePos];
            size_t close=text.find(quote,quotePos+1);
            if (close==std::string::npos)
                throw std::runtime_error(path + ":" + Lexer::numberString(lineNumber) + ": unterminated include path");
            std::string trailing=trim(text.substr(close+1));
            if (!trailing.empty() && trailing!=";")
                throw std::runtime_error(path + ":" + Lexer::numberString(lineNumber) + ": unexpected text after include");
            std::string includedPath=text.substr(quotePos+1,close-quotePos-1);
            if (includedPath.empty())
                throw std::runtime_error(path + ":" + Lexer::numberString(lineNumber) + ": include path cannot be empty");
            std::string base=directoryOf(path);
            loadModule(base.empty() ? includedPath : base + "/" + includedPath,loaded,active,combined);
        } else {
            combined+=line;
            combined+='\n';
        }
    }
    active.erase(path);
    loaded.insert(path);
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
        std::set<std::string> loaded, active;
        std::string projectSource;
        loadModule(argv[1],loaded,active,projectSource);
        std::string source = normalizeSource(projectSource);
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
