/* PythonMini — instant Python subset transpiler (offline, no download).
   Educational Python Fariss runs daily: print/input, variables, if/for/while,
   functions, lists/dicts/strings, f-strings, comprehensions, math.
   Outside the subset throws {code:'PY_UNSUPPORTED'} so the app can fall back
   to full Pyodide (only when already downloaded) instead of wrong output.
   Generated JS keeps 1 line per source line for exact error lines. */
(function (global) {
  'use strict';
  function unsupported(what) { const e = new Error('Python construct not in instant subset: ' + what + ' — download full Python in Settings for this code'); e.code = 'PY_UNSUPPORTED'; return e; }


  /* Strict syntax gate before execution: a syntax error never prints.
     Exact source line in every message. */
  function pySyntaxError(msg, line) {
    const e = new Error('SyntaxError: ' + msg + ' line ' + line);
    e.line = line; return e;
  }
  function validateSyntax(code) {
    const src = String(code).replace(/\r\n?/g, '\n');
    const lines = src.split('\n');
    /* strings/comments stripped per line, brackets balanced overall */
    const stack = [], pairs = { '}': '{', ')': '(', ']': '[' };
    let triple = null;
    for (let i = 0; i < lines.length; i++) {
      let l = lines[i], out = '', q = null;
      if (triple) {
        const end = l.indexOf(triple);
        if (end < 0) continue;
        triple = null;
        l = '0' + l.slice(end + 3);
      }
      for (let j = 0; j < l.length; j++) {
        const c = l[j];
        if (q) {
          if (c === '\\') { j++; continue; }
          if (c === q) q = null;
          continue;
        }
        if (c === '#') break;
        if (c === '"' || c === "'") {
          if (l.slice(j, j + 3) === c.repeat(3)) {
            const e = unsupported('triple-quoted string'); e.message += ' line ' + (i + 1); throw e;
          }
          q = c; out += '0'; continue;
        }
        out += c;
      }
      if (q) throw pySyntaxError('unterminated string', i + 1);
      for (const c of out) {
        if ('([{'.includes(c)) stack.push([c, i + 1]);
        else if ('})]'.includes(c)) {
          const top = stack.pop();
          if (!top || top[0] !== pairs[c]) throw pySyntaxError("unexpected '" + c + "'", i + 1);
        }
      }
      if (/:=/.test(out)) { const e = unsupported('walrus operator :='); e.message += ' line ' + (i + 1); throw e; }
      const t = out.trim();
      if (!t) continue;
      if (/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(t) &&
          !t.endsWith(':') && !/[:=]\s*$/.test(t) && stack.length === 0)
        throw pySyntaxError("expected ':'", i + 1);
      const bad = [
        [/=\s*$/, "expected an expression after '='"],
        [/=\s*[;,)\]]/, "expected an expression after '='"],
        [/\(\s*,/, "expected an expression after '('"],
        [/,\s*\)/, "expected an expression after ','"],
        [/[\+\*\/%]\s*\)/, 'expected an expression after operator'],
        [/[\+\*\/%]\s*,\s*\)/, 'expected an expression after operator'],
        [/^(?:[\w.\[\]]+\s*)?=\s*[\*\/%]/, "expected an expression after '='"],
        [/(?<![=!<>+\-*\/%&|^:])=(?!=)\s*=(?!=)/, "unexpected '='"],
        [/\breturn\s+[\/%]/, 'expected an expression after return'],
        [/\bprint\s*\(\s*[\+\*\/%]/, 'expected an expression']
      ];
      /* a line ending in an operator inside brackets is a continuation */
      for (const [re, msg] of bad) {
        if (re.test(t) && !(stack.length && /=\s*$/.test(t))) throw pySyntaxError(msg, i + 1);
      }
    }
    if (stack.length) throw pySyntaxError("missing '" + ({ '{': '}', '(': ')', '[': ']' })[stack[0][0]] + "'", stack[0][1]);
  }
  /* First generated line that stops parsing = the syntax-error line.
     Generated JS keeps one line per source line. */
  function generatedSyntaxLine(js, sourceLines) {
    const lines = String(js).split('\n');
    let acc = '';
    for (let i = 0; i < lines.length; i++) {
      acc += lines[i] + '\n';
      let depth = 0;
      for (const c of acc) { if (c === '{') depth++; else if (c === '}') depth--; }
      try { new Function(acc + '}'.repeat(Math.max(0, depth))); }
      catch (e) { return Math.min(i + 1, sourceLines); }
    }
    return 0;
  }
  function splitComment(line) {
    let q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '#') return line.slice(0, i);
    }
    return line;
  }
  function bracketDepth(s) {
    let d = 0, q = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") q = c;
      else if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) d--;
    }
    return d;
  }
  /* Transform a Python expression to JS, protecting string literals. */
  function expr(s) {
    const strings = [];
    let t = String(s).replace(/f"(?:[^"\\]|\\.)*"|f'(?:[^'\\]|\\.)*'/g, m => {
      const q = m[1], inner = m.slice(2, -1).replace(/`/g, '\\`')
        .replace(/\{([^{}]+)\}/g, (mm, e) => '${__fmt(' + expr(e) + ')}');
      strings.push('`' + inner + '`');
      return '\uE000' + (strings.length - 1) + '\uE001';
    });
    t = t.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, m => {
      strings.push(m[0] === "'" ? JSON.stringify(m.slice(1, -1).replace(/\\'/g, "'")) : m);
      return '\uE000' + (strings.length - 1) + '\uE001';
    });
    if (/\b(class|yield|await|async|global|nonlocal|del|assert|raise)\b/.test(t)) throw unsupported(t.trim().slice(0, 40));
    /* list comprehension [E for x in IT if C] */
    t = t.replace(/\[([^\[\]]+?)\s+for\s+(\w+)\s+in\s+([^\[\]]+?)(?:\s+if\s+([^\[\]]+?))?\]/g,
      (m, e, v, it, c) => '__iter(' + expr(it) + ')' + (c ? '.filter(' + v + '=>(' + expr(c) + '))' : '') + '.map(' + v + '=>(' + expr(e) + '))');
    /* lambda */
    t = t.replace(/\blambda\s+([\w,\s]*):\s*([^,)\]]+)/g, (m, p, b) => '((' + p.trim() + ')=>(' + expr(b) + '))');
    /* conditional expression A if C else B (simple) */
    t = t.replace(/^(.+?)\s+if\s+(.+?)\s+else\s+(.+)$/, (m, a, c, b) => '((' + expr(c) + ')?(' + expr(a) + '):(' + expr(b) + '))');
    t = t.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
    t = t.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\s+/g, '!');
    t = t.replace(/([\w)\]])\s+not\s+in\s+([\w(\[])/g, '!__in($1,$2)').replace(/([\w)\]])\s+in\s+([\w(\[])/g, '__in($1,$2)');
    /* floor division, simple operands */
    t = t.replace(/([\w)\].]+)\s*\/\/\s*([\w(\[].*?)(?=[,)\]+*/%<>=!&|]|$)/g, 'Math.floor($1/($2))');
    /* slicing / negative index, simple */
    t = t.replace(/(\w+)\[([^\[\]:]*):([^\[\]:]*)(?::([^\[\]]*))?\]/g,
      (m, a, b, c, d) => '__slice(' + a + ',' + (b.trim() ? expr(b) : 'null') + ',' + (c.trim() ? expr(c) : 'null') + ',' + (d && d.trim() ? expr(d) : 'null') + ')');
    t = t.replace(/(\w+)\[(-\d+)\]/g, '__idx($1,$2)');
    /* string/list repeat and concat semantics for simple operands */
    t = t.replace(/(\uE000\d+\uE001|\w+|\[[^\]]*\])\s*\*\s*(\d+|\w+)/g, (m, a, b) =>
      /^\d+$/.test(b) || /^\uE000/.test(a) || a.startsWith('[') ? '__mul(' + a + ',' + b + ')' : m);
    /* methods */
    t = t.replace(/\.append\s*\(/g, '.push(').replace(/\.extend\s*\(/g, '.__extend(')
      .replace(/\.upper\s*\(/g, '.toUpperCase(').replace(/\.lower\s*\(/g, '.toLowerCase(')
      .replace(/\.strip\s*\(/g, '.trim(').replace(/\.find\s*\(/g, '.indexOf(')
      .replace(/\.keys\s*\(\s*\)/g, '.__keys()').replace(/\.values\s*\(\s*\)/g, '.__values()')
      .replace(/\.items\s*\(\s*\)/g, '.__items()').replace(/\.get\s*\(/g, '.__get(')
      .replace(/\.count\s*\(/g, '.__count(').replace(/\.index\s*\(/g, '.indexOf(')
      .replace(/\.sort\s*\(\s*\)/g, '.__sort()').replace(/\.copy\s*\(\s*\)/g, '.__copy()');
    t = t.replace(/(\uE000\d+\uE001)\.join\s*\(([^()]*)\)/g, '__join($2,$1)');
    /* dict literal keys stay; set literal {1,2} */
    t = t.replace(/\{([^{}]*)\}/g, (m, inner) =>
      !inner.trim() ? '({})' : inner.includes(':') ? '({' + inner + '})' : '__set([' + inner + '])');
    t = t.replace(/\uE000(\d+)\uE001/g, (m, i) => strings[+i]);
    return t;
  }

  function transpile(code) {
    const raw = String(code).replace(/\r\n?/g, '\n').split('\n');
    /* join continuation lines, keep line count */
    const logical = raw.map(() => null);
    for (let i = 0; i < raw.length; i++) {
      let line = splitComment(raw[i]), j = i;
      while (bracketDepth(line) > 0 && j + 1 < raw.length) { j++; line += ' ' + splitComment(raw[j]).trim(); }
      logical[i] = line;
      for (let k = i + 1; k <= j; k++) logical[k] = '';
      i = j;
    }
    const out = [];
    const stack = [0]; /* indent levels */
    const declared = new Set();
    const closeTo = indent => {
      let s = '';
      while (stack.length > 1 && indent < stack[stack.length - 1]) { stack.pop(); s += '} '; }
      return s;
    };
    for (let i = 0; i < logical.length; i++) {
      const line = logical[i];
      if (!line.trim()) { out.push(''); continue; }
      const indent = line.match(/^\s*/)[0].replace(/\t/g, '    ').length;
      let s = line.trim().replace(/;$/, '');
      let prefix = '';
      if (/^(elif|else|except|finally)\b/.test(s)) {
        if (stack.length > 1 && indent < stack[stack.length - 1]) { stack.pop(); prefix = '} '; }
      } else prefix = closeTo(indent);
      if (/^(if|elif|else|for|while|def|try|except|finally)\b/.test(s) && !s.endsWith(':')) throw new Error('SyntaxError: expected \':\' line ' + (i + 1));
      let js;
      let m;
      if (/^import\s+math$/.test(s)) js = 'var math=__math;';
      else if (/^import\s+random$/.test(s)) js = 'var random=__random;';
      else if ((m = s.match(/^from\s+math\s+import\s+(.+)$/))) js = m[1].split(',').map(n => 'var ' + n.trim() + '=__math.' + n.trim() + ';').join(' ');
      else if (/^(import|from)\b/.test(s)) throw unsupported(s);
      else if (/^class\b/.test(s)) throw unsupported('class');
      else if ((m = s.match(/^def\s+(\w+)\s*\(([^)]*)\)\s*:$/))) {
        const params = m[2].split(',').map(p => p.trim()).filter(Boolean).map(p => {
          const d = p.split('='); return d.length > 1 ? d[0].trim() + '=' + expr(d.slice(1).join('=')) : p;
        }).join(',');
        js = 'function ' + m[1] + '(' + params + '){';
        stack.push(indent + 1);
      }
      else if ((m = s.match(/^if\s+(.+):$/))) { js = 'if(' + expr(m[1]) + '){'; stack.push(indent + 1); }
      else if ((m = s.match(/^elif\s+(.+):$/))) { js = 'else if(' + expr(m[1]) + '){'; stack.push(indent + 1); }
      else if (/^else\s*:$/.test(s)) { js = 'else{'; stack.push(indent + 1); }
      else if ((m = s.match(/^while\s+(.+):$/))) { js = 'while(' + expr(m[1]) + '){__guard();'; stack.push(indent + 1); }
      else if ((m = s.match(/^for\s+([\w,\s]+)\s+in\s+(.+):$/))) {
        const vars = m[1].split(',').map(v => v.trim());
        js = 'for(var ' + (vars.length > 1 ? '[' + vars.join(',') + ']' : vars[0]) + ' of __iter(' + expr(m[2]) + ')){__guard();';
        vars.forEach(v => declared.add(v));
        stack.push(indent + 1);
      }
      else if (/^try\s*:$/.test(s)) { js = 'try{'; stack.push(indent + 1); }
      else if ((m = s.match(/^except(?:\s+\w+)?(?:\s+as\s+(\w+))?\s*:$/))) { js = 'catch(' + (m[1] || '__e') + '){'; stack.push(indent + 1); }
      else if (/^finally\s*:$/.test(s)) { js = 'finally{'; stack.push(indent + 1); }
      else if (/^return\b/.test(s)) js = 'return ' + expr(s.replace(/^return\s*/, '')) + ';';
      else if (/^(break|continue)$/.test(s)) js = s + ';';
      else if (s === 'pass') js = ';';
      else if ((m = s.match(/^([\w,\s]+)\s*=\s*(.+)$/)) && !/[=!<>]=/.test(s.split('=')[0]) && !s.includes('==')) {
        const targets = m[1].split(',').map(v => v.trim());
        if (targets.every(t => /^\w+$/.test(t))) {
          const fresh = targets.filter(t => !declared.has(t));
          targets.forEach(t => declared.add(t));
          js = (fresh.length && targets.length === 1 ? 'var ' : '') + targets.join(',') + '=' + expr(m[2]) + ';';
          if (targets.length > 1) js = '[' + targets.join(',') + ']=__unpack(' + expr(m[2]) + ',' + targets.length + ');';
        } else js = expr(s) + ';';
      }
      else if ((m = s.match(/^([\w.\[\]]+)\s*(\*\*|\/\/|\+|-|\*|\/|%)=(.+)$/))) {
        js = m[2] === '//' ? m[1] + '=Math.floor(' + m[1] + '/(' + expr(m[3]) + '));'
          : m[1] + m[2] + '=' + expr(m[3]) + ';';
      }
      else if (/^print\s*\(/.test(s)) {
        let inner = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'));
        let end = null, sep = null;
        inner = inner.replace(/,\s*end\s*=\s*("[^"]*"|'[^']*')/, (mm, v) => { end = v; return ''; });
        inner = inner.replace(/,\s*sep\s*=\s*("[^"]*"|'[^']*')/, (mm, v) => { sep = v; return ''; });
        js = '__print([' + (inner.trim() ? expr(inner) : '') + '],' + (sep ? expr(sep) : 'null') + ',' + (end ? expr(end) : 'null') + ');';
      }
      else js = expr(s) + ';';
      out.push(prefix + js);
    }
    let tail = '';
    while (stack.length > 1) { stack.pop(); tail += '} '; }
    if (tail) out.push(tail);
    return out.join('\n');
  }

  function run(code, input) {
    validateSyntax(code); /* syntax error: no output, exact line */
    const lines = String(input || '').split(/\r?\n/);
    let li = 0, out = '', iter = 0;
    const t0 = Date.now();
    const fmt = v => {
      if (v === null || v === undefined) return 'None';
      if (v === true) return 'True'; if (v === false) return 'False';
      if (Array.isArray(v)) return '[' + v.map(x => typeof x === 'string' ? "'" + x + "'" : fmt(x)).join(', ') + ']';
      if (v instanceof Set) return '{' + [...v].map(x => typeof x === 'string' ? "'" + x + "'" : fmt(x)).join(', ') + '}';
      if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => "'" + k + "': " + (typeof x === 'string' ? "'" + x + "'" : fmt(x))).join(', ') + '}';
      return String(v);
    };
    if (!Array.prototype.__extend) {
      const def = (o, n, f) => Object.defineProperty(o, n, { value: f, configurable: true, writable: true });
      def(Array.prototype, '__extend', function (a) { this.push(...a); });
      def(Array.prototype, '__count', function (v) { return this.filter(x => x === v).length; });
      def(Array.prototype, '__sort', function () { this.sort((a, b) => a < b ? -1 : a > b ? 1 : 0); });
      def(Array.prototype, '__copy', function () { return this.slice(); });
      def(String.prototype, '__count', function (v) { return this.split(v).length - 1; });
      def(Object.prototype, '__keys', function () { return Object.keys(this); });
      def(Object.prototype, '__values', function () { return Object.values(this); });
      def(Object.prototype, '__items', function () { return Object.entries(this); });
      def(Object.prototype, '__get', function (k, d) { return k in this ? this[k] : (d === undefined ? null : d); });
    }
    const helpers = {
      __fmt: fmt,
      __print: (args, sep, end) => { out += args.map(fmt).join(sep === null ? ' ' : sep) + (end === null ? '\n' : end); },
      __guard: () => { if ((++iter & 8191) === 0 && Date.now() - t0 > 8000) throw new Error('Timeout 8s: loop too long'); },
      __iter: v => typeof v === 'string' ? [...v] : v instanceof Set ? [...v]
        : v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : v,
      __in: (x, y) => typeof y === 'string' ? y.includes(x) : Array.isArray(y) ? y.includes(x)
        : y instanceof Set ? y.has(x) : x in Object(y),
      __slice: (a, b, c, d) => {
        const r = a.slice(b === null ? undefined : b, c === null ? undefined : c);
        if (d === null || d === 1) return r;
        const o = []; for (let i = d > 0 ? 0 : r.length - 1; d > 0 ? i < r.length : i >= 0; i += d) o.push(r[i]);
        return typeof a === 'string' ? o.join('') : o;
      },
      __idx: (a, i) => a[a.length + i],
      __mul: (a, b) => typeof a === 'string' || Array.isArray(a) ? (Array.isArray(a) ? Array.from({ length: b }, () => a).flat() : a.repeat(b)) : a * b,
      __join: (xs, sep) => xs.map(fmt).join(sep),
      __set: a => new Set(a),
      __unpack: (v, n) => { const a = [...v]; if (a.length !== n) throw new Error('ValueError: too ' + (a.length > n ? 'many' : 'few') + ' values to unpack'); return a; },
      __math: Object.assign({}, Math, { pi: Math.PI, e: Math.E, tau: Math.PI * 2, inf: Infinity,
        floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, factorial: n => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; },
        gcd: function g(a, b) { a = Math.abs(a); b = Math.abs(b); return b ? g(b, a % b) : a; } }),
      __random: { random: Math.random, randint: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
        choice: a => a[Math.floor(Math.random() * a.length)], shuffle: a => a.sort(() => Math.random() - .5) },
      print: (...a) => { out += a.map(fmt).join(' ') + '\n'; },
      input: promptText => { if (promptText !== undefined) out += fmt(promptText); return li < lines.length ? lines[li++] : ''; },
      range: (a, b, c) => { const s = b === undefined ? 0 : a, e = b === undefined ? a : b, st = c || 1, r = [];
        for (let i = s; st > 0 ? i < e : i > e; i += st) r.push(i); return r; },
      len: v => v.length !== undefined ? v.length : Object.keys(v).length,
      sum: (a, init) => a.reduce((x, y) => x + y, init || 0),
      min: (...a) => Math.min(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a)),
      max: (...a) => Math.max(...(a.length === 1 && Array.isArray(a[0]) ? a[0] : a)),
      abs: Math.abs, round: (v, n) => n ? Number(v.toFixed(n)) : Math.round(v),
      int: v => typeof v === 'string' ? parseInt(v.trim(), 10) : Math.trunc(v),
      float: v => parseFloat(v), str: v => fmt(v), bool: v => !!v,
      list: v => v === undefined ? [] : [...v], dict: () => ({}), set: v => new Set(v || []),
      tuple: v => [...v], sorted: (a, rev) => [...a].sort((x, y) => x < y ? -1 : x > y ? 1 : 0),
      reversed: a => [...a].reverse(),
      enumerate: (a, s) => a.map((v, i) => [i + (s || 0), v]),
      zip: (...as) => as[0].map((_, i) => as.map(a => a[i])),
      type: v => Array.isArray(v) ? "<class 'list'>" : v === null ? "<class 'NoneType'>" : "<class '" + typeof v + "'>",
      ord: c => c.codePointAt(0), chr: n => String.fromCodePoint(n),
      pow: Math.pow, divmod: (a, b) => [Math.floor(a / b), a % b]
    };
    const js = transpile(code);
    const names = Object.keys(helpers);
    let fn;
    try { fn = new Function(names.join(','), '"use strict";\n' + js); }
    catch (e) {
      const line = generatedSyntaxLine(js, String(code).split('\n').length) || 1;
      throw pySyntaxError(e.message, line);
    }
    try { fn.apply(null, names.map(k => helpers[k])); }
    catch (e) {
      if (e && e.code === 'PY_UNSUPPORTED') throw e;
      const lm = String(e.stack || '').match(/<anonymous>:(\d+):/);
      if (lm && !/line \d+/.test(e.message)) e.message += ' line ' + Math.max(1, +lm[1] - 3);
      throw e;
    }
    return out;
  }
  const api = { run, transpile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PythonMini = api;
})(typeof window !== 'undefined' ? window : globalThis);
