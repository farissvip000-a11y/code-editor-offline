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
