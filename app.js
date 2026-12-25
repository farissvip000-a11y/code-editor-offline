'use strict';
const $ = id => document.getElementById(id);
const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
/* Measured wire sizes (gzip, 2026-12-24): pyodide.js 5960 + asm.wasm 2991722 +
   asm.js 240835 + python_stdlib.zip 2306344 + lock 21673 = 5,566,534 B ≈ 5.31 MiB.
   JSCPP vendored in repo: 619,555 B raw, ≈136,906 B gzip. CSharpMini: in app bundle. */
/* Full engines, download-once then offline (measured 2026-12-24):
   Python Pyodide CPython 5.31 MiB gzip; C++ real Clang toolchain tarball
   30,094,097 B = 28.70 MiB; C# Roslyn/.NET WASM tarball 14,492,920 B =
   13.82 MiB; shared code-playpad standalone 1,788,774 B = 1.71 MiB.
   Light fallbacks bundled: JSCPP (C++ subset) + CSharpMini (C# subset). */
const SIZES = { python: '≈5.31 MiB', cpp: '≈28.7 MiB', csharp: '≈13.8 MiB', js: '0 MiB', html: '0 MiB' };
const PLAYPAD = 'https://cdn.jsdelivr.net/npm/code-playpad@0.23.2/dist/standalone.js';
const TEMPLATES = {
  'main.py': 'name = input("name: ")\nfor i in range(1, 6):\n    print(name, i, i * i)\n',
  'main.cpp': '#include <iostream>\nusing namespace std;\nint main() {\n    int x;\n    cin >> x;\n    cout << x * 2 << endl;\n    return 0;\n}\n',
  'Program.cs': 'using System;\nclass Program {\n    static void Main() {\n        int x = int.Parse(Console.ReadLine());\n        Console.WriteLine($"double = {x * 2}");\n    }\n}\n',
  'main.js': 'const xs = [1, 2, 3, 4];\nconsole.log(xs.map(x => x * x).join(", "));\n',
  'index.html': '<!doctype html>\n<html><head><style>body{font-family:sans-serif;background:#f4f7ff;color:#182040;text-align:center;padding:40px}h1{color:#00d4ff}</style></head>\n<body><h1>مرحبًا 👋</h1><p>دي معاينة ملف index.html. عدّل الكود وارجع للمحرر بزر الرجوع.</p></body></html>\n'
};
const LANGS = { py: 'Python', cpp: 'C++', cc: 'C++', cxx: 'C++', cs: 'C#', js: 'JavaScript', html: 'HTML', css: 'CSS', json: 'JSON', md: 'Markdown', txt: 'Text' };
const KEYWORDS = {
  py: 'def return if elif else for while import from class print input range len int str float list dict True False None and or not in is lambda try except with as pass break continue'.split(' '),
  cpp: 'int double float char bool void return if else for while do switch case break continue class struct public private namespace using cout cin endl string vector include main true false const static new delete'.split(' '),
  cs: 'using System Console WriteLine ReadLine class static void int double string bool var return if else for while foreach switch case break new public private true false Math Parse'.split(' '),
  js: 'const let var function return if else for while class new console log document querySelector async await Promise map filter reduce'.split(' ')
};

/* Download manifests: [url, raw bytes after decompression] measured 2026-12-24.
   Progress counts streamed bytes; wire (gzip) totals are the SIZES labels. */
const CS_BASE = 'https://cdn.jsdelivr.net/npm/@code-playpad/csharp-toolchain@0.1.0/dist/';
const CPP_BASE = 'https://cdn.jsdelivr.net/npm/@code-playpad/cpp-toolchain@1.0.0/dist/';
const DL_MANIFESTS = {
  py: [['pyodide.js',14761],['pyodide.asm.js',1229099],['pyodide.asm.wasm',10088051],['python_stdlib.zip',2341872],['pyodide-lock.json',106335]].map(f=>[PYODIDE_BASE+f[0],f[1]]),
  cpp: [[PLAYPAD,78295],[CPP_BASE+'clang.js',74300],[CPP_BASE+'clang.wasm',42578038],[CPP_BASE+'lld.js',71711],[CPP_BASE+'lld.wasm',23228304],[CPP_BASE+'sysroot.tar',29009920]],
  cs: [[PLAYPAD,78295],[CS_BASE+'_framework/Microsoft.CodeAnalysis.CSharp.df8hfd5o8z.wasm',6828825],[CS_BASE+'refs.pack',6046672],[CS_BASE+'_framework/System.Private.CoreLib.7henw1oe7e.wasm',4870425],[CS_BASE+'_framework/System.Private.Xml.ihpa1sp5u8.wasm',3096857],[CS_BASE+'_framework/Microsoft.CodeAnalysis.erp1n29u9n.wasm',3048217],[CS_BASE+'_framework/dotnet.native.a6k1euv12n.wasm',3001771],[CS_BASE+'_framework/System.Data.Common.zrj82y4hfd.wasm',1007893],[CS_BASE+'_framework/System.Private.DataContractSerialization.45rz0h7hbh.wasm',849173],[CS_BASE+'_framework/System.Text.Encoding.CodePages.r4fb0qucdq.wasm',732437],[CS_BASE+'_framework/System.Security.Cryptography.isqs0vklct.wasm',643861],[CS_BASE+'_framework/System.Text.Json.rfs8iutklf.wasm',638741],[CS_BASE+'_framework/System.Linq.Expressions.rrm2f8e4yg.wasm',565013],[CS_BASE+'_framework/System.Reflection.Metadata.vkm0bf1n4h.wasm',493333],[CS_BASE+'_framework/System.Linq.AsyncEnumerable.p5kf8px69a.wasm',446229],[CS_BASE+'_framework/dotnet.js',80782]]
};
const dlState = {}; /* which -> {phase, got, total, speed, eta, msg, ctrl} */
function fmtMB(b){ return (b/1048576).toFixed(b>=10485760?1:2); }
function dlHTML(which){
  const d = dlState[which]; if(!d) return '';
  const ar = state.lang==='ar';
  const pct = d.total ? Math.min(100, Math.floor(d.got/d.total*100)) : 0;
  if(d.phase==='downloading'||d.phase==='preparing'){
    const eta = d.eta==null?'—':(d.eta>=60?Math.ceil(d.eta/60)+(ar?' دقيقة':' min'):Math.ceil(d.eta)+(ar?' ثانية':' s'));
    return `<div class="dlbox" role="status" aria-live="polite"><div class="dlmsg">${d.phase==='preparing'?(ar?'⏳ جاري التجهيز…':'⏳ Preparing…'):(ar?'⬇ جاري التنزيل…':'⬇ Downloading…')}</div>`
      +`<div class="dlbar"><div class="dlfill" style="width:${pct}%"></div></div>`
      +`<div class="dlmeta" dir="ltr">${fmtMB(d.got)} / ${fmtMB(d.total)} MiB · ${pct}% · ${fmtMB(d.speed||0)} MiB/s · ETA ${eta}</div>`
      +(d.phase==='downloading'?`<button class="dlcancel" data-dlcancel="${which}">${ar?'✕ إلغاء التنزيل':'✕ Cancel'}</button>`:'')+`</div>`;
  }
  if(d.phase==='done') return `<div class="dlbox ok" role="status">✓ ${esc(d.msg||'')}</div>`;
  if(d.phase==='error') return `<div class="dlbox err" role="alert">⚠ ${esc(d.msg||'')}<button data-dl="${which}">↻ ${ar?'إعادة المحاولة':'Retry'}</button></div>`;
  return '';
}
function paintDl(which){
  const el=document.querySelector(`[data-dlbox="${which}"]`);
  if(el){ el.innerHTML=dlHTML(which); bindDlButtons(); }
}
function bindDlButtons(){
  document.querySelectorAll('[data-dl]').forEach(b=>b.onclick=()=>prepareEngine(b.dataset.dl));
  document.querySelectorAll('[data-dlcancel]').forEach(b=>b.onclick=()=>{ const d=dlState[b.dataset.dlcancel]; if(d){ d.cancelled=true; if(d.ctrl) d.ctrl.abort(); } });
}
const ENGINE_VERIFIED_KEY='ce-engine-verified-v1';
function engineVerified(which){ try{ return !!JSON.parse(localStorage.getItem(ENGINE_VERIFIED_KEY)||'{}')[which]; }catch{ return false; } }
function setEngineVerified(which,ok){ try{ const m=JSON.parse(localStorage.getItem(ENGINE_VERIFIED_KEY)||'{}'); if(ok)m[which]=1; else delete m[which]; localStorage.setItem(ENGINE_VERIFIED_KEY,JSON.stringify(m)); }catch{} }
async function engineFilesCached(which){
  if(!('caches' in window)) return false;
  const c=await caches.open('engines-v1');
  for(const [url,size] of DL_MANIFESTS[which]){
    const hit=await c.match(url); if(!hit) return false;
    const b=await hit.clone().arrayBuffer().catch(()=>null);
    /* exact-size only: a truncated file reused forever made Pyodide die
       with "Program terminated with exit(1)" on Fariss's phone */
    if(!b || b.byteLength<size*0.999 || b.byteLength>size*1.02) return false;
  }
  return true;
}
async function purgeEngineCache(which){
  if(!('caches' in window)) return;
  const c=await caches.open('engines-v1');
  for(const [url] of DL_MANIFESTS[which]) await c.delete(url).catch(()=>{});
}
/* Pyodide mirrors: if jsDelivr fails on Fariss's network, fall back.
   Files are always stored under the primary URL so Pyodide's indexURL
   finds them in cache offline. */
