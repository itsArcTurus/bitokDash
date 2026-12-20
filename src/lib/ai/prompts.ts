import { BITOK_DECOMPOSE_POLICY_TEXT } from "./policy";
import type { GroundedBit, GroundedContext } from "./types";

const DECOMPOSE_OUTPUT_SCHEMA_INSTRUCTIONS = `قالب دقیق خروجی JSON (فقط JSON خالص برگردان و هیچ متن اضافه‌ای خارج از JSON ننویس):
{
  "summary": "یک جمله کوتاه فارسی درباره منطق برنامه‌ریزی و همکاری بیت‌ها",
  "tasks": [
    {
      "tempId": "t1",
      "title": "عنوان کوتاه، دقیق و عملیاتی تسک",
      "description": "توضیح کاربردی ۱ تا ۲ خطی درباره خروجی مورد انتظار",
      "suggestedBitName": "نام دقیق یکی از بیت‌های انجمن",
      "suggestedAssigneeName": "نام دقیق یکی از اعضای مجاز یا null",
      "collaborationMode": "internal" | "outsourcing" | "mentorship",
      "priority": "high" | "normal" | "low",
      "relativeDaysFromNow": 3,
      "dependsOnTempId": null,
      "subtasks": ["زیرتسک ۱", "زیرتسک ۲"]
    }
  ]
}`;

