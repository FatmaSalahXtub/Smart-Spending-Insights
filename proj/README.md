# مصروفي · Masroufi

دفتر مصاريف شخصي بثلاث لغات (العربية · Français · English). Made with ♥ by Fatma Salah.

## على جهازك · En local
```bash
npm install
copy .env.example .env     # (Mac/Linux: cp .env.example .env)
npm run dev                # http://localhost:3000
```
محليًا تُحفظ البيانات في `database/expenses.json`. يسجّل كل شخص حسابه الخاص.

## النشر المجاني للعموم
**الحزمة**: GitHub (الكود) + Neon (قاعدة بيانات PostgreSQL مجانية دائمة) + Render (تشغيل الموقع مجانًا) + UptimeRobot (يبقي الموقع مستيقظًا).

1. **Neon**: أنشئ حسابًا على neon.com ← مشروعًا جديدًا ← انسخ **Connection string** (يبدأ بـ `postgresql://`).
2. **GitHub**: أنشئ مستودعًا **Private** وارفع إليه ملفات المشروع (دون `node_modules` ودون `.env`).
3. **Render**: New ← **Blueprint** ← اختر المستودع. سيطلب منك `DATABASE_URL` فالصق رابط Neon. (`SESSION_SECRET` يُولَّد تلقائيًا، و`GEMINI_API_KEY` اختياري.)
4. بعد النشر افتح رابط `https://....onrender.com` وسجّل حسابًا للتجربة.
5. **UptimeRobot**: أضف Monitor من نوع HTTP(s) بالرابط `https://....onrender.com/api/health` كل 5 دقائق.

## كيف تُحفظ البيانات
كل التعديلات تُحفظ في Neon بعد أقل من ثانية، وعند إيقاف الخادم أو إعادة نشره تُحفظ آخر التعديلات قبل الإغلاق.
كل مستخدم له سجل واحد في جدول `accounts` (البريد فريد على مستوى القاعدة).
عند أول تشغيل مع قاعدة فارغة، إن وُجد ملف `database/expenses.json` محليًا يُستورد تلقائيًا.

## الأمان
جلسات موقّعة، كلمات مرور bcrypt، عزل كامل بين المستخدمين، تحديد محاولات الدخول، ومفاتيح سرية في إعدادات الاستضافة فقط.

## الترجمة
كل النصوص في `src/lib/translations.ts` بصيغة `'English': ['عربي', 'Français']`.
