# قائمة التحقق المبنية على أدلة المشروع

**طريقة القراءة:** هذا تدقيق للملفات المحلية ومعلومات الاختبار التي أبلغ بها الفريق. لم يتم الاتصال بقاعدة Supabase البعيدة أو سجل EAS في إعداد هذا الملف؛ لذلك لا يثبت وجود كل migrations/functions في بيئة النشر الحالية.

| الميزة | الحالة | الدليل في المشروع | ما يجب قوله/اختباره |
|---|---|---|---|
| بنية التطبيق والمسارات | منفذة | `app/`، `app/_layout.tsx`، `src/features/` | Patient وHospital وAdmin مسارات منفصلة عبر Expo Router |
| استعادة جلسة Auth والأدوار | منفذة في الكود | `src/context/AuthContext.tsx`، `src/services/supabase.ts` | اختبار جلسة بعد الإغلاق، تغيير الحساب، وحالة انقطاع الشبكة |
| تسجيل البريد/كلمة المرور | منفذ | `src/features/auth/SignInScreen.tsx`، `AuthContext.tsx` | يعتمد إرسال التأكيد وسياسة كلمة المرور على إعداد Supabase Auth |
| Google OAuth للمريض | موجود ويحتاج تحققاً على جهاز | `AuthContext.tsx`، `app/auth/callback.tsx`، `app.json` scheme `bloodlink` | لا تدّعوا نجاحه حتى ينجح من APK الحالي مع Google Cloud وSupabase |
| استعادة كلمة المرور وتأكيد البريد | مسارات/منطق موجود | `app/auth/reset.tsx`، `confirm.tsx`، `callback.tsx`، `AuthContext.tsx` | اختبار Deep Link وPKCE/OTP وانتهاء الرابط على Android |
| تسجيل Hospital واعتماده | منفذ مع اعتماد إداري | `src/features/hospital/HospitalScreens.tsx`، migrations `20261019000200...` | مستندات ترخيص المنشأة غير مرفوعة داخل التطبيق |
| طلب بحساب pending موجود | منفذ | `AuthContext.tsx`، شاشة Hospital Registration، RPC `submit_hospital_verification` | يعيد استخدام الجلسة ولا ينشئ Auth user جديداً |
| إنشاء طلب Patient | منفذ؛ الفريق أبلغ عن اختبار المسار الأساسي | `src/features/patient/PatientScreens.tsx`، `src/services/bloodlinkApi.ts`، RPC `create_blood_request` | تجربة من 2 خطوة، 1–10 وحدات، وجهة معتمدة نشطة |
| تحديث حالة وتتبع الطلب | منفذ؛ المسار الأساسي أبلغ عنه الفريق | `PatientRequestDetailScreen`، `subscribeToPatientRequest`، `request_status_history` | Realtime يحتاج اتصالاً ووجود التهيئة المنشورة؛ يوجد Refresh بديل |
| قبول/رفض/إتمام من Hospital | منفذ؛ الفريق أبلغ عن قبول وحجز وإتمام ناجح يدوياً | `HospitalScreens.tsx`، RPCs `respond_to_blood_request`، `complete_blood_request`، `decline_accepted_blood_request` | إعادة اختبار كل انتقالات الحالة والحالات غير الصحيحة |
| إدارة المخزون | منفذة كإدخال يدوي | `HospitalInventoryScreen`، `bloodlinkApi.ts`، `change_blood_inventory`، `reserve_inventory_for_request` | لا اتصال بنظام مخزون خارجي؛ الرصيد ليس إثباتاً ميدانياً |
| Admin اعتماد وإحصاءات | منفذة | `src/features/admin/`، migrations `20261019000200...` و`20261019000300...` | يتطلب دور Admin ممنوحاً مسبقاً بأمان؛ لا يوجد ترقية ذاتية في UI |
| تعليق/إعادة تفعيل منشأة | منفذ مع سجل أحداث | `AdminHospitalDetailScreen.tsx`، `set_hospital_access_state`، `hospital_access_events` | اختبار أن العمليات المباشرة والـRLS تمنع المنشأة المعلقة |
| إشعارات Inbox وUnread | منفذة | `PatientScreens.tsx`، `HospitalScreens.tsx`، `AppDataContext.tsx`، `notifications` | اختبار وصول إشعار كل حدث وملكية القراءة وRealtime |
| Supabase Realtime | مشترك ومراقب في الكود | `src/services/bloodlinkApi.ts`، `AppDataContext.tsx` | يحتاج تفعيل publication/قنوات بالبيئة ونقاط انقطاع الشبكة |
| Push Token lifecycle | منفذ في العميل والمخطط المحلي | `src/services/pushNotifications.ts`، migration `20261020000100_user_push_tokens.sql` | اختبار الأذونات، التثبيت، التدوير، الخروج وتغيير الحساب |
| Outbox وتسليم/Receipts | كود ومخططات موجودة | migrations `20261020000200...` و`00300...`، `dispatch-notifications/index.ts` | تطبيق migrations أُبلغ عنه؛ نشر Dispatcher ونجاح Expo على جهاز غير مؤكد هنا |
| تناقض إعدادات Push | يحتاج صقلاً | `PatientSettingsScreen` و`HospitalSettingsScreen` تعرضان “Unavailable” | تحديث الرسالة بعد إتمام اختبار التسليم، لا قبل ذلك |
| دليل الشركاء المعتمدين | منفذ | `bloodlinkApi.ts:listApprovedHospitals`، `NearbyHospitalsScreen.tsx` | يتطلب وجود سجلات حقيقية معتمدة في قاعدة التشغيل |
| خريطة Patient التفاعلية | منفذة بالكود؛ الاعتماد الخارجي يحتاج تحققاً | `NearbyHospitalsScreen.tsx` يستخدم WebView وLeaflet وOSM Tiles وLocation | اختبار إذن الموقع، شبكة Tiles، البحث، بطارية/خصوصية الموقع |
| Dataset مستشفيات OSM | مستورد محلياً/مسار استيراد موثق؛ حالة البعيد غير متحققة | migration `20261019000400_osm_hospital_discovery.sql`، `scripts/import_osm_hospitals.py`، `docs/phase4-osm-hospital-import.md` | لا تؤكدوا اللقطة البعيدة أو حداثتها دون فحص `dataset_state` وتاريخ الاستيراد |
| خريطة Hospital | توضيحية وليست خريطة حيّة | `HospitalScreens.tsx:HospitalMapScreen`، `MapPreview` في `BloodLinkUI.tsx` | المواضع Illustrative؛ لا توجد Geocoding أو مواقع مرضى حيّة |
| Directions / Call | روابط خارجية عند توافر البيانات | `NearbyHospitalsScreen.tsx` | فتح المتصفح/الهاتف يعتمد على الجهاز؛ بيانات OSM قد لا تحتوي هاتفاً |
| Chat AI | كود وخادم موجودان؛ اختبار حديث أبلغ عنه المستخدم | `MedicalAssistantScreen`، `medicalAiAssistant.ts`، `medical-ai-assistant/index.ts` | لا يحفظ transcript دائماً؛ لا يقدم تشخيصاً؛ يعتمد `GEMINI_API_KEY` بالخادم |
| استخراج تقارير طبية | منفذ مع موافقة وملكية ودليل؛ جودة النتائج تحتاج تحققاً | `bloodlinkApi.ts`، `PatientScreens.tsx`، `medical-ai-assistant/index.ts` | اختبروا PDF/JPG/PNG. استخراج قيمة فارغة ممكن؛ لا تختلقوا نتيجة |
| حذف التقرير | منفذ بملكية وتنظيف metadata/Storage | `bloodlinkApi.ts:deleteMedicalReport`، `PatientScreens.tsx`، migration `20261021000200...` | اختبروا فشل Storage الجزئي وعدم حذف تقرير مستخدم آخر |
| صور الملف والشعار | كود وخزينة خاصة موجودة | `ProfilePicture.tsx`، `profileMedia.ts`، migration `20261021000300...` | اختبار صلاحيات bucket وSigned URL على البيئة البعيدة |
| دعم PDF/JPG/PNG حتى 10MB | موجود في التحقق والـbucket | `bloodlinkApi.ts`، migration `20261017000100...` | اختبار حدود الحجم وMIME الفعلي على جهاز |
| إعداد Expo/Preview APK | profile موجود | `app.json`، `app.config.ts`، `eas.json`، `.easignore` | Preview داخلي APK، وليس Development Client. آخر build فشل سابقاً بسبب PNG كان JPEG؛ تم تصحيح الملف محلياً، ولم يُشغل EAS بعد |
| اللغة العربية | غير مكتملة | Patient/Hospital Settings تظهر English (US)؛ النصوص في الشاشات إنجليزية | الوثائق عربية؛ واجهة التطبيق ليست مترجمة بالكامل |
| Offline mode | غير مكتمل | لا توجد طبقة مزامنة Offline شاملة | لا تعرضوا وجود وضع Offline |
| دعم ومركز مساعدة | غير مكتمل | الشاشات تعرض رسائل Support unavailable | جهزوا قنوات تواصل خارج العرض ولا تعرضوها كميزة قائمة |

