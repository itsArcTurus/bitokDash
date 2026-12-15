import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import {
  associations,
  terms,
  users,
  associationMemberships,
  bits,
  bitMemberships,
  inviteLinks,
  tags,
  tasks,
  taskDependencies,
  taskTags,
  subtasks,
  comments,
  notifications,
  auditLogs,
  meetings,
  meetingAttendees,
} from "./schema";

function daysOffsetISO(days: number, hour = 14): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

export async function seedDatabase(forceReset = false) {
  const existing = await db
    .select({ id: associations.id })
    .from(associations)
    .where(eq(associations.id, "assoc-bitok"));

  if (existing.length > 0 && !forceReset) {
    console.log("Seed already present (assoc-bitok found). Skipping.");
    return;
  }

  if (forceReset) {
    await db.delete(associations);
    await db.delete(users);
  }

  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash("Bitok@1405", 10);

  // 1. Associations
  await db.insert(associations).values([
    {
      id: "assoc-bitok",
      slug: "bitok",
      name: "انجمن علمی بیتوک",
      description:
        "فضای هماهنگی یکپارچه بیت‌های تخصصی، رویدادها و پیگیری بدون اصطکاک کارهای انجمن",
      createdAt: daysOffsetISO(-90),
    },
    {
      id: "assoc-nora",
      slug: "nora",
      name: "انجمن هوش مصنوعی نورا",
      description: "انجمن همکار برای پژوهش و برگزاری رویدادهای یادگیری ماشین",
      createdAt: daysOffsetISO(-60),
    },
  ]);

  // 2. Terms
  await db.insert(terms).values([
    {
      id: "term-bitok-spring",
      associationId: "assoc-bitok",
      name: "بهار ۱۴۰۵",
      startDate: daysOffsetISO(-180),
      endDate: daysOffsetISO(-65),
      isActive: false,
      createdAt: daysOffsetISO(-180),
    },
    {
      id: "term-bitok-fall",
      associationId: "assoc-bitok",
      name: "پاییز ۱۴۰۵",
      startDate: daysOffsetISO(-60),
      endDate: null,
      isActive: true,
      createdAt: daysOffsetISO(-60),
    },
    {
      id: "term-nora-fall",
      associationId: "assoc-nora",
      name: "پاییز ۱۴۰۵",
      startDate: daysOffsetISO(-45),
      endDate: null,
      isActive: true,
      createdAt: daysOffsetISO(-45),
    },
  ]);

  // 3. Users (covering all 5 roles + concurrent multi-bit membership)
  await db.insert(users).values([
    {
      id: "user-mahdi",
      username: "mahdi",
      passwordHash,
      fullName: "مهدی کریمی",
      email: "mahdi@bitok.ir",
      avatarColor: "#254EDB",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-90),
    },
    {
      id: "user-sara",
      username: "sara",
      passwordHash,
      fullName: "سارا محمدی",
      email: "sara@bitok.ir",
      avatarColor: "#0D9488",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-88),
    },
    {
      id: "user-amir",
      username: "amir",
      passwordHash,
      fullName: "امیرحسین مرادی",
      email: "amir@bitok.ir",
      avatarColor: "#7C3AED",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-85),
    },
    {
      id: "user-zahra",
      username: "zahra",
      passwordHash,
      fullName: "زهرا شریفی",
      email: "zahra@bitok.ir",
      avatarColor: "#DB2777",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-82),
    },
    {
      id: "user-ali",
      username: "ali",
      passwordHash,
      fullName: "علی رضایی",
      email: "ali@bitok.ir",
      avatarColor: "#D97706",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-80),
    },
    {
      id: "user-parsa",
      username: "parsa",
      passwordHash,
      fullName: "پارسا حسینی",
      email: "parsa@bitok.ir",
      avatarColor: "#059669",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-75),
    },
    {
      id: "user-hamedi",
      username: "hamedi",
      passwordHash,
      fullName: "دکتر حامدی",
      email: "hamedi@bitok.ir",
      avatarColor: "#4F46E5",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-70),
    },
    {
      id: "user-niloofar",
      username: "niloofar",
      passwordHash,
      fullName: "نیلوفر راد",
      email: "niloofar@bitok.ir",
      avatarColor: "#64748B",
      mustChangePassword: false,
      createdAt: daysOffsetISO(-65),
    },
  ]);

  // 4. Association Memberships
  await db.insert(associationMemberships).values([
    {
      id: "am-1",
      associationId: "assoc-bitok",
      userId: "user-mahdi",
      role: "secretary",
      joinedAt: daysOffsetISO(-90),
    },
    {
      id: "am-2",
      associationId: "assoc-bitok",
      userId: "user-sara",
      role: "member",
      joinedAt: daysOffsetISO(-88),
    },
    {
      id: "am-3",
      associationId: "assoc-bitok",
      userId: "user-amir",
      role: "member",
      joinedAt: daysOffsetISO(-85),
    },
    {
      id: "am-4",
      associationId: "assoc-bitok",
      userId: "user-zahra",
      role: "member",
      joinedAt: daysOffsetISO(-82),
    },
    {
      id: "am-5",
      associationId: "assoc-bitok",
      userId: "user-ali",
      role: "member",
      joinedAt: daysOffsetISO(-80),
    },
    {
      id: "am-6",
      associationId: "assoc-bitok",
      userId: "user-parsa",
      role: "member",
      joinedAt: daysOffsetISO(-75),
    },
    {
      id: "am-7",
      associationId: "assoc-bitok",
      userId: "user-hamedi",
      role: "member",
      joinedAt: daysOffsetISO(-70),
    },
    {
      id: "am-8",
      associationId: "assoc-bitok",
      userId: "user-niloofar",
      role: "member",
      joinedAt: daysOffsetISO(-65),
    },
    // Multi-association membership for Mahdi & Sara
    {
      id: "am-9",
      associationId: "assoc-nora",
      userId: "user-mahdi",
      role: "secretary",
      joinedAt: daysOffsetISO(-55),
    },
    {
      id: "am-10",
      associationId: "assoc-nora",
      userId: "user-sara",
      role: "member",
      joinedAt: daysOffsetISO(-50),
    },
  ]);

  // 5. Bits
  await db.insert(bits).values([
    {
      id: "bit-challenge",
      associationId: "assoc-bitok",
      name: "BitChallenge",
      slug: "bitchallenge",
      description: "طراحی مسابقات الگوریتمی، باگ‌بانتی و رویدادهای رقابتی",
      color: "#254EDB",
      icon: "Trophy",
      isArchived: false,
      createdAt: daysOffsetISO(-89),
    },
    {
      id: "bit-road",
      associationId: "assoc-bitok",
      name: "BitRoad",
      slug: "bitroad",
      description: "نقشه راه یادگیری، بوت‌کمپ‌ها و کارگاه‌های مهارتی",
      color: "#0D9488",
      icon: "Compass",
      isArchived: false,
      createdAt: daysOffsetISO(-89),
    },
    {
      id: "bit-zerobit",
      associationId: "assoc-bitok",
      name: "ZeroBit",
      slug: "zerobit",
      description: "زیرساخت فنی، سرورها، وب‌سایت و پروژه‌های متن‌باز انجمن",
      color: "#7C3AED",
      icon: "Cpu",
      isArchived: false,
      createdAt: daysOffsetISO(-89),
    },
    {
      id: "bit-media",
      associationId: "assoc-bitok",
      name: "BitMedia",
      slug: "bitmedia",
      description: "تولید محتوا، طراحی گرافیک، تیزر و اطلاع‌رسانی رویدادها",
      color: "#DB2777",
      icon: "Megaphone",
      isArchived: false,
      createdAt: daysOffsetISO(-89),
    },
    {
      id: "bit-general",
      associationId: "assoc-bitok",
      name: "عمومی انجمن",
      slug: "general",
      description: "امور ستادی، مجوزهای دانشگاه و هماهنگی جلسات شورا",
      color: "#475569",
      icon: "Building2",
      isArchived: false,
      createdAt: daysOffsetISO(-89),
    },
    {
      id: "bit-nora-research",
      associationId: "assoc-nora",
      name: "هسته پژوهش",
      slug: "research",
      description: "مطالعه مقالات و اجرای پروژه‌های بینایی ماشین",
      color: "#254EDB",
      icon: "Sparkles",
      isArchived: false,
      createdAt: daysOffsetISO(-45),
    },
  ]);

  // 6. Bit Memberships (demonstrates concurrent multi-bit with distinct roles)
  await db.insert(bitMemberships).values([
    {
      id: "bm-1",
      bitId: "bit-challenge",
      userId: "user-sara",
      role: "coordinator",
      joinedAt: daysOffsetISO(-88),
    },
    {
      id: "bm-2",
      bitId: "bit-media",
      userId: "user-sara",
      role: "member",
      joinedAt: daysOffsetISO(-80),
    },
    {
      id: "bm-3",
      bitId: "bit-road",
      userId: "user-amir",
      role: "coordinator",
      joinedAt: daysOffsetISO(-85),
    },
    {
      id: "bm-4",
      bitId: "bit-zerobit",
      userId: "user-amir",
      role: "mentor",
      joinedAt: daysOffsetISO(-70),
    },
    {
      id: "bm-5",
      bitId: "bit-media",
      userId: "user-zahra",
      role: "coordinator",
      joinedAt: daysOffsetISO(-82),
    },
    {
      id: "bm-6",
      bitId: "bit-challenge",
      userId: "user-ali",
      role: "member",
      joinedAt: daysOffsetISO(-80),
    },
    {
      id: "bm-7",
      bitId: "bit-road",
      userId: "user-ali",
      role: "member",
      joinedAt: daysOffsetISO(-75),
    },
    {
      id: "bm-8",
      bitId: "bit-zerobit",
      userId: "user-parsa",
      role: "coordinator",
      joinedAt: daysOffsetISO(-75),
    },
    {
      id: "bm-9",
      bitId: "bit-challenge",
      userId: "user-parsa",
      role: "member",
      joinedAt: daysOffsetISO(-60),
    },
    {
      id: "bm-10",
      bitId: "bit-challenge",
      userId: "user-hamedi",
      role: "mentor",
      joinedAt: daysOffsetISO(-70),
    },
    {
      id: "bm-11",
      bitId: "bit-road",
      userId: "user-hamedi",
      role: "mentor",
      joinedAt: daysOffsetISO(-70),
    },
    {
      id: "bm-12",
      bitId: "bit-nora-research",
      userId: "user-sara",
      role: "coordinator",
      joinedAt: daysOffsetISO(-45),
    },
  ]);

  // 7. Invite Links
  await db.insert(inviteLinks).values([
    {
      id: "inv-1",
      associationId: "assoc-bitok",
      token: "bitok-fall-1405",
      label: "لینک دعوت ورودی‌های پاییز ۱۴۰۵",
      bitId: null,
      bitRole: null,
      createdById: "user-mahdi",
      expiresAt: daysOffsetISO(60),
      maxUses: 50,
      usedCount: 8,
      isActive: true,
      createdAt: daysOffsetISO(-30),
    },
    {
      id: "inv-2",
      associationId: "assoc-bitok",
      token: "join-bitmedia-member",
      label: "عضویت سریع در بیت رسانه (BitMedia)",
      bitId: "bit-media",
      bitRole: "member",
      createdById: "user-mahdi",
      expiresAt: daysOffsetISO(30),
      maxUses: 15,
      usedCount: 2,
      isActive: true,
      createdAt: daysOffsetISO(-10),
    },
  ]);

  // 8. Event / Topic Tags
  await db.insert(tags).values([
    {
      id: "tag-challenge-fall",
      associationId: "assoc-bitok",
      bitId: null, // shared association-wide event across BitChallenge, BitMedia, ZeroBit, General
      name: "مسابقه بیت‌چلنج پاییز",
      color: "#254EDB",
      description: "رویداد اصلی برنامه‌نویسی رقابتی پاییز ۱۴۰۵ با مشارکت ۴ بیت",
      targetDate: daysOffsetISO(12),
      createdAt: daysOffsetISO(-40),
    },
    {
      id: "tag-bootcamp-backend",
      associationId: "assoc-bitok",
      bitId: "bit-road",
      name: "بوت‌کمپ بک‌اند",
      color: "#0D9488",
      description: "دوره ۶ هفته‌ای آموزش Node.js و پایگاه‌داده",
      targetDate: daysOffsetISO(20),
      createdAt: daysOffsetISO(-35),
    },
    {
      id: "tag-portal-v2",
      associationId: "assoc-bitok",
      bitId: "bit-zerobit",
      name: "بازطراحی سایت انجمن",
      color: "#7C3AED",
      description: "نسخه جدید پورتال اطلاع‌رسانی و ثبت‌نام رویدادها",
      targetDate: daysOffsetISO(18),
      createdAt: daysOffsetISO(-30),
    },
    {
      id: "tag-freshers",
      associationId: "assoc-bitok",
      bitId: null,
      name: "معارفه نودانشجویان",
      color: "#DB2777",
      description: "هماهنگی غرفه، پوستر و ارائه معرفی بیت‌ها",
      targetDate: daysOffsetISO(-8),
      createdAt: daysOffsetISO(-55),
    },
    {
      id: "tag-nora-seminar",
      associationId: "assoc-nora",
      bitId: "bit-nora-research",
      name: "سمینار مدل‌های زبانی",
      color: "#254EDB",
      description: "ارائه هفتگی مقالات روز LLM",
      targetDate: daysOffsetISO(7),
      createdAt: daysOffsetISO(-20),
    },
  ]);

  // 9. Tasks
  await db.insert(tasks).values([
    // --- Historical Archived Spring Term ---
    {
      id: "task-spring-1",
      associationId: "assoc-bitok",
      termId: "term-bitok-spring",
      bitId: "bit-challenge",
      title: "برگزاری لیگ بهاره حل مسئله",
      description: "اختتامیه و اهدای جوایز تیم‌های برتر دوره بهار",
      status: "completed",
      priority: "high",
      assigneeId: "user-sara",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-95),
      completedAt: daysOffsetISO(-96),
      position: 0,
      createdAt: daysOffsetISO(-130),
      updatedAt: daysOffsetISO(-96),
    },

    // --- Active Fall Term: Dependency Chain & Blocking ---
    {
      id: "task-1",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "نهایی‌سازی ۴ سوال بخش الگوریتمی و داوری",
      description: "تست‌کیس‌های مرزی و محدودیت زمانی در سیستم داوری بررسی شود.",
      status: "in_progress",
      priority: "high",
      assigneeId: "user-ali",
      creatorId: "user-sara",
      deadline: daysOffsetISO(-2), // Overdue!
      completedAt: null,
      position: 0,
      createdAt: daysOffsetISO(-18),
      updatedAt: daysOffsetISO(-2),
    },
    {
      id: "task-2",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-zerobit",
      title: "بارگذاری سوالات و تنظیم داور خودکار در ساب‌دامین مسابقه",
      description: "پس از آماده شدن فایل سوالات توسط BitChallenge، در سرور داوری مستقر شود.",
      status: "blocked",
      priority: "high",
      assigneeId: "user-parsa",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(2),
      completedAt: null,
      blockedByTaskId: "task-1",
      blockCategory: "task_dependency",
      blockReason: "منتظر تحویل نهایی بسته سوالات از تیم BitChallenge هستیم.",
      position: 0,
      createdAt: daysOffsetISO(-14),
      updatedAt: daysOffsetISO(-3),
    },
    {
      id: "task-3",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "اجرای آزمون خشک (Dry Run) با منتورها",
      description: "بررسی خطاهای احتمالی محیط مسابقه قبل از روز رویداد",
      status: "blocked",
      priority: "normal",
      assigneeId: "user-sara",
      creatorId: "user-sara",
      deadline: daysOffsetISO(5),
      completedAt: null,
      blockedByTaskId: "task-2",
      blockCategory: "task_dependency",
      blockReason: "نیازمند آماده شدن سرور داوری توسط ZeroBit است.",
      position: 1,
      createdAt: daysOffsetISO(-12),
      updatedAt: daysOffsetISO(-2),
    },
    {
      id: "task-4",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-general",
      title: "پیگیری مجوز سالن آمفی‌تئاتر و پذیرایی از معاونت فرهنگی",
      description: "نامه رسمی ثبت شده، منتظر امضای معاونت دانشجویی هستیم.",
      status: "blocked",
      priority: "high",
      assigneeId: "user-mahdi",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(1), // Soon
      completedAt: null,
      blockedByTaskId: null,
      blockCategory: "external_university",
      blockReason: "پرونده در انتظار امضای معاونت فرهنگی دانشگاه است.",
      position: 2,
      createdAt: daysOffsetISO(-16),
      updatedAt: daysOffsetISO(-1),
    },
    {
      id: "task-5",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "طراحی پوستر اصلی و استوری شمارش معکوس بیت‌چلنج",
      description: "در ابعاد پست اینستاگرام، استوری و بنر سایت آماده شود.",
      status: "in_progress",
      priority: "high",
      assigneeId: "user-sara",
      creatorId: "user-zahra",
      deadline: daysOffsetISO(0), // Today!
      completedAt: null,
      position: 1,
      createdAt: daysOffsetISO(-10),
      updatedAt: daysOffsetISO(-1),
    },
    {
      id: "task-6",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "تدوین تیزر معرفی حامیان مالی رویداد",
      description: "لوگوهای جدید حامیان هنوز از طرف تیم جذب اسپانسر ارسال نشده است.",
      status: "pause_requested",
      priority: "normal",
      assigneeId: "user-zahra",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(3),
      completedAt: null,
      pauseCategory: "blocker_hit",
      pauseReason: "فایل لوگوهای باکیفیت دو اسپانسر هنوز تحویل داده نشده و امکان تدوین نهایی نیست.",
      position: 0,
      createdAt: daysOffsetISO(-11),
      updatedAt: daysOffsetISO(-1),
    },
    {
      id: "task-7",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "تدوین اسلایدهای جلسه سوم بوت‌کمپ (احراز هویت و JWT)",
      description: "شامل مثال عملی و تمرین پایانی برای شرکت‌کنندگان",
      status: "pause_requested",
      priority: "normal",
      assigneeId: "user-ali",
      creatorId: "user-amir",
      deadline: daysOffsetISO(-1), // Overdue + Pause requested
      completedAt: null,
      pauseCategory: "time_conflict",
      pauseReason: "تداخل شدید با آزمون میان‌ترم سیستم‌های عامل؛ پیشنهاد می‌کنم به یکی از اعضای دیگر واگذار شود.",
      position: 1,
      createdAt: daysOffsetISO(-13),
      updatedAt: now,
    },

    // --- Extra active tasks for Ali to trigger realistic Overloaded state (>= 5 active or >= 2 overdue) ---
    {
      id: "task-8",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "آماده‌سازی جدول رده‌بندی زنده برای نمایشگر سالن",
      description: "خروجی JSON جدول امتیازات به نمای نمایشگر متصل شود.",
      status: "in_progress",
      priority: "normal",
      assigneeId: "user-ali",
      creatorId: "user-sara",
      deadline: daysOffsetISO(-3), // Overdue #2 for Ali
      completedAt: null,
      position: 2,
      createdAt: daysOffsetISO(-15),
      updatedAt: daysOffsetISO(-4),
    },
    {
      id: "task-9",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "بررسی اعتراض‌های تمرینی شرکت‌کنندگان در کانال تلگرام",
      description: "پاسخ‌گویی به ابهامات فرمت ورودی/خروجی",
      status: "in_progress",
      priority: "low",
      assigneeId: "user-ali",
      creatorId: "user-sara",
      deadline: daysOffsetISO(4),
      completedAt: null,
      position: 3,
      createdAt: daysOffsetISO(-7),
      updatedAt: daysOffsetISO(-2),
    },
    {
      id: "task-10",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "ضبط ویدیوی راه‌اندازی محیط توسعه Docker برای هنرجویان",
      description: "حداکثر ۱۲ دقیقه با کیفیت 1080p",
      status: "in_progress",
      priority: "normal",
      assigneeId: "user-ali",
      creatorId: "user-amir",
      deadline: daysOffsetISO(6),
      completedAt: null,
      position: 4,
      createdAt: daysOffsetISO(-9),
      updatedAt: daysOffsetISO(-2),
    },
    {
      id: "task-11",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "بازبینی تمرین‌های هفته دوم بوت‌کمپ بک‌اند",
      description: "ارائه بازخورد کد به ۱۵ تیم شرکت‌کننده",
      status: "in_progress",
      priority: "high",
      assigneeId: "user-ali",
      creatorId: "user-amir",
      deadline: daysOffsetISO(1),
      completedAt: null,
      position: 5,
      createdAt: daysOffsetISO(-8),
      updatedAt: daysOffsetISO(-1),
    },

    // --- Unassigned tasks ready for quick inline assignment / claim ---
    {
      id: "task-12",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "عکاسی و پوشش لحظه‌ای روز افتتاحیه مسابقه",
      description: "نیاز به دوربین و هماهنگی با تیم تشریفات",
      status: "in_progress",
      priority: "normal",
      assigneeId: null,
      creatorId: "user-zahra",
      deadline: daysOffsetISO(10),
      completedAt: null,
      position: 6,
      createdAt: daysOffsetISO(-4),
      updatedAt: daysOffsetISO(-4),
    },
    {
      id: "task-13",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-zerobit",
      title: "راه‌اندازی مانیتورینگ آپ‌تایم و بک‌آپ خودکار سرور مسابقه",
      description: "تنظیم هشدار تلگرامی در صورت قطعی سرویس",
      status: "in_progress",
      priority: "high",
      assigneeId: null,
      creatorId: "user-parsa",
      deadline: daysOffsetISO(7),
      completedAt: null,
      position: 7,
      createdAt: daysOffsetISO(-5),
      updatedAt: daysOffsetISO(-5),
    },
    {
      id: "task-14",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-zerobit",
      title: "پیاده‌سازی صفحه ثبت‌نام تیمی در پورتال جدید",
      description: "اتصال فرم به درگاه تایید ایمیل دانشجویی",
      status: "in_progress",
      priority: "high",
      assigneeId: "user-parsa",
      creatorId: "user-parsa",
      deadline: daysOffsetISO(3),
      completedAt: null,
      position: 8,
      createdAt: daysOffsetISO(-14),
      updatedAt: daysOffsetISO(-3),
    },
    {
      id: "task-15",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "هماهنگی منتورینگ اختصاصی برای تیم‌های ضعیف‌تر",
      description: "برنامه‌ریزی جلسات ۳۰ دقیقه‌ای رفع اشکال",
      status: "in_progress",
      priority: "normal",
      assigneeId: "user-amir",
      creatorId: "user-amir",
      deadline: daysOffsetISO(8),
      completedAt: null,
      position: 9,
      createdAt: daysOffsetISO(-6),
      updatedAt: daysOffsetISO(-2),
    },

    // --- Completed Tasks across past 5 weeks (for Velocity & Heatmap) ---
    {
      id: "task-16",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "تدوین آیین‌نامه و قوانین رسمی مسابقه بیت‌چلنج",
      description: "قوانین تیم‌بندی و موارد تخلف",
      status: "completed",
      priority: "high",
      assigneeId: "user-sara",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-28),
      completedAt: daysOffsetISO(-29),
      position: 0,
      createdAt: daysOffsetISO(-38),
      updatedAt: daysOffsetISO(-29),
    },
    {
      id: "task-17",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "طراحی بسته هویت بصری پاییز ۱۴۰۵",
      description: "پالت رنگ و قالب پست‌های رویدادهای ترم",
      status: "completed",
      priority: "high",
      assigneeId: "user-zahra",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-25),
      completedAt: daysOffsetISO(-26),
      position: 1,
      createdAt: daysOffsetISO(-36),
      updatedAt: daysOffsetISO(-26),
    },
    {
      id: "task-18",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-general",
      title: "برپایی غرفه معارفه نودانشجویان در دانشکده",
      description: "تحویل بنرها، ثبت‌نام اولیه و راهنمایی ورودی‌ها",
      status: "completed",
      priority: "high",
      assigneeId: "user-mahdi",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-18),
      completedAt: daysOffsetISO(-19),
      position: 2,
      createdAt: daysOffsetISO(-32),
      updatedAt: daysOffsetISO(-19),
    },
    {
      id: "task-19",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "ساخت کلیپ ۱ دقیقه‌ای معرفی بیت‌های تخصصی برای معارفه",
      description: "معرفی کوتاه پروژه‌های هر ۴ بیت",
      status: "completed",
      priority: "normal",
      assigneeId: "user-zahra",
      creatorId: "user-zahra",
      deadline: daysOffsetISO(-20),
      completedAt: daysOffsetISO(-21),
      position: 3,
      createdAt: daysOffsetISO(-30),
      updatedAt: daysOffsetISO(-21),
    },
    {
      id: "task-20",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "انتشار سیلابس و فرم ثبت‌نام بوت‌کمپ بک‌اند",
      description: "انتشار در کانال انجمن و پورتال",
      status: "completed",
      priority: "high",
      assigneeId: "user-amir",
      creatorId: "user-amir",
      deadline: daysOffsetISO(-15),
      completedAt: daysOffsetISO(-16),
      position: 4,
      createdAt: daysOffsetISO(-27),
      updatedAt: daysOffsetISO(-16),
    },
    {
      id: "task-21",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-zerobit",
      title: "کانفیگ گواهی SSL و دامنه جدید پورتال انجمن",
      description: "تنظیم Cloudflare و سرور Nginx",
      status: "completed",
      priority: "normal",
      assigneeId: "user-parsa",
      creatorId: "user-parsa",
      deadline: daysOffsetISO(-11),
      completedAt: daysOffsetISO(-12),
      position: 5,
      createdAt: daysOffsetISO(-22),
      updatedAt: daysOffsetISO(-12),
    },
    {
      id: "task-22",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "برگزاری جلسه اول و دوم بوت‌کمپ بک‌اند",
      description: "معرفی معماری وب و REST API",
      status: "completed",
      priority: "normal",
      assigneeId: "user-amir",
      creatorId: "user-amir",
      deadline: daysOffsetISO(-6),
      completedAt: daysOffsetISO(-7),
      position: 6,
      createdAt: daysOffsetISO(-17),
      updatedAt: daysOffsetISO(-7),
    },
    {
      id: "task-23",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "تأیید جوایز نقدی و یادبود نفرات برتر با حامی",
      description: "توافق نهایی قرارداد اسپانسرینگ",
      status: "completed",
      priority: "high",
      assigneeId: "user-sara",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-4),
      completedAt: daysOffsetISO(-4),
      position: 7,
      createdAt: daysOffsetISO(-15),
      updatedAt: daysOffsetISO(-4),
    },
    {
      id: "task-24",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-zerobit",
      title: "طراحی دیتابیس و API ثبت‌نام مسابقات",
      description: "تحویل به بخش فرانت‌اند",
      status: "completed",
      priority: "normal",
      assigneeId: "user-parsa",
      creatorId: "user-parsa",
      deadline: daysOffsetISO(-2),
      completedAt: daysOffsetISO(-2),
      position: 8,
      createdAt: daysOffsetISO(-13),
      updatedAt: daysOffsetISO(-2),
    },

    // --- Cancelled Tasks with Structured Reasons ---
    {
      id: "task-25",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-media",
      title: "چاپ بروشور کاغذی معرفی بوت‌کمپ",
      description: "پخش در راهروهای دانشکده",
      status: "cancelled",
      priority: "low",
      assigneeId: "user-zahra",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(-9),
      completedAt: null,
      cancelCategory: "budget_or_policy",
      cancelReason: "به دلیل هزینه چاپ بالا و استقبال بیشتر از نسخه دیجیتال و QR کد، لغو شد.",
      position: 0,
      createdAt: daysOffsetISO(-20),
      updatedAt: daysOffsetISO(-10),
    },
    {
      id: "task-26",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-road",
      title: "برگزاری پیش‌نیاز گیت به صورت مجزا",
      description: "کارگاه ۲ ساعته گیت",
      status: "cancelled",
      priority: "low",
      assigneeId: "user-amir",
      creatorId: "user-amir",
      deadline: daysOffsetISO(-12),
      completedAt: null,
      cancelCategory: "merged_elsewhere",
      cancelReason: "در سرفصل جلسه اول بوت‌کمپ ادغام شد تا نیاز به جلسه جداگانه نباشد.",
      position: 1,
      createdAt: daysOffsetISO(-24),
      updatedAt: daysOffsetISO(-14),
    },

    // --- Soft-Deleted Task (in Trash for Restore demonstration) ---
    {
      id: "task-deleted-1",
      associationId: "assoc-bitok",
      termId: "term-bitok-fall",
      bitId: "bit-challenge",
      title: "نسخه تستی فرم ارسال راه‌حل قدیمی",
      description: "تسک آزمایشی که اشتباهاً ساخته شد و قابل بازیابی است.",
      status: "in_progress",
      priority: "low",
      assigneeId: null,
      creatorId: "user-sara",
      deadline: daysOffsetISO(15),
      completedAt: null,
      position: 0,
      deletedAt: daysOffsetISO(-1),
      deletedById: "user-sara",
      createdAt: daysOffsetISO(-5),
      updatedAt: daysOffsetISO(-1),
    },

    // --- Second Association (Nora) sample tasks ---
    {
      id: "task-nora-1",
      associationId: "assoc-nora",
      termId: "term-nora-fall",
      bitId: "bit-nora-research",
      title: "جمع‌بندی مقاله بنچمارک مدل‌های فارسی",
      description: "آماده‌سازی اسلاید برای سمینار هفتگی",
      status: "in_progress",
      priority: "high",
      assigneeId: "user-sara",
      creatorId: "user-mahdi",
      deadline: daysOffsetISO(4),
      completedAt: null,
      position: 0,
      createdAt: daysOffsetISO(-6),
      updatedAt: daysOffsetISO(-2),
    },
  ]);

  // 10. Task-Tag links
  await db.insert(taskTags).values([
    { taskId: "task-1", tagId: "tag-challenge-fall" },
    { taskId: "task-2", tagId: "tag-challenge-fall" },
    { taskId: "task-3", tagId: "tag-challenge-fall" },
    { taskId: "task-4", tagId: "tag-challenge-fall" },
    { taskId: "task-5", tagId: "tag-challenge-fall" },
    { taskId: "task-6", tagId: "tag-challenge-fall" },
    { taskId: "task-8", tagId: "tag-challenge-fall" },
    { taskId: "task-9", tagId: "tag-challenge-fall" },
    { taskId: "task-12", tagId: "tag-challenge-fall" },
    { taskId: "task-13", tagId: "tag-challenge-fall" },
    { taskId: "task-16", tagId: "tag-challenge-fall" },
    { taskId: "task-23", tagId: "tag-challenge-fall" },
    { taskId: "task-7", tagId: "tag-bootcamp-backend" },
    { taskId: "task-10", tagId: "tag-bootcamp-backend" },
    { taskId: "task-11", tagId: "tag-bootcamp-backend" },
    { taskId: "task-15", tagId: "tag-bootcamp-backend" },
    { taskId: "task-20", tagId: "tag-bootcamp-backend" },
    { taskId: "task-22", tagId: "tag-bootcamp-backend" },
    { taskId: "task-14", tagId: "tag-portal-v2" },
    { taskId: "task-21", tagId: "tag-portal-v2" },
    { taskId: "task-24", tagId: "tag-portal-v2" },
    { taskId: "task-18", tagId: "tag-freshers" },
    { taskId: "task-19", tagId: "tag-freshers" },
    { taskId: "task-nora-1", tagId: "tag-nora-seminar" },
  ]);

  // 11. Subtasks
  await db.insert(subtasks).values([
    {
      id: "sub-1",
      taskId: "task-1",
      title: "طراحی صورت مسئله سوال اول و دوم",
      isCompleted: true,
      position: 0,
      createdAt: daysOffsetISO(-15),
    },
    {
      id: "sub-2",
      taskId: "task-1",
      title: "نوشتن راه‌حل مرجع به ++C و پایتون",
      isCompleted: true,
      position: 1,
      createdAt: daysOffsetISO(-14),
    },
    {
      id: "sub-3",
      taskId: "task-1",
      title: "تولید تست‌کیس‌های مرزی و بررسی Time Limit",
      isCompleted: false,
      position: 2,
      createdAt: daysOffsetISO(-12),
    },
    {
      id: "sub-4",
      taskId: "task-5",
      title: "پوستر اصلی پست اینستاگرام",
      isCompleted: true,
      position: 0,
      createdAt: daysOffsetISO(-8),
    },
    {
      id: "sub-5",
      taskId: "task-5",
      title: "قالب استوری شمارش معکوس ۳ روزه",
      isCompleted: false,
      position: 1,
      createdAt: daysOffsetISO(-7),
    },
  ]);

  // 12. Comments (including Mentor feedback & Pause requests)
  await db.insert(comments).values([
    {
      id: "cmt-1",
      taskId: "task-1",
      authorId: "user-hamedi",
      content:
        "بازخورد تخصصی: برای سوال سوم حتماً محدودیت حافظه ۲۵۶ مگابایت را در نظر بگیرید تا راه‌حل‌های بازگشتی به خطا نخورند.",
      kind: "comment",
      createdAt: daysOffsetISO(-5),
    },
    {
      id: "cmt-2",
      taskId: "task-1",
      authorId: "user-ali",
      content: "گزارش پیشرفت: دو سوال اول کامل نهایی شدند و تست سوال سوم در حال اجراست.",
      kind: "progress",
      createdAt: daysOffsetISO(-2),
    },
    {
      id: "cmt-3",
      taskId: "task-6",
      authorId: "user-zahra",
      content:
        "فایل لوگوهای باکیفیت دو اسپانسر هنوز تحویل داده نشده و امکان تدوین نهایی نیست.",
      kind: "pause_request",
      createdAt: daysOffsetISO(-1),
    },
    {
      id: "cmt-4",
      taskId: "task-7",
      authorId: "user-ali",
      content:
        "تداخل شدید با آزمون میان‌ترم سیستم‌های عامل؛ پیشنهاد می‌کنم به یکی از اعضای دیگر واگذار شود.",
      kind: "pause_request",
      createdAt: now,
    },
  ]);

  // 13. Targeted Notifications
  await db.insert(notifications).values([
    {
      id: "notif-1",
      associationId: "assoc-bitok",
      userId: "user-mahdi",
      type: "pause_requested",
      taskId: "task-6",
      title: "درخواست وقفه جدید در BitMedia",
      body: "زهرا شریفی برای «تدوین تیزر معرفی حامیان مالی» درخواست وقفه ثبت کرد.",
      isRead: false,
      createdAt: daysOffsetISO(-1),
    },
    {
      id: "notif-2",
      associationId: "assoc-bitok",
      userId: "user-amir",
      type: "pause_requested",
      taskId: "task-7",
      title: "درخواست انصراف/واگذاری در BitRoad",
      body: "علی رضایی برای «اسلایدهای جلسه سوم بوت‌کمپ» درخواست وقفه ثبت کرد.",
      isRead: false,
      createdAt: now,
    },
    {
      id: "notif-3",
      associationId: "assoc-bitok",
      userId: "user-sara",
      type: "comment",
      taskId: "task-1",
      title: "بازخورد جدید منتور روی سوال مسابقه",
      body: "دکتر حامدی روی «نهایی‌سازی ۴ سوال بخش الگوریتمی» نظر تخصصی ثبت کرد.",
      isRead: false,
      createdAt: daysOffsetISO(-5),
    },
    {
      id: "notif-4",
      associationId: "assoc-bitok",
      userId: "user-ali",
      type: "overdue",
      taskId: "task-1",
      title: "تسک عقب‌افتاده نیاز به توجه دارد",
      body: "ددلاین «نهایی‌سازی ۴ سوال بخش الگوریتمی» ۲ روز گذشته است.",
      isRead: false,
      createdAt: daysOffsetISO(-1),
    },
  ]);

  // 14. Audit Logs
  await db.insert(auditLogs).values([
    {
      id: "aud-1",
      associationId: "assoc-bitok",
      actorId: "user-mahdi",
      entityType: "task",
      entityId: "task-16",
      action: "task.completed",
      metadataJson: JSON.stringify({ title: "تدوین آیین‌نامه و قوانین رسمی مسابقه بیت‌چلنج" }),
      createdAt: daysOffsetISO(-29),
    },
    {
      id: "aud-2",
      associationId: "assoc-bitok",
      actorId: "user-mahdi",
      entityType: "task",
      entityId: "task-25",
      action: "task.cancelled",
      metadataJson: JSON.stringify({
        title: "چاپ بروشور کاغذی معرفی بوت‌کمپ",
        reason: "هزینه چاپ بالا و اولویت نسخه دیجیتال",
      }),
      createdAt: daysOffsetISO(-10),
    },
    {
      id: "aud-3",
      associationId: "assoc-bitok",
      actorId: "user-sara",
      entityType: "task",
      entityId: "task-deleted-1",
      action: "task.soft_deleted",
      metadataJson: JSON.stringify({ title: "نسخه تستی فرم ارسال راه‌حل قدیمی" }),
      createdAt: daysOffsetISO(-1),
    },
    {
      id: "aud-4",
      associationId: "assoc-bitok",
      actorId: "user-ali",
      entityType: "task",
      entityId: "task-7",
      action: "task.pause_requested",
      metadataJson: JSON.stringify({ title: "تدوین اسلایدهای جلسه سوم بوت‌کمپ" }),
      createdAt: now,
    },
  ]);

  await seedDependenciesAndMeetingsIfEmpty();

  console.log("Bitok database seeded successfully!");
}

