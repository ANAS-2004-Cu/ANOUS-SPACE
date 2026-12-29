# Scratchpad · المفكرة

**المسار:** `/scratchpad`

محرر نصوص وأكواد بحفظ تلقائي في المتصفح: أرقام سطور، عداد (أحرف، كلمات، سطور، حجم)، استيراد ملف (زر أو سحب)، تنسيق وتصغير وفحص JSON، نسخ، ومسح بتأكيد، وتنزيل بالامتداد اللي تختاره (`.json` `.env` `.txt` `.md` `.js` `.ts` `.html` `.css` أو مخصص).

| الملف | الوظيفة |
| :--- | :--- |
| `ScratchpadPage.tsx` | الواجهة |
| `hooks/useScratchpad.ts` | الحالة والحفظ والأوامر |
| `lib/jsonUtils.ts` | فحص JSON ومكان الخطأ |

**التخزين:** `anous_scratchpad_content` · `anous_scratchpad_filename` · `anous_scratchpad_ext`

**للتعديل:** الامتدادات في `PRESET_EXTENSIONS`، والشكل في `styles/scratchpad.css`.
