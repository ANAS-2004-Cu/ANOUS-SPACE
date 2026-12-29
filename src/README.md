# src — تطبيق الويب

| الفولدر | فيه إيه |
| :--- | :--- |
| `app/` | `main.tsx` (البداية) و`App.tsx` (المسارات والـ providers) |
| `pages/` | الصفحة الرئيسية وصفحة 404 |
| `features/` | الأدوات، كل واحدة في فولدر وليها README |
| `shared/` | مكونات ومنطق مشترك ([تفاصيل](shared/README.md)) |
| `data/` | `projects.ts`: كروت الصفحة الرئيسية العامة |
| `styles/` | ملفات CSS ([تفاصيل](styles/README.md)) |

شكل الأداة: `XPage.tsx` · `components/` (عرض) · `hooks/` (حالة) · `lib/` (منطق من غير React) · `types.ts`.
