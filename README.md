# Independent AI Core

نواة مستقلة قيد البناء لمنصة ذكاء اصطناعي متعددة المزودين، منفصلة عن Master Smart.

## الحالة الحالية

**المرحلة 6 — أول استدلال محلي خفيف واختبار أداء محدود، فوق أساس API والمحادثة والذاكرة والمعرفة.**

- API محادثة وموجّه مزودين مع fallback.
- D1 اختياري لبيئة Cloudflare Workers.
- SQLite محلي للمحادثات والذكريات والمستندات.
- تشغيل محلي بـ Node.js دون Cloudflare أو D1.
- PDF extraction اختياري ومحدود ومعطّل افتراضياً.
- محرك محلي أولي قائم على قواعد ونوايا محدودة، وليس نموذجًا لغويًا عامًا.\n- اختبار أداء آمن يقيس زمن الاستجابة والذاكرة فقط، دون إجهاد حراري.\n- البحث حرفي حالياً، وليس semantic/embeddings.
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

## ما لم يُنجز

- لم يتم تشغيل الخادم على جهازك أو اختباره من الجوال.
- لم يتم إعداد مزود AI حي أو مفتاح API.
- لا توجد استضافة سحابية أو Android UI.
- لا OCR أو بحث دلالي أو agents/tools بعد.
- CI لا يثبت تشغيل مزودات خارجية.

## الاختبارات

```bash
npm install
npm run check
npm test
```

الوثائق: [Architecture](docs/architecture.md) · [Local runtime](docs/local-runtime.md) · [API](docs/api.md) · [Security](docs/security.md) · [Providers](docs/providers.md) · [Memory](docs/memory.md)
