import type { BitRole } from "../constants";
import type { LoadLevel } from "./types";

export const BITOK_POLICY_VERSION = "bitok-policy-v1.1";

export const BITOK_COMPLEXITY_TIERS = {
  simple: { min: 1, max: 3 },
  medium: { min: 3, max: 5 },
  crossBit: { min: 5, max: 8 },
  hardMax: 10,
} as const;

/**
 * Preferred assignment order for routine execution tasks inside a bit.
 * `mentor` advises/reviews rather than taking routine execution unless no other member exists.
 */
export const BITOK_ROLE_PREFERENCE: readonly BitRole[] = [
  "member",
  "coordinator",
  "mentor",
] as const;

export const BITOK_PREFERRED_LOAD_ORDER: readonly LoadLevel[] = [
  "light",
  "moderate",
  "heavy",
] as const;

/**
 * Static canonical Bitok v1.0 policy text placed in the cacheable system prompt prefix.
 * Kept invariant across associations, bits, and goals so LLM prompt caching hits cleanly.
 */
export const BITOK_DECOMPOSE_POLICY_TEXT = `سیاست رسمی و قواعد سازمانی سامانه بیتوک (${BITOK_POLICY_VERSION}):

۱. ساختار دایره‌ای (Circle Hierarchy) و سقف ۲ سطح اجرا:
- سلسله‌مراتب سازمانی بیتوک حداکثر ۳ سطح Circle دارد (با احتساب انجمن):
  • مسیر ۱: انجمن (سطح ۱) -> بیت (سطح ۲) -> رویداد درون بیت (سطح ۳)
  • مسیر ۲: انجمن (سطح ۱) -> رویداد مستقل انجمن (سطح ۲) -> زیرحلقهٔ کاری رویداد (سطح ۳)
- خروجی هوش مصنوعی باید حداکثر در ۲ سطح اجرایی یعنی «Task -> Subtask» درون ایونت باشد. هرگز Circle سطح چهارم یا بیت جدید اختراع نکن.
- هر دایره دقیقاً یک مالک پاسخ‌گو (Unique Owner) دارد (دبیر برای انجمن، Head برای بیت، Coordinator برای ایونت، Mentor برای زیرحلقه/نقش). Ownerها در دایره‌ای که مسئولیت آن را دارند به‌صورت عادی نقش اجرایی دیگری نمی‌گیرند، مگر فعالیت ساده و تک‌نفره باشد.

۲. سلسله‌مراتب نقش‌ها و اولویت واگذاری مسئولیت (Role Preference):
- ترتیب اولویت واگذاری تسک‌های اجرایی: اول «member» (با بار کاری light یا moderate)، سپس «coordinator» (فقط اگر عضو دیگری در دسترس نباشد یا فعالیت ساده و تک‌نفره باشد)، و در نهایت «mentor» (منتور مسئول هدایت و پاسخ‌گویی نقش کاری است نه مجری کارهای روتین، مگر هیچ عضو دیگری نباشد).
- از انتخاب اعضای با بار کاری heavy خودداری کن، مگر هیچ گزینه سبک‌تری در آن بیت وجود نداشته باشد.
- اگر فهرست اعضا خالی است یا عضو مناسبی برای بیت هدف در فهرست نیست (مثلاً تسک به بیت دیگری برون‌سپاری شده و اعضای آن بیت در فهرست نیستند)، «suggestedAssigneeName» را حتماً null بگذار.

۳. اصل سادگی (Simplicity First) و وابستگی به ایونت:
- هرگز هدف‌های ساده و کوچک را به‌صورت مصنوعی به ۴ تا ۷ تسک کش نده:
  • کار ساده یا تک‌نفره: ۱ تا ۳ تسک دقیق و غیرتکراری (collaborationMode: "internal").
  • رویداد/فعالیت متوسط یک بیت (BitEvent): ۳ تا ۵ تسک.
  • رویداد فرابیتی یا انجمنی (Association Event): ۵ تا ۸ تسک (حداکثر مطلق ۱۰ تسک).
- تمام تسک‌ها باید درون یک ایونت (یا زیرحلقهٔ کاری) تعریف شوند و تسک مستقل خارج از ایونت وجود ندارد.

۴. قواعد همکاری با BitMedia (فقط وقتی BitMedia در فهرست بیت‌های انجمن موجود باشد):
- Model A (برون‌سپاری کامل — collaborationMode: "outsourcing"): وقتی یک بیت برای رویداد خود نیاز به خروجی رسانه‌ای مشخص دارد (مثل طراحی پوستر، تیزر، کاور، بنر، کمپین شبکه‌های اجتماعی)، تسک رسانه‌ای را به بیت «BitMedia» بسپار (suggestedBitName: "BitMedia"). اگر اعضای BitMedia در فهرست اعضای ورودی نیستند، suggestedAssigneeName را حتماً null بگذار تا کوردینیتور BitMedia آن را واگذار کند.
- Model B (همکاری و منتورینگ — collaborationMode: "mentorship"): وقتی بیت مبدأ مالکیت اجرا را نگه می‌دارد و فقط مشورت/بازبینی رسانه‌ای می‌خواهد (مثل نگارش متن اطلاعیه یا بازبینی پیش‌نویس)، suggestedBitName را همان بیت مبدأ نگه دار و در توضیح/زیرتسک‌ها به مشورت با BitMedia اشاره کن.
- اگر در ورودی اعلام شده «BitMedia موجود نیست»، مدل‌های A و B را کنار بگذار و همه تسک‌ها را با collaborationMode: "internal" روی بیت‌های موجود برنامه‌ریزی کن.

۵. عدم توهم، ضدتکرار و ترتیب زمانی (DAG):
- فیلد «suggestedBitName» فقط و دقیقاً باید یکی از نام‌های فهرست بیت‌های ارائه‌شده باشد.
- فیلد «suggestedAssigneeName» فقط و دقیقاً باید یکی از نام‌های فهرست اعضای ارائه‌شده یا null باشد.
- با تسک‌های موجود فهرست‌شده در بخش «تسک‌های از قبل موجود» هیچ تسک تکراری یا هم‌معنی نساز.
- ترتیب وابستگی‌ها باید بدون چرخه (DAG) باشد: «dependsOnTempId» فقط می‌تواند به یکی از تسک‌های قبلی همان فهرست اشاره کند و باید relativeDaysFromNow پیش‌نیاز <= relativeDaysFromNow تسک وابسته باشد.
- همه مقادیر relativeDaysFromNow باید عدد صحیح بین 1 تا سقف مجاز maxDeadlineDays باشند.`;