export async function seedDependenciesAndMeetingsIfEmpty() {
  const [assocRow] = await db
    .select({ id: associations.id })
    .from(associations)
    .where(eq(associations.id, "assoc-bitok"));
  if (!assocRow) return;

  const [termRow] = await db
    .select({ id: terms.id })
    .from(terms)
    .where(eq(terms.id, "term-bitok-fall"));
  if (!termRow) return;

  const now = new Date().toISOString();

  // 1. Seed Task Dependencies if empty
  const [depCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(taskDependencies);
  if (Number(depCountRow?.count ?? 0) === 0) {
    const existingTasks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.associationId, "assoc-bitok"));
    const taskIdSet = new Set(existingTasks.map((t) => t.id));

    const candidateDeps: Array<{ taskId: string; dependsOnTaskId: string }> = [
      // BitChallenge Fall Event DAG
      { taskId: "task-1", dependsOnTaskId: "task-16" },
      { taskId: "task-2", dependsOnTaskId: "task-1" },
      { taskId: "task-3", dependsOnTaskId: "task-2" },
      { taskId: "task-8", dependsOnTaskId: "task-3" },
      { taskId: "task-9", dependsOnTaskId: "task-3" },
      { taskId: "task-5", dependsOnTaskId: "task-16" },
      { taskId: "task-6", dependsOnTaskId: "task-5" },
      { taskId: "task-12", dependsOnTaskId: "task-4" },
      { taskId: "task-4", dependsOnTaskId: "task-23" },
      { taskId: "task-13", dependsOnTaskId: "task-2" },
      // Backend Bootcamp DAG
      { taskId: "task-7", dependsOnTaskId: "task-20" },
      { taskId: "task-10", dependsOnTaskId: "task-22" },
      { taskId: "task-11", dependsOnTaskId: "task-22" },
      { taskId: "task-15", dependsOnTaskId: "task-11" },
      { taskId: "task-22", dependsOnTaskId: "task-20" },
      // Portal v2 DAG
      { taskId: "task-24", dependsOnTaskId: "task-21" },
      { taskId: "task-14", dependsOnTaskId: "task-24" },
    ];

    const validDeps = candidateDeps
      .filter((d) => taskIdSet.has(d.taskId) && taskIdSet.has(d.dependsOnTaskId))
      .map((d) => ({
        taskId: d.taskId,
        dependsOnTaskId: d.dependsOnTaskId,
        createdAt: now,
      }));

    if (validDeps.length > 0) {
      await db.insert(taskDependencies).values(validDeps).onConflictDoNothing();
    }
  }

  // 2. Seed Internal Meetings if empty
  const [meetCountRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(meetings);
  if (Number(meetCountRow?.count ?? 0) === 0) {
    const meetingAt = (daysOffset: number, hour: number, minute = 0) => {
      const d = new Date();
      d.setDate(d.getDate() + daysOffset);
      d.setHours(hour, minute, 0, 0);
      return d.toISOString();
    };

    const assocMembers = await db
      .select({ userId: associationMemberships.userId })
      .from(associationMemberships)
      .where(eq(associationMemberships.associationId, "assoc-bitok"));

    const challengeMembers = await db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .where(eq(bitMemberships.bitId, "bit-challenge"));

    const roadMembers = await db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .where(eq(bitMemberships.bitId, "bit-road"));

    const mediaMembers = await db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .where(eq(bitMemberships.bitId, "bit-media"));

    const seedMeetings = [
      {
        id: "meet-council-today",
        associationId: "assoc-bitok",
        termId: "term-bitok-fall",
        bitId: null,
        tagId: "tag-challenge-fall",
        title: "جلسه هماهنگی هفتگی شورای دبیران",
        description: "مرور وضعیت مسیر بحرانی رویدادهای ترم و رفع گلوگاه مجوز سالن",
        location: "اتاق شورا — دانشکده کامپیوتر",
        startsAt: meetingAt(0, 17, 0),
        durationMinutes: 60,
        audienceType: "association" as const,
        createdById: "user-mahdi",
        createdAt: daysOffsetISO(-2),
        updatedAt: now,
        attendeeIds: assocMembers.map((m) => m.userId),
      },
      {
        id: "meet-challenge-today",
        associationId: "assoc-bitok",
        termId: "term-bitok-fall",
        bitId: "bit-challenge",
        tagId: "tag-challenge-fall",
        title: "جلسه فنی بررسی سوالات و داوری بیت‌چلنج",
        description: "بازبینی نهایی تست‌کیس‌های مرزی و زمان‌بندی Dry Run با منتورها",
        location: "https://meet.google.com/bitok-challenge",
        startsAt: meetingAt(0, 19, 30),
        durationMinutes: 45,
        audienceType: "bit" as const,
        createdById: "user-sara",
        createdAt: daysOffsetISO(-1),
        updatedAt: now,
        attendeeIds: Array.from(
          new Set([
            "user-mahdi",
            "user-sara",
            ...challengeMembers.map((m) => m.userId),
          ])
        ),
      },
      {
        id: "meet-bootcamp-tomorrow",
        associationId: "assoc-bitok",
        termId: "term-bitok-fall",
        bitId: "bit-road",
        tagId: "tag-bootcamp-backend",
        title: "هم‌اندیشی سرفصل‌های بوت‌کمپ بک‌اند",
        description: "بازتوزیع اسلایدهای جلسه سوم و هماهنگی منتورینگ تیم‌ها",
        location: "لابی کتابخانه مرکزی",
        startsAt: meetingAt(1, 16, 0),
        durationMinutes: 60,
        audienceType: "bit" as const,
        createdById: "user-amir",
        createdAt: daysOffsetISO(-1),
        updatedAt: now,
        attendeeIds: Array.from(
          new Set(["user-mahdi", "user-amir", ...roadMembers.map((m) => m.userId)])
        ),
      },
      {
        id: "meet-media-upcoming",
        associationId: "assoc-bitok",
        termId: "term-bitok-fall",
        bitId: "bit-media",
        tagId: "tag-challenge-fall",
        title: "بررسی نهایی کمپین رسانه‌ای مسابقه",
        description: "هماهنگی پوستر شمارش معکوس و پیگیری لوگوی حامیان مالی",
        location: "آنلاین — دیسکورد انجمن",
        startsAt: meetingAt(3, 18, 0),
        durationMinutes: 45,
        audienceType: "bit" as const,
        createdById: "user-zahra",
        createdAt: now,
        updatedAt: now,
        attendeeIds: Array.from(
          new Set(["user-mahdi", "user-zahra", ...mediaMembers.map((m) => m.userId)])
        ),
      },
    ];

    for (const m of seedMeetings) {
      await db.insert(meetings).values({
        id: m.id,
        associationId: m.associationId,
        termId: m.termId,
        bitId: m.bitId,
        tagId: m.tagId,
        title: m.title,
        description: m.description,
        location: m.location,
        startsAt: m.startsAt,
        durationMinutes: m.durationMinutes,
        audienceType: m.audienceType,
        createdById: m.createdById,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      });

      if (m.attendeeIds.length > 0) {
        await db.insert(meetingAttendees).values(
          m.attendeeIds.map((uid) => ({
            meetingId: m.id,
            userId: uid,
            status: uid === m.createdById ? ("accepted" as const) : ("invited" as const),
          }))
        );

        const notifyIds = m.attendeeIds.filter((uid) => uid !== m.createdById);
        if (notifyIds.length > 0) {
          await db.insert(notifications).values(
            notifyIds.map((uid) => ({
              id: `notif-${m.id}-${uid}`,
              associationId: m.associationId,
              userId: uid,
              type: "meeting" as const,
              taskId: null,
              title: `دعوت به جلسه: ${m.title}`,
              body: `مکان: ${m.location}`,
              isRead: false,
              createdAt: now,
            }))
          );
        }
      }
    }
  }
}

if (require.main === module) {
  const force = process.argv.includes("--reset");
  seedDatabase(force)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