const PY_MIRRORS=[PYODIDE_BASE,'https://unpkg.com/pyodide@0.26.4/','https://cdn.jsdelivr.net/npm/pyodide@0.26.4/'];
function engineFileSources(which,url){
  if(which==='py' && url.startsWith(PYODIDE_BASE))
    return PY_MIRRORS.map(b=>b+url.slice(PYODIDE_BASE.length));
  return [url];
}
function mimeFor(url){ if(url.endsWith('.js'))return 'text/javascript'; if(url.endsWith('.wasm'))return 'application/wasm'; if(url.endsWith('.json'))return 'application/json'; if(url.endsWith('.zip'))return 'application/zip'; return 'application/octet-stream'; }
async function downloadEngineFiles(which, force){
  const files=DL_MANIFESTS[which], total=files.reduce((a,f)=>a+f[1],0);
  const d=dlState[which]={phase:'downloading',got:0,total,speed:0,eta:null,ctrl:null,cancelled:false};
  paintDl(which);
  try{ if(navigator.storage&&navigator.storage.persist) await navigator.storage.persist(); }catch{}
  const cache=('caches' in window)?await caches.open('engines-v1'):null;
  const t0=performance.now(); let lastPaint=0, baseGot=0;
  for(const [url,size] of files){
    if(cache && !force){ const hit=await cache.match(url); if(hit){ const b=await hit.clone().arrayBuffer().catch(()=>null);
      /* Reuse only an exact-size copy; partial/corrupt is re-downloaded. */
      if(b && b.byteLength>=size*0.999 && b.byteLength<=size*1.02){ baseGot+=size; d.got=baseGot; paintDl(which); continue; }
      await cache.delete(url); } }
    const sources=engineFileSources(which,url);
    let lastErr=null, done=false;
    for(let si=0; si<sources.length && !done; si++){
      const attempts = si===0 ? 2 : 1;
      for(let attempt=1; attempt<=attempts && !done; attempt++){
        try{
          d.ctrl=new AbortController();
          const res=await fetch(sources[si],{signal:d.ctrl.signal,cache:'no-store'});
          if(!res.ok) throw new Error('HTTP '+res.status+' '+url.split('/').pop());
          const chunks=[]; let got=0;
          if(res.body&&res.body.getReader){
            const reader=res.body.getReader();
            for(;;){
              /* stall guard: 45s with no bytes = dead connection, retry/mirror */
              const {done:fin,value}=await Promise.race([
                reader.read(),
                new Promise((_,rej)=>setTimeout(()=>{ try{d.ctrl.abort();}catch{} rej(new Error('download stalled: '+url.split('/').pop())); },45000))
              ]);
              if(fin)break;
              chunks.push(value); got+=value.length; d.got=baseGot+got;
              const el=(performance.now()-t0)/1000;
              if(el>0.3){ d.speed=d.got/el; d.eta=d.speed>0?Math.max(0,(d.total-d.got)/d.speed):null; }
              if(performance.now()-lastPaint>200){ lastPaint=performance.now(); paintDl(which); }
            }
          } else { const buf=await res.arrayBuffer(); chunks.push(new Uint8Array(buf)); got=buf.byteLength; d.got=baseGot+got; }
          /* strict: truncated files are rejected, never cached (exit(1) cause).
             Mirror copies may differ slightly, prepare step verifies them. */
          const minOk = si===0 ? size*0.999 : size*0.9;
          if(got<minOk) throw new Error('incomplete download: '+url.split('/').pop()+' '+got+'/'+size);
          if(cache){
            /* fetch() already decompressed the body: storing it with the original
               Content-Encoding: gzip header makes later loads fail ("Failed to fetch").
               Store plain bytes with a clean Content-Type only, under primary URL. */
            await cache.put(url,new Response(new Blob(chunks),{headers:{'Content-Type':mimeFor(url)}}));
            if(!(await cache.match(url))) throw new Error('cache store failed: '+url.split('/').pop());
          }
          done=true;
        }catch(e){ lastErr=e; d.got=baseGot; paintDl(which);
          if(d.cancelled) throw e;
          if(attempt<attempts || si<sources.length-1) await new Promise(r=>setTimeout(r,600*attempt)); }
      }
    }
    if(!done) throw lastErr||new Error('download failed: '+url.split('/').pop());
    baseGot+=size; d.got=baseGot; paintDl(which);
  }
  d.got=d.total; d.phase='preparing'; paintDl(which);
}

let state = load() || { files: { ...TEMPLATES }, active: 'main.py', open: ['main.py', 'main.cpp', 'Program.cs'], theme: 'midnight', lang: 'ar', font: 15, recent: [], project: '' };
state.recent = state.recent || [];
let pyodide = null, pyodideLoading = null, errorLine = 0;
/* Chunked storage: meta + per-file 256KB chunks, so 100k+ line files never
   JSON-stringify the whole project on a keystroke. Debounced 400ms. */
