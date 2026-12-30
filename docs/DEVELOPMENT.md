# دليل المطوّر

اقرأ الملف ده لو رجعت للمشروع بعد فترة: المشروع مربوط بإيه، وفين، وتغيّر أي ربطة إزاي.

> ما تكتبش أي مفتاح حقيقي في الريبو. القيم مكانها Vercel (أو `.env.local` على جهازك، وهو متجاهَل في Git).

## 1. الخريطة

```text
GitHub (ANAS-2004-Cu/ANOUS-SPACE)
   │ كل push على main بيتنشر تلقائيًا · والاختبارات بتشتغل في GitHub Actions
   ▼
Vercel (الموقع + دوال api/)  ── https://anous-space.vercel.app
   ├── /api/airbridge/*  ──► Upstash Redis   (البيانات: الأكواد، القنوات، الربط، الحدود)
   │                     └─► Backblaze B2    (الملفات نفسها)
   ├── /api/game         ──► Upstash Redis   (غرف «بنك الحظ» أونلاين)
   ├── /api/<mail>       ──► مزودي البريد المؤقت (من غير مفاتيح)
   └── /api/vault        ──► بيقارن بكلمة السر المحفوظة في Vercel

المتصفح ──► Backblaze B2 مباشرة (رفع وتنزيل بروابط مؤقتة، ولو فشل بيعدّي عن طريق Vercel)
```

## 2. الخدمات الخارجية

| الخدمة | بتعمل إيه | مكان إدارتها | الكود اللي بيكلمها |
| :--- | :--- | :--- | :--- |
| Vercel | الاستضافة والدوال | vercel.com ← مشروع `anous-space` | `vercel.json` و`api/` |
| Upstash Redis | بيانات AirBridge وغرف «بنك الحظ» | console.upstash.com ← قاعدة `airbridge-db` | `api/_airbridge/storage/kv-upstash.ts` |
| Backblaze B2 | ملفات AirBridge | secure.backblaze.com ← bucket `anous-airbridge-files` (`us-east-005`) | `api/_airbridge/storage/blobs-s3.ts` |
| مزودي البريد (8) | صناديق البريد المؤقت | مفيش حساب | `api/*.ts` و`src/features/temp-mail/providers/` |
| Google Fonts | الخطوط | — | `index.html` |
| GitHub Actions | اختبار وبناء | تبويب Actions | `.github/workflows/ci.yml` |

## 3. متغيرات البيئة

مكانها: Vercel ← Settings ← Environment Variables (متضافة على **Production**). أي تعديل محتاج **Redeploy** علشان يشتغل. القالب في [`.env.example`](../.env.example).

| المتغير | بتاع إيه | جايب قيمته منين | لو غيّرته |
| :--- | :--- | :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | عنوان قاعدة Redis | Upstash ← القاعدة ← REST API | قاعدة جديدة = الأكواد والقنوات القديمة تضيع |
| `UPSTASH_REDIS_REST_TOKEN` | مفتاح القاعدة | نفس المكان | تدويره لنفس القاعدة آمن طالما `SERVER_PEPPER` متحدد |
| `S3_ENDPOINT` | `https://s3.us-east-005.backblazeb2.com` | صفحة الـ bucket | مع تغيير المنطقة بس |
| `S3_REGION` | `us-east-005` | من نفس العنوان | |
| `S3_BUCKET` | اسم الـ bucket | Backblaze | ملفات الـ bucket القديم مش هتتفتح |
| `S3_ACCESS_KEY_ID` | `keyID` لمفتاح التطبيق | Backblaze ← Application Keys | آمن |
| `S3_SECRET_ACCESS_KEY` | `applicationKey` | بيظهر مرة واحدة وقت الإنشاء | آمن |
| `SERVER_PEPPER` | تمليح مفاتيح الكبسولات المخصصة | أي نص عشوائي طويل | **الكبسولات اللي بمفتاح مخصص مش هتتفتح** |
| `ADMIN_PASSWORD` | كلمة سر الأدوات الخاصة | إنت | **قناة الخزنة الشخصية في AirBridge هتبقى فاضية** لأن مفتاحها مشتق من كلمة السر |
| `PRIVATE_APPS_JSON` | كروت إضافية بتظهر بعد فتح الخزنة (اختياري) | إنت | آمن |
| `AIRBRIDGE_MAX_STORAGE_BYTES` | أقصى مساحة للملفات (اختياري، الافتراضي 9.5GB) | — | آمن |

لو `SERVER_PEPPER` مش موجود، الكود بيستخدم `UPSTASH_REDIS_REST_TOKEN` مكانه.

من غير متغيرات Upstash وS3: محليًا بيشتغل بتخزين في الذاكرة، وعلى Vercel بيرد `503`.

## 4. تغيّر ربطة إزاي

