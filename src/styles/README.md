# styles

| الملف | لإيه |
| :--- | :--- |
| `tokens.css` | الألوان والخطوط والمسافات للثيمين (`:root` و`[data-theme='light']`) |
| `base.css` | الأساس وتخطيط الصفحة والحركة |
| `primitives.css` | مكونات `shared/ui` |
| `i18n.css` | تعديلات الاتجاه من اليمين لليسار |
| `hub.css` | الصفحة الرئيسية |
| `city-trader.css` | «بنك الحظ»: ليها ألوانها الخاصة (نهاري وليلي) مش من `tokens.css` |
| `airbridge.css` · `scratchpad.css` · `temp-mail.css` · `games.css` · `gameya.css` · `invoice-studio.css` | أنماط الأدوات |

كل الملفات بتتستورد في `src/app/main.tsx`. غيّر الألوان من `tokens.css` بس، وفي الثيمين مع بعض.
