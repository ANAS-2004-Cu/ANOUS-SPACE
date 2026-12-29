# المعمارية

## الواجهة

React SPA. نقطة البداية `src/app/main.tsx`، والمسارات في `src/app/App.tsx`، وكل أداة بتتحمّل وقت فتحها بس (`React.lazy`).

```text
ThemeProvider → AlertProvider → VaultProvider → Routes + CommandPalette + VaultModal
```

| المسار | الأداة |
| :--- | :--- |
| `/` | `pages/HubHome` |
| `/airbridge` · `/airbridge/c/:code` · `/airbridge/pair/:pairCode` | AirBridge |
| `/scratchpad` | Scratchpad |
| `/temp-mail` · `/temp-mail/inbox` · `/temp-mail/detail` | Temp-Mail |
| `/tic-tac-toe` · `/guess-game` | الألعاب |
| `/gameya-calculator` · `/invoice-studio` | خاصة، ورا `VaultGuard` |

### طبقات الكود
- `features/<name>/`: كل أداة مقفولة على نفسها: صفحة، و`components/`، و`hooks/` (الحالة)، و`lib/` (منطق من غير React).
- `shared/`: اللي بتستخدمه أكتر من أداة.
- الأداة ما بتستوردش من أداة تانية؛ أي حاجة مشتركة تنتقل لـ `shared/`.

## السيرفر

| الملف | الوظيفة |
| :--- | :--- |
| `api/airbridge.ts` | مدخل واحد لكل `/api/airbridge/*` (عن طريق rewrite في `vercel.json`) |
| `api/_airbridge/` | منطق AirBridge ([تفاصيل](../api/_airbridge/README.md)) |
| `api/vault.ts` | التحقق من كلمة السر وإرجاع قائمة الأدوات الخاصة |
| باقي `api/*.ts` | بروكسي لمزودي البريد (علشان CORS) |

## AirBridge: رحلة ملف

1. المتصفح يقسّم الملف أجزاء 4MB، ويشفّر كل جزء (AES-256-GCM) لو فيه PIN أو مفتاح.
2. `presign`: السيرفر يحجز المساحة ويرجّع رابط رفع مؤقت لكل جزء.
3. المتصفح يرفع على B2 مباشرة؛ ولو فشل، عن طريق `/blobs/relay`.
4. `create`: السيرفر يحفظ بيانات الكبسولة في Redis ويرجّع الكود.
5. المستلم: `preview` (ما بيستهلكش مشاهدة)، بعدين `claim` (بيستهلك ذريًا)، بعدين ينزّل ويفك التشفير.

**ربط جهازين:** الأول يعمل كود 6 أرقام (أو QR)، التاني ينضم، الاتنين يعرضوا نفس كود التحقق، وبعد الموافقة بيتنقل مفتاح القناة مشفّر بـ ECDH P-256.

## التصميم
CSS خالص بمتغيرات في `src/styles/tokens.css` ([تفاصيل](../src/styles/README.md)).

## اللغة
`src/shared/i18n`: الدالة `tr(en, ar)` وقت العرض، واللغة محفوظة في `anous-space:lang` وبتظبط `dir` للصفحة.