### مفتاح Backblaze
1. Application Keys ← Add a New Application Key: الـ bucket بتاعك بس، و Read and Write. (الـ Master Key **مش** بيشتغل مع S3.)
2. حط القيمتين في `S3_ACCESS_KEY_ID` و`S3_SECRET_ACCESS_KEY` في Vercel.
3. Redeploy، وجرب رفع ملف.
4. امسح المفتاح القديم.

### الـ bucket أو مزود التخزين
أي تخزين متوافق مع S3 (Cloudflare R2، ‏AWS S3، ‏MinIO) بيشتغل من غير تعديل كود:
1. اعمل bucket خاص (Private) ومفتاح Read/Write.
2. غيّر متغيرات `S3_*` الخمسة، واعمل Redeploy.
3. اضبط CORS (تحت).

ملفات الكبسولات والقنوات الحالية مش بتتنقل.

### CORS
من غيره الملفات بتعدّي من Vercel وتستهلك الـ bandwidth. الموقع بيحاول يضبطه مع أول رفع، ولو المفتاح ما عندوش الصلاحية، شغّل السكريبت مرة واحدة بمفتاح فيه `writeBuckets` (الـ Master Key في Backblaze):

```bash
npm run airbridge:cors -- --key-id=YOUR_KEY_ID --app-key=YOUR_APP_KEY --bucket=anous-airbridge-files
```

التفاصيل في [`scripts/`](../scripts/README.md). الموقع بيسجل نتيجة محاولته في Redis تحت `ab:s3:cors_v1:<bucket>`؛ امسح المفتاح ده لو عايزه يحاول تاني.

### قاعدة Redis
اعمل قاعدة جديدة في Upstash، غيّر متغيرين `UPSTASH_*`، وRedeploy. ولو عايز تبدّل Upstash بحاجة تانية: اكتب class بيطبق `AirBridgeKvStore` من `api/_airbridge/storage/types.ts`، وبدّله في `storage/index.ts`.

### الدومين
غيّر العنوان في `index.html` (canonical و Open Graph) و`public/sitemap.xml` و`public/robots.txt`.

### كلمة سر الخزنة أو الكروت اللي جواها
- كلمة السر: `ADMIN_PASSWORD` في Vercel.
- الكروت الأساسية: `api/vault.ts` (ونسختها في `dev/apiMiddleware.ts`).
- الكروت الإضافية (أي كارت مش موجود في الكود): `PRIVATE_APPS_JSON`. شيل العنصر من المصفوفة، أو امسح المتغير، وRedeploy. بعدها اقفل الخزنة وافتحها تاني لأن القائمة محفوظة في الجلسة.

```json
[{ "id": "example", "title": "Example", "description": "…", "url": "https://example.com" }]
```

## 5. التشغيل المحلي

```bash
npm install
npm run dev
```

- محتاج Node 22.12 أو أحدث.
- كلمة سر الخزنة محليًا `admin` لو ما حطيتش `ADMIN_PASSWORD`.
- `npm run dev` بياخد المتغيرات من بيئة الطرفية، **مش** من `.env.local`. علشان تجرب بخدمات حقيقية استخدم `vercel dev`، أو صدّر المتغيرات قبل التشغيل.

## 6. النشر

1. اشتغل على فرع، وافتح Pull Request.
2. استنى الاختبارات (CI) تنجح.
3. ادمج في `main`؛ Vercel بينشر لوحده.

للرجوع لنسخة قديمة: Vercel ← Deployments ← النسخة ← Promote to Production.

## 7. حل المشاكل

| العرض | السبب الغالب | الحل |
| :--- | :--- | :--- |
| `/api/airbridge/...` بيرد `503` | متغيرات Upstash أو S3 ناقصة | ضيفها وRedeploy |
| `SignatureDoesNotMatch` | المفتاح السري مش بتاع نفس الـ `keyID`، أو فيه مسافة زيادة | مفتاح جديد (فوق) |
| الرفع شغال بس بطيء، وفي المتصفح خطأ CORS | CORS مش متظبط | السكريبت (فوق) |
| الرفع مرفوض علشان المساحة | قربت من حد 9.5GB | استنى الانتهاء التلقائي، أو امسح عناصر مثبتة |
| الموقع اتوقف على الخطة المجانية | تعديت حدود Vercel | Vercel ← Usage |

فحص سريع: افتح `/api/airbridge/health`، المفروض `kvMode: upstash` و`blobMode: s3`.

## 8. قبل ما تعدّل
- النصوص المعروضة كلها عبر `tr('English', 'عربي')`.
- أي تعديل في `api/vault.ts` أو ملفات البريد يتكرر في `dev/apiMiddleware.ts`.
- استيراد الملفات جوه `api/` لازم ينتهي بـ `.js`، وإلا الدالة هتقع على Vercel.
- شغّل `npm test` و`npm run build` قبل الـ push.

وبعدين: [المعمارية](ARCHITECTURE.md) · [إزاي تضيف حاجة](EXTENDING.md)
