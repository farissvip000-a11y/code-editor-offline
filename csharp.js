/* Mini C# interpreter (transpiler to JS) — offline, no network.
   Supports the educational subset: using/namespace/class wrapper, static methods,
   int/double/float/long/decimal/string/bool/char/var, arrays, List<T> basics,
   if/else, for, while, do-while, foreach, switch, Console.Write/WriteLine/ReadLine,
   int.Parse/double.Parse, Convert.ToInt32/ToDouble/ToString, Math.*, string interpolation,
   string.Format, .Length/.Count/.ToUpper/.ToLower/.Trim/.Contains/.Split/.Substring,
   ternary, ++/--, compound assignment. Unsupported constructs throw a clear error. */
(function (global) {
  'use strict';
  function extractBraced(src, openIdx) {
    let depth = 0;
    for (let i = openIdx; i < src.length; i++) {
      const c = src[i];
      if (c === '"' || c === "'") { i++; while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; } continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return { body: src.slice(openIdx + 1, i), end: i }; }
    }
    throw new Error('C#: unbalanced braces { }');
  }

  /* Strict syntax gate: runs BEFORE any execution, so a syntax error can
     never print output. The transpilers below target JS, whose automatic
     semicolon insertion would otherwise forgive a missing ';' (Fariss:
     C# `long sum = 0` without ';' printed sum). First error wins, with
     its exact source line. */
  function syntaxError(msg, line) {
    const e = new Error('C# syntax error: ' + msg + ' line ' + line);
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
  function convertInterpolation(src) {
    return src.replace(/\$"((?:[^"\\]|\\.)*)"/g, function (m, inner) {
      const converted = inner.replace(/\{\{/g, '\u0001').replace(/\}\}/g, '\u0002')
        .replace(/\{([^{}]+)\}/g, function (_, expr) {
          const parts = expr.split(':');
          if (parts.length > 1 && /^0(\.0+)?$/.test(parts[1].trim())) {
            const dec = (parts[1].trim().split('.')[1] || '').length;
            return '${Number(' + parts[0].trim() + ').toFixed(' + dec + ')}';
          }
          return '${' + parts[0].trim() + '}';
        }).replace(/\u0001/g, '{').replace(/\u0002/g, '}');
      return '`' + converted.replace(/`/g, '\\`') + '`';
    });
  }
  function transformBody(src) {
    let s = convertInterpolation(src);
    s = s.replace(/Console\.WriteLine\s*\(/g, '__writeLine(')
         .replace(/Console\.Write\s*\(/g, '__write(')
         .replace(/Console\.ReadLine\s*\(\s*\)/g, '__readLine()')
         .replace(/Console\.ReadKey\s*\(\s*\)/g, '__readLine()')
         .replace(/\bConvert\.ToInt32\s*\(/g, '__toInt(')
         .replace(/\bConvert\.ToDouble\s*\(/g, '__toDouble(')
         .replace(/\bConvert\.ToString\s*\(/g, 'String(')
         .replace(/\bint\.Parse\s*\(/g, '__toInt(')
         .replace(/\bdouble\.Parse\s*\(/g, '__toDouble(')
         .replace(/\bfloat\.Parse\s*\(/g, '__toDouble(')
         .replace(/\bMath\.Pow\s*\(/g, 'Math.pow(')
         .replace(/\bMath\.Sqrt\s*\(/g, 'Math.sqrt(')
         .replace(/\bMath\.Abs\s*\(/g, 'Math.abs(')
         .replace(/\bMath\.Max\s*\(/g, 'Math.max(')
         .replace(/\bMath\.Min\s*\(/g, 'Math.min(')
         .replace(/\bMath\.Round\s*\(/g, 'Math.round(')
         .replace(/\bMath\.Floor\s*\(/g, 'Math.floor(')
         .replace(/\bMath\.Ceiling\s*\(/g, 'Math.ceil(')
         .replace(/\bMath\.PI\b/g, 'Math.PI')
         .replace(/\bstring\.Format\s*\(/g, '__format(')
         .replace(/\.ToString\s*\(\s*\)/g, '.__csToString()')
         .replace(/\.Length\b/g, '.length')
         .replace(/\.Count\b/g, '.length')
         .replace(/\.ToUpper\s*\(/g, '.toUpperCase(')
         .replace(/\.ToLower\s*\(/g, '.toLowerCase(')
         .replace(/\.Trim\s*\(/g, '.trim(')
         .replace(/\.Contains\s*\(/g, '.includes(')
         .replace(/\.Split\s*\(/g, '.__csSplit(')
         .replace(/\.Substring\s*\(/g, '.__csSubstring(')
         .replace(/\.Add\s*\(/g, '.push(')
         .replace(/\bnew\s+List\s*<[^>]+>\s*\(\s*\)/g, '[]')
         .replace(/\bnew\s+(?:int|double|float|string|bool|char|long)\s*\[\s*\]\s*\{/g, '[')
         .replace(/\bnew\s+(?:int|double|float|string|bool|char|long)\s*\[\s*([^\]]+)\]/g, 'new Array($1).fill(0)');
    // array literal closing: handled by caller for the common `= {1,2,3};` form
    s = s.replace(/=\s*\{([^{}]*)\}\s*;/g, '= [$1];');
    // foreach (var x in arr) -> for (const x of arr)
    s = s.replace(/foreach\s*\(\s*(?:var|int|double|string|bool|char|float|long)\s+(\w+)\s+in\s+([^)]+)\)/g, 'for (const $1 of $2)');
    // declarations: type name = / type name; / type[] name =
    s = s.replace(/(^|[;{}\n(])(\s*)(?:const\s+)?(?:int|double|float|long|decimal|string|bool|char|var)(?:\s*\[\s*\])?\s+(\w+)\s*(?=[=;,)\n])/g,
      (m, pre, ws, name) => pre + '\n'.repeat((ws.match(/\n/g) || []).length) + 'let ' + name + ' '); /* preserve line numbers */
    // for-loop init declaration already covered; fix `for (let i = 0;` stays valid
    return s;
  }
  function transpile(code) {
    let src = code.replace(/^\s*using\s+[\w.]+\s*;/gm, '');
    // unwrap namespace { ... }
    const ns = src.match(/namespace\s+[\w.]+\s*\{/);
    if (ns) { const open = src.indexOf('{', ns.index); src = extractBraced(src, open).body; }
    // collect methods inside class(es), or top-level statements
    const methods = [];
    let rest = src;
    const classRe = /(?:public\s+|private\s+|internal\s+|static\s+|sealed\s+|abstract\s+)*class\s+\w+(?:\s*:\s*[\w, ]+)?\s*\{/;
    let cm;
    while ((cm = rest.match(classRe))) {
      const open = rest.indexOf('{', cm.index);
      const { body, end } = extractBraced(rest, open);
      methods.push('\n'.repeat((rest.slice(0, open).match(/\n/g) || []).length) + body); /* keep original line numbers */
      rest = rest.slice(0, cm.index) + rest.slice(end + 1);
    }
    let program;
    if (methods.length) {
      const all = methods.join('\n');
      const fns = [];
      const fnRe = /(?:public\s+|private\s+|protected\s+|internal\s+)?static\s+(?:async\s+)?(void|int|double|float|string|bool|char|long|Task)\s+(\w+)\s*\(([^)]*)\)\s*\{/g;
      let m;
      while ((m = fnRe.exec(all))) {
        const open = all.indexOf('{', m.index);
        const { body, end } = extractBraced(all, open);
        fnRe.lastIndex = end + 1;
        const params = m[3].trim() ? m[3].split(',').map(p => p.trim().split(/\s+/).pop().replace(/\[\]/g, '')) : [];
        fns.push({ name: m[2], params, body, line: (all.slice(0, open).match(/\n/g) || []).length + 1 });
      }
      if (!fns.some(f => f.name === 'Main')) throw new Error('C#: no static void Main() found');
      let prog = '', cur = 1;
      for (const f of fns) { const pad = Math.max(0, f.line - cur); prog += '\n'.repeat(pad); cur += pad;
        const chunk = 'function ' + f.name + '(' + f.params.join(',') + '){' + transformBody(f.body) + '}';
        prog += chunk; cur += (chunk.match(/\n/g) || []).length; }
      program = prog + '\nMain();';
    } else {
      program = transformBody(rest);
    }
    return program;
  }
  function run(code, input) {
    validateSyntax(code); /* syntax error: no output, exact line */
    const lines = String(input || '').split(/\r?\n/);
    let li = 0, out = '';
    const helpers = {
      __write: v => { out += (v === undefined ? '' : String(v)); },
      __writeLine: v => { out += (v === undefined ? '' : String(v)) + '\n'; },
      __readLine: () => (li < lines.length ? lines[li++] : ''),
      __toInt: v => { const n = parseInt(String(v).trim(), 10); if (Number.isNaN(n)) throw new Error('C#: FormatException: "' + v + '" is not a valid integer'); return n; },
      __toDouble: v => { const n = parseFloat(String(v).trim()); if (Number.isNaN(n)) throw new Error('C#: FormatException: "' + v + '" is not a valid number'); return n; },
      __format: function (fmt) { const args = Array.prototype.slice.call(arguments, 1); return String(fmt).replace(/\{(\d+)(?::([^}]+))?\}/g, (_, i, f) => { let v = args[+i]; if (f && /^0(\.0+)?$/.test(f)) v = Number(v).toFixed((f.split('.')[1] || '').length); return String(v); }); }
    };
    if (!String.prototype.__csToString) {
      Object.defineProperty(String.prototype, '__csToString', { value: function () { return String(this); }, configurable: true });
      Object.defineProperty(Number.prototype, '__csToString', { value: function () { return String(this); }, configurable: true });
      Object.defineProperty(String.prototype, '__csSplit', { value: function (sep) { return String(this).split(sep); }, configurable: true });
      Object.defineProperty(String.prototype, '__csSubstring', { value: function (a, b) { return b === undefined ? String(this).slice(a) : String(this).slice(a, a + b); }, configurable: true });
    }
    const js = transpile(code);
    let fn;
    try { fn = new Function(Object.keys(helpers).join(','), '"use strict";\n' + js); }
    catch (e) { e.message = 'C# syntax error: ' + e.message; throw e; }
    try { fn.apply(null, Object.keys(helpers).map(k => helpers[k])); }
    catch (e) {
      const lm = String(e.stack || '').match(/<anonymous>:(\d+):/);
      if (lm && +lm[1] > 3 && !/line \d+/.test(e.message)) e.message += ' line ' + (+lm[1] - 3);
      throw e;
    }
    return out;
  }
  const api = { run, transpile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CSharpMini = api;
})(typeof window !== 'undefined' ? window : globalThis);
