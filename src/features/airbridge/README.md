# AirBridge · جسر النقل والمزامنة الفوري

Omnidirectional, zero-friction transfer and end-to-end encrypted sync bridge built into **ANOUS-SPACE**. Move text, links, JSON, hex colors, code snippets, clipboard screenshots, and multi-file bundles (up to 200 MB / 25 files) across any devices with no mandatory account creation.

---

## Key Features

- **Unified Single-Screen Workspace:**
  - Always-accessible **Quick Receive Bar** at the top (accepts 6-char codes, custom passphrases, or pasted AirBridge links).
  - Global drag-and-drop and `Ctrl+V` / `Cmd+V` paste capture anywhere on the page (automatically stages clipboard screenshots, files, URLs, and snippets).
  - Context-aware bottom stage displaying the active **Sender Receipt**, **Bot-Safe Reveal Gate**, or live **Private Stream Feed**.
- **Quick Capsule (Stateless Transfers):**
  - Unambiguous 6-character codes (`A7K-92P`, excluding `0/O/1/I/L`), direct link copy, a QR code on the receipt, and optional client-side **PIN Lock (E2EE)**.
  - **Custom Key / Passphrase (≥ 6 chars)** with debounced real-time availability check and client-side Zero-Knowledge `AES-256-GCM` encryption (`PBKDF2-SHA256` 310,000 iterations + `HKDF-SHA256`).
  - Dual self-destruct lifecycle ("whichever comes first"): TTL (`10m`, `1h`, `24h`, `7d`, `30d`) + Retrieval Limit (`Burn / 1 view`, `3 views`, `Unlimited`).
  - **Bot-Safe Two-Step Reveal:** Preview metadata never decrements views; explicit **Reveal & Download** executes an atomic Redis Lua claim.
  - **Sender Receipt & Revoke:** Live TTL/views telemetry plus immediate **Revoke / Delete Now**.
- **Private Stream (Multi-Device E2EE Sync for Everyone):**
  - Anonymous paired rooms (`Stream ID` + local `Secret Key`, strictly isolated via `HKDF`-derived `authToken` and client-side `AES-256-GCM`).
  - Link additional devices by **scanning a QR code** or typing a 6-digit one-time code (ECDH P-256, confirmed by a matching verification code), or with a **Custom Channel + Passphrase**.
  - 30-day rolling retention + **Permanent Pinning** for all users (up to 150 items per stream).
  - **Vault Shortcut:** When the workspace `Vault` is unlocked, AirBridge automatically exposes the user's personal `Vault Personal Stream` without entering pairing codes or passphrases, while allowing one-click switching to paired/custom rooms.
- **Smart Content Cards & Bundles:**
  - Multi-file "Download All" client-side ZIP packaging (`fflate`).
  - Auto-detected interactive cards: collapsible JSON tree, live Hex color swatches (HEX/RGB/HSL), clickable link cards, syntax-highlighted code blocks, and inline image previews with one-click **Copy Image to Clipboard**.

---

## Code Layout

`AirBridgePage.tsx`, `components/`, `hooks/` (capsule and stream state), `lib/` (crypto, chunked transfer, API client, ZIP, content detection), `types.ts`. Backend: [`api/_airbridge`](../../../api/_airbridge/README.md). Browser storage keys: `anous_airbridge_receipts_v1`, `anous_airbridge_anon_stream_secret_v1`, `anous_airbridge_custom_channel_v1`.

---

## Backend & Storage Architecture

- **Single Serverless Entrypoint:** `api/airbridge.ts` (delegating to `api/_airbridge/*`) handles all `/api/airbridge/*` routes via `vercel.json` rewrites, keeping Vercel function usage within Hobby limits.
- **Upstash Redis (REST):** Capsule metadata, atomic Lua view-burn & brute-force lockout, IP rate limiting, pairing tickets, Private Stream indexes, and a drift-free global active-storage ledger guarding Backblaze B2's 10 GB free tier.
- **Chunked transfers (`lib/transfer.ts`):** every file is split into 4 MB parts (each with its own IV when encrypted), moved 3 at a time with per-part retry, progress, speed/ETA and cancel.
- **Backblaze B2 (S3-Compatible via `aws4fetch`):** direct browser-to-object presigned `PUT` / `GET`. If the browser cannot reach storage (e.g. missing CORS), parts of any file are relayed through `/api/airbridge/blobs/relay` for both upload and download. Relaying consumes Vercel bandwidth, so configuring CORS is still recommended.
- **Orphan cleanup:** parts are ledgered at presign time and swept if never committed.
- **Recommended B2 lifecycle rule:** "Keep only the last version of the file" — an S3 `DELETE` on B2 only hides the file, which would otherwise keep counting against storage.
- **One-Command Backblaze B2 CORS Setup (for direct transfers without the relay):**
  Backblaze B2's web dashboard CORS preset omits `s3_put`. Run the included zero-dependency helper once with a key that has `writeBuckets` permission (e.g. your Master Application Key) to enable `s3_get`, `s3_put`, `s3_head`, and `s3_delete`:
  ```bash
  npm run airbridge:cors -- --key-id=<KEY_ID> --app-key=<APP_KEY> --bucket=<BUCKET_NAME>
  ```
  *(Or omit the flags if `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_BUCKET` are already set in `.env.local`.)*
- **Local Dev Fallback:** Automatically uses in-memory KV + dev blob endpoints inside `dev/apiMiddleware.ts` when cloud environment variables are omitted.

---

<div dir="rtl">

## نبذة مختصرة بالعربية

**AirBridge** هي أداة نقل ومزامنة فورية متعددة الاتجاهات (هاتف ↔ حاسوب ↔ نفس الجهاز) بدون اشتراط إنشاء حساب:
- **الكبسولات السريعة (Quick Capsule):** رموز واضحة من 6 أحرف أو مفتاح مخصص بتشفير صفري المعرفة (Zero-Knowledge E2EE)، مع تدمير ذاتي مزدوج (الوقت أو عدد المشاهدات أيهما أولاً) وحماية ضد معاينات البوتات.
- **التدفق الخاص (Private Stream):** مزامنة مشفرة بالكامل بين الأجهزة عبر رمز ربط مؤقت من 6 أرقام (بتبادل مفاتيح ECDH P-256) أو قناة مخصصة بكلمة مرور، مع إمكانية التثبيت الدائم (Pin) للجميع، واختصار تلقائي لقناة الخزنة الشخصية عند فتح الـ Vault.
- **بطاقات ذكية وحزم ملفات:** دعم حتى 25 ملفاً / 200 ميجابايت مع تحميل مجمّع بصيغة ZIP، وعرض تفاعلي للـ JSON، والألوان، والروابط، والأكواد، والصور مع نسخ الصورة للحافظة بنقرة واحدة.

</div>
