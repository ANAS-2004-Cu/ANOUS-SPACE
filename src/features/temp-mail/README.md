# Temp-Mail · البريد المؤقت

**المسارات:** `/temp-mail` · `/temp-mail/inbox` · `/temp-mail/detail`

بريد مؤقت من 8 مزودين، بتحديث تلقائي للوارد كل 10 ثواني.

| المعرّف | البروكسي |
| :--- | :--- |
| `grabmail.io` | `/api/grabmail` |
| `catchmail.io` | `/api/catchmail` |
| `temp-mail.io` | `/api/tempmail-io` |
| `inboxes.com` | `/api/inboxes` |
| `tempmail.lol` | `/api/tempmail-lol` |
| `tempmail.plus` | `/api/tempmail-plus` |
| `dropmail.me` | `/api/dropmail` |
| `guerrillamail` | `/api/guerrilla` |

| الملف | الوظيفة |
| :--- | :--- |
| `pages/` | اختيار المزود، الوارد، الرسالة |
| `components/` | أجزاء الواجهة |
| `hooks/useTempMailHub.ts` | النطاقات وإنشاء العنوان |
| `providers/` | محول لكل مزود (`MailProviderAdapter`)، و`index.ts` السجل، و`http.ts` الطلبات |
| `lib/storage.ts` | حفظ الحساب وكاش الرسائل |
| `types.ts` | الأنواع |

**التخزين:** `anous_tempmail_<provider>` للحساب، و`anous_tempmail_msgcache_<provider>` للرسائل.

**الأمان:** رسائل HTML بتتعرض في `iframe` معزول من غير تشغيل سكريبتات.

**للتعديل:** فترة التحديث `DEFAULT_AUTO_REFRESH_MS` في `pages/TempMailInboxPage.tsx`. مزود جديد: [`docs/EXTENDING.md`](../../../docs/EXTENDING.md).