const CHUNK = 262144;
function load() {
  try {
    const meta = JSON.parse(localStorage.getItem('code-editor-v2'));
    if (meta && meta.names) {
      const files = {};
      for (const n of meta.names) {
        let t = ''; const cnt = meta.chunks[n] || 0;
        for (let i = 0; i < cnt; i++) t += localStorage.getItem('ce2:' + n + ':' + i) || '';
        files[n] = t;
      }
      return { files, active: meta.active, open: meta.open, theme: meta.theme, lang: meta.lang, font: meta.font, recent: meta.recent || [], project: meta.project || '' };
    }
    return JSON.parse(localStorage.getItem('code-editor-v1'));
  } catch { return null; }
}
let saveTimer = 0; const dirtyFiles = new Set();
let _win = null; /* huge-file window: textarea holds 500 lines, _lines holds all */
function materialize() { if (_win) { state.files[state.active] = _lines.join('\n'); _linesFor = state.files[state.active]; } }
function saveNow() {
  clearTimeout(saveTimer); saveTimer = 0; materialize();
  try {
    const names = Object.keys(state.files), chunks = {};
    const prev = JSON.parse(localStorage.getItem('code-editor-v2') || '{"chunks":{}}');
    for (const n of names) {
      const t = state.files[n], cnt = Math.max(1, Math.ceil(t.length / CHUNK));
      chunks[n] = cnt;
      if (dirtyFiles.has(n) || prev.chunks[n] !== cnt)
        for (let i = 0; i < cnt; i++) localStorage.setItem('ce2:' + n + ':' + i, t.slice(i * CHUNK, (i + 1) * CHUNK));
      for (let i = cnt; i < (prev.chunks[n] || 0); i++) localStorage.removeItem('ce2:' + n + ':' + i);
    }
    for (const n of Object.keys(prev.chunks || {})) if (!(n in chunks))
      for (let i = 0; i < prev.chunks[n]; i++) localStorage.removeItem('ce2:' + n + ':' + i);
    localStorage.setItem('code-editor-v2', JSON.stringify({ names, chunks, active: state.active, open: state.open, theme: state.theme, lang: state.lang, font: state.font, recent: state.recent || [], project: state.project || '' }));
    localStorage.removeItem('code-editor-v1');
    dirtyFiles.clear();
    $('saveBadge').textContent = state.lang === 'ar' ? '✓ محفوظ تلقائيًا' : '✓ autosaved';
  } catch (e) { $('saveBadge').textContent = '⚠ ' + e.message; }
}
function save(file) { if (file) dirtyFiles.add(file); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
window.addEventListener('beforeunload', saveNow);
function ext(name) { return (name.split('.').pop() || '').toLowerCase(); }
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function highlight(code, e) {
  const kw = KEYWORDS[e === 'cc' || e === 'cxx' ? 'cpp' : e] || [];
  const strings = [];
  let s = esc(code).replace(/"/g, '&quot;');
  s = s.replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;|'(?:[^'\\]|\\.)*')/g, m => { strings.push(m); return '\uE000' + String.fromCharCode(0xE100 + strings.length - 1) + '\uE001'; });
  s = s.replace(/(\/\/[^\n]*|#[^\n]*)/g, '\u0001$1\u0002');
  if (kw.length) s = s.replace(new RegExp('\\b(' + kw.join('|') + ')\\b', 'g'), '<span class="tok-kw">$1</span>');
  s = s.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
  s = s.replace(/\u0001([^\u0002]*)\u0002/g, '<span class="tok-com">$1</span>');
  s = s.replace(/\uE000([\uE100-\uE1FF])\uE001/g, (m, ch) => '<span class="tok-str">' + strings[ch.charCodeAt(0) - 0xE100] + '</span>');
  return s + '\n';
}
function render() {
  document.body.dataset.theme = state.theme; $('themeSel').value = state.theme;
  document.documentElement.style.setProperty('--fs', state.font + 'px');
  const ar = state.lang === 'ar';
  document.documentElement.lang = state.lang; document.documentElement.dir = ar ? 'rtl' : 'ltr';
  $('btnLang').textContent = ar ? 'EN' : 'عربي';
  const eh=$('btnEditorHome'); if(eh) eh.textContent = ar ? '✎ محرر' : '✎ Editor';
  $('appTitle').textContent = ar ? 'محرر الأكواد' : 'Code Editor';
  $('appSub').textContent = ar ? 'أوفلاين كامل بعد أول تحميل' : 'Fully offline after first load';
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const m = { run: ['تشغيل', 'Run'], files: ['الملفات', 'Files'], engines: ['⚙ أوفلاين ومحركات · Offline & Engines', '⚙ Offline & Engines'], format: ['تنسيق', 'Format'], search: ['بحث', 'Search'], complete: ['إكمال', 'Complete'], preview: ['معاينة', 'Preview'], output: ['الإخراج', 'Output'], stdin: ['الإدخال (stdin)', 'Input (stdin)'] };
    if (m[el.dataset.i18n]) el.textContent = m[el.dataset.i18n][ar ? 0 : 1];
  });
  const sig = Object.keys(state.files).sort().join('|') + '#' + state.open.join('|') + '#' + state.active;
  if (sig !== render._sig) { render._sig = sig;
    $('fileList').innerHTML = Object.keys(state.files).sort().map(n =>
      `<li class="${n === state.active ? 'active' : ''}" data-file="${esc(n)}"><span>${esc(n)}</span><button class="del" data-del="${esc(n)}" title="delete">✕</button></li>`).join('');
    $('tabs').innerHTML = state.open.map(n => `<button class="tab ${n === state.active ? 'active' : ''}" data-tab="${esc(n)}">${esc(n)}</button>`).join('');
  }
  materialize();
  const code = state.files[state.active] ?? '';
  _linesFor = code; _lines = code.split('\n');
  if (_lines.length > 3000) {
    _win = { start: 0, count: Math.min(500, _lines.length) };
    $('editor').value = _lines.slice(0, _win.count).join('\n');
    $('editor').scrollTop = 0;
  } else {
    _win = null;
    if ($('editor').value !== code) $('editor').value = code;
  }
  syncEditor();
  $('langBadge').textContent = (LANGS[ext(state.active)] || 'Text') + ' · ' + state.active;
  $('netBadge').textContent = navigator.onLine ? (ar ? '● متصل' : '● online') : (ar ? '● أوفلاين' : '● offline');
  document.querySelectorAll('#langChips [data-open]').forEach(b=>b.classList.toggle('active',ext(b.dataset.open)===ext(state.active)));
  const df=$('drawerFile'), dl=$('drawerLine');
  if(df) df.textContent = (state.project ? state.project + ' / ' : '') + state.active;
  if(dl) dl.textContent = 'Line: 1/' + _lines.length + ' · ' + (LANGS[ext(state.active)] || 'Text');
  document.querySelectorAll('[data-theme-set]').forEach(b => b.classList.toggle('active', b.dataset.themeSet === state.theme));
  const fv = $('fontVal'); if (fv) fv.textContent = state.font;
  const lv = $('langVal'); if (lv) lv.textContent = ar ? 'عربي' : 'EN';
  const an = $('aboutNet'); if (an) an.textContent = navigator.onLine ? '● متصل' : '● أوفلاين';
  renderRecent();
  save();
}
let _lines = [], _linesFor = null, _syncQueued = false;
function syncEditor() {
  const ta = $('editor');
  if (!_win && ta.value !== _linesFor) { _linesFor = ta.value; _lines = ta.value.split('\n'); }
  const lh = state.font * 1.55, st = ta.scrollTop, sl = ta.scrollLeft;
  const base = _win ? _win.start : 0;
  const start = base + Math.max(0, Math.floor((st - 14) / lh) - 6);
  const count = Math.ceil(ta.clientHeight / lh) + 14;
  const slice = _lines.slice(start, start + count);
  const lines = highlight(slice.join('\n'), ext(state.active)).split('\n');
  const ei = errorLine - 1 - start;
  if (ei >= 0 && lines[ei] !== undefined) lines[ei] = '<span class="err-line">' + (lines[ei] || ' ') + '</span>';
  const hc = $('highlight').querySelector('code');
  hc.innerHTML = lines.join('\n');
  hc.style.transform = 'translate(' + (-sl) + 'px,' + ((start - base) * lh - st) + 'px)';
  let nums = '';
  for (let i = 0; i < slice.length; i++) { const n = start + i + 1; nums += (n === errorLine ? '<span class="err-num">●' + n + '</span>' : n) + '\n'; }
  const ln = $('lineNums');
  ln.innerHTML = '<span style="transform:translateY(' + ((start - base) * lh - st) + 'px)">' + nums + '</span>';
}
function queueSync() { if (!_syncQueued) { _syncQueued = true; requestAnimationFrame(() => { _syncQueued = false; syncEditor(); }); } }
function openFile(name) {
  if (!(name in state.files)) return;
  state.recent = [name, ...(state.recent || []).filter(x => x !== name)].slice(0, 8);
  state.active = name; if (!state.open.includes(name)) state.open.push(name); clearError(); render(); if (window.innerWidth <= 760) setPanel('editor'); $('editor').focus();
}
async function renderEngines() {
  const ar = state.lang === 'ar';
  const ready = {};
  for (const w of ['py','cpp','cs']) {
    const err = dlState[w] && dlState[w].phase === 'error';
    ready[w] = !err && engineVerified(w) && await engineFilesCached(w).catch(() => false);
    if (!ready[w] && engineVerified(w) && !err) setEngineVerified(w, false);
  }
  const note = w => ready[w] ? (ar ? '✓ جاهز أوفلاين' : '✓ offline ready')
    : (dlState[w] && dlState[w].phase === 'error' ? (ar ? 'غير جاهز — أعد المحاولة' : 'not ready — retry')
    : (ar ? 'نزّل مرة واحدة ثم أوفلاين · خفيف مضمّن احتياطيًا' : 'download once, then offline · light fallback bundled'));
  const rows = [
    ['Python (CPython كامل · Pyodide)', SIZES.python, note('py'), 'py'],
    ['C++ (Clang حقيقي · C++20)', SIZES.cpp, note('cpp'), 'cpp'],
    ['C# (Roslyn حقيقي · .NET WASM)', SIZES.csharp, note('cs'), 'cs'],
    ['JavaScript / HTML', '0 MiB', ar ? '✓ أوفلاين' : '✓ offline', '']
  ];
  $('engines').innerHTML = rows.map(r => `<div class="engine"><b>${r[0]}</b><small>${r[1]} · ${r[2]}</small>${r[3] ? `<button data-dl="${r[3]}" ${(dlState[r[3]]&&(dlState[r[3]].phase==='downloading'||dlState[r[3]].phase==='preparing'))?'disabled':''}>⬇ ${ar ? 'تنزيل وتجهيز' : 'Download & prepare'} (${r[1]})</button><div data-dlbox="${r[3]}">${dlHTML(r[3])}</div>` : ''}</div>`).join('');
  $('sizeHint').textContent = ar
    ? 'نزّل كل لغة براها حسب نتك. المجموع لو نزّلت الكل ≈49.5 MiB مرة واحدة، وبعدها وضع الطيران. بدون تنزيل، C++ وC# يشتغلوا فوريًا بالمفسر الخفيف المضمّن.'
    : 'Download each language separately. All together ≈49.5 MiB once, then airplane mode. Without downloading, C++/C# run instantly with the bundled light interpreters.';
  bindDlButtons();
}
function parseErrorLine(msg) {
  const text = String(msg || '');
  const files = [...text.matchAll(/File "[^"]*", line (\d+)/g)];
  if (files.length) return parseInt(files[files.length - 1][1], 10);
  const pats = [/SyntaxError line (\d+)/, /\((\d+),\d+\)\s*:\s*(?:error|warning)/i,
    /\.\w+:(\d+)(?::\d+)?:?\s*(?:error|fatal)/i, /<anonymous>:(\d+)/,
    /\bline (\d+)\b/i, /:(\d+):\d+:/];
  for (const re of pats) { const m = text.match(re); if (m) return parseInt(m[1], 10); }
  return 0;
}
function locateErrorLine(msg, code, e) {
  const lines = String(code || '').split('\n');
  const text = String(msg || '');
  /* Undefined name: point at its use in the source (exact for C++/C#/JS). */
  const undef = text.match(/(?:ReferenceError:\s*)?([A-Za-z_]\w*) is not defined/) ||
    text.match(/name '([A-Za-z_]\w*)' is not defined/);
  if (undef) {
    const re = new RegExp('\\b' + undef[1] + '\\b');
    const i = lines.findIndex(l => re.test(l) && !new RegExp('^\\s*(?:int|double|float|char|bool|string|var|let|const|long|auto)\\s+' + undef[1] + '\\b').test(l));
    if (i >= 0) return i + 1;
  }
  const parsed = parseErrorLine(text);
  if (parsed && parsed <= lines.length) return parsed;
  /* Unbalanced { } ( ) [ ] — first unmatched opener / bad closer. */
  if (true) { /* always check balance: unbalanced errors often carry no line */
    const stack = [], pairs = { '}': '{', ')': '(', ']': '[' };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '').replace(/\/\/.*$/, '');
      for (const c of l) {
        if ('{(['.includes(c)) stack.push([c, i + 1]);
        else if ('})]'.includes(c)) {
          if (!stack.length || stack[stack.length - 1][0] !== pairs[c]) return i + 1;
          stack.pop();
        }
      }
    }
    if (stack.length) return stack[0][1];
  }
  /* Missing semicolon / colon heuristics — only used after a real error. */
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (!l || l.startsWith('//') || l.startsWith('#')) continue;
    if (e === 'py') {
      if (/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(l) && !l.endsWith(':')) return i + 1;
    } else if (['cpp','cc','cxx','cs','js'].includes(e)) {
      if (/^(cout|cin|Console\.|return\b|printf\s*\(|console\.)/.test(l) && !/[;{}]$/.test(l)) return i + 1;
      if (/^(int|double|float|char|bool|string|long|var|let|const|auto)\b[^=;{}]*=[^;{}]+$/.test(l)) return i + 1;
    }
  }
  const pos = text.match(/position (\d+)/i);
  if (pos) return String(code).slice(0, +pos[1]).split('\n').length;
  /* Fariss rule: Error ALWAYS names + highlights a line, no exception.
     Point at the most likely culprit for common runtime errors. */
  const find = re => { const i = lines.findIndex(l => re.test(l)); return i >= 0 ? i + 1 : 0; };
  let hit = 0;
  if (/zero|divide|division/i.test(text)) hit = find(/[/%]/);
  else if (/timeout|too long/i.test(text)) hit = find(/\b(while|for)\b/);
  else if (/Main/.test(text)) hit = find(/\bclass\b/) || 1;
  else if (/FormatException|Parse|invalid.*(integer|number)|ValueError/i.test(text)) hit = find(/Parse|ReadLine|input\s*\(|cin/);
  else if (/index|out of range|bounds/i.test(text)) hit = find(/\[[^\]]+\]/);
  else if (/null|None|undefined/i.test(text)) hit = find(/\w+\s*\.|\w+\s*\[/);
  if (hit) return hit;
  const quoted = [...text.matchAll(/['"`]([A-Za-z_]\w*)['"`]/g)].map(m => m[1]);
  for (const q of quoted) { hit = find(new RegExp('\\b' + q + '\\b')); if (hit) return hit; }
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i].trim()) return i + 1;
  return 1;
}
function clearError() {
  errorLine = 0;
  const b = $('errorBanner'); if (b) { b.hidden = true; b.textContent = ''; }
}
function markErrorLine(msg, code, e) {
  errorLine = locateErrorLine(msg, code || state.files[state.active] || '', e || ext(state.active));
  if (!errorLine) { syncEditor(); return msg; }
  const lh = state.font * 1.55;
  if (_win && (errorLine - 1 < _win.start || errorLine - 1 >= _win.start + _win.count)) {
    _win = { start: Math.max(0, Math.min(_lines.length - 500, errorLine - 10)), count: 500 };
    $('editor').value = _lines.slice(_win.start, _win.start + _win.count).join('\n');
  }
  $('editor').scrollTop = Math.max(0, (errorLine - 3 - (_win ? _win.start : 0)) * lh);
  syncEditor();
  return msg;
}
/* Fariss rule: on error NEVER go to the black screen. Stay in the editor,
   show Error instantly and highlight the wrong line in red. */
function showError(msg, code, e) {
  $('consolePane').hidden = true;
  setPanel('editor');
  const clean = String(msg || 'Unknown error').split('\n').filter(l => !/^\s+at\s/.test(l)).join('\n').trim();
  markErrorLine(clean, code, e);
  const ar = state.lang === 'ar';
  const head = '⛔ Error — ' + (ar ? 'خطأ في السطر ' : 'error on line ') + (errorLine || 1);
  const banner = $('errorBanner');
  if (banner) { banner.textContent = head + '\n' + clean; banner.hidden = false; }
  out(head + '\n' + clean, true);
  const ta = $('editor');
  try { ta.focus({ preventScroll: true }); } catch (_) {}
  if (errorLine) {
    const local = errorLine - 1 - (_win ? _win.start : 0);
    const ls = ta.value.split('\n');
    if (local >= 0 && local < ls.length) {
      let at = 0; for (let i = 0; i < local; i++) at += ls[i].length + 1;
      try { ta.setSelectionRange(at, at + ls[local].length); } catch (_) {}
    }
  }
}
function out(text, err) { const o = $('output'); o.textContent = text; o.className = err ? 'err' : ''; const co = $('consoleOutput'); if (co) { co.textContent = text; co.className = err ? 'err' : ''; } }
function openConsole() {
  $('consolePane').hidden = false;
}
function closeConsole() { $('consolePane').hidden = true; setPanel('editor'); $('editor').focus(); }
async function ensurePython(manual) {
  if (pyodide) return pyodide;
  if (pyodideLoading) return pyodideLoading;
  out((state.lang === 'ar' ? 'جارٍ تحميل محرك Python (' + SIZES.python + ' أول مرة، ثم أوفلاين)…' : 'Loading Python engine (' + SIZES.python + ' first time, then offline)…'));
  pyodideLoading = (async () => {
    if (!window.loadPyodide) await new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = PYODIDE_BASE + 'pyodide.js';
      const timer = setTimeout(() => { s.remove(); rej(new Error('Python engine load timed out')); }, 60000);
      s.onload = () => { clearTimeout(timer); res(); };
      s.onerror = () => { clearTimeout(timer); s.remove(); rej(new Error('Python engine not downloaded yet — connect once to download ' + SIZES.python)); };
      document.head.appendChild(s);
    });
    pyodide = await Promise.race([
      window.loadPyodide({ indexURL: PYODIDE_BASE }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Python engine prepare timed out')), 180000))
    ]);
    renderEngines();
    return pyodide;
  })();
  try { return await pyodideLoading; } finally { pyodideLoading = null; }
}

