# Casova — Relocation, Housing & Travel Platform

منصة **Casova** متعددة الأسواق واللغات (إيطاليا `IT`، فرنسا `FR`، والمملكة المتحدة `GB` باللغات الإنجليزية والفرنسية والإيطالية) لحجز السكن الطلابي والفنادق والطيران والخدمات المحلية.

## الحالة الحالية للتنفيذ

- **الهوية والاسم:** اعتماد الاسم المبدئي **Casova** (`brand/02_casova_brand_identity.md`) وإعادة تصميم الواجهات والتطبيق والويب على نظام Casova البصري.
- **الباك إند (`backend/`):** NestJS 12 + Prisma 7 + PostgreSQL:
  - تغطية **24 مدينة** في `IT` و`FR` و`GB` مع كتالوج الجامعات الحية (`OpenAlex`), الطقس المباشر (`Open-Meteo`), وأسعار الصرف الحية (`Frankfurter ECB`).
  - تجميع متعدد المصادر (`provider-search.ts`) مع تصنيف 5 فئات واضحة: **الأرخص (`cheapest`)**، **أفضل قيمة (`bestValue`)**، **أسعار كويسة (`goodDeals`)**، **المميز (`premium`)**، و**الأغلى (`highestPriced`)**.
  - مصادر حية تعمل الآن بدون مفاتيح تجارية: **CROUS France الرسمي** (`crous_france_official`) لإيجارات السكن الطلابي الحقيقية باليورو والوديعة، و**OpenStreetMap Overpass** (`openstreetmap_directory`) + **OpenDataHub Italy** (`opendatahub_italy`) كدليل عقارات وفنادق موثقة.
  - محولات تجارية مكتملة وجاهزة للتفعيل الفوري فور إضافة مفاتيح `.env`: **Duffel Flights & Stays** (`DUFFEL_API_TOKEN`)، **Kiwi Tequila** (`KIWI_TEQUILA_API_KEY`)، **Travelpayouts** (`TRAVELPAYOUTS_TOKEN`)، **SerpApi Google Flights** (`SERPAPI_API_KEY`)، **LiteAPI Hotels** (`LITEAPI_API_KEY`)، و**Stripe PaymentIntent + Webhooks** (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`).
  - منظومة متكاملة لعروض الأسعار (`POST /api/v1/quotes`), الحجوزات (`POST /api/v1/bookings`), عامل Outbox (`OutboxWorkerService`), خطة الانتقال (`/api/v1/plan`), المفضلة (`/api/v1/favorites`), تنبيهات السعر (`/api/v1/alerts`), طلبات السكن (`/api/v1/housing/inquiries`), بوابة الشركاء (`/api/v1/partners/listings`), زملاء السكن (`/api/v1/roommates`), خدمات الوصول (`/api/v1/services`), وتذاكر الدعم (`/api/v1/support/tickets`).
- **تطبيق Flutter (`app/`):**
  - 5 تبويبات متكاملة: **خطتي (Hub + Weather + FX + Universities + Checklist)**، **الطيران (فلاتر الدرجة/الأمتعة/التوقفات/التواريخ المرنة + 5 فئات تسعير + تفاصيل + حجز)**، **السكن وزملاء السكن (24 مدينة + CROUS + دليل الخرائط + حاسبة الدخول الأولي + طلبات المالك + مطابقة زملاء السكن)**، **الرحلات والخدمات (حجوزات + طلبات السكن + خدمات الوصول)**، و**الحساب (Firebase Auth + المفضلة + تنبيهات الأسعار + الدعم + اللغة/السوق/العملة/رابط API)**.
- **بوابة الويب وبوابة الحافة السحابية (`web/` و`edge-gateway/`):**
  - بوابة ويب منشورة على Firebase Hosting: `https://casova-platform-2026.web.app` + نسخة Flutter Web على `/app/`.
  - بوابة Cloudflare Worker (`edge-gateway/`) وتكوين Vercel Serverless (`backend/vercel.json`, `backend/api/index.ts`).

## التوثيق والملفات

- [خطة المنتج والتنفيذ بالعربية](research/00_product_execution_plan_ar.md)
- [هوية Casova البصرية](brand/02_casova_brand_identity.md)
- [تنفيذ الباك إند وحالة جاهزيته](research/13_backend_core_implementation_ar.md)
- [خريطة الموردين والسوق](research/08_supplier_landscape_and_market_entry_ar.md)
