# تحویل واسط AI و تلگرام بیتوک

واسط در تیم arcturus10 روی پروژه bitok-relay منتشر شده است.

- نشانی پایدار واسط برابر https://bitok-relay.vercel.app است.
- مسیر AI برابر /api/ai است.
- مسیر تلگرام برابر /api/telegram است.
- مدل فعال gemini-2.5-flash است.
- بات متصل CE_bitokBot است.
- برنامه و تمام داده‌های بیتوک روی VPS نگهداری می‌شوند.
- کلید مدل و توکن بات در متغیرهای محیطی پروژه واسط در Vercel ذخیره شده‌اند.

## فایل‌های خصوصی موردنیاز

از مالک پروژه فایل .env.vps-owner.local را دریافت و آن را به deploy/.env.production منتقل کنید. فایل .env.bot-owner.local فقط برای مسئول اجرای بات است. این فایل‌ها در ریپو موجود نیستند و نباید در Git ثبت شوند.

VERCEL_TOKEN فقط برای مدیریت انتشار است و برای اجرای VPS یا بات لازم نیست.

## دامنه

هنوز دامنه نهایی انتخاب نشده است. در فایل VPS، CHANGE_ME_DOMAIN را در BITOK_DOMAIN و APP_URL با دامنه واقعی جایگزین کنید. در فایل تنظیمات بات، BITOK_APP_URL را با همان آدرس HTTPS بیتوک تکمیل کنید.

JWT_SECRET فایل تحویل برای سرور جدید تولید شده است. با استفاده از آن، کاربران پس از انتقال باید دوباره وارد شوند. برای حفظ نشست‌های فعلی، مالک می‌تواند کلید نشست موجود را به شکل امن جایگزین کند.

## تنظیمات VPS

متغیرهای فایل خصوصی برای همین ساختار Docker تنظیم شده‌اند.

| متغیر | مقدار یا کاربرد |
| --- | --- |
| SYSTEM_DATABASE_URL | file:/data/system.db |
| SYSTEM_DATABASE_AUTH_TOKEN | خالی |
| BITOK_RELAY_URL | https://bitok-relay.vercel.app |
| BITOK_RELAY_SECRET | کلید مشترکِ آماده در فایل خصوصی |
| AI_PROVIDER | gemini |
| AI_MODEL | gemini-2.5-flash |
| TELEGRAM_BOT_USERNAME | CE_bitokBot |
| TELEGRAM_RECEIVE_MODE | shared |
| BITOK_TELEGRAM_BRIDGE_SECRET | کلید مستقل سرویس بات، آماده در فایل خصوصی |
| JWT_SECRET | کلید نشست آماده در فایل خصوصی |
| BITOK_DOMAIN و APP_URL | پس از انتخاب دامنه تکمیل شوند |

برای ساخت، انتقال دیتابیس، مایگریشن و اجرا از README.fa.md همین پوشه استفاده کنید. در clone، شاخه codex/vps-relay-docker را انتخاب کنید.

## اتصال بات فعلی

بات آنلاین webhook فعال دارد. نسخه main ریپوی ارائه‌شده در زمان بررسی از aiogram و polling استفاده می‌کرد. پیش از نصب، نسخه‌ای را مشخص کنید که واقعاً دریافت پیام‌های بات آنلاین را انجام می‌دهد. پردازش دریافت جدیدی برای بات فعلی اجرا نکنید.

برای کد سازگار با ریپوی itsArcTurus/telegram-bot، patch آماده شده است. در ریشه ریپوی بات، با فرض اینکه ریپوی بیتوک در پوشه مجاور است اجرا کنید.

```sh
git apply --check ../bitokDash/deploy/telegram-bot.patch
git apply ../bitokDash/deploy/telegram-bot.patch
```

این patch فایل handlers/bitok_link.py را اضافه می‌کند و router آن را پیش از routerهای فعلی ثبت می‌کند. در نسخه‌ای با entrypoint متفاوت، فایل deploy/telegram_bot_bridge.py را به handlers/bitok_link.py منتقل کنید و bitok_link_router را در Dispatcher فعلی، پیش از سایر routerها ثبت کنید.

متغیرهای .env.bot-owner.local را به محیط سرویس فعلی بات اضافه و همان سرویس را بازراه‌اندازی کنید.

- BITOK_APP_URL آدرس HTTPS سایت روی VPS است.
- BITOK_TELEGRAM_BRIDGE_SECRET باید دقیقاً با مقدار همین متغیر در VPS برابر باشد.

کاربر از تنظیمات بیتوک لینک اتصال می‌گیرد و در همان بات Start می‌زند. فرمان اختصاصی با پیشوند bitok_ از سرویس موجود بات به مسیر /api/integrations/telegram/link بیتوک ارسال می‌شود. حساب فقط با لینک معتبر و یک‌بارمصرف و درخواست معتبر سرویس بات متصل می‌شود.

worker بیتوک در حالت shared فقط صف اعلان‌ها را ارسال می‌کند. دریافت پیام و مدیریت webhook در سرویس فعلی بات باقی می‌ماند.

## نتیجه بررسی انتشار

- درخواست بدون اعتبارنامه به واسط با وضعیت 401 رد شد.
- مدل gemini-2.5-flash از طریق واسط با وضعیت 200 پاسخ CONNECTION_OK داد.
- درخواست ساختاریافته با کتابخانه AI خود برنامه از مسیر واسط موفق بود. کلید Gemini در محیط سمت برنامه تنظیم نشده بود.
- متد getMe تلگرام با وضعیت 200 پاسخ داد و نام بات تأیید شد.
- پیام آزمایشی به اعضای واقعی ارسال نشده است.

اتصال کامل اعلان‌ها پس از راه‌اندازی VPS، نصب router در سرویس واقعی بات و اتصال یک حساب آزمایشی بررسی شود.

## انتشارهای بعدی واسط

Production فعلی از شاخه codex/vps-relay-docker به شکل صریح منتشر شده است. برای انتشار خودکار تغییرات همین شاخه، Branch Tracking محیط Production پروژه bitok-relay را در تنظیمات Vercel روی codex/vps-relay-docker قرار دهید. پس از ادغام این نسخه در main، آن تنظیم را با شاخه مقصد هماهنگ کنید.