let playpadScriptLoading = null; const playpadEls = {};
function loadPlaypadScript() {
  if (customElements.get('code-playpad')) return Promise.resolve();
  if (playpadScriptLoading) return playpadScriptLoading;
  playpadScriptLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.type = 'module'; s.src = PLAYPAD;
    s.onload = () => customElements.whenDefined('code-playpad').then(resolve, reject);
    s.onerror = () => { playpadScriptLoading = null; const e = new Error('full engine not downloaded yet — connect once to download it'); e.code = 'NOT_DOWNLOADED'; reject(e); };
    document.head.appendChild(s);
  });
  return playpadScriptLoading;
}
async function ensurePlaypad(lang) {
  await loadPlaypadScript();
  if (!playpadEls[lang]) {
    const el = document.createElement('code-playpad');
    el.setAttribute('language', lang);
    el.setAttribute('entry', lang === 'csharp' ? 'Program.cs' : 'main.cpp');
    el.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:200px;visibility:hidden';
    document.body.appendChild(el);
    playpadEls[lang] = el;
  }
  return playpadEls[lang];
}
async function runFull(lang, code, input) {
  const el = await ensurePlaypad(lang);
  const entry = lang === 'csharp' ? 'Program.cs' : 'main.cpp';
  el.files = { [entry]: code }; /* replace whole project: no stray main.cpp in a C# project */
  el.entry = entry; el.stdin = input;
  const r = await el.run();
  if (!r) throw new Error('no result from full engine');
  const text = (r.stdout || '') + (r.stderr ? (r.stdout ? '\n' : '') + r.stderr : '') + (r.hint ? '\n' + r.hint : '');
  if (r.failed) throw new Error(text || 'compile/run failed');
  return text;
}
async function prepareEngine(which) {
  const ar = state.lang === 'ar';
  if (dlState[which] && (dlState[which].phase==='downloading'||dlState[which].phase==='preparing')) return;
  /* no navigator.onLine hard gate: it lies on some phones, and a fully
     cached engine must prepare offline; fetch failure reports honestly */
  /* Immediate visible feedback before any network work */
  dlState[which]={phase:'downloading',got:0,total:DL_MANIFESTS[which].reduce((a,f)=>a+f[1],0),speed:0,eta:null,ctrl:null};
  paintDl(which);
  out(ar?'⬇ جاري التنزيل… تابع الشريط في لوحة المحركات':'⬇ Downloading… watch the bar in Engines');
  try {
    await downloadEngineFiles(which);
    let msg;
    const doPrepare = async () => {
      if (which === 'py') { await ensurePython(true); return ar?'Python الكامل جاهز أوفلاين':'Full Python ready offline'; }
      if (which === 'cpp') { await runFull('cpp', '#include <iostream>\nint main(){std::cout<<"ok";}', ''); return ar?'C++ Clang جاهز أوفلاين':'C++ Clang ready offline'; }
      await runFull('csharp', 'using System; class P{static void Main(){Console.WriteLine("ok");}}', '');
      return ar?'C# Roslyn جاهز أوفلاين':'C# Roslyn ready offline';
    };
    try { msg = await doPrepare(); }
    catch (prepErr) {
      /* Pyodide exit(1) = corrupt cached files: purge everything, force a
         fresh download (mirrors included) and prepare once more. */
      if (which !== 'py' || (dlState[which] && dlState[which].cancelled)) throw prepErr;
      pyodide = null;
      await purgeEngineCache('py');
      await downloadEngineFiles('py', true);
      msg = await doPrepare();
    }
    setEngineVerified(which,true);
    dlState[which]={phase:'done',msg};
    paintDl(which); out('✓ '+msg);
    setTimeout(()=>renderEngines(),400);
  } catch (e) {
    const cancelled = (dlState[which] && dlState[which].cancelled) || (e && e.name==='AbortError' && dlState[which] && dlState[which].cancelled);
    setEngineVerified(which,false);
    dlState[which]={phase:'error',msg:cancelled?(ar?'اتلغى التنزيل':'Download cancelled'):((ar?'فشل التنزيل: ':'Download failed: ')+String(e&&e.message||e))};
    renderEngines(); out(dlState[which].msg,true);
  }
}
const _light = {};
function ensureLight(src, globalName) {
  if (window[globalName]) return Promise.resolve();
  if (!_light[src]) _light[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src;
    s.onload = res; s.onerror = () => rej(new Error('light engine missing: ' + src));
    document.head.appendChild(s);
  });
  return _light[src];
}
/* RUN must be instant: light interpreter first. The full Clang/Roslyn
   toolchain (tens of MiB + WASM compile) is only used when it was already
   downloaded in Settings AND the light interpreter cannot run the code.
   Never download/prepare a heavy engine during RUN. */
