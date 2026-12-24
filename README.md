# محرر الأكواد — Code Editor Offline

تطبيق PWA منفصل عن APEX. عربي/إنجليزي، تصميم فاخر بـ5 ثيمات، ملفات ومجلدات،
تبويبات، حفظ تلقائي، تلوين، إكمال تلقائي، تنسيق، بحث واستبدال، معاينة ويب
معزولة، تصدير واستيراد مشروع.

## المحركات الكاملة (تنزيل مرة واحدة لكل لغة، ثم أوفلاين كامل)

| اللغة | المحرك الكامل | أول تحميل مقاس | احتياطي خفيف مضمّن |
|---|---|---|---|
| Python | CPython كامل عبر Pyodide 0.26.4 (MPL-2.0) | ≈5.31 MiB | — |
| C++ | Clang حقيقي C++20 عبر code-playpad (MIT) | ≈28.7 MiB | JSCPP مجموعة تعليمية ≈0.13 MiB |
| C# | Roslyn حقيقي + .NET WASM عبر code-playpad (MIT) | ≈13.8 MiB | مفسر تعليمي ≈0.003 MiB |
| JavaScript / HTML | المتصفح نفسه | 0 | — |

المشترك بين C++ وC# ≈1.71 MiB. **المجموع لو نزّلت الكل ≈49.5 MiB مرة واحدة**،
وبعدها وضع الطيران. نزّل كل لغة براها من لوحة «محركات أوفلاين» حسب نتك؛
قبل التنزيل تشتغل C++/C# بالمفسر الخفيف المضمّن مع تنبيه واضح في الإخراج.
المحركات تُخزَّن في Cache Storage عبر Service Worker.

## مقارنة GitHub (فتشنا فعليًا 2026-12-24)

- Python: ‏pyodide/pyodide ‏(14,994 نجمة، MPL-2.0) — الأكمل والأخف، اعتمدناه.
- C++: ‏YoWASP/clang ‏(Clang/LLD WASM، Apache-2.0، حزمة ≈25.2 MiB) مقابل
  code-playpad ‏(Clang جاهز بمضيف وWASI وإدخال/إيقاف، MIT، ≈28.7 MiB) —
  اعتمدنا code-playpad لأنه جاهز بمضيف تشغيل مجرّب، وYoWASP يحتاج بناء مضيف WASI.
  بدائل أصغر: BertalanD/browsercc وdevtoolry/clang-in-browser (نفس فكرة Clang WASM).
- C#: ‏jjonescz/DotNetLab ‏(172 نجمة، Blazor+Roslyn، يحتاج بناء .NET SDK غير متاح هنا)
  وJakeYallop/WasmSharp وthatplatypus/BlazorCodeEditor (MIT) مقابل code-playpad
  ‏(Roslyn 5 + .NET 10 WASM جاهز من CDN، MIT، ≈13.8 MiB) — اعتمدنا الجاهز.

## حدود صادقة

- «كامل» يعني مترجم/مفسر حقيقي كامل اللغة في المتصفح، لا نظام تشغيل:
  لا خيوط (threads) ولا sockets ولا ملفات الجهاز؛ الإدخال مسبق من خانة stdin.
- C++: الاستثناءات (exceptions) قد لا تُربط في WASI؛ C#: الخيوط ترمي
  PlatformNotSupportedException وawait يعمل.
- أول تنزيل لكل محرك يحتاج نت مرة واحدة؛ الأوفلاين الكامل بعد التنزيل والتخزين.
- لا طرفية حقيقية ولا Debugger ولا Git ولا بناء APK في هذه النسخة.

## التشغيل محليًا

```bash
python3 -m http.server 8000
# افتح http://localhost:8000
```

التراخيص: Pyodide MPL-2.0، code-playpad MIT، JSCPP MIT
(`vendor/JSCPP-LICENSE.txt`)، وملفات Roslyn/.NET تحت تراخيصها في حزمة
@code-playpad/csharp-toolchain (THIRD-PARTY-NOTICES).
