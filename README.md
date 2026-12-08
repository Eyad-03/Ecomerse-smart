# منصة تخطيط الفعاليات الذكية (مشروع تدريبي)

Angular 22 بمعمارية **NgModule** (`standalone: false`) + Firebase Auth + Firestore (بدون Cloud Functions أو Storage) + Ollama محلي + Cloudinary + Face++.
التطبيق **Zoneless**، وكل حالة الواجهة في Signals.

> ⚠ **للتدريب فقط.** قواعد Firestore (قراءة للجميع / كتابة لأي مسجّل) وتخزين كلمة المرور نصًا صريحًا للدخول بالوجه هما قرار الدليل لمشروع محلي، **وغير آمنين للإنتاج**. الدفع وهمي بالكامل.

## التشغيل

```bash
npm install
```

### أ) بدون مشروع Firebase حقيقي (Emulator، الأسرع للتجربة)
يتطلب Java لمحاكي Firestore.

```bash
npm run emulators        # Auth :9099 و Firestore :8080 (واجهة :4000)
```
```bash
npm run start:emulator   # http://localhost:4200
```
افتح `http://localhost:4200/dev/seed` واضغط **Seed demo data** لإنشاء حسابات وبيانات تجريبية: `admin@` و `company@` و `provider@` و `customer@demo.com` وكلمة المرور `Demo1234`.

### ب) مع مشروع Firebase حقيقي
1. أنشئ مشروعًا وفعّل Email/Password وأنشئ Firestore، وانسخ `firebase.json`/`firestore.rules` للمشروع (أو الصق القواعد يدويًا).
2. ضع `firebaseConfig` في `src/environments/environment.ts` و`environment.development.ts` (يشترك الفريق بنفس الإعدادات).
3. `npm start`.

### المفاتيح الخارجية (في ملفي environment)
| الخدمة | الحقل | ملاحظة |
|---|---|---|
| Face++ | `facepp.key/secret/outerId` | الدخول بالوجه اختياري؛ البريد وكلمة المرور دائمًا متاحان. الطلبات تمر عبر `proxy.conf.json` |
| Cloudinary | `cloudinary.cloudName/uploadPreset` | Unsigned preset لرفع الصور |
| Ollama | `ollama.url/textModel/visionModel` | `ollama pull qwen2.5` و `ollama pull qwen2.5vl`، ويجب ضبط `OLLAMA_ORIGINS` للسماح بـ localhost:4200 |

`enableSeedPage` يفعّل `/dev/seed` (مفعّل في development فقط).

## الأوامر
| الأمر | الوظيفة |
|---|---|
| `npm start` / `npm run start:emulator` | تشغيل التطوير |
| `npm run build` | بناء الإنتاج |
| `npm test` | اختبارات الوحدة (التسعير والتوفر وحالات الطلب) |
| `npm run i18n` | يبني `public/assets/i18n/{ar,en}.json` من `i18n-src/*.txt` (سطر لكل مفتاح: `key|عربي|English`) |
| `npm run i18n:check` | يتحقق أن كل مفتاح مستخدم في الكود معرَّف باللغتين |

## البنية
```
src/app
  core/        models, services (api/ = 13 خدمة Firestore، + خدمات المنطق), guards, interceptors, utils
  shared/      SharedModule (Material + مكوّنات + pipes + directives مشتركة)
  layouts/     PublicLayout و DashboardLayout
  features/    public, auth, catalog, cart, customer, requests, events, rfq, ai, business (مشترك للشركة والمزوّد), company, provider, admin, dev
```
- كل Feature Module محمّل كسولًا عبر `UrlMatcher` لا يستهلك مقاطع، فيُحمَّل فقط عند الحاجة.
- صفحات القوائم والتفاصيل للطلبات (شراء/تأجير/حجز) مشتركة بين العميل والمالك والأدمن عبر `route.data: { kind, mode }` (`features/requests`).
- منطق تغيير الحالات في مكان واحد: `core/services/request-flow.service.ts`.

## قرارات وانحرافات عن الدليل (للمراجعة)
- **NgModule بدل Standalone** بطلب صريح؛ الدليل يختار Standalone.
- **مفاتيح الترجمة مسطّحة** (`"ai.designer.title": ...`) وهذا مدعوم في ngx-translate، لتفادي تعارض المفتاح الأب والورقة.
- **حساب التوفر**: ذروة التزامن اليومية (مسح نقاط البداية) بدل جمع كل التأجيرات المتقاطعة مع الفترة، لأن الجمع يحجب كميات متاحة فعلًا. الاختبار موجود في `business-rules.spec.ts`.
- **الإرجاع المبكر**: التكلفة الفعلية لا تتجاوز الأصلية، والاسترداد لا يكون سالبًا.
- **زيادة `soldQuantity`** تتم بـ `increment()` الذرّي عند الدفع.
- **الانتهاء الكسول**: الطلبات المنتهية مهلة دفعها تُحدَّث عند تحميل القوائم (لا Cloud Functions).
- **الإشعارات** تُخزَّن كمفاتيح ترجمة + `params` فتتبدّل لغتها مع المستخدم؛ `refKey` يمنع تكرار التذكيرات.
- **`firebase@12.19.0` مع `overrides` لـ `@firebase/app@0.16.7`**: تثبيت الحزمة كما هي ينتج نسختين من `@firebase/app` فيفشل `getAuth` بخطأ «Component auth has not been registered yet».
- **نقاط غير محسومة في الدليل** (نفّذنا افتراضًا مؤقتًا ومعلَّمًا في الكود): هل `Pending` يحجز الكمية (`PENDING_RESERVES` في `status.utils.ts`)، طلب الباقة يُرسل كطلبات منفصلة لكل عنصر، وتقييم الباقات غير مفعّل لغياب مصدر محسوم.

## حدود معروفة
- لم تُختبر التكاملات الخارجية الحقيقية (Face++ / Cloudinary / Ollama) هنا؛ اختُبر كل شيء آخر على Firebase Emulator (دورة الطلب الكاملة، الحجز، RFQ، الفعاليات، الموافقة على الحسابات، اللغتان، الوضع الداكن، الجوال).
- تصدير PDF بالعربية يحتاج خط `public/assets/fonts/NotoNaskhArabic-Regular.ttf` (مرفق)، لكن jsPDF لا يربط الحروف العربية تلقائيًا، فقد تظهر الحروف منفصلة؛ ملف Excel هو الخيار الأدق للعربية.
- حجم الحزمة الأولية في التطوير كبير بسبب الخرائط المصدرية؛ في الإنتاج ≈ 2.4MB (530KB مضغوطة).