async function fullEngineCached(which) {
  try {
    if (!('caches' in window)) return false;
    const c = await caches.open('engines-v1');
    const probe = which === 'cpp' ? CPP_BASE + 'clang.wasm' : CS_BASE + 'refs.pack';
    return !!(await c.match(probe));
  } catch { return false; }
}
/* Instant: CppMini/CSharpMini are already loaded with the page (cpp.js ~8KB
   gzip, csharp.js ~3KB) — RUN never downloads or parses the 620KB JSCPP.
   JSCPP is only a fallback for constructs outside the instant subset. */
function runCppInstant(code, input) { return window.CppMini.run(code, input); }
function runCsInstant(code, input) { return window.CSharpMini.run(code, input); }
async function run() {
  materialize();
  const name = state.active, code = _win ? state.files[name] : $('editor').value, input = $('stdin').value, e = ext(name);
  state.files[name] = code; dirtyFiles.add(name);
  clearError(); syncEditor();
  $('btnRun').disabled = true; const fab=$('btnRunFab'); if(fab)fab.disabled=true; const t0 = performance.now(); out(''); /* black screen only after success */
  try {
    let result = '';
    if (e === 'py') {
      result = window.PythonMini.run(code, input); /* instant: RUN never loads Pyodide */
    } else if (e === 'cpp' || e === 'cc' || e === 'cxx') {
      result = runCppInstant(code, input); /* instant: RUN never loads Clang/JSCPP */
    } else if (e === 'cs') {
      result = runCsInstant(code, input); /* instant: RUN never loads Roslyn */
    } else if (e === 'js') {
      const sl = jsSyntaxLine(code); /* synchronous: Error in the same tick as RUN */
      if (sl) throw new Error('SyntaxError line ' + sl);
      result = await runJS(code, input);
    } else if (e === 'html') {
      const he = htmlSyntaxError(code);
      if (he) throw new Error('HTML syntax error: ' + he.msg + ' line ' + he.line);
      showPreview(); result = state.lang === 'ar' ? 'المعاينة مفتوحة ✓' : 'Preview open ✓';
    } else if (e === 'json') {
      result = JSON.stringify(JSON.parse(code), null, 2);
    } else {
      result = code;
    }
    if (e !== 'html') openConsole();
    out(((result||'').replace(/\n?$/,'') ? (result.replace(/\n?$/,'')+'\n') : '') + '[Program finished]');
  } catch (err) {
    let msg = String(err && err.message || err);
    if (/must return a value/.test(msg)) msg += state.lang === 'ar' ? '\nتلميح: أضف return 0; في نهاية main()' : '\nHint: add return 0; at the end of main()';
    if (/not in instant subset|outside instant subset/.test(msg)) msg += state.lang === 'ar' ? '\nالكود خارج المجموعة الفورية — المحرك الكامل من الإعدادات فقط، وRUN ما بينزّل شيء.' : '\nOutside instant subset — full engine only from Settings; RUN downloads nothing.';
    showError(msg, code, e); /* stay in editor: Error + red line, no black screen */
  } finally {
    $('btnRun').disabled = false; const fab=$('btnRunFab'); if(fab)fab.disabled=false;
    $('runInfo').textContent = Math.round(performance.now() - t0) + ' ms'; save();
  }
}

