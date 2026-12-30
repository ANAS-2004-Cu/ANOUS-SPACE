# api — دوال Vercel

كل ملف `.ts` هنا بيبقى endpoint. الفولدرات اللي بتبدأ بـ `_` مش بتتنشر كـ endpoints.

| الملف | المسار | بيكلم |
| :--- | :--- | :--- |
| `airbridge.ts` | `/api/airbridge/*` | [`_airbridge/`](_airbridge/README.md) ← Upstash + Backblaze |
| `game.ts` | `POST /api/game` | [`_game/`](_game/rooms.ts) — غرف «بنك الحظ» أونلاين ← Upstash |
| `vault.ts` | `POST /api/vault` | متغيرات `ADMIN_PASSWORD` و`PRIVATE_APPS_JSON` |
| `grabmail.ts` | `/api/grabmail` | grabmail.io |
| `catchmail.ts` | `/api/catchmail` | api.catchmail.io |
| `tempmail-io.ts` | `/api/tempmail-io` | api.internal.temp-mail.io |
| `inboxes.ts` | `/api/inboxes` | inboxes.com |
| `tempmail-lol.ts` | `/api/tempmail-lol` | api.tempmail.lol |
| `tempmail-plus.ts` | `/api/tempmail-plus` | tempmail.plus |
| `dropmail.ts` | `/api/dropmail` | dropmail.me |
| `guerrilla.ts` | `/api/guerrilla` | api.guerrillamail.com |

- النسخة المحلية في [`dev/`](../dev/README.md).
- أي استيراد نسبي هنا لازم ينتهي بـ `.js`.
- الخطة المجانية ليها حد لعدد الدوال، علشان كده AirBridge كله دالة واحدة.
