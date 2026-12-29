# إزاي تضيف حاجة

## أداة جديدة
1. `src/features/my-tool/MyToolPage.tsx`، ومعاها `components/` و`hooks/` و`lib/` حسب الحاجة. ابدأ الصفحة بـ `WorkspaceLayout` من `shared/ui`.
2. المسار: في `src/app/App.tsx` أضف `lazy(...)` و`<Route path="/my-tool">`.
3. الكارت: عنصر في `PUBLIC_PROJECTS` بملف `src/data/projects.ts`:
   ```ts
   {
     id: 'my-tool',
     get title() { return tr('My Tool', 'أداتي'); },
     get description() { return tr('What it does.', 'بتعمل إيه.'); },
     category: 'Tools',
     type: 'internal',
     to: '/my-tool',
   }
   ```
4. اختياري: أيقونة في `shared/ui/ToolEmblem.tsx`، وملف CSS في `src/styles/` تستورده في `main.tsx`.
5. `README.md` جوه فولدر الأداة.

## أداة خاصة
زي اللي فوق، بس من غير `projects.ts`:
1. لف المسار بـ `<VaultGuard>`.
2. أضفها في `builtinPrivateApps` في `api/vault.ts` **و** `dev/apiMiddleware.ts`.
3. ما تذكرهاش في `README.md` الرئيسي.

## مزود بريد
1. `temp-mail/types.ts`: أضف المعرّف لـ `MailProviderId`.
2. `temp-mail/lib/storage.ts`: مفتاح التخزين في `TEMPMAIL_STORAGE_KEYS`.
3. `temp-mail/providers/<name>.ts`: طبّق `MailProviderAdapter`.
4. `temp-mail/providers/index.ts`: سجّله في القوائم.
5. لو محتاج بروكسي: `api/<name>.ts` + سطر في `dev/apiMiddleware.ts`.

## مسار في AirBridge
1. أضف الشرط في الملف المناسب في `api/_airbridge/routes/`، أو ملف جديد بنوع `RouteHandler` وسجّله في `ROUTE_HANDLERS` في `handler.ts`.
2. أضف الدالة المقابلة في `src/features/airbridge/lib/apiClient.ts`.
3. حط rate limit لأي مسار عام.

## نص جديد
`tr('English', 'العربية')` وقت العرض، مش كثابت على مستوى الملف. للأعداد استخدم `count()`.
