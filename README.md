# Independent AI Core

نواة مستقلة قيد البناء لمنصة ذكاء اصطناعي متعددة المزودين، منفصلة عن Master Smart.

## الحالة الحالية

**المرحلة 6 — أساس المحادثة والذاكرة والمعرفة، مع استرجاع دلالي اختياري محلي.**

- API للمحادثة وموجّه مزودين مع fallback.
- D1 اختياري لبيئة Cloudflare Workers.
- SQLite محلي للمحادثات والذكريات والمستندات.
- تشغيل محلي بـ Node.js دون Cloudflare أو D1.
- حفظ embeddings اختيارياً في SQLite وD1، والبحث المتجهي للذاكرة ومقاطع المستندات.
- عودة تلقائية إلى BM25-style lexical ranking عند عدم تهيئة موصل embeddings أو فشل التضمين، مع إبقاء السجلات القديمة قابلة للبحث.
- تطبيع عربي للبحث المعجمي؛ جودة البحث الدلالي تعتمد على نموذج embedding المستخدم.
- موصل Ollama للتضمين المحلي على loopback فقط؛ لا يرسل النص إلى خدمة خارجية.
- موصل نموذج محادثة محلي متوافق مع OpenAI/Ollama على loopback؛ يحتاج نموذج محادثة منفصلاً.
- أدوات قراءة محدودة للذاكرة والمستندات عبر function calling في المزودات المدعومة.
- مصادقة مالك واحدة بمفتاح Bearer وصلاحيات ثابتة وربط إلزامي بنطاق التخزين.
- GitHub Actions يفحص syntax ويشغّل الاختبارات.

## تشغيل محلي

يتطلب Node.js 22.5 أو أحدث. راجع [دليل التشغيل المحلي](docs/local-runtime.md).

PowerShell من مجلد المشروع:

```powershell
npm install
$env:LOCAL_API_TOKEN = "ضع-هنا-رمزاً-سرياً-طويلاً"
npm run start:local
```

الخادم يستمع على `127.0.0.1:8787` محلياً فقط. لا تضع الرمز أو مفاتيح المزود في GitHub.

لتفعيل embeddings محلياً، ثبّت Ollama وشغّله ثم نزّل نموذجاً متعدد اللغات مثل `bge-m3`:

```powershell
ollama pull bge-m3
$env:LOCAL_EMBEDDING_MODEL = "bge-m3"
```

هذا النموذج للتضمين والاسترجاع، وليس نموذج محادثة. يلزم إعداد نموذج محادثة منفصل عبر `LOCAL_MODEL_NAME` أو مزود آخر. من دون `LOCAL_EMBEDDING_MODEL` يستمر التطبيق باستخدام البحث المعجمي.

## ما لم يُنجز

- لم يتم تثبيت Ollama أو تنزيل أي نموذج أو اختباره على جهاز المستخدم.
- لم يتم اختبار جودة الاسترجاع العربي بنموذج حي؛ اختبارات CI تستخدم موصلات وهمية.
- لم يتم تشغيل نموذج المحادثة المحلي أو قياس سرعته على الجهاز.
- لم يتم اختبار التطبيق من الجوال، ولا توجد واجهة Android بعد.
- OCR وفهم الصور غير مفعّلين.
- ترحيل D1 الجديد يحتاج تطبيق migration 0003 على قاعدة D1 قبل استخدام أعمدة embeddings.

## الاختبارات

```bash
npm install
npm run check
npm test
```

الوثائق: [Architecture](docs/architecture.md) · [Local runtime](docs/local-runtime.md) · [API](docs/api.md) · [Security](docs/security.md) · [Providers](docs/providers.md) · [Memory](docs/memory.md)
