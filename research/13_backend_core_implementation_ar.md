# تنفيذ الباك إند والمنصة وحالة الجاهزية (Casova)

**الإصدار:** 1.0  
**التاريخ:** 8 ديسمبر 2026  
**الحالة:** اكتمل بناء الباك إند والفرونت إند وبوابة الويب ومشروع Firebase (`casova-platform-2026`). مصادر البيانات المفتوحة (CROUS France, OpenStreetMap Overpass, OpenDataHub Italy, OpenAlex, Frankfurter ECB, Open-Meteo) تعمل حيّة الآن بدون مفاتيح. محولات الطيران والفنادق التجارية والدفع (`Duffel`, `Kiwi Tequila`, `Travelpayouts`, `SerpApi`, `LiteAPI`, `Stripe`) مبنية ومفعلّة برمجيًا بانتظار مفاتيح `.env`. النشر على Vercel متوقف حاليًا بسبب حد الاستخدام العادل لحساب Vercel (`402`)، والنشر على Cloudflare بانتظار إعادة تسجيل دخول `wrangler login`.

## المعمارية المنفذة

1. **الباك إند (`backend/` — NestJS 12 + Prisma 7 + PostgreSQL):**
   - `CatalogModule` (`/api/v1/catalog/markets`, `/fx`, `/universities`, `/weather/:city`): يدعم 24 مدينة في إيطاليا وفرنسا والمملكة المتحدة، مع أسعار صرف حية من البنك المركزي الأوروبي (Frankfurter) والجامعات الحية (OpenAlex) والطقس (Open-Meteo).
   - `FlightsModule` (`/api/v1/flights/search`): تجميع متوازٍ عبر `DuffelFlightSupplier`, `KiwiFlightSupplier`, `TravelpayoutsFlightSupplier`, و`SerpApiFlightsSupplier` مع توحيد العملة عبر ECB FX وترتيب 5 فئات (`cheapest`, `bestValue`, `goodDeals`, `premium`, `highestPriced`).
   - `HousingModule` (`/api/v1/housing/search`): تجميع متوازٍ عبر `CrousFranceLodgingSupplier` (بيانات CROUS الحكومية الحية بإيجاراتها وودائعها الفعلية), `OsmOverpassLodgingSupplier`, `OpenDataHubItalyLodgingSupplier`, `DirectPartnerLodgingSupplier`, `LiteApiLodgingSupplier`, و`DuffelStaysLodgingSupplier` مع فصل تام بين العروض المسعرة وعقارات الدليل المفتوح (`directoryOffers`).
   - `AuthModule` (`/api/v1/auth/me`, `/me/export`): التحقق عبر Firebase OIDC JWKS (`FIREBASE_PROJECT_ID=casova-platform-2026`) ومزامنة المستخدمين.
   - `QuotesModule` & `BookingsModule` & `WebhookReceiptModule`: إعادة تسعير حية (`POST /api/v1/quotes`), إنشاء الحجز بمفتاح منع التكرار (`IdempotencyService`), `OutboxWorkerService` مع استرداد حالات Timeout قبل أي إعادة إرسال, `StripePaymentAdapter` مع التحقق من توقيع الـwebhooks (`POST /api/v1/webhooks/stripe`), ودفتر قيود محاسبية (`JournalEntry`).
   - `RelocationModule`: خطط الانتقال (`/plan`), المفضلة (`/favorites`), تنبيهات السعر (`/alerts`), طلبات السكن (`/housing/inquiries`), بوابة الملاك (`/partners/listings`), زملاء السكن بخصوصية محمية (`/roommates`), خدمات الوصول (`/services`), وتذاكر الدعم (`/support/tickets`).

2. **النشر السحابي والحالة الفعلية:**
   - **Firebase (`casova-platform-2026`):** تم إنشاء المشروع، تسجيل تطبيق الويب وتطبيق Android (`app.casova.relocation` في `app/android/app/google-services.json`), ونشر بوابة الويب + Flutter Web على `https://casova-platform-2026.web.app`.
   - **Vercel (`hassanissa00`):** ملفات `backend/vercel.json` و`backend/api/index.ts` و`web/vercel.json` جاهزة؛ توقف النشر عند استجابة Vercel الرسمية: `402 Your Team exceeded our fair use limits and has been blocked`.
   - **Cloudflare (`edge-gateway/`):** ملفات Worker و`wrangler.toml` والتخزين المؤقت جاهزة؛ `wrangler whoami` أظهر أن الجلسة بحاجة لتسجيل دخول (`wrangler login`).
   - **PostgreSQL:** الترحيل الثاني (`20261208000000_casova_full_platform`) مولّد ومتحقق من صحته عبر `prisma validate` و`prisma generate`؛ خدمة Docker Desktop المحلية متوقفة ولم تُربط قاعدة PostgreSQL سحابية بعد.