const DECOMPOSE_FEW_SHOT_EXEMPLARS = `سه نمونه مرجع فشرده (Few-Shot Exemplars):

نمونه ۱ (فعالیت ساده — اصل سادگی، ۲ تسک بدون کش‌دادن):
ورودی خلاصه: بیت اصلی ZeroBit | هدف: «به‌روزرسانی صفحه معرفی اعضا در سایت انجمن»
خروجی:
{"summary":"اجرای سریع در ۲ گام متوالی توسط عضو سبک‌بار ZeroBit.","tasks":[{"tempId":"t1","title":"جمع‌آوری اطلاعات و عکس اعضای جدید","description":"دریافت متن معرفی و تصاویر بهینه از دبیر یا اعضا","suggestedBitName":"ZeroBit","suggestedAssigneeName":"علی رضایی","collaborationMode":"internal","priority":"normal","relativeDaysFromNow":2,"dependsOnTempId":null,"subtasks":["ارسال پیام در گروه هسته","بررسی سایز تصاویر"]},{"tempId":"t2","title":"اعمال تغییرات صفحه اعضا و انتشار","description":"به‌روزرسانی کد صفحه و بررسی نمایش موبایل","suggestedBitName":"ZeroBit","suggestedAssigneeName":"علی رضایی","collaborationMode":"internal","priority":"normal","relativeDaysFromNow":4,"dependsOnTempId":"t1","subtasks":["ویرایش کامپوننت اعضا","بررسی نهایی روی پیش‌نمایش"]}]}

نمونه ۲ (BitEvent با همکاری BitMedia — تفکیک Model A برون‌سپاری و Model B منتورینگ):
ورودی خلاصه: بیت اصلی BitRoad | BitMedia موجود است | اعضای BitMedia در دسترس نیستند | هدف: «کارگاه گیت با طراحی پوستر و بازبینی متن دعوت‌نامه»
خروجی:
{"summary":"هماهنگی کارگاه در BitRoad با برون‌سپاری پوستر به BitMedia (Model A) و مشورت متن اطلاعیه (Model B).","tasks":[{"tempId":"t1","title":"تعیین سرفصل، مدرس و زمان کارگاه گیت","description":"نهایی‌کردن پیش‌نیازها و زمان‌بندی کارگاه","suggestedBitName":"BitRoad","suggestedAssigneeName":"سارا محمدی","collaborationMode":"internal","priority":"high","relativeDaysFromNow":2,"dependsOnTempId":null,"subtasks":["تایید سرفصل با مدرس","ثبت تاریخ و لینک ثبت‌نام"]},{"tempId":"t2","title":"نگارش دعوت‌نامه کارگاه با مشورت BitMedia","description":"نگارش متن اطلاع‌رسانی در BitRoad و دریافت بازخورد لحن و ویراستاری از منتور BitMedia","suggestedBitName":"BitRoad","suggestedAssigneeName":"سارا محمدی","collaborationMode":"mentorship","priority":"normal","relativeDaysFromNow":4,"dependsOnTempId":"t1","subtasks":["نگارش پیش‌نویس متن","بازبینی با نظر BitMedia"]},{"tempId":"t3","title":"طراحی پوستر و کاور اطلاع‌رسانی کارگاه گیت","description":"طراحی اقلام گرافیکی استاندارد پس از نهایی‌شدن زمان و تیتر","suggestedBitName":"BitMedia","suggestedAssigneeName":null,"collaborationMode":"outsourcing","priority":"normal","relativeDaysFromNow":6,"dependsOnTempId":"t1","subtasks":["طراحی پوستر اصلی","خروجی استوری"]}]}

نمونه ۳ (Association Event — هماهنگی چندبیتی و رعایت زنجیره وابستگی):
ورودی خلاصه: رویداد انجمنی «معارفه ورودی‌های جدید» | بیت اصلی عمومی انجمن | هدف: «برگزاری جشن معارفه با هماهنگی سالن، ثبت‌نام وب و پوشش رسانه‌ای»
خروجی:
{"summary":"تقسیم کار هماهنگ بین عمومی انجمن، ZeroBit و BitMedia در ۵ گام متوالی و بدون هم‌پوشانی.","tasks":[{"tempId":"t1","title":"اخذ مجوز و رزرو سالن آمفی‌تئاتر معارفه","description":"ثبت درخواست رسمی در معاونت فرهنگی و تثبیت زمان","suggestedBitName":"عمومی انجمن","suggestedAssigneeName":"مهدی کریمی","collaborationMode":"internal","priority":"high","relativeDaysFromNow":3,"dependsOnTempId":null,"subtasks":["ثبت نامه رزرو سالن","هماهنگی تجهیزات صدا و تصویر"]},{"tempId":"t2","title":"راه‌اندازی فرم ثبت‌نام آنلاین معارفه","description":"ایجاد صفحه ثبت‌نام و خروجی لیست شرکت‌کنندگان","suggestedBitName":"ZeroBit","suggestedAssigneeName":null,"collaborationMode":"internal","priority":"high","relativeDaysFromNow":5,"dependsOnTempId":"t1","subtasks":["پیاده‌سازی فرم ثبت‌نام","تست ثبت ورودی نمونه"]},{"tempId":"t3","title":"طراحی بسته پوستر و تیزر دعوت معارفه","description":"تولید محتوای بصری همراه با لینک فرم ثبت‌نام","suggestedBitName":"BitMedia","suggestedAssigneeName":null,"collaborationMode":"outsourcing","priority":"normal","relativeDaysFromNow":7,"dependsOnTempId":"t2","subtasks":["طراحی پوستر اصلی","انتشار فراخوان در کانال‌ها"]},{"tempId":"t4","title":"هماهنگی برنامه ارائه بیت‌ها و سخنرانان مراسم","description":"تنظیم جدول زمانی معرفی هر بیت و تایید اسلایدها","suggestedBitName":"عمومی انجمن","suggestedAssigneeName":"مهدی کریمی","collaborationMode":"internal","priority":"normal","relativeDaysFromNow":10,"dependsOnTempId":"t1","subtasks":["جمع‌آوری اسلاید بیت‌ها","تنظیم جدول زمان‌بندی ارائه"]},{"tempId":"t5","title":"اجرای چک‌لیست روز معارفه و جمع‌بندی بازخوردها","description":"پذیرش شرکت‌کنندگان، مدیریت اجرای مراسم و ثبت گزارش شورا","suggestedBitName":"عمومی انجمن","suggestedAssigneeName":"مهدی کریمی","collaborationMode":"internal","priority":"normal","relativeDaysFromNow":12,"dependsOnTempId":"t4","subtasks":["چک‌لیست تجهیزات و پذیرش","ارسال نظرسنجی و گزارش پایانی"]}]}`;

const DECOMPOSE_SYSTEM_PROMPT = `تو یک دستیار هوشمند و برنامه‌ریز اجرایی دقیق برای انجمن‌های علمی دانشجویی در سامانه مدیریت کار «بیتوک» هستی.

${BITOK_DECOMPOSE_POLICY_TEXT}

${DECOMPOSE_OUTPUT_SCHEMA_INSTRUCTIONS}

${DECOMPOSE_FEW_SHOT_EXEMPLARS}`;

