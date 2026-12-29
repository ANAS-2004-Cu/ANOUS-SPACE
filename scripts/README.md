# scripts

## `setup-b2-cors.mjs`
بيضبط CORS على bucket في Backblaze علشان المتصفح يرفع وينزّل مباشرة. تشغّله مرة واحدة لكل bucket.

```bash
npm run airbridge:cors -- --key-id=YOUR_KEY_ID --app-key=YOUR_APP_KEY --bucket=YOUR_BUCKET
```

- محتاج مفتاح فيه صلاحية `writeBuckets` (الـ Master Application Key). استخدمه هنا بس، وما تحطهوش في Vercel.
- سيب مسافة قبل كل `--`.
- `--origin=https://your-domain` لو عايز تقصر السماح على دومين واحد (الافتراضي `*`).
- من غير flags بيقرا `S3_ACCESS_KEY_ID` و`S3_SECRET_ACCESS_KEY` و`S3_BUCKET` من `.env.local`.