function balanceErrorLine(code) {
  const src = String(code).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    m => m.replace(/[^\n]/g, ' '));
  const stack = [], pairs = { '}': '{', ')': '(', ']': '[' };
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++)
    for (const c of lines[i]) {
      if ('([{'.includes(c)) stack.push([c, i + 1]);
      else if ('})]'.includes(c)) {
        const top = stack.pop();
        if (!top || top[0] !== pairs[c]) return i + 1;
      }
    }
  return stack.length ? stack[0][1] : 0;
}
/* HTML syntax gate: mismatched/unclosed tags = Error with exact line,
   no preview. Void and optional-close tags are not false positives. */
function htmlSyntaxError(code) {
  const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  const OPTIONAL = new Set(['html','head','body','p','li','dt','dd','tr','td','th','thead','tbody','tfoot','option','optgroup']);
  const src = String(code)
    .replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, m => m.replace(/[^\n]/g, ' '));
  const stack = [];
  const re = /<(\/?)([A-Za-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(src))) {
    const line = src.slice(0, m.index).split('\n').length;
    const tag = m[2].toLowerCase();
    if (VOID.has(tag) || m[4] === '/') continue;
    if (!m[1]) { stack.push([tag, line]); continue; }
    if (stack.length && stack[stack.length - 1][0] === tag) { stack.pop(); continue; }
    const idx = stack.map(x => x[0]).lastIndexOf(tag);
    if (idx < 0) return { line, msg: 'unexpected closing tag </' + tag + '>' };
    const unclosed = stack.slice(idx + 1).filter(x => !OPTIONAL.has(x[0]));
    if (unclosed.length) return { line: unclosed[0][1], msg: 'unclosed tag <' + unclosed[0][0] + '>' };
    stack.length = idx;
  }
  const unclosed = stack.filter(x => !OPTIONAL.has(x[0]));
  if (unclosed.length) return { line: unclosed[0][1], msg: 'unclosed tag <' + unclosed[0][0] + '>' };
  return null;
}
function jsSyntaxLine(code) {
  /* Instant: ONE parse only. The old per-line re-parse was O(n^2) and froze
     Error for a minute on long code. Line comes from the stack / heuristics. */
  try { new Function(code); return 0; } catch (e) {
    /* Fast obvious-syntax scan (stack line is unreliable for Function). */
    const ls = String(code).split('\n');
    for (let i = 0; i < ls.length; i++)
      if (/=\s*[;)\]}]|\(\s*;|,\s*\)|\(\s*,|\b(?:let|const|var)\s*;|[+\-*\/%]\s*[;)\]]/.test(ls[i])) return i + 1;
    const bal = balanceErrorLine(code); if (bal) return bal;
    const m = String(e && e.stack || '').match(/<anonymous>:(\d+):\d+/);
    if (m) return Math.max(1, parseInt(m[1], 10) - 2); /* Function wrapper adds 2 lines */
    return locateErrorLine('SyntaxError ' + (e && e.message || ''), code, 'js') || 1;
  }
}
function runJS(code, input) {
  const sl = jsSyntaxLine(code);
  if (sl) return Promise.reject(new Error('SyntaxError line ' + sl));
  return new Promise((resolve, reject) => {
    const workerSrc = `let __out='';const console={log:(...a)=>{__out+=a.map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(' ')+'\\n'},error:(...a)=>{__out+=a.join(' ')+'\\n'}};const __input=${JSON.stringify(input)};onmessage=()=>{try{eval(${JSON.stringify(code)});postMessage({ok:true,out:__out})}catch(e){postMessage({ok:false,out:__out+e.message+'\\n'+(e.stack||'')})}}`;
    const w = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })));
    const timer = setTimeout(() => { w.terminate(); reject(new Error('Timeout 3s')); }, 3000);
    w.onmessage = ev => { clearTimeout(timer); w.terminate(); ev.data.ok ? resolve(ev.data.out) : reject(new Error(ev.data.out)); };
    w.onerror = ev => { clearTimeout(timer); w.terminate(); reject(new Error(ev.message)); };
    w.postMessage(1);
  });
}
function showPreview() {
  const ar = state.lang === 'ar';
  materialize(); if (!_win) state.files[state.active] = $('editor').value; save();
  let html = ext(state.active) === 'html' ? $('editor').value : (state.files['index.html'] || '');
  if (html.trim()) {
    html = html.replace(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/gi, (m, f) => state.files[f] ? '<style>\n' + state.files[f] + '\n</style>' : m);
    html = html.replace(/<script[^>]+src=["']([^"']+\.js)["'][^>]*><\/script>/gi, (m, f) => state.files[f] ? '<script>\n' + state.files[f].replace(/<\/script/gi, '<\\/script') + '\n</' + 'script>' : m);
    if (!/<meta[^>]+viewport/i.test(html)) html = html.replace(/<head([^>]*)>/i, '<head$1><meta name="viewport" content="width=device-width,initial-scale=1">');
  }
  if (!html.trim()) html = '<!doctype html><html lang="' + (ar ? 'ar' : 'en') + '" dir="' + (ar ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,sans-serif;background:#f4f7ff;color:#182040;text-align:center;padding:48px 20px;line-height:1.8}h1{color:#5b4bff}</style></head><body><h1>' + (ar ? 'المعاينة فاضية' : 'Preview is empty') + '</h1><p>' + (ar ? 'اكتب كود HTML في ملف index.html ثم اضغط معاينة. ارجع للمحرر بزر «رجوع للمحرر» فوق.' : 'Write HTML in index.html, then press Preview. Use the back button above to return to the editor.') + '</p></body></html>';
  $('btnPreviewClose').textContent = ar ? '✕ رجوع للمحرر' : '✕ Back to editor';
  $('previewPane').hidden = false;
  $('previewFrame').srcdoc = html;
  setPanel('preview');
}
function setPanel(name) {
  document.body.dataset.panel = name;
  document.querySelectorAll('#mobileNav button').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
  const eh = $('btnEditorHome'); if (eh) eh.classList.toggle('active', name === 'editor');
  if (name !== 'preview') $('previewPane').hidden = true;
  const bd = $('drawerBackdrop'); if (bd) bd.hidden = !(name === 'files' || name === 'engines');
  /* Fariss: RUN button never shows on the settings screen */
  const fab = $('btnRunFab'); if (fab) fab.hidden = name !== 'editor';
}
function formatCode() {
  if (_win) { out(state.lang === 'ar' ? 'ملف ضخم: التنسيق متوقف لحماية السرعة.' : 'Huge file: format disabled for speed.'); return; }
  const e = ext(state.active); let lines = $('editor').value.split('\n'), depth = 0;
  if (e === 'py') { out(state.lang === 'ar' ? 'تنسيق Python: المسافات جزء من اللغة، لم أغيّرها.' : 'Python indentation is syntax; left unchanged.'); return; }
  lines = lines.map(raw => {
    const t = raw.trim(); if (!t) return '';
    if (/^[})\]]/.test(t)) depth = Math.max(0, depth - 1);
    const line = '    '.repeat(depth) + t;
    if (/[{(\[]$/.test(t)) depth++;
    return line;
  });
  $('editor').value = lines.join('\n'); state.files[state.active] = $('editor').value; render();
}
function complete() {
  const ta = $('editor'), pos = ta.selectionStart;
  const before = ta.value.slice(0, pos), word = (before.match(/[\w]+$/) || [''])[0];
  const pool = [...new Set([...(KEYWORDS[ext(state.active)] || []), ...ta.value.match(/[A-Za-z_]\w{2,}/g) || []])];
  const hits = pool.filter(w => w.startsWith(word) && w !== word).slice(0, 8);
  const box = $('completeBox');
  if (!hits.length) { box.hidden = true; return; }
  box.innerHTML = hits.map(h => `<li>${esc(h)}</li>`).join('');
  box.hidden = false; box.style.left = '60px'; box.style.top = '50px';
  box.querySelectorAll('li').forEach(li => li.onclick = () => {
    ta.setRangeText(li.textContent, pos - word.length, pos, 'end');
    box.hidden = true; if (_win) { const wl = ta.value.split('\n'); _lines.splice(_win.start, _win.count, ...wl); _win.count = wl.length; queueSync(); save(state.active); } else { state.files[state.active] = ta.value; render(); } ta.focus();
  });
}
$('editor').addEventListener('input', () => {
  if (_win) {
    const wl = $('editor').value.split('\n');
    _lines.splice(_win.start, _win.count, ...wl); _win.count = wl.length;
  } else state.files[state.active] = $('editor').value;
  clearError(); queueSync(); save(state.active);
});
let _shifting = false;
function shiftWindow(delta) {
  if (!_win || _shifting) return;
  const ta = $('editor');
  const ns = Math.max(0, Math.min(_lines.length - 500, _win.start + delta));
  if (ns === _win.start) return;
  _shifting = true;
  const lh = state.font * 1.55, rel = ta.scrollTop - (ns - _win.start) * lh;
  _win = { start: ns, count: Math.min(500, _lines.length - ns) };
  ta.value = _lines.slice(ns, ns + _win.count).join('\n');
  ta.scrollTop = Math.max(0, rel);
  syncEditor(); _shifting = false;
}
$('editor').addEventListener('scroll', () => {
  queueSync();
  if (_win && !_shifting) {
    const ta = $('editor');
    if (ta.scrollTop > ta.scrollHeight - ta.clientHeight - 300 && _win.start + _win.count < _lines.length) shiftWindow(250);
    else if (ta.scrollTop < 300 && _win.start > 0) shiftWindow(-250);
  }
}, { passive: true });
$('editor').addEventListener('keydown', ev => {
  if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand('insertText', false, '    '); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); run(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === ' ') { ev.preventDefault(); complete(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); save(); }
  if (ev.key === 'Escape') $('completeBox').hidden = true;
});
document.addEventListener('click', ev => {
  const f = ev.target.closest('[data-file]'), t = ev.target.closest('[data-tab]'), d = ev.target.closest('[data-del]');
  if (d) { ev.stopPropagation(); const n = d.dataset.del; if (confirm('Delete ' + n + '?')) { delete state.files[n]; state.open = state.open.filter(x => x !== n); if (state.active === n) state.active = Object.keys(state.files)[0] || 'main.py'; if (!Object.keys(state.files).length) state.files = { ...TEMPLATES }; render(); } return; }
  if (f) openFile(f.dataset.file);
  if (t) openFile(t.dataset.tab);
});
$('btnRun').onclick = run;
$('btnRunFab').onclick = run;
$('btnConsoleBack').onclick = closeConsole;
function switchLanguage(target) {
  materialize(); if (!_win) state.files[state.active] = $('editor').value;
  const cur = state.active, curCode = state.files[cur] ?? '';
  const isNew = /^new\d*\./.test(cur);
  if (isNew || !curCode.trim()) {
    /* Fariss: new empty file stays empty on ANY language — convert the same
       file to that language, never resurrect old/template code. */
    const e = ext(target);
    if (ext(cur) === e) { setPanel('editor'); $('editor').focus({ preventScroll: true }); return; }
    let name = 'new.' + e, i = 1;
    while (name in state.files && name !== cur) name = 'new' + (i++) + '.' + e;
    delete state.files[cur];
    state.files[name] = curCode;
    state.open = state.open.map(x => x === cur ? name : x);
    if (!state.open.includes(name)) state.open.push(name);
    state.recent = [name, ...(state.recent || []).filter(x => x !== cur && x !== name)].slice(0, 8);
    state.active = name; dirtyFiles.add(name);
    clearError(); render(); setPanel('editor');
    $('editor').value = curCode; syncEditor();
    $('editor').focus({ preventScroll: true });
    toast(state.lang === 'ar' ? '📄 ملف جديد فاضي · ' + (LANGS[e] || e) : '📄 New empty file · ' + (LANGS[e] || e));
    return;
  }
  if (!(target in state.files)) { state.files[target] = ''; dirtyFiles.add(target); }
  openFile(target);
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => switchLanguage(b.dataset.open));
$('btnLang').onclick = () => { state.lang = state.lang === 'ar' ? 'en' : 'ar'; render(); };
$('themeSel').onchange = e => { state.theme = e.target.value; render(); };
$('btnFontPlus').onclick = () => { state.font = Math.min(24, state.font + 1); render(); };
$('btnFontMinus').onclick = () => { state.font = Math.max(11, state.font - 1); render(); };
async function clip(action) {
  const ta = $('editor'); ta.focus();
  const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd) || ta.value;
  try {
    if (action === 'copy') await navigator.clipboard.writeText(sel);
    else if (action === 'cut') { await navigator.clipboard.writeText(sel); document.execCommand('delete'); }
    else if (action === 'paste') { const t = await navigator.clipboard.readText(); document.execCommand('insertText', false, t); }
  } catch { document.execCommand(action); }
  if (_win) { const wl = ta.value.split('\n'); _lines.splice(_win.start, _win.count, ...wl); _win.count = wl.length; }
  else state.files[state.active] = ta.value;
  queueSync(); save(state.active);
}
$('btnCopy').onclick = () => clip('copy');
$('btnPaste').onclick = () => clip('paste');
$('btnCut').onclick = () => clip('cut');
$('btnSelectAll').onclick = () => { $('editor').focus(); $('editor').select(); };
$('btnUndo').onclick = () => { $('editor').focus(); document.execCommand('undo'); };
$('btnRedo').onclick = () => { $('editor').focus(); document.execCommand('redo'); };
$('btnFormat').onclick = formatCode;
$('btnComplete').onclick = complete;
$('btnPreview').onclick = showPreview;
$('btnPreviewClose').onclick = () => { setPanel('editor'); $('editor').focus(); };
function goEditor() {
  /* Fariss: editor button must really work by touch. Focus synchronously
     inside the tap gesture (rAF/preventDefault blocked the keyboard),
     no debounce swallowing the click, visible feedback every tap. */
  const was = document.body.dataset.panel;
  closeFileMenu();
  $('consolePane').hidden = true;
  $('previewPane').hidden = true;
  const bd = $('drawerBackdrop'); if (bd) bd.hidden = true;
  setPanel('editor');
  $('editBar').hidden = false; /* Fariss: نسخ/لصق/تحديد/رجوع appear on pressing محرر */
  try { $('editor').focus({ preventScroll: true }); } catch (_) { $('editor').focus(); }
  if (was !== 'editor') toast(state.lang === 'ar' ? '✎ المحرر' : '✎ Editor');
}
$('btnEditorHome').addEventListener('click', goEditor);
$('btnEditCopy').onclick = async () => { await clip('copy'); toast('✓ اتنسخ'); };
$('btnEditPaste').onclick = async () => { await clip('paste'); toast('✓ اتلصق'); };
$('btnEditSelect').onclick = () => { $('editor').focus(); $('editor').select(); toast('✓ اتحدد الكل'); };
$('btnEditBack').onclick = () => { $('editBar').hidden = true; $('consolePane').hidden = true; $('previewPane').hidden = true; setPanel('editor'); $('editor').focus({ preventScroll: true }); };
$('btnPreviewRefresh').onclick = showPreview;
$('btnFiles').onclick = () => setPanel(document.body.dataset.panel === 'files' ? 'editor' : 'files');
document.querySelectorAll('#mobileNav button').forEach(b => b.onclick = () => { if (b.dataset.panel === 'editor') goEditor(); else if (b.dataset.panel === 'preview') showPreview(); else if (b.dataset.panel === 'output') { setPanel('output'); openConsole(); } else setPanel(b.dataset.panel); });
$('btnClearOut').onclick = () => { clearError(); syncEditor(); out(''); };
$('btnSearch').onclick = () => { document.body.classList.remove('tools-open'); $('searchBar').hidden = !$('searchBar').hidden; $('searchInput').focus(); };
$('btnSearchClose').onclick = () => { $('searchBar').hidden = true; };
$('btnFindNext').onclick = () => {
  const q = $('searchInput').value; if (!q) return;
  const ta = $('editor'); const i = ta.value.indexOf(q, ta.selectionEnd);
  const at = i >= 0 ? i : ta.value.indexOf(q);
  if (at >= 0) { ta.focus(); ta.setSelectionRange(at, at + q.length); }
};
$('btnReplaceAll').onclick = () => {
  const q = $('searchInput').value; if (!q) return;
  $('editor').value = $('editor').value.split(q).join($('replaceInput').value);
  state.files[state.active] = $('editor').value; render();
};
$('btnNewFile').onclick = () => {
  /* Fariss: New = instantly a fresh file, every line empty, no old/template code */
  materialize(); if (!_win) state.files[state.active] = $('editor').value;
  const e = ext(state.active) || 'py';
  let name = 'new.' + e, i = 1;
  while (name in state.files) name = 'new' + (i++) + '.' + e;
  state.files[name] = '';
  dirtyFiles.add(name);
  openFile(name);
  $('editor').value = '';
  clearError(); syncEditor(); save(name); setPanel('editor'); $('editor').focus();
  toast(state.lang === 'ar' ? '📄 ملف جديد فاضي: ' + name : '📄 New empty file: ' + name);
};
$('btnExport').onclick = () => {
  const blob = new Blob([JSON.stringify({ app: 'code-editor-offline', files: state.files }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'code-project.json'; a.click(); toast(state.lang==='ar'?'⬇ اتصدّر المشروع':'⬇ Project exported');
};
$('btnImport').onclick = () => $('fileInput').click();
$('fileInput').onchange = async ev => {
  for (const file of ev.target.files) {
    const text = await file.text();
    try { const j = JSON.parse(text); if (j.files) { Object.assign(state.files, j.files); continue; } } catch {}
    state.files[file.name] = text;
  }
  render();
};
window.addEventListener('online', render); window.addEventListener('offline', render);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (swReloaded || sessionStorage.getItem('ce-sw-reloaded')) return;
    swReloaded = true; sessionStorage.setItem('ce-sw-reloaded', '1'); location.reload();
  });
}

