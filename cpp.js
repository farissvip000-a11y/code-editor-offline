/* CppMini — instant C++ subset transpiler (offline, no download, ~15KB).
   Covers the educational C++ Fariss runs daily: iostream cin/cout, types,
   functions, if/for/while/do/switch, arrays, vector, string, sort/reverse,
   max/min_element, accumulate, cmath, printf, getline, pair/map/set/queue/stack.
   Anything outside the subset throws {code:'CPP_UNSUPPORTED'} so the app can
   fall back to the full JSCPP/Clang engines instead of printing wrong output. */
(function (global) {
  'use strict';
  function unsupported(what) { const e = new Error('C++ construct not in instant subset: ' + what); e.code = 'CPP_UNSUPPORTED'; return e; }
  const TYPES = ['long long', 'unsigned long long', 'unsigned int', 'unsigned', 'long', 'int', 'double', 'float', 'bool', 'char', 'string', 'auto', 'size_t', 'short', 'void'];
  const TYPE_RE = '(?:const\\s+|static\\s+)?(?:unsigned\\s+long\\s+long|unsigned\\s+int|unsigned|long\\s+long|long|int|double|float|bool|char|string|auto|size_t|short|void)';

  function extractBraced(src, openIdx) {
    let depth = 0;
    for (let i = openIdx; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) return { body: src.slice(openIdx + 1, i), end: i }; }
    }
    throw new Error('C++: unbalanced braces { }');
  }

  /* Strict syntax gate: runs BEFORE any execution, so a syntax error can
     never print output. The transpilers below target JS, whose automatic
     semicolon insertion would otherwise forgive a missing ';' (Fariss:
     C# `long sum = 0` without ';' printed sum). First error wins, with
     its exact source line. */
  function syntaxError(msg, line) {
    const e = new Error('C++ syntax error: ' + msg + ' line ' + line);
    e.line = line; return e;
  }
  function stripForSyntax(code) {
    let out = '', i = 0, line = 1;
    const src = String(code);
    while (i < src.length) {
      const c = src[i], n = src[i + 1] || '';
      if (c === '\n') { out += '\n'; line++; i++; continue; }
      if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') { out += ' '; i++; } continue; }
      if (c === '/' && n === '*') {
        const start = line; out += '  '; i += 2; let closed = false;
        while (i < src.length) {
          if (src[i] === '*' && src[i + 1] === '/') { out += '  '; i += 2; closed = true; break; }
          if (src[i] === '\n') { out += '\n'; line++; } else out += ' ';
          i++;
        }
        if (!closed) throw syntaxError('unterminated comment', start);
        continue;
      }
      /* C++ raw string R"delim( ... )delim" */
      if (c === 'R' && n === '"' && !/[\w]/.test(src[i - 1] || '')) {
        const m = src.slice(i).match(/^R"([^()\s\\]{0,16})\(/);
        if (m) {
          const start = line, endMark = ')' + m[1] + '"';
          const end = src.indexOf(endMark, i + m[0].length);
          if (end < 0) throw syntaxError('unterminated string', start);
          const chunk = src.slice(i, end + endMark.length);
          out += '0' + '\n'.repeat((chunk.match(/\n/g) || []).length);
          line += (chunk.match(/\n/g) || []).length;
          i = end + endMark.length; continue;
        }
      }
      const prefix = (c === '$' || c === '@') ? (src[i + 1] === '"' ? 1 : ((src[i + 1] === '$' || src[i + 1] === '@') && src[i + 2] === '"' ? 2 : 0)) : 0;
      if (c === '"' || prefix || (c === "'" && !(/\d/.test(src[i - 1] || '') && /\d/.test(n)))) {
        const start = line, verbatim = prefix && src.slice(i, i + prefix).includes('@');
        i += prefix + 1; out += '0'; let closed = false;
        while (i < src.length) {
          const ch = src[i];
          if (ch === '\n') {
            if (!verbatim) break;
            out += '\n'; line++; i++; continue;
          }
          if (!verbatim && ch === '\\') { i += 2; continue; }
          if (verbatim && ch === '"' && src[i + 1] === '"') { i += 2; continue; }
          if (ch === (prefix || c === '"' ? '"' : "'")) { i++; closed = true; break; }
          i++;
        }
        if (!closed) throw syntaxError(c === "'" && !prefix ? 'unterminated character literal' : 'unterminated string', start);
        continue;
      }
      out += c; i++;
    }
    return out;
  }
  function validateSyntax(code) {
    const src = stripForSyntax(code);
    const lines = src.split('\n');
    /* obvious invalid token sequences, exact line */
    const bad = [
      [/=\s*[;,)\]]/, "expected an expression after '='"],
      [/\(\s*,/, "expected an expression after '('"],
      [/,\s*\)/, "expected an expression after ','"],
      [/(?<![+\-])[\+\*\/%]\s*;/, 'expected an expression after operator'],
      [/(<<|>>)\s*;/, 'expected an expression after stream operator'],
      [/(?<![=!<>+\-*\/%&|^])=(?!=)\s*=(?!=)/, "unexpected '='"],
      [/\breturn\s+[\/%]/, 'expected an expression after return']
    ];
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*#/.test(lines[i])) continue;
      for (const [re, msg] of bad) if (re.test(lines[i])) throw syntaxError(msg, i + 1);
    }
    /* missing ';' at end of a statement line (JS ASI must not forgive it) */
    const meaningful = [];
    lines.forEach((l, i) => { const t = l.trim(); if (t && !t.startsWith('#')) meaningful.push([i, t]); });
    let paren = 0, bracket = 0;
    const depths = lines.map(l => {
      const start = [paren, bracket];
      for (const c of l) {
        if (c === '(') paren++; else if (c === ')') paren--;
        else if (c === '[') bracket++; else if (c === ']') bracket--;
      }
      return [start, [paren, bracket]];
    });
    const TYPE = '(?:const\\s+|static\\s+|public\\s+|private\\s+|protected\\s+|unsigned\\s+|signed\\s+)*(?:long\\s+long|long|int|double|float|bool|char|string|var|auto|size_t|short|decimal|byte|object|dynamic|vector\\s*<[^>]+>|List\\s*<[^>]+>|Dictionary\\s*<[^>]+>|[A-Z]\\w*(?:\\s*<[^>]+>)?)(?:\\s*\\[\\s*\\])?';
    const statementish = t =>
      new RegExp('^' + TYPE + '\\s+\\w+\\b').test(t) ||
      /^(using|return|throw|break|continue|goto|delete|yield|await|cout|cin|cerr|Console\.|printf\s*\(|scanf\s*\(|getline\s*\()/.test(t) ||
      /^std::(cout|cin|cerr)\b/.test(t) ||
      /^[\w.\[\]]+\s*(?:\+|-|\*|\/|%|&|\||\^|<<|>>)?=(?!=)/.test(t) ||
      /^[\w.\[\]]+\s*(\+\+|--)$/.test(t) ||
      /^(\+\+|--)\s*[\w.\[\]]+$/.test(t) ||
      /^\w+(?:\.\w+)*\s*\(.*\)$/.test(t) ||
      /^(?:\w+(?:\.\w+)*)\s*(?:<<|>>)/.test(t);
    for (let k = 0; k < meaningful.length; k++) {
      const [i, t] = meaningful[k];
      const [startD, endD] = depths[i];
      if (endD[0] > 0 || endD[1] > 0) continue;      /* expression continues */
      if (startD[0] > 0 || startD[1] > 0) continue;  /* closing a multi-line call */
      if (/[;{}:,]$/.test(t)) continue;
      if (!/(\+\+|--)$/.test(t) && /[+\-*\/%=<>&|?.(\[\\]$/.test(t)) continue;
      if (/^(else|do|try|finally|public|private|protected|internal|static|abstract|sealed|virtual|override|readonly|const)$/.test(t)) continue;
      if (/^(class|namespace|struct|interface|enum|template)\b/.test(t)) continue;
      const next = meaningful[k + 1];
      if (next && /^[{.,)\]};:?]/.test(next[1])) continue;
      if (next && /^(else|catch|finally)\b/.test(next[1])) continue;
      if (next && /^[+\-*\/%<>&|]/.test(next[1]) && !/^(\+\+|--)/.test(next[1])) continue;
      if (/\bwhile\s*\(.*\)$/.test(t) && (!next || !next[1].startsWith('{')) &&
          (/\bdo\b/.test(t) || (meaningful[k - 1] && /\bdo\b/.test(meaningful[k - 1][1]))))
        throw syntaxError("missing ';'", i + 1);
      if (/^(if|for|foreach|while|switch|catch|using|lock)\b/.test(t)) {
        /* do-while: `} while (x)` with no ';' is an error, a while loop
           header followed by a body is not */
        if (/^while\s*\(.*\)$/.test(t) && next && !next[1].startsWith('{')) {
          const prev = meaningful[k - 1];
          if (prev && prev[1].endsWith('}')) throw syntaxError("missing ';'", i + 1);
        }
        continue;
      }
      if (!statementish(t)) continue;
      throw syntaxError("missing ';'", i + 1);
    }
    /* balance, brace kind, missing ';' before a block-closing '}' */
    const stack = [], pairs = { '}': '{', ')': '(', ']': '[' };
    let seg = '', segLine = 1, lastCh = '', lastLine = 1, line = 1;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === '\n') { line++; seg += c; continue; }
      if ('([{'.includes(c)) {
        let kind = 'block';
        if (c === '{') {
          const s = seg.trim();
          if (/\b(class|struct|namespace|interface)\b/.test(s)) kind = 'member';
          else if (/[=,(\[:?\]]$/.test(s) || s.endsWith('>') ||
              /\benum\b/.test(s) ||
              /^(?:const\s+|static\s+|public\s+|private\s+|protected\s+)?(?:int|double|float|long|string|bool|char|var|auto|vector|List|Dictionary|array)\b[^()]*$/.test(s) && !/\bif\b|\bfor\b|\bwhile\b/.test(s))
            kind = 'init';
        }
        stack.push({ ch: c, line, kind, segBefore: seg });
        if (c === '{') { seg = ''; segLine = line; } else seg += c;
        lastCh = c; lastLine = line; continue;
      }
      if ('})]'.includes(c)) {
        const top = stack.pop();
        if (!top || top.ch !== pairs[c]) throw syntaxError("unexpected '" + c + "'", line);
        if (c === '}' && (top.kind === 'block' || top.kind === 'member')) {
          const s = seg.trim();
          if (s && !/[;{}:]$/.test(s) &&
              !/^(else|do|try|finally|case\b[\s\S]*|default|public|private|protected)$/.test(s))
            throw syntaxError("missing ';'", lastLine);
        }
        if (c === '}' && top.kind === 'init') {
          /* `int[] a = {1,2}` then a new statement: missing ';' */
          let j = i + 1, nl = false;
          while (j < src.length && /\s/.test(src[j])) { if (src[j] === '\n') nl = true; j++; }
          const s = (top.segBefore || '').trim();
          if (nl && j < src.length && /[A-Za-z_]/.test(src[j]) && /(=|\breturn\b)/.test(s) &&
              !/^(else|catch|finally)\b/.test(src.slice(j)))
            throw syntaxError("missing ';'", line);
        }
        if (c === '}') { seg = ''; segLine = line; } else seg += c;
        lastCh = c; lastLine = line; continue;
      }
      if (c === ';') { seg = ''; segLine = line; lastCh = c; lastLine = line; continue; }
      if (!seg.trim() && !/\s/.test(c)) segLine = line;
      seg += c;
      if (!/\s/.test(c)) { lastCh = c; lastLine = line; }
    }
    if (stack.length) throw syntaxError("missing '" + ({ '{': '}', '(': ')', '[': ']' })[stack[0].ch] + "'", stack[0].line);
  }
  function splitTop(s, sep) {
    const parts = []; let depth = 0, cur = '';
    for (const c of s) {
      if ('([{'.includes(c)) depth++;
      if (')]}'.includes(c)) depth--;
      if (c === sep && depth === 0) { parts.push(cur); cur = ''; } else cur += c;
    }
    if (cur.trim() !== '' || parts.length) parts.push(cur);
    return parts;
  }
  function decodeEscapes(s) {
    return s.replace(/\\(n|t|r|0|\\|'|"|a|b|f|v)/g, (m, c) =>
      ({ n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v' }[c]));
  }

  function transpile(code) {
    const literals = [];
    let src = String(code);
    /* protect strings / chars / comments (keep newlines for error lines) */
    src = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
    src = src.replace(/\/\/[^\n]*/g, '');
    src = src.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, m => {
      const isChar = m[0] === "'";
      const inner = decodeEscapes(m.slice(1, -1));
      literals.push(isChar ? '__ch(' + (inner.codePointAt(0) || 0) + ')' : JSON.stringify(inner));
      return '\uE000' + (literals.length - 1) + '\uE001';
    });
    const restore = s => s.replace(/\uE000(\d+)\uE001/g, (m, i) => literals[+i]);

    /* aliases */
    const aliases = {};
    src = src.replace(/^\s*typedef\s+(.+?)\s+(\w+)\s*;/gm, (m, t, a) => { aliases[a] = t.trim(); return ''; });
    src = src.replace(/^\s*using\s+(\w+)\s*=\s*([^;]+);/gm, (m, a, t) => { aliases[a] = t.trim(); return ''; });
    for (const a of Object.keys(aliases)) src = src.replace(new RegExp('\\b' + a + '\\b', 'g'), aliases[a]);

    src = src.replace(/^\s*#.*$/gm, '');
    src = src.replace(/\busing\s+namespace\s+std\s*;/g, '');
    src = src.replace(/\busing\s+std::\w+\s*;/g, '');
    src = src.replace(/\bios::sync_with_stdio\s*\([^)]*\)\s*;/g, '');
    src = src.replace(/\bcin\.tie\s*\([^)]*\)\s*;/g, '');
    src = src.replace(/\bstd::/g, '');

    if (/\b(class|struct|template|namespace|virtual|friend|operator|new|delete|this|public|private|protected)\b/.test(src))
      throw unsupported('class/struct/template/namespace/pointer-new');
    if (/\b(priority_queue|unordered_map|unordered_set|multimap|multiset|deque|list|bitset|tuple|function\s*<|thread|mutex)\b/.test(src))
      throw unsupported('advanced STL container');
    if (/->/.test(src)) throw unsupported('pointer ->');
    if (/\b(int|double|float|char|long|bool|string)\s*\*\s*\w/.test(src.replace(/\*\s*max_element|\*\s*min_element/g, '')))
      throw unsupported('pointer declaration');

    const varTypes = {};   // name -> 'int'|'double'|'string'|'bool'|'char'|'vector'|'set'|'map'|'queue'|'stack'
    const fnTypes = {};    // name -> return kind

    /* ---- functions: rewrite in place to keep line numbers ---- */
    const fnRe = new RegExp('(?:^|(?<=[;{}]))\\s*(' + TYPE_RE + ')\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*(\\{|;)', 'g');
    let m, out = '', last = 0, hasMain = false;
    const chunks = [];
    while ((m = fnRe.exec(src))) {
      const ret = m[1].replace(/const\s+|static\s+/g, '').trim(), name = m[2], paramsRaw = m[3].trim();
      if (['if', 'while', 'for', 'switch', 'return', 'sizeof'].includes(name)) continue;
      chunks.push({ text: src.slice(last, m.index) });
      if (m[4] === ';') { last = fnRe.lastIndex; continue; } // prototype
      const open = src.indexOf('{', m.index);
      const { body, end } = extractBraced(src, open);
      fnTypes[name] = /double|float/.test(ret) ? 'double' : ret === 'string' ? 'string' : ret === 'bool' ? 'bool' : ret === 'char' ? 'char' : 'int';
      if (name === 'main') hasMain = true;
      const params = paramsRaw && paramsRaw !== 'void' ? splitTop(paramsRaw, ',').map(p => {
        p = p.trim();
        if (/&/.test(p)) throw unsupported('reference parameter ' + p);
        const pm = p.match(new RegExp('^' + TYPE_RE + '\\s*(?:\\[\\s*\\])?\\s*(\\w+)?\\s*(?:=.*)?$')) ||
                   p.match(/^(?:vector|pair|map|set|queue|stack)\s*<[^>]*>\s*(?:\[\s*\])?\s*(\w+)?/);
        const pname = pm && pm[1] ? pm[1] : p.split(/\s+/).pop().replace(/\[\]/g, '');
        const ptype = /double|float/.test(p) ? 'double' : /string/.test(p) ? 'string' : /bool/.test(p) ? 'bool' : /char/.test(p) ? 'char' : 'int';
        varTypes[pname] = ptype;
        return pname;
      }) : [];
      chunks.push({ fn: name, params, body, headNewlines: (src.slice(m.index, open).match(/\n/g) || []).length });
      last = end + 1; fnRe.lastIndex = end + 1;
    }
    chunks.push({ text: src.slice(last) });
    if (!hasMain) throw unsupported('no int main()');

    function kindOfType(t) {
      return /double|float/.test(t) ? 'double' : /string/.test(t) ? 'string' : /bool/.test(t) ? 'bool' : /char/.test(t) ? 'char' : 'int';
    }
    function defaultFor(kind) { return kind === 'string' ? '""' : kind === 'bool' ? 'false' : kind === 'char' ? '__ch(0)' : '0'; }

    function transform(s) {
      /* containers */
      s = s.replace(/\bvector\s*<\s*pair\s*<[^<>]+>\s*>\s+(\w+)\s*(?:=\s*\{([^{}]*)\})?\s*;/g,
        (mm, name, init) => { varTypes[name] = 'vector'; return init !== undefined ? 'let ' + name + '=[' + init.replace(/\{([^{}]*)\}/g, '[$1]') + '];' : 'let ' + name + '=[];'; });
      s = s.replace(/\b(vector|queue|stack)\s*<\s*([^<>]+?)\s*>\s+(\w+)\s*(?:\(\s*([^()]*?)\s*\))?\s*(?:=\s*\{([^{}]*)\})?\s*;/g,
        (mm, cont, elem, name, args, init) => {
          varTypes[name] = cont === 'vector' ? 'vector' : cont;
          if (init !== undefined) return 'let ' + name + '=[' + init + '];';
          if (args) { const a = splitTop(args, ','); return 'let ' + name + '=Array.from({length:' + a[0] + '},()=>(' + (a[1] !== undefined ? a[1] : defaultFor(kindOfType(elem))) + '));'; }
          return 'let ' + name + '=[];';
        });
      s = s.replace(/\bvector\s*<\s*vector\s*<[^>]+>\s*>\s+(\w+)\s*(?:\(\s*([^,()]+)\s*,\s*vector\s*<[^>]+>\s*\(\s*([^()]+?)\s*\)\s*\))?\s*;/g,
        (mm, name, n, inner) => { varTypes[name] = 'vector'; return n ? 'let ' + name + '=Array.from({length:' + n + '},()=>new Array(' + inner + ').fill(0));' : 'let ' + name + '=[];'; });
      s = s.replace(/\bpair\s*<[^<>]+>\s+(\w+)\s*(?:=\s*\{([^{}]*)\}|\(\s*([^()]*)\))?\s*;/g,
        (mm, name, init, args) => { varTypes[name] = 'pair'; return 'let ' + name + '=[' + (init !== undefined ? init : (args || '0,0')) + '];'; });
      s = s.replace(/\bmap\s*<[^<>]+>\s+(\w+)\s*;/g, (mm, name) => { varTypes[name] = 'map'; return 'let ' + name + '={};'; });
      s = s.replace(/\bset\s*<[^<>]+>\s+(\w+)\s*;/g, (mm, name) => { varTypes[name] = 'set'; return 'let ' + name + '=new Set();'; });
      s = s.replace(/\bmake_pair\s*\(/g, '__pair(');

      /* range-for */
      s = s.replace(new RegExp('for\\s*\\(\\s*(?:' + TYPE_RE + '|auto)\\s*&?\\s*(\\w+)\\s*:\\s*([^)]+)\\)', 'g'),
        (mm, name, expr) => 'for (let ' + name + ' of __iter(' + expr.trim() + '))');

      /* declarations (statement or for-init) */
      s = s.replace(new RegExp('(^|[;{}()\\n])\\s*(' + TYPE_RE + ')\\s+(?=[A-Za-z_])', 'g'), (mm, pre, type) => {
        return pre + '\uE002' + type.replace(/\s+/g, ' ') + '\uE003';
      });
      /* expand marked declarations */
      let guard = 0;
      while (s.includes('\uE002') && guard++ < 500) {
        const i = s.indexOf('\uE002'), j = s.indexOf('\uE003', i);
        const type = s.slice(i + 1, j).replace(/const\s+|static\s+/g, '').trim();
        /* find end: ; at depth 0, or ) closing a for( when no ; first at depth<0 */
        let depth = 0, end = -1, inFor = false;
        for (let k = j + 1; k < s.length; k++) {
          const c = s[k];
          if ('([{'.includes(c)) depth++;
          else if (')]}'.includes(c)) { if (depth === 0) { end = k; inFor = true; break; } depth--; }
          else if (c === ';' && depth === 0) { end = k; break; }
        }
        if (end < 0) throw unsupported('declaration parse');
        const decl = s.slice(j + 1, end);
        const kind = kindOfType(type);
        const parts = splitTop(decl, ',').map(d => {
          d = d.trim();
          const dm = d.match(/^&?\s*(\w+)\s*(\[[^\]]*\](?:\[[^\]]*\])?)?\s*(?:=\s*([\s\S]+)|\(([\s\S]*)\))?$/);
          if (!dm) throw unsupported('declaration: ' + d);
          const name = dm[1], dims = dm[2], init = dm[3] !== undefined ? dm[3].trim() : dm[4];
          varTypes[name] = dims ? 'vector' : (type === 'auto' ? (init && /\d+\.\d+/.test(init) ? 'double' : 'int') : kind);
          if (dims) {
            const sizes = [...dims.matchAll(/\[([^\]]*)\]/g)].map(x => x[1].trim());
            if (init !== undefined && init.startsWith('{')) return name + '=' + init.replace(/^\{/, '[').replace(/\}$/, ']');
            if (sizes.length === 2) return name + '=Array.from({length:' + (sizes[0] || 0) + '},()=>new Array(' + (sizes[1] || 0) + ').fill(' + defaultFor(kind) + '))';
            return name + '=new Array(' + (sizes[0] || 0) + ').fill(' + defaultFor(kind) + ')';
          }
          if (init !== undefined) {
            if (init.startsWith('{')) return name + '=[' + init.slice(1, -1) + ']';
            if (type === 'string' && /^\d+\s*,/.test(init)) { const a = splitTop(init, ','); return name + '=__repStr(' + a[0] + ',' + a[1] + ')'; }
            return name + '=' + init;
          }
          return name + '=' + defaultFor(kind);
        });
        s = s.slice(0, i) + 'let ' + parts.join(',') + s.slice(end);
      }

      /* casts */
      s = s.replace(/\bstatic_cast\s*<\s*(int|long long|long|double|float|char|bool)\s*>\s*\(/g, (mm, t) => '__cast_' + kindOfType(t) + '(');
      s = s.replace(/\(\s*(int|long long|long|double|float|char)\s*\)\s*(\w+(?:\[[^\]]*\])?(?:\([^()]*\))?|\([^()]*\)|\d+(?:\.\d+)?)/g, (mm, t, e) => '__cast_' + kindOfType(t) + '(' + e + ')');
      s = s.replace(/\b(int|double|float|char|long)\s*\(\s*([^()]+)\)/g, (mm, t, e) => '__cast_' + kindOfType(t) + '(' + e + ')');

      /* STL algorithms */
      s = s.replace(/\bsort\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*,\s*greater\s*<[^>]*>\s*\(\s*\)\s*\)/g, '__sortDesc($1)');
      s = s.replace(/\bsort\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*,\s*\[([^\]]*)\]\s*\(([^)]*)\)\s*\{([\s\S]*?)\}\s*\)/g,
        (mm, arr, cap, params, body) => '__sortCmp(' + arr + ',(' + params.replace(new RegExp(TYPE_RE + '\\s+', 'g'), '') + ')=>{' + body + '})');
      s = s.replace(/\bsort\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '__sort($1)');
      s = s.replace(/\breverse\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '$1.reverse()');
      s = s.replace(/\*\s*max_element\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '__maxEl($1)');
      s = s.replace(/\*\s*min_element\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '__minEl($1)');
      s = s.replace(/\baccumulate\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*,\s*([^)]+)\)/g, '__sum($1,$2)');
      s = s.replace(/\bcount\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*,\s*([^)]+)\)/g, '__count($1,$2)');
      s = s.replace(/\bfill\s*\(\s*(\w+)\.begin\(\)\s*,\s*\1\.end\(\)\s*,\s*([^)]+)\)/g, '$1.fill($2)');
      s = s.replace(/\bmemset\s*\(\s*(\w+)\s*,\s*([^,]+)\s*,[^)]*\)/g, '$1.fill($2)');
      if (/\b(begin|end)\s*\(/.test(s)) throw unsupported('iterator begin/end');

      for (const name of Object.keys(varTypes)) if (varTypes[name] === 'map') {
        s = s.replace(new RegExp('\\b' + name + '\\[([^\\]]+)\\]\\+\\+', 'g'), name + '[$1]=(' + name + '[$1]||0)+1');
        s = s.replace(new RegExp('\\b' + name + '\\[([^\\]]+)\\]--', 'g'), name + '[$1]=(' + name + '[$1]||0)-1');
        s = s.replace(new RegExp('\\b' + name + '\\[([^\\]]+)\\]\\+=', 'g'), name + '[$1]=(' + name + '[$1]||0)+');
      }
      /* methods */
      for (const name of Object.keys(varTypes)) {
        if (varTypes[name] === 'set') {
          s = s.replace(new RegExp('\\b' + name + '\\.insert\\s*\\(', 'g'), name + '.add(');
          s = s.replace(new RegExp('\\b' + name + '\\.count\\s*\\(([^()]*)\\)', 'g'), '(' + name + '.has($1)?1:0)');
          s = s.replace(new RegExp('\\b' + name + '\\.size\\s*\\(\\s*\\)', 'g'), name + '.size');
          s = s.replace(new RegExp('\\b' + name + '\\.empty\\s*\\(\\s*\\)', 'g'), '(' + name + '.size===0)');
        }
        if (varTypes[name] === 'map') {
          s = s.replace(new RegExp('\\b' + name + '\\.count\\s*\\(([^()]*)\\)', 'g'), '(($1) in ' + name + '?1:0)');
          s = s.replace(new RegExp('\\b' + name + '\\.size\\s*\\(\\s*\\)', 'g'), 'Object.keys(' + name + ').length');
          s = s.replace(new RegExp('\\b' + name + '\\.empty\\s*\\(\\s*\\)', 'g'), '(Object.keys(' + name + ').length===0)');
        }
        if (varTypes[name] === 'queue') {
          s = s.replace(new RegExp('\\b' + name + '\\.front\\s*\\(\\s*\\)', 'g'), name + '[0]');
          s = s.replace(new RegExp('\\b' + name + '\\.pop\\s*\\(\\s*\\)', 'g'), name + '.shift()');
        }
        if (varTypes[name] === 'stack') {
          s = s.replace(new RegExp('\\b' + name + '\\.top\\s*\\(\\s*\\)', 'g'), name + '[' + name + '.length-1]');
        }
      }
      s = s.replace(/\.push_back\s*\(\s*\{([^{}]*)\}\s*\)/g, '.push([$1])');
      s = s.replace(/\.push_back\s*\(/g, '.push(');
      s = s.replace(/\.pop_back\s*\(\s*\)/g, '.pop()');
      s = s.replace(/(\w+(?:\[[^\]]*\])?)\.back\s*\(\s*\)/g, '$1[$1.length-1]');
      s = s.replace(/(\w+(?:\[[^\]]*\])?)\.front\s*\(\s*\)/g, '$1[0]');
      s = s.replace(/(\w+(?:\[[^\]]*\])?)\.empty\s*\(\s*\)/g, '(!$1.length)');
      s = s.replace(/\.clear\s*\(\s*\)/g, '.length=0');
      s = s.replace(/\.at\s*\(([^()]*)\)/g, '[$1]');
      s = s.replace(/\.(size|length)\s*\(\s*\)/g, '.length');
      s = s.replace(/\.find\s*\(/g, '.indexOf(');
      s = s.replace(/(\w+)\.append\s*\(([^()]*)\)/g, '($1+=$2)');
      s = s.replace(/\.first\b/g, '[0]').replace(/\.second\b/g, '[1]');
      s = s.replace(/\bnpos\b/g, '-1');

      /* library functions / constants */
      s = s.replace(/\b(pow|sqrt|cbrt|fabs|floor|ceil|round|sin|cos|tan|asin|acos|atan|atan2|log|log10|log2|exp|hypot)\s*\(/g, 'Math.$1(');
      s = s.replace(/\babs\s*\(/g, 'Math.abs(');
      s = s.replace(/\bmax\s*\(/g, 'Math.max(').replace(/\bmin\s*\(/g, 'Math.min(');
      s = s.replace(/\b(__gcd|gcd)\s*\(/g, '__gcd(').replace(/\blcm\s*\(/g, '__lcm(');
      s = s.replace(/\bto_string\s*\(/g, '__toStr(');
      s = s.replace(/\bstoi\s*\(/g, '__stoi(').replace(/\bstoll\s*\(/g, '__stoi(').replace(/\bstod\s*\(/g, 'parseFloat(');
      s = s.replace(/\b(isdigit|isalpha|isalnum|isspace|islower|isupper|tolower|toupper)\s*\(/g, '__$1(');
      s = s.replace(/\bswap\s*\(\s*([^,()]+(?:\[[^\]]*\])?)\s*,\s*([^()]+(?:\[[^\]]*\])?)\s*\)/g, '[$1,$2]=[$2,$1]');
      s = s.replace(/\bINT_MAX\b/g, '2147483647').replace(/\bINT_MIN\b/g, '-2147483648')
           .replace(/\bLLONG_MAX\b/g, '9007199254740991').replace(/\bM_PI\b/g, 'Math.PI')
           .replace(/\bnullptr\b/g, 'null').replace(/\bNULL\b/g, 'null');
      s = s.replace(/\bprintf\s*\(/g, '__printf(');
      if (/\bscanf\s*\(/.test(s)) throw unsupported('scanf');
      s = s.replace(/\bgetline\s*\(\s*cin\s*,\s*(\w+)\s*\)/g, '$1=__getline()');
      s = s.replace(/\bcin\.ignore\s*\([^)]*\)/g, '__ignore()');
      s = s.replace(/\bcin\.get\s*\(\s*\)/g, '__getch()');

      /* cout / cerr chains */
      s = replaceStream(s, 'cout', seg => {
        seg = seg.trim();
        if (seg === 'endl') return '__endl()';
        const sp = seg.match(/^setprecision\s*\(\s*([^)]+)\)$/); if (sp) return '__setPrec(' + sp[1] + ')';
        if (seg === 'fixed') return '__setFixed(true)';
        if (seg === 'scientific') return '__setFixed(false)';
        if (/^setw\s*\(/.test(seg)) return 'void 0';
        if (seg === 'boolalpha') return '__boolAlpha()';
        return '__out(' + seg + ')';
      });
      s = replaceStream(s, 'cerr', seg => seg.trim() === 'endl' ? '__endl()' : '__out(' + seg.trim() + ')');
      /* cin chains */
      s = replaceStream(s, 'cin', seg => {
        seg = seg.trim();
        const base = (seg.match(/^(\w+)/) || [])[1];
        const kind = varTypes[base] || 'int';
        return '__in(' + JSON.stringify(kind) + ',__v=>' + seg + '=__v)';
      }, '>>');

      /* int division */
      s = fixDivision(s);
      s = s.replace(/(\w+(?:\[[^\]]*\])?)\s*\/=\s*([^;]+);/g, (mm, v, e) =>
        varTypes[(v.match(/^\w+/) || [])[0]] === 'double' ? mm : v + '=Math.trunc(' + v + '/(' + e + '));');

      /* loop guard */
      s = s.replace(/\b(while|for)\s*(\((?:[^()]|\([^()]*\))*\))\s*\{/g, '$1 $2 { __guard();');
      s = s.replace(/\bdo\s*\{/g, 'do { __guard();');
      return s;
    }

    function replaceStream(s, name, fn, op) {
      op = op || '<<';
      const re = new RegExp('\\b' + name + '\\b', 'g');
      let out = '', last = 0, mm;
      while ((mm = re.exec(s))) {
        let i = re.lastIndex, depth = 0, segs = [], cur = null, ok = true;
        while (i < s.length) {
          const c = s[i];
          if (depth === 0 && s.startsWith(op, i)) { if (cur !== null) segs.push(cur); cur = ''; i += 2; continue; }
          if (depth === 0 && c === ';') break;
          if (depth === 0 && cur === null && !/\s/.test(c)) { ok = false; break; }
          if ('([{'.includes(c)) depth++;
          if (')]}'.includes(c)) { if (depth === 0) { ok = false; break; } depth--; }
          if (cur !== null) cur += c;
          i++;
        }
        if (!ok || cur === null || i >= s.length) continue;
        segs.push(cur);
        const nl = (s.slice(mm.index, i).match(/\n/g) || []).length;
        out += s.slice(last, mm.index) + '(' + segs.map(fn).join(',') + ');' + '\n'.repeat(nl);
        last = i + 1; re.lastIndex = i + 1;
      }
      return out + s.slice(last);
    }

    function operandKind(expr) {
      expr = expr.trim();
      if (/^\d+\.\d+|\d+\.|\.\d+|\d+[eE]/.test(expr)) return 'double';
      if (/^__ch\(/.test(expr)) return 'char';
      if (/^__cast_double\(/.test(expr)) return 'double';
      if (/^__cast_int\(/.test(expr)) return 'int';
      const id = (expr.match(/^(\w+)/) || [])[1];
      if (id && fnTypes[id] && expr.includes('(')) return fnTypes[id];
      if (id && varTypes[id]) return varTypes[id];
      if (/Math\.(pow|sqrt|sin|cos|tan|log|exp|floor|ceil)/.test(expr)) return 'double';
      return 'int';
    }
    function fixDivision(s) {
      let out = '', i = 0;
      while (i < s.length) {
        if (s[i] !== '/' || s[i + 1] === '=' || s[i - 1] === '/') { out += s[i++]; continue; }
        /* left extent: expand across * % / chain at same depth */
        let depth = 0, L = out.length - 1;
        while (L >= 0) {
          const c = out[L];
          if (')]}'.includes(c)) depth++;
          else if ('([{'.includes(c)) { if (depth === 0) break; depth--; }
          else if (depth === 0 && ';,{}=<>!&|?:+-'.includes(c)) break;
          else if (depth === 0 && /\s/.test(c)) { /* keep scanning */ }
          L--;
        }
        const left = out.slice(L + 1);
        if (!left.trim() || /\breturn\b/.test(left)) { out += s[i++]; continue; }
        /* right primary */
        let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
        let R = j; depth = 0;
        if (s[R] === '-' || s[R] === '+') R++;
        while (R < s.length) {
          const c = s[R];
          if ('([{'.includes(c)) depth++;
          else if (')]}'.includes(c)) { if (depth === 0) break; depth--; }
          else if (depth === 0 && !/[\w.]/.test(c)) break;
          R++;
        }
        const right = s.slice(j, R);
        if (!right.trim()) { out += s[i++]; continue; }
        const lk = operandKind(left.replace(/^.*[+\-]/, '')), rk = operandKind(right);
        if (lk === 'double' || rk === 'double') { out += s[i++]; continue; }
        out = out.slice(0, L + 1) + 'Math.trunc((' + left.trim() + ')/(' + right.trim() + '))';
        i = R;
      }
      return out;
    }

    const program = chunks.map(c => {
      if (c.text !== undefined) return transform(c.text);
      return '\n'.repeat(c.headNewlines) + 'function ' + c.fn + '(' + c.params.join(',') + '){' + transform(c.body) + '}';
    }).join('') + '\nmain();';
    return restore(program);
  }

  function run(code, input) {
    validateSyntax(code); /* syntax error: no output, exact line */
    let out = '', pos = 0, iter = 0;
    const t0 = Date.now();
    const inp = String(input || '');
    let fixed = false, prec = null, boolAlpha = false;
    function fmt(v) {
      if (v === undefined || v === null) return '';
      if (typeof v === 'boolean') return boolAlpha ? String(v) : (v ? '1' : '0');
      if (v && v.__cppChar !== undefined) return String.fromCodePoint(v.__cppChar);
      if (typeof v === 'number') {
        if (!isFinite(v)) return v > 0 ? 'inf' : v < 0 ? '-inf' : 'nan';
        if (fixed && prec !== null) return v.toFixed(prec);
        if (Number.isInteger(v)) return String(v);
        return String(parseFloat(v.toPrecision(prec !== null ? prec : 6)));
      }
      return String(v);
    }
    const helpers = {
      __out: v => { out += fmt(v); },
      __endl: () => { out += '\n'; },
      __setPrec: n => { prec = n; }, __setFixed: f => { fixed = f; }, __boolAlpha: () => { boolAlpha = true; },
      __ch: code => ({ __cppChar: code, valueOf() { return code; }, toString() { return String.fromCodePoint(code); } }),
      __cast_int: v => Math.trunc(Number(v && v.__cppChar !== undefined ? v.__cppChar : v)),
      __cast_double: v => Number(v && v.__cppChar !== undefined ? v.__cppChar : v),
      __cast_char: v => helpers.__ch(Math.trunc(Number(v)) & 0xffff),
      __cast_bool: v => !!v, __cast_string: v => fmt(v),
      __in: (kind, set) => {
        while (pos < inp.length && /\s/.test(inp[pos])) pos++;
        if (pos >= inp.length) { set(kind === 'string' ? '' : 0); return; }
        if (kind === 'char') { set(helpers.__ch(inp.codePointAt(pos))); pos++; return; }
        let e = pos; while (e < inp.length && !/\s/.test(inp[e])) e++;
        const tok = inp.slice(pos, e); pos = e;
        set(kind === 'string' ? tok : kind === 'double' ? parseFloat(tok) : kind === 'bool' ? tok !== '0' : parseInt(tok, 10));
      },
      __getline: () => { const e = inp.indexOf('\n', pos); const line = e < 0 ? inp.slice(pos) : inp.slice(pos, e); pos = e < 0 ? inp.length : e + 1; return line.replace(/\r$/, ''); },
      __ignore: () => { const e = inp.indexOf('\n', pos); pos = e < 0 ? inp.length : e + 1; },
      __getch: () => helpers.__ch(pos < inp.length ? inp.codePointAt(pos++) : 0),
      __printf: function (f) {
        const args = Array.prototype.slice.call(arguments, 1); let ai = 0;
        out += String(f).replace(/%([-+ 0#]*)(\d+)?(?:\.(\d+))?([diouxXeEfFgGcs%])/g, (mm, fl, w, pr, t) => {
          if (t === '%') return '%';
          const v = args[ai++];
          let r;
          if ('diouxX'.includes(t)) r = Math.trunc(Number(v)).toString(t === 'o' ? 8 : t === 'x' || t === 'X' ? 16 : 10);
          else if ('eEfFgG'.includes(t)) r = pr !== undefined ? Number(v).toFixed(+pr) : String(parseFloat(Number(v).toPrecision(6)));
          else if (t === 'c') r = typeof v === 'number' ? String.fromCodePoint(v) : fmt(v);
          else r = fmt(v);
          if (t === 'X') r = r.toUpperCase();
          if (w && r.length < +w) r = fl.includes('-') ? r.padEnd(+w) : r.padStart(+w, fl.includes('0') && !fl.includes('-') ? '0' : ' ');
          return r;
        });
      },
      __sort: a => { a.sort((x, y) => Array.isArray(x) ? (x[0] - y[0] || x[1] - y[1]) : typeof x === 'string' ? (x < y ? -1 : x > y ? 1 : 0) : x - y); },
      __sortDesc: a => { a.sort((x, y) => Array.isArray(x) ? (y[0] - x[0] || y[1] - x[1]) : typeof x === 'string' ? (y < x ? -1 : y > x ? 1 : 0) : y - x); },
      __sortCmp: (a, cmp) => { a.sort((x, y) => cmp(x, y) ? -1 : cmp(y, x) ? 1 : 0); },
      __maxEl: a => a.reduce((x, y) => y > x ? y : x, a[0]),
      __minEl: a => a.reduce((x, y) => y < x ? y : x, a[0]),
      __sum: (a, init) => a.reduce((x, y) => x + y, init || 0),
      __count: (a, v) => a.filter(x => x === v).length,
      __pair: (a, b) => [a, b],
      __iter: v => v instanceof Set ? [...v] : (v && typeof v === 'object' && !Array.isArray(v) && typeof v !== 'string') ? Object.entries(v) : v,
      __repStr: (n, c) => String(c && c.__cppChar !== undefined ? String.fromCodePoint(c.__cppChar) : c).repeat(n),
      __gcd: function g(a, b) { a = Math.abs(a); b = Math.abs(b); return b ? g(b, a % b) : a; },
      __lcm: (a, b) => a / helpers.__gcd(a, b) * b,
      __toStr: v => typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(6) : fmt(v),
      __stoi: v => parseInt(String(v), 10),
      __isdigit: c => { const n = c && c.__cppChar !== undefined ? c.__cppChar : String(c).codePointAt(0); return n >= 48 && n <= 57 ? 1 : 0; },
      __isalpha: c => { const n = c && c.__cppChar !== undefined ? c.__cppChar : String(c).codePointAt(0); return (n >= 65 && n <= 90) || (n >= 97 && n <= 122) ? 1 : 0; },
      __isalnum: c => helpers.__isdigit(c) || helpers.__isalpha(c),
      __isspace: c => /\s/.test(fmt(c)) ? 1 : 0,
      __islower: c => { const n = c && c.__cppChar !== undefined ? c.__cppChar : String(c).codePointAt(0); return n >= 97 && n <= 122 ? 1 : 0; },
      __isupper: c => { const n = c && c.__cppChar !== undefined ? c.__cppChar : String(c).codePointAt(0); return n >= 65 && n <= 90 ? 1 : 0; },
      __tolower: c => helpers.__ch(fmt(c).toLowerCase().codePointAt(0)),
      __toupper: c => helpers.__ch(fmt(c).toUpperCase().codePointAt(0)),
      __guard: () => { if ((++iter & 8191) === 0 && Date.now() - t0 > 8000) throw new Error('Timeout 8s: loop too long'); }
    };
    const js = transpile(code);
    const names = Object.keys(helpers);
    let fn;
    try { fn = new Function(names.join(','), '"use strict";\n' + js); }
    catch (e) { e.message = 'C++ syntax error: ' + e.message; throw e; }
    try { fn.apply(null, names.map(k => helpers[k])); }
    catch (e) {
      const lm = String(e.stack || '').match(/<anonymous>:(\d+):/);
      if (lm && +lm[1] > 3 && !/line \d+/.test(e.message)) e.message += ' line ' + (+lm[1] - 3);
      throw e;
    }
    return out;
  }
  const api = { run, transpile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CppMini = api;
})(typeof window !== 'undefined' ? window : globalThis);