## مصادر الملفات الرئيسة

- `app/` — تعريف الشاشات والمسارات.
- `src/features/patient/PatientScreens.tsx` — Patient home والطلبات والملف والمساعد.
- `src/features/patient/NearbyHospitalsScreen.tsx` — خريطة Patient التفاعلية.
- `src/features/hospital/HospitalScreens.tsx` — Dashboard والطابور والمخزون والإعدادات والتسجيل.
- `src/features/admin/` — لوحة الإدارة والاعتماد وإدارة المنشآت.
- `src/context/AuthContext.tsx` — الجلسات والأدوار وAuth callbacks.
- `src/context/AppDataContext.tsx` — تحميل البيانات والتحديث وRealtime.
- `src/services/bloodlinkApi.ts` — استدعاءات Database/RPC/Storage/Realtime.
- `src/services/pushNotifications.ts` — تسجيل رمز Push والتعطيل قبل Sign out.
- `supabase/migrations/` — مخطط البيانات والصلاحيات والتدفقات.
- `supabase/functions/` — AI وOSM وPush dispatcher.

## ما لم يُثبت بهذه المراجعة

- لم يتم تسجيل الدخول إلى Supabase Dashboard أو استعلام المشروع البعيد.
- لم تُراجع سجلات Edge Function أو Cron الحديثة.
- لم يتم تشغيل التطبيق على Android أو إرسال إشعار تجريبي.
- لم يتم تشغيل EAS Build أو اختبار APK بعد تصحيح صورة الشعار.
- لم يتم اختبار Google OAuth أو معالجة المستندات في هذه الجلسة.
- لا تُعامل نتائج قائمة الملفات المحلية كدليل على نشرها أو تفعيلها في الإنتاج.