document.querySelectorAll('[data-proxy]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.proxy, t=$(id); if(t)t.click();
  if (['btnLang','btnFontMinus','btnFontPlus','btnPreview'].includes(id)) return; /* stay / preview */
  setPanel('editor');
  const labels={btnCopy:'✓ اتنسخ',btnPaste:'✓ اتلصق',btnCut:'✓ اتقص',btnSelectAll:'✓ اتحدد الكل',btnUndo:'↩ تراجع',btnRedo:'↪ إعادة',btnFormat:'✓ اتنسق'};
  if (labels[id]) toast(labels[id]);
});
$('drawerStdin').addEventListener('input',()=>{$('stdin').value=$('drawerStdin').value;});
$('stdin').addEventListener('input',()=>{$('drawerStdin').value=$('stdin').value;});
document.querySelectorAll('#symbolBar [data-symbol]').forEach(b=>{
  b.addEventListener('pointerdown',ev=>ev.preventDefault());
  b.onclick=()=>{
    const ta=$('editor'), sym=b.dataset.symbol, pairs={'{':'}','(' :')','[':']','"':'"',"'":"'",'<':'>'};
    ta.focus();
    if(sym==='Tab'){document.execCommand('insertText',false,'    ');}
    else if(pairs[sym]){const s=ta.selectionStart,e=ta.selectionEnd,sel=ta.value.slice(s,e);
      document.execCommand('insertText',false,sym+sel+pairs[sym]);
      ta.setSelectionRange(s+1+sel.length,s+1+sel.length);}
    else document.execCommand('insertText',false,sym);
    if (_win) { const wl = ta.value.split('\n'); _lines.splice(_win.start, _win.count, ...wl); _win.count = wl.length; }
    else state.files[state.active]=ta.value;
    clearError(); queueSync(); save(state.active);
  };
});

