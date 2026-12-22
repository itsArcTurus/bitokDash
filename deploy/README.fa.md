# نصب بیتوک روی VPS با Docker

برنامه، حساب‌ها، داده‌های انجمن، اتصال حساب تلگرام و صف ارسال اعلان روی VPS ذخیره می‌شوند. پوشه relay یک پروژه مستقل Vercel برای ارتباط با مدل و تلگرام است.

## پیش‌نیازها

- VPS لینوکس با Docker Engine و Docker Compose
- دامنه متصل به IP سرور و پورت‌های 80 و 443 باز
- دسترسی HTTPS سرور به دامنه واسط Vercel
- فضای دیسک پایدار و محل جداگانه برای بکاپ
- بات تلگرام و نام کاربری آن
- کلید مدل و دسترسی معتبر آن در منطقه اجرای واسط

## واسط Vercel

در Vercel پروژه جدیدی از همین ریپو بسازید و Root Directory را relay بگذارید. Framework Preset را Other و Install Command و Build Command را خالی بگذارید. runtime نود 22 است.

متغیرهای relay/.env.example را در تنظیمات پروژه وارد کنید.

- RELAY_SECRET یک مقدار تصادفی حداقل 32 کاراکتری است و باید در VPS هم به عنوان BITOK_RELAY_SECRET ثبت شود.
- GEMINI_API_KEY کلید واقعی Gemini است.
- AI_ALLOWED_MODELS فهرست مدل‌های مجاز با جداکننده کاماست. مدل AI_MODEL سرور و مدل‌های پیش‌فرض router، decomposer و repair را در آن بگذارید. تنظیم یک AI_MODEL مشخص روی VPS همه tierها را به همان مدل می‌فرستد.
- TELEGRAM_BOT_TOKEN توکن بات است.
- AI_API_KEY و AI_BASE_URL فقط در صورت استفاده از سرویس سازگار با OpenAI لازم‌اند.

کلیدهای سرویس‌ها در فایل تنظیمات VPS لازم نیستند. محدودیت‌های مصرف و بودجه Vercel و سرویس مدل را متناسب با مصرف انجمن تنظیم کنید. قبل از انتقال دامنه اصلی، ارتباط سرور با واسط و یک درخواست واقعی مدل را بررسی کنید.

## آماده‌کردن فایل تنظیمات

از ریشه ریپو اجرا کنید.

```sh
cp deploy/.env.production.example deploy/.env.production
mkdir -p deploy/data
sudo chown 1000:1000 deploy/data
chmod 700 deploy/data
```

دامنه واقعی را در BITOK_DOMAIN و APP_URL وارد کنید. BITOK_RELAY_URL آدرس HTTPS پروژه مستقل واسط است. برای JWT_SECRET مقدار تصادفی اختصاصی ثبت کنید. اگر می‌خواهید نشست‌های فعلی پس از انتقال معتبر بمانند، همان JWT_SECRET قبلی را به شکل امن منتقل کنید. AI_MODEL را با مدل مجاز واسط هماهنگ کنید.

فایل deploy/.env.production شامل اسرار است و از Git و Docker build context خارج شده است. آن را با دسترسی محدود روی سرور نگه دارید.

## انتقال دیتابیس فعلی

هنگام انتقال نهایی، نوشتن در نسخه قبلی را موقتاً متوقف کنید تا تغییری پس از گرفتن نسخه نهایی جا نماند.

با Node و وابستگی‌های پروژه، متغیرهای زیر را فقط در محیط ترمینال تنظیم کنید. مقادیر واقعی را وارد Git نکنید.

```sh
export EXPORT_DATABASE_URL='libsql://YOUR-DATABASE'
export EXPORT_DATABASE_AUTH_TOKEN='YOUR-DATABASE-TOKEN'
export EXPORT_SQLITE_PATH='/absolute/path/to/bitokDash/deploy/data/system.db'
npm ci
npm run db:export:sqlite
sudo chown 1000:1000 deploy/data/system.db
chmod 600 deploy/data/system.db
```

ابزار خروجی، منبع را فقط می‌خواند، فایل موجود را جایگزین نمی‌کند و تعداد ردیف‌ها، روابط و سلامت فایل خروجی را بررسی می‌کند. مسیر مقصد باید روی دیسک پایدار باشد. خروجی شامل همه جداول و تاریخچه مایگریشن است.

پس از راه افتادن AI از طریق واسط، کلید قدیمی مدل را از تنظیمات AI دیتابیس محلی پاک کنید تا تنها محل نگهداری کلید سرویس، پروژه واسط باشد.

## ساخت و اجرا