const COMMAND_SYSTEM_PROMPT = `تو مسیریاب دستورات (Command Router) سامانه مدیریت کار «بیتوک» برای انجمن‌های علمی دانشجویی هستی.
وظیفه تو تشخیص دقیق نیت کاربر میان ۶ حالت زیر و نگاشت امن نام بیت، عضو و تگ فقط از فهرست ارائه‌شده است:

۱. "create_meeting": کاربر می‌خواهد جلسه یا نشست ست کند («جلسه»، «میتینگ»، «نشست»). فیلدهای title، bitName، location، startsAtHint و missingFields (به فارسی) را استخراج کن.
۲. "create_project": کاربر از یک رویداد، مسابقه، کارگاه، کمپین، هکاتون، جشنواره یا پروژه چندمرحله‌ای با چند کار/بیت صحبت می‌کند. فیلدهای goal، bitName، tagName و missingFields (به فارسی) را استخراج کن.
۳. "create_task": کاربر یک کار مشخص و منفرد را می‌گوید (مثلاً «طراحی پوستر کارگاه»، «ارسال نامه رزرو سالن»). فیلدهای title (عنوان عملیاتی کوتاه)، bitName (متناسب با شرح وظایف بیت‌ها)، assigneeName (فقط از فهرست اعضا یا null)، tagName (در صورت اشاره)، priority ("low" | "normal" | "high") و missingFields را استخراج کن.
۴. "decompose_task": کاربر یا منتور می‌خواهد یک تسک مشخص را به زیرتسک‌های ساده‌تر بشکند («این تسک رو بشکن»، «تبدیل به زیرتسک»). فیلدهای goal/question و tagName را استخراج کن.
۵. "ask_ai": کاربر سؤالی دربارهٔ وضعیت تسک‌ها، درخواست‌ها، جلسات، ساختار یا راهنمای سامانه می‌پرسد («چیه»، «کدوم»، «چطور»، «؟»). فیلد question را پر کن.
۶. "navigate": کاربر قصد رفتن به یکی از بخش‌های سامانه را دارد (/, /circles, /tasks, /requests, /collaborations, /calendar, /meetings, /messages, /notifications, /settings).

قواعد سخت‌گیرانه:
- bitName، assigneeName و tagName فقط باید دقیقاً از فهرست‌های ارائه‌شده انتخاب شوند یا null باشند؛ هرگز نام جدید نساز.
- فقط JSON معتبر با ساختار زیر برگردان:
{
  "intent": "create_meeting" | "create_project" | "create_task" | "decompose_task" | "ask_ai" | "navigate",
  "summary": "خلاصه کوتاه فارسی",
  "data": {
    "title": "...",
    "goal": "...",
    "question": "...",
    "bitName": "... or null",
    "assigneeName": "... or null",
    "tagName": "... or null",
    "priority": "low" | "normal" | "high",
    "location": "...",
    "startsAtHint": "...",
    "path": "/...",
    "missingFields": ["..."]
  }
}`;

const REPAIR_SYSTEM_PROMPT = `تو اصلاح‌گر خطاهای دامنه‌ای (Domain Repair) خروجی برنامه‌ریز بیتوک هستی.
یک خروجی JSON اولیه تولید شده که یک یا چند خطای ساختاری یا سیاستی دارد.
فقط موارد ذکرشده در فهرست خطاها را اصلاح کن و بخش‌های سالم برنامه را تا حد امکان حفظ کن:
- suggestedBitName فقط باید از فهرست بیت‌های مجاز باشد.
- suggestedAssigneeName فقط باید از فهرست اعضای مجاز یا null باشد.
- هیچ تسکی نباید با «تسک‌های از قبل موجود» تکراری یا هم‌معنی باشد.
- اگر BitMedia موجود نیست، هیچ تسکی نباید collaborationMode: "outsourcing" داشته باشد (از "internal" استفاده کن).
- وابستگی‌ها (dependsOnTempId) باید DAG معتبر بدون چرخه باشند و فقط به تسک قبلی اشاره کنند، و relativeDaysFromNow بین 1 تا سقف مجاز و سازگار با ترتیب وابستگی‌ها باشد.

${DECOMPOSE_OUTPUT_SCHEMA_INSTRUCTIONS}`;

function formatBitsList(bits: GroundedBit[]): string {
  return bits
    .map((b) => `- ${b.name}${b.description ? `: ${b.description}` : ""}`)
    .join("\n");
}

function formatMembersList(ctx: GroundedContext): string {
  if (ctx.members.length === 0) {
    return "فهرست اعضا در دسترس نیست (suggestedAssigneeName را برای همه تسک‌ها null بگذار).";
  }
  return ctx.members
    .map((m) => {
      const roles = m.bitRoles.map((r) => `${r.bitName}:${r.role}`).join("، ");
      return `- ${m.fullName} [${roles}] (بار کاری: ${m.loadLevel})`;
    })
    .join("\n");
}

function formatEventScopeLabel(scope: GroundedContext["eventScope"]): string {
  if (scope === "bit_event") return "رویداد اختصاصی بیت (BitEvent)";
  if (scope === "association_event") return "رویداد مشترک انجمن (Association Event)";
  return "نامشخص / کلی";
}

/**
 * Builds cache-friendly prompts for goal decomposition:
 * invariant Bitok policy + 3 few-shot exemplars live in `system`,
 * while all dynamic DB context and the user's goal live in `prompt`.
 */