const _dc=$('btnDrawerClose'); if(_dc)_dc.onclick=()=>setPanel('editor');
const _bd=$('drawerBackdrop'); if(_bd)_bd.onclick=()=>setPanel('editor');
$('btnSettings').onclick=()=>{const open=document.body.dataset.panel!=='files';setPanel(open?'files':'editor');if(open)renderEngines();};
document.querySelectorAll('[data-theme-set]').forEach(b=>b.onclick=()=>{state.theme=b.dataset.themeSet;render();});
render();
setPanel('editor');
if ('requestIdleCallback' in window) requestIdleCallback(() => renderEngines(), { timeout: 2000 }); else setTimeout(renderEngines, 800);
/* No heavy preload: CppMini/CSharpMini ship with the page, RUN is instant. */

/* ---- File menu (top bar) + organized drawer (reference images) ---- */
function toast(msg) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2200);
}
function downloadBlob(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function renderRecent() {
  const names = (state.recent || []).filter(n => n in state.files);
  const html = names.length
    ? names.map(n => '<button data-recent="' + esc(n) + '">🕘 ' + esc(n) + '</button>').join('')
    : '<div class="menu-empty">لا ملفات أخيرة بعد</div>';
  for (const id of ['recentList', 'recentListSide']) { const el = $(id); if (el) el.innerHTML = html; }
  document.querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { closeFileMenu(); setPanel('editor'); openFile(b.dataset.recent); });
}
function closeFileMenu() { const m = $('fileMenu'); if (m) m.hidden = true; $('btnFiles').setAttribute('aria-expanded', 'false'); }
function fileAction(action) {
  const ar = state.lang === 'ar';
  closeFileMenu();
  materialize(); if (!_win) state.files[state.active] = $('editor').value;
  if (action === 'new') { $('btnNewFile').click(); }
  else if (action === 'open') { $('fileInput').click(); }
  else if (action === 'save') {
    dirtyFiles.add(state.active); saveNow();
    downloadBlob(state.active.split('/').pop(), state.files[state.active]);
    toast(ar ? '✓ اتحفظ ' + state.active : '✓ Saved ' + state.active);
  } else if (action === 'saveas') {
    const name = prompt(ar ? 'حفظ باسم (مثال: test.cpp)' : 'Save as (e.g. test.cpp)', state.active);
    if (!name) return;
    state.files[name] = state.files[state.active]; dirtyFiles.add(name);
    openFile(name); saveNow();
    downloadBlob(name.split('/').pop(), state.files[name]);
    toast(ar ? '✓ اتحفظ باسم ' + name : '✓ Saved as ' + name);
  } else if (action === 'close') {
    const closing = state.active;
    state.open = state.open.filter(x => x !== closing);
    if (!state.open.length) state.open = [Object.keys(state.files).find(n => n !== closing) || closing];
    state.active = state.open[state.open.length - 1];
    render(); setPanel('editor');
    toast(ar ? 'اتقفل ' + closing + ' (موجود في Recent files)' : 'Closed ' + closing + ' (in Recent files)');
  } else if (action === 'upgrade') {
    const name = prompt(ar ? 'اسم المشروع' : 'Project name', state.project || 'my-project');
    if (!name) return;
    state.project = name; dirtyFiles.add(state.active); saveNow(); render();
    downloadBlob(name + '-project.json', JSON.stringify({ app: 'code-editor-offline', project: name, files: state.files }, null, 2), 'application/json');
    toast(ar ? '⬆ بقى مشروع: ' + name : '⬆ Upgraded to project: ' + name);
  }
}
document.querySelectorAll('[data-file-action]').forEach(b => b.onclick = () => fileAction(b.dataset.fileAction));
$('btnFiles').onclick = ev => {
  ev.stopPropagation();
  const m = $('fileMenu'); renderRecent();
  m.hidden = !m.hidden;
  $('btnFiles').setAttribute('aria-expanded', String(!m.hidden));
};
document.addEventListener('click', ev => {
  const m = $('fileMenu');
  if (m && !m.hidden && !m.contains(ev.target)) closeFileMenu();
});
const _exp2 = $('btnExport2'), _imp2 = $('btnImport2');
if (_exp2) _exp2.onclick = () => $('btnExport').click();
if (_imp2) _imp2.onclick = () => $('fileInput').click();
renderRecent();

const _delCur = $('btnDeleteCurrent');
if (_delCur) _delCur.onclick = () => {
  const name = state.active, ar = state.lang === 'ar';
  if (!confirm((ar ? 'حذف الملف الحالي نهائيًا؟ ' : 'Delete current file permanently? ') + name)) return;
  delete state.files[name];
  state.open = state.open.filter(x => x !== name);
  state.recent = (state.recent || []).filter(x => x !== name);
  if (!Object.keys(state.files).length) state.files = { ...TEMPLATES };
  state.active = Object.keys(state.files)[0];
  if (!state.open.length) state.open = [state.active];
  dirtyFiles.add(state.active); saveNow(); clearError(); render(); setPanel('editor');
  toast((ar ? '🗑 اتحذف ' : '🗑 Deleted ') + name);
};