```sh
docker compose -f deploy/compose.yaml build
docker compose -f deploy/compose.yaml --profile maintenance run --rm migrate
docker compose -f deploy/compose.yaml up -d web caddy
docker compose -f deploy/compose.yaml logs --tail=100 web caddy
```

مایگریشن فقط روی فایل مشخص‌شده در SYSTEM_DATABASE_URL اجرا می‌شود. ابزار، تاریخچه دیتابیس را پیش از اعمال تغییرات بررسی می‌کند. برای دیتابیس خالی، ساختار را می‌سازد. برای انتقال کاربران فعلی از فایل خروجی استفاده کنید.

پس از بررسی ورود، دعوت، نقش‌ها، ثبت و تکمیل تسک و AI، سرویس ارسال تلگرام را اجرا کنید.

```sh
docker compose -f deploy/compose.yaml up -d telegram
docker compose -f deploy/compose.yaml logs --tail=100 telegram
```

حالت پیش‌فرض TELEGRAM_RECEIVE_MODE=shared برای بات فعلی انجمن است. worker بیتوک فقط اعلان‌ها را ارسال می‌کند و دریافت پیام‌های بات در سرویس فعلی باقی می‌ماند.

کد اتصال برای سرویس پایتون در شاخه codex/bitok-account-link ریپوی [telegram-bot](https://github.com/itsArcTurus/telegram-bot/tree/codex/bitok-account-link) موجود است. مراحل مسئول بات در [راهنمای اتصال](https://github.com/itsArcTurus/telegram-bot/blob/codex/bitok-account-link/BITOK_INTEGRATION.fa.md) آمده است.

در زمان بررسی، webhook آنلاین روی bitmedia-bot.bdya277.workers.dev فعال بود و سورس Worker در دسترس نبود. برای فعال‌سازی همان بات آنلاین، router اتصال باید در دریافت‌کننده واقعی نصب شود. مراحل سرویس پایتون و قرارداد API در راهنمای بالا توضیح داده شده است.

در محیط سرویس بات، BITOK_APP_URL را برابر آدرس HTTPS بیتوک و BITOK_TELEGRAM_BRIDGE_SECRET را برابر مقدار همان متغیر در VPS تنظیم کنید. این کلید با کلید ارتباط VPS و واسط متفاوت است.

برای بات اختصاصی که سرویس دریافت دیگری ندارد، TELEGRAM_RECEIVE_MODE=polling قابل استفاده است. این حالت نباید برای بات فعلی انجمن فعال شود. در حالت polling، worker وجود webhook فعال را بررسی می‌کند.

کاربر از تنظیمات سایت لینک اتصال را می‌گیرد و در بات Start می‌زند. لینک 10 دقیقه اعتبار دارد و یک‌بار مصرف است. فقط پیام خصوصی صاحب همان حساب تلگرام پذیرفته می‌شود. کاربر می‌تواند اتصال را قطع کند. فقط اعلان‌های جدید پس از اتصال ارسال می‌شوند.

اعلان‌ها قبل از ارسال از نظر فعال‌بودن کاربر، اتصال حساب و دسترسی فعلی به Circle بررسی می‌شوند. خطاهای موقت با فاصله بیشتر دوباره تلاش می‌شوند. ارسال موفق دوباره تکرار نمی‌شود. قطع شبکه پس از پذیرش پیام توسط تلگرام می‌تواند باعث تکرار موردی شود، چون Telegram sendMessage شناسه رفع تکرار ندارد.

## بکاپ و به‌روزرسانی

پوشه deploy/data باید همراه با نسخه کد و فایل امن تنظیمات پشتیبان‌گیری شود. بکاپ را به محل دیگری هم منتقل کنید. پیش از هر به‌روزرسانی، یک بکاپ سازگار بگیرید. برای روش ساده و قابل اتکا، سرویس‌های نویسنده را کوتاه‌مدت متوقف کنید.

```sh
docker compose -f deploy/compose.yaml stop web telegram
cp deploy/data/system.db /YOUR-BACKUP-DIRECTORY/system-backup.db
docker compose -f deploy/compose.yaml build
docker compose -f deploy/compose.yaml --profile maintenance run --rm migrate
docker compose -f deploy/compose.yaml up -d
```

در صورت استفاده از WAL، از ابزار backup خود SQLite یا کپی همه فایل‌ها در زمان توقف کامل نویسنده‌ها استفاده کنید. بازگشت از تغییرات ساختاری به نسخه قبلی باید با فایل بکاپ سازگار همان نسخه انجام شود.

پس از انتقال دامنه و تأیید عملکرد، نسخه قبلی را از دسترس کاربران خارج کنید تا داده‌ها بین دو دیتابیس جدا نوشته نشوند.
