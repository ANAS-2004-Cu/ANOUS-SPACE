# حاسبة استثمار الجمعيات

**المسار:** `/gameya-calculator` — أداة خاصة، محتاجة فتح الخزنة.

بتحسب صافي الربح لو استثمرت فلوس قبض الجمعية في صندوق بعائد شهري مركب، وبتقارن بين أدوار القبض. القبض إما كامل في شهر واحد، أو نصين في شهرين.

**المدخلات:** شهر وسنة البداية، المدة، القسط، العائد السنوي، طريقة القبض وشهره. القيم الافتراضية في `DEFAULT_CALC_STATE`.

| الملف | الوظيفة |
| :--- | :--- |
| `GameyaCalculatorPage.tsx` | الصفحة وحفظ الحالة |
| `components/ParamsPanel.tsx` | المدخلات |
| `components/ProfitSummaryPanel.tsx` | ملخص الربح |
| `components/TurnsComparisonGrid.tsx` | مقارنة الأدوار |
| `components/MonthlyLedgerTable.tsx` | كشف الحساب الشهري |
| `lib/simulation.ts` | الأنواع ومحرك الحساب |

**التخزين:** `anous_gameya_calc_state`
**الأنماط:** `src/styles/gameya.css`
