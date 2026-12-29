# AirBridge backend

| الملف | الوظيفة |
| :--- | :--- |
| `handler.ts` | المدخل: يوزّع الطلب على `routes/` ويمسك الأخطاء |
| `routes/capsules.ts` | `/capsules/*`: فحص، presign، إنشاء، معاينة، استلام، حالة، إلغاء |
| `routes/streams.ts` | `/streams/:id/*`: القناة الخاصة |
| `routes/pairing.ts` | `/pair/*`: ربط جهازين |
| `routes/relay.ts` | `/blobs/relay`: تمرير الأجزاء لما الرفع المباشر يفشل |
| `routes/system.ts` | `/health`، وتخزين التطوير `/_dev_blob` |
| `uploads.ts` | حجز دفعة رفع واعتمادها وروابط التنزيل |
| `storage/` | `types` (الواجهات) · `kv-upstash`/`kv-memory` · `blobs-s3`/`blobs-memory` · `quota` (حساب المساحة والتنظيف) · `index` (اختيار المخزن من متغيرات البيئة) |
| `cryptoServer.ts` | الأكواد العشوائية والـ hashes وتوكنات الـ relay |
| `rateLimit.ts` | حدود الطلبات لكل IP |
| `validation.ts` · `http.ts` · `types.ts` | التحقق من المدخلات، أدوات الطلب والرد، الأنواع والحدود (`AIRBRIDGE_LIMITS`) |

## مفاتيح Redis

| المفتاح | فيه إيه |
| :--- | :--- |
| `ab:cap:auto:<code>` · `ab:cap:custom:<hmac>` | الكبسولات |
| `ab:stream:<id>:…` | عناصر القناة الخاصة |
| `ab:pair:<code>` | جلسة ربط (3 دقايق) |
| `ab:batch:…` · `ab:ack:…` | دفعات الرفع وتأكيد التنزيل |
| `ab:storage:ledger` · `ab:stats:active_bytes` | المساحة المستخدمة |
| `ab:rl:…` | حدود الطلبات |
| `ab:s3:cors_v1:<bucket>` | نتيجة محاولة ضبط CORS |
