# Independent AI Core

نواة مستقلة قيد البناء لمنصة ذكاء اصطناعي متعددة المزودين. هذا المستودع منفصل عن مشروع Master Smart.

## الحالة الحالية

**المرحلة 2 — طبقة المحركات والتوجيه (منفذة برمجياً، وتحتاج إعداد مزود فعلي).**

الموجود:
- خدمة HTTP متوافقة مع Cloudflare Workers.
- بوابة مصادقة والتحقق من المدخلات.
- سجل موحد للمزودين وقدراتهم.
- موجّه مهام يفضّل المحرك المطلوب ويستخدم بديلاً عند الأعطال القابلة لإعادة المحاولة.
- موصل Cloudflare Workers AI وموصل عام لواجهات OpenAI-compatible.
- اختبارات آلية للمسارات والبدائل، وفحص تلقائي عبر GitHub Actions.

غير الموجود أو غير المثبت:
- لم تُضف مفاتيح أو إعدادات مزود إلى المستودع.
- لم يُربط حساب Cloudflare AI بهذا المستودع ولم يُنشر Worker.
- لا توجد ذاكرة دائمة أو استرجاع ملفات أو أدوات أو وكلاء بعد.
- لم يُجر اختبار حي على مزود خارجي؛ الاختبارات الحالية تستخدم محاكاة محلية.

## التشغيل والاختبار

يتطلب Node.js 22 أو أحدث:

```bash
npm run check
npm test
```

## إعداد مزود لاحقاً

- Cloudflare Workers AI: اربط binding باسم `AI` واضبط `CF_AI_MODEL`.
- OpenAI-compatible: اضبط `OPENAI_COMPAT_BASE_URL` و`OPENAI_COMPAT_MODEL`، وأضف `OPENAI_COMPAT_API_KEY` كسرّ في منصة الاستضافة فقط.

لا تضع أي مفتاح في GitHub أو داخل تطبيق العميل. ولا تفترض أن أي حصة مجانية غير محدودة.

## الوثائق

- [Architecture](docs/architecture.md)
- [API contract](docs/api.md)
- [Security baseline](docs/security.md)
- [Provider system](docs/providers.md)
