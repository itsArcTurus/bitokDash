import { loadEnvConfig } from "@next/env";
import { sql } from "drizzle-orm";
import { hashPassword } from "../lib/system-auth";

async function seedSystemDemo(reset = false) {
  loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const { systemDb, systemClient } = await import("./system-db");
  const schema = await import("./system-schema");

  try {
    if (reset) {
      await systemClient.execute("PRAGMA foreign_keys = OFF");
      const tables = [
        "system_audit",
        "system_notifications",
        "system_direct_messages",
        "system_meeting_attendees",
        "system_meetings",
        "collaborations",
        "task_requests",
        "prerequisites",
        "task_assignments",
        "event_tasks",
        "role_members",
        "circle_roles",
        "circle_memberships",
        "system_invites",
        "circles",
        "system_terms",
        "system_users",
      ];
      for (const table of tables) {
        await systemClient.execute(`DELETE FROM ${table}`).catch(() => {});
      }
      await systemClient.execute("PRAGMA foreign_keys = ON");
    }

    const [countRow] = await systemDb
      .select({ count: sql<number>`count(*)` })
      .from(schema.systemUsers);
    if (Number(countRow?.count ?? 0) > 0) {
      console.log("[db:seed:system] system_users already populated; skipping.");
      return;
    }

    const now = new Date();
    const iso = (daysOffset = 0, hoursOffset = 0) =>
      new Date(
        now.getTime() + daysOffset * 86_400_000 + hoursOffset * 3_600_000
      ).toISOString();

    const passwordHash = await hashPassword("Bitok@1405");

    const users = [
      { id: "u-mahdi", username: "mahdi", fullName: "مهدی کریمی" },
      { id: "u-sara", username: "sara", fullName: "سارا محمدی" },
      { id: "u-ali", username: "ali", fullName: "علی رضایی" },
      { id: "u-hamedi", username: "hamedi", fullName: "دکتر حامدی" },
      { id: "u-niloofar", username: "niloofar", fullName: "نیلوفر راد" },
      { id: "u-amir", username: "amir", fullName: "امیرحسین مرادی" },
      { id: "u-reyhane", username: "reyhane", fullName: "ریحانه شریفی" },
    ];

    await systemDb.insert(schema.systemUsers).values(
      users.map((u) => ({
        ...u,
        passwordHash,
        isActive: true,
        createdAt: iso(-30),
      }))
    );

    const termId = "term-1405-1";
    await systemDb.insert(schema.systemTerms).values({
      id: termId,
      name: "نیم‌سال اول ۱۴۰۵",
      startDate: iso(-30),
      endDate: null,
      isActive: true,
    });

    const assocId = "c-assoc";
    const bitChallengeId = "c-bitchallenge";
    const bitMediaId = "c-bitmedia";
    const bitLearnId = "c-bitlearn";
    const bitRoadId = "c-bitroad";
    const biTalkId = "c-bitalk";
    const zeroBitId = "c-zerobit";

    const evAlgoId = "c-ev-algo";
    const evAiId = "c-ev-ai";
    const wgMediaId = "c-wg-media";

    await systemDb.insert(schema.circles).values([
      {
        id: assocId,
        parentId: null,
        kind: "association",
        title: "انجمن علمی مهندسی کامپیوتر — بیتوک",
        description: "ساختار مرکزی هدایت ۶ بیت تخصصی انجمن علمی",
        slug: "bitok",
        termId: null,
        depth: 1,
        ownerId: "u-mahdi",
        status: "active",
        createdAt: iso(-30),
      },
      {
        id: bitChallengeId,
        parentId: assocId,
        kind: "bit",
        title: "BitChallenge",
        description: "مسابقات برنامه‌نویسی، الگوریتم و هکاتون‌های دانشجویی",
        slug: "bitchallenge",
        termId: null,
        depth: 2,
        ownerId: "u-sara",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: bitMediaId,
        parentId: assocId,
        kind: "bit",
        title: "BitMedia",
        description: "تولید محتوا، طراحی پوستر، موشن و پوشش رسانه‌ای رویدادها",
        slug: "bitmedia",
        termId: null,
        depth: 2,
        ownerId: "u-amir",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: bitLearnId,
        parentId: assocId,
        kind: "bit",
        title: "BitLearn",
        description: "کارگاه‌های آموزشی، بوت‌کمپ‌ها و دوره‌های مهارتی",
        slug: "bitlearn",
        termId: null,
        depth: 2,
        ownerId: "u-reyhane",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: bitRoadId,
        parentId: assocId,
        kind: "bit",
        title: "BitRoad",
        description: "مسیرهای یادگیری، منتورینگ و نقشه‌راه ورود به صنعت",
        slug: "bitroad",
        termId: null,
        depth: 2,
        ownerId: "u-ali",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: biTalkId,
        parentId: assocId,
        kind: "bit",
        title: "BiTalk",
        description: "نشست‌های تخصصی، تاک‌ها و انتقال تجربه با فارغ‌التحصیلان",
        slug: "bitalk",
        termId: null,
        depth: 2,
        ownerId: "u-niloofar",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: zeroBitId,
        parentId: assocId,
        kind: "bit",
        title: "ZeroBit",
        description: "پروژه‌های زیرساختی، متن‌باز و ابزارهای داخلی انجمن",
        slug: "zerobit",
        termId: null,
        depth: 2,
        ownerId: "u-mahdi",
        status: "active",
        createdAt: iso(-29),
      },
      {
        id: evAlgoId,
        parentId: bitChallengeId,
        kind: "event",
        title: "مسابقه الگوریتم پاییزه ۱۴۰۵",
        description: "مسابقه تیمی حل مسئله و الگوریتم در سطح دانشکده",
        slug: null,
        termId,
        depth: 3,
        ownerId: "u-sara",
        status: "active",
        createdAt: iso(-15),
      },
      {
        id: evAiId,
        parentId: bitLearnId,
        kind: "event",
        title: "کارگاه عملی مهندسی پرامپت و AI",
        description: "کارگاه دو روزه ساخت ایجنت و کاربرد هوش مصنوعی در پروژه",
        slug: null,
        termId,
        depth: 3,
        ownerId: "u-ali",
        status: "active",
        createdAt: iso(-12),
      },
      {
        id: wgMediaId,
        parentId: bitMediaId,
        kind: "workgroup",
        title: "کارگروه هویت بصری و تیزر پاییز",
        description: "تولید بسته گرافیکی و تیزر رویدادهای نیم‌سال اول",
        slug: null,
        termId,
        depth: 3,
        ownerId: "u-amir",
        status: "active",
        createdAt: iso(-10),
      },
    ]);

    const memberships = [
      { id: "m-1", circleId: assocId, userId: "u-mahdi" },
      { id: "m-2", circleId: assocId, userId: "u-sara" },
      { id: "m-3", circleId: assocId, userId: "u-ali" },
      { id: "m-4", circleId: assocId, userId: "u-hamedi" },
      { id: "m-5", circleId: assocId, userId: "u-niloofar" },
      { id: "m-6", circleId: assocId, userId: "u-amir" },
      { id: "m-7", circleId: assocId, userId: "u-reyhane" },
      { id: "m-8", circleId: bitChallengeId, userId: "u-sara" },
      { id: "m-9", circleId: bitChallengeId, userId: "u-ali" },
      { id: "m-10", circleId: bitChallengeId, userId: "u-niloofar" },
      { id: "m-11", circleId: bitMediaId, userId: "u-amir" },
      { id: "m-12", circleId: bitMediaId, userId: "u-sara" },
      { id: "m-13", circleId: bitLearnId, userId: "u-reyhane" },
      { id: "m-14", circleId: bitLearnId, userId: "u-ali" },
      { id: "m-15", circleId: bitRoadId, userId: "u-ali" },
      { id: "m-16", circleId: biTalkId, userId: "u-niloofar" },
      { id: "m-17", circleId: zeroBitId, userId: "u-mahdi" },
      { id: "m-18", circleId: evAlgoId, userId: "u-sara" },
      { id: "m-19", circleId: evAlgoId, userId: "u-ali" },
      { id: "m-20", circleId: evAlgoId, userId: "u-niloofar" },
      { id: "m-21", circleId: evAlgoId, userId: "u-hamedi" },
      { id: "m-22", circleId: evAiId, userId: "u-ali" },
      { id: "m-23", circleId: evAiId, userId: "u-reyhane" },
      { id: "m-24", circleId: evAiId, userId: "u-hamedi" },
      { id: "m-25", circleId: wgMediaId, userId: "u-amir" },
      { id: "m-26", circleId: wgMediaId, userId: "u-sara" },
    ];
    await systemDb.insert(schema.circleMemberships).values(
      memberships.map((m) => ({ ...m, joinedAt: iso(-14) }))
    );

    const roleQuestionsId = "r-questions";
    const roleInfraId = "r-infra";
    const roleContentId = "r-content";

    await systemDb.insert(schema.circleRoles).values([
      {
        id: roleQuestionsId,
        circleId: evAlgoId,
        title: "تیم طراحی سوالات و تست‌کیس",
        description: "طراحی ۵ سوال الگوریتمی و بررسی تست‌کیس‌های لبه",
        mentorId: "u-hamedi",
        createdAt: iso(-14),
      },
      {
        id: roleInfraId,
        circleId: evAlgoId,
        title: "زیرساخت و داوری آنلاین",
        description: "راه‌اندازی سیستم داوری، ثبت‌نام تیم‌ها و مانیتورینگ",
        mentorId: "u-mahdi",
        createdAt: iso(-14),
      },
      {
        id: roleContentId,
        circleId: evAiId,
        title: "محتوای کارگاه و تمرین عملی",
        description: "آماده‌سازی اسلایدها و نوت‌بوک تمرین شرکت‌کنندگان",
        mentorId: "u-hamedi",
        createdAt: iso(-11),
      },
    ]);

    await systemDb.insert(schema.roleMembers).values([
      { id: "rm-1", roleId: roleQuestionsId, userId: "u-ali", joinedAt: iso(-13) },
      { id: "rm-2", roleId: roleQuestionsId, userId: "u-niloofar", joinedAt: iso(-13) },
      { id: "rm-3", roleId: roleInfraId, userId: "u-sara", joinedAt: iso(-13) },
      { id: "rm-4", roleId: roleContentId, userId: "u-ali", joinedAt: iso(-10) },
    ]);

    await systemDb.insert(schema.eventTasks).values([
      {
        id: "t-1",
        eventId: evAlgoId,
        parentTaskId: null,
        roleId: roleQuestionsId,
        title: "طراحی و بازبینی بانک سوالات سطح متوسط و سخت",
        description: "آماده‌سازی ۵ سوال استاندارد همراه با محدودیت زمانی و حافظه",
        assigneeId: "u-ali",
        status: "in_progress",
        durationDays: 4,
        dueAt: iso(1),
        createdById: "u-sara",
        createdAt: iso(-8),
        updatedAt: iso(-1),
      },
      {
        id: "t-1a",
        eventId: evAlgoId,
        parentTaskId: "t-1",
        roleId: roleQuestionsId,
        title: "نوشتن تست‌کیس‌های مرزی سوال گراف",
        description: "تست گراف‌های ناهمبند و یال‌های منفی",
        assigneeId: "u-ali",
        status: "in_progress",
        durationDays: 2,
        dueAt: iso(0, 5),
        createdById: "u-hamedi",
        createdAt: iso(-4),
        updatedAt: iso(-1),
      },
      {
        id: "t-2",
        eventId: evAlgoId,
        parentTaskId: null,
        roleId: roleInfraId,
        title: "راه‌اندازی سرور داوری DOMjudge و تست بار",
        description: "تست همزمانی ۵۰ تیم پیش از روز مسابقه",
        assigneeId: "u-sara",
        status: "completed",
        durationDays: 3,
        dueAt: iso(-2),
        createdById: "u-sara",
        createdAt: iso(-10),
        updatedAt: iso(-3),
        completedAt: iso(-3),
      },
      {
        id: "t-3",
        eventId: evAlgoId,
        parentTaskId: null,
        roleId: roleQuestionsId,
        title: "ترجمه و یکدست‌سازی صورت سوالات به فارسی",
        description: "بازبینی نگارشی و مثال‌های ورودی و خروجی",
        assigneeId: "u-niloofar",
        status: "in_progress",
        durationDays: 2,
        dueAt: iso(-1),
        createdById: "u-sara",
        createdAt: iso(-6),
        updatedAt: iso(-2),
      },
      {
        id: "t-4",
        eventId: evAlgoId,
        parentTaskId: null,
        roleId: roleInfraId,
        title: "هماهنگی سالن و برق اضطراری روز مسابقه",
        description: "رزرو آمفی‌تئاتر و تست اینترنت سالن",
        assigneeId: null,
        status: "unassigned",
        durationDays: 2,
        dueAt: iso(3),
        createdById: "u-sara",
        createdAt: iso(-5),
        updatedAt: iso(-5),
      },
      {
        id: "t-5",
        eventId: evAiId,
        parentTaskId: null,
        roleId: roleContentId,
        title: "تدوین اسلاید بخش اول: اصول پرامپت‌نویسی ساخت‌یافته",
        description: "شامل مثال‌های JSON Schema و ارزیابی خروجی",
        assigneeId: "u-ali",
        status: "in_progress",
        durationDays: 3,
        dueAt: iso(2),
        createdById: "u-ali",
        createdAt: iso(-5),
        updatedAt: iso(-1),
      },
      {
        id: "t-6",
        eventId: evAiId,
        parentTaskId: null,
        roleId: roleContentId,
        title: "هماهنگی گواهی شرکت‌کنندگان کارگاه",
        description: "دریافت لیست نهایی ثبت‌نام و قالب گواهی",
        assigneeId: null,
        status: "unassigned",
        durationDays: 1,
        dueAt: iso(4),
        createdById: "u-reyhane",
        createdAt: iso(-4),
        updatedAt: iso(-4),
      },
      {
        id: "t-7",
        eventId: wgMediaId,
        parentTaskId: null,
        roleId: null,
        title: "طراحی پوستر اصلی مسابقه الگوریتم پاییزه",
        description: "نسخه اینستاگرام، استوری و چاپ A3 برد دانشکده",
        assigneeId: "u-sara",
        status: "in_progress",
        durationDays: 2,
        dueAt: iso(1),
        createdById: "u-amir",
        createdAt: iso(-4),
        updatedAt: iso(-1),
      },
    ]);

    await systemDb.insert(schema.prerequisites).values([
      { taskId: "t-3", requiresId: "t-1" },
      { taskId: "t-4", requiresId: "t-2" },
    ]);

    await systemDb.insert(schema.taskRequests).values([
      {
        id: "req-1",
        taskId: "t-1",
        requesterId: "u-ali",
        reviewerId: "u-sara",
        kind: "pause",
        status: "pending",
        reason: "تداخل با امتحان میان‌ترم درس سیستم‌های عامل تا فردا عصر",
        createdAt: iso(-1),
      },
      {
        id: "req-2",
        taskId: "t-3",
        requesterId: "u-niloofar",
        reviewerId: "u-sara",
        kind: "withdrawal",
        status: "pending",
        reason: "نیاز به واگذاری به عضو مسلط‌تر روی لاتک",
        createdAt: iso(0, -4),
      },
    ]);

    await systemDb.insert(schema.collaborations).values({
      id: "col-1",
      eventId: evAlgoId,
      requestingBitId: bitChallengeId,
      providingBitId: bitMediaId,
      mode: "outsourcing",
      representativeId: "u-amir",
      description: "ساخت تیزر معرفی ۶۰ ثانیه‌ای و بسته پوستر مسابقه الگوریتم",
      createdAt: iso(-7),
    });

    await systemDb.insert(schema.systemMeetings).values([
      {
        id: "meet-1",
        title: "جلسه هفتگی شورای مرکزی بیتوک",
        description: "بررسی پیشرفت ایونت‌های نیم‌سال اول و بودجه تبلیغات",
        location: "اتاق انجمن علمی — طبقه دوم",
        startsAt: iso(1, 3),
        durationMinutes: 60,
        audienceType: "core_circle",
        circleId: assocId,
        createdById: "u-mahdi",
        createdAt: iso(-3),
        updatedAt: iso(-3),
      },
      {
        id: "meet-2",
        title: "هم‌اندیشی نهایی مسابقه الگوریتم پاییزه",
        description: "مرور نهایی سوالات، تایم‌لاین روز اجرا و تقسیم وظایف",
        location: "گوگل میت (لینک در گروه BitChallenge)",
        startsAt: iso(2, 5),
        durationMinutes: 45,
        audienceType: "circle",
        circleId: evAlgoId,
        createdById: "u-sara",
        createdAt: iso(-2),
        updatedAt: iso(-2),
      },
    ]);

    await systemDb.insert(schema.systemMeetingAttendees).values([
      { meetingId: "meet-1", userId: "u-mahdi", status: "accepted" },
      { meetingId: "meet-1", userId: "u-sara", status: "accepted" },
      { meetingId: "meet-1", userId: "u-ali", status: "invited" },
      { meetingId: "meet-2", userId: "u-sara", status: "accepted" },
      { meetingId: "meet-2", userId: "u-ali", status: "invited" },
      { meetingId: "meet-2", userId: "u-hamedi", status: "accepted" },
      { meetingId: "meet-2", userId: "u-niloofar", status: "invited" },
    ]);

    await systemDb.insert(schema.systemDirectMessages).values([
      {
        id: "dm-1",
        senderId: "u-sara",
        recipientId: "u-mahdi",
        content: "سلام مهدی! لطفاً وضعیت تیزر مسابقه و رزرو سالن رو برای جلسه شورا تایید کن.",
        isRead: false,
        createdAt: iso(0, -3),
      },
      {
        id: "dm-2",
        senderId: "u-hamedi",
        recipientId: "u-ali",
        content: "علی جان تست‌کیس‌های سوال گراف رو مرور کردم، فقط حالت گراف ناهمبند رو هم اضافه کن.",
        isRead: false,
        createdAt: iso(0, -2),
      },
    ]);

    await systemDb.insert(schema.systemNotifications).values([
      {
        id: "notif-1",
        recipientId: "u-sara",
        circleId: evAlgoId,
        type: "task_request",
        title: "درخواست وقفه جدید از علی رضایی",
        body: "برای تسک «طراحی و بازبینی بانک سوالات» درخواست وقفه ثبت شد.",
        createdAt: iso(-1),
      },
      {
        id: "notif-2",
        recipientId: "u-ali",
        circleId: evAlgoId,
        type: "mentor_note",
        title: "بازخورد منتور روی سوال گراف",
        body: "دکتر حامدی زیرتسک جدید تست‌کیس مرزی را ثبت کرد.",
        createdAt: iso(0, -2),
      },
    ]);

    const { alignDemo } = await import("./align-demo");
    await alignDemo();
    console.log("[db:seed:system] Seeded Bitok v2 demo data successfully.");
  } finally {
    systemClient.close();
  }
}

const resetFlag = process.argv.includes("--reset");
seedSystemDemo(resetFlag).catch((err) => {
  console.error("[db:seed:system] Failed:", err);
  process.exitCode = 1;
});