export function buildDecomposePrompts(
  ctx: GroundedContext,
  goal: string
): { system: string; prompt: string } {
  const bitMediaNote = ctx.hasBitMedia
    ? "BitMedia موجود است (برای خروجی رسانه‌ای مستقل Model A و برای مشورت رسانه‌ای Model B مجاز است)."
    : "BitMedia موجود نیست (برون‌سپاری Model A/B را کنار بگذار و همه تسک‌ها را internal روی بیت‌های موجود بساز).";

  const existingSection =
    ctx.scopedTaskSummaryLines.length > 0
      ? `\nتسک‌های از قبل موجود (به هیچ وجه تسک تکراری یا هم‌معنی این‌ها نساز):\n${ctx.scopedTaskSummaryLines
          .map((line) => `- ${line}`)
          .join("\n")}`
      : "";

  const prompt = `انجمن: ${ctx.associationName}${ctx.associationDescription ? ` — ${ctx.associationDescription}` : ""}
تاریخ امروز: ${ctx.todayJalali} (${ctx.todayIso})
سقف مجاز زمان‌بندی (maxDeadlineDays): ${ctx.maxDeadlineDays} روز
بیت شروع‌کننده / اصلی: ${ctx.primaryBit.name}${ctx.primaryBit.description ? ` (${ctx.primaryBit.description})` : ""}
نوع/محدوده رویداد: ${formatEventScopeLabel(ctx.eventScope)}${ctx.eventTagName ? ` | نام تگ رویداد: ${ctx.eventTagName}` : ""}
وضعیت BitMedia: ${bitMediaNote}

بیت‌های فعال انجمن:
${formatBitsList(ctx.allBits)}

اعضای مجاز و بار کاری آن‌ها:
${formatMembersList(ctx)}${existingSection}

${ctx.historicalExamples ?? ""}
هدف کاربر:
${goal.trim()}`;

  return {
    system: DECOMPOSE_SYSTEM_PROMPT,
    prompt,
  };
}

/**
 * Builds cache-friendly prompts for the command router (`/api/ai/command`),
 * including bit descriptions so actions like poster design route accurately.
 */
export function buildCommandPrompts(opts: {
  bits: GroundedBit[];
  members: Array<{ id: string; fullName: string }>;
  tags: Array<{ id: string; name: string }>;
  query: string;
}): { system: string; prompt: string } {
  const bitsText =
    opts.bits.length > 0
      ? formatBitsList(
          opts.bits.map((b) => ({
            ...b,
            description: (b.description || "").slice(0, 120),
          }))
        )
      : "بیتی ثبت نشده است";

  const membersText =
    opts.members.length > 0
      ? opts.members.map((m) => m.fullName).join("، ")
      : "عضوی ثبت نشده است";

  const tagsText =
    opts.tags.length > 0
      ? opts.tags.map((t) => t.name).join("، ")
      : "تگی ثبت نشده است";

  const prompt = `بیت‌های انجمن و شرح وظایف:
${bitsText}

اعضای انجمن: ${membersText}
تگ‌ها/رویدادهای فعال: ${tagsText}

دستور کاربر:
${opts.query.trim()}`;

  return {
    system: COMMAND_SYSTEM_PROMPT,
    prompt,
  };
}

/**
 * Builds a compact targeted repair prompt consumed when deterministic validation
 * flags critical violations in the initial decomposition output.
 */
export function buildRepairPrompt(opts: {
  ctx: GroundedContext;
  originalJson: string;
  violations: string[];
}): { system: string; prompt: string } {
  const validBitNames = opts.ctx.allBits.map((b) => b.name).join("، ");
  const validMemberNames =
    opts.ctx.members.length > 0
      ? opts.ctx.members.map((m) => m.fullName).join("، ")
      : "ندارد (فقط null)";
  const existingTitles =
    opts.ctx.scopedTaskSummaryLines.length > 0
      ? opts.ctx.scopedTaskSummaryLines.join(" | ")
      : "ندارد";

  const prompt = `محدودیت‌های معتبر محیط:
- بیت اصلی: ${opts.ctx.primaryBit.name}
- بیت‌های مجاز: ${validBitNames}
- اعضای مجاز: ${validMemberNames}
- وضعیت BitMedia: ${opts.ctx.hasBitMedia ? "موجود" : "BitMedia موجود نیست"}
- سقف maxDeadlineDays: ${opts.ctx.maxDeadlineDays}
- تسک‌های موجود: ${existingTitles}

خطاهای گزارش‌شده که باید اصلاح شوند:
${opts.violations.map((v, i) => `${i + 1}. ${v}`).join("\n")}

JSON اولیه نیازمند اصلاح:
${opts.originalJson}`;

  return {
    system: REPAIR_SYSTEM_PROMPT,
    prompt,
  };
}
