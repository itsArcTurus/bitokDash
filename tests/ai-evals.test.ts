import { afterEach, describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import {
  compactContextData,
  type CompactContextInput,
} from "@/lib/ai/context-builder";
import { routeAiCommand, heuristicCommandParse } from "@/lib/ai/command-router";
import { decomposeGoalToTasks } from "@/lib/ai/decomposer";
import { buildDecomposePrompts } from "@/lib/ai/prompts";
import type {
  GroundedBit,
  GroundedContext,
  ProposedTask,
} from "@/lib/ai/types";
import {
  computePersianSimilarity,
  validateAndGroundTasks,
} from "@/lib/ai/validator";
import { resolveEffectivePermissions } from "@/lib/permissions";

const GOLDEN_BITS: GroundedBit[] = [
  {
    id: "bit-general",
    name: "عمومی انجمن",
    description: "هماهنگی کلان شورا، مجوزهای دانشگاهی، سالن و برنامه‌های مشترک انجمن",
  },
  {
    id: "bit-zerobit",
    name: "ZeroBit",
    description: "توسعه وب، پورتال، زیرساخت فنی و فرم‌های ثبت‌نام آنلاین",
  },
  {
    id: "bit-road",
    name: "BitRoad",
    description: "کارگاه‌های آموزشی، بوت‌کمپ‌ها و تدوین سرفصل‌های مهارتی",
  },
  {
    id: "bit-challenge",
    name: "BitChallenge",
    description: "طراحی مسابقات برنامه‌نویسی، داوری و چالش‌های الگوریتمی",
  },
  {
    id: "bit-media",
    name: "BitMedia",
    description: "طراحی پوستر، کاور، تیزر، کمپین رسانه‌ای و بازبینی متن اطلاعیه",
  },
];

const GOLDEN_MEMBERS: NonNullable<CompactContextInput["members"]> = [
  {
    id: "u-ali",
    fullName: "علی رضایی",
    bitRoles: [{ bitId: "bit-zerobit", bitName: "ZeroBit", role: "member" }],
    activeTaskCount: 1,
  },
  {
    id: "u-parsa",
    fullName: "پارسا حسینی",
    bitRoles: [
      { bitId: "bit-zerobit", bitName: "ZeroBit", role: "coordinator" },
    ],
    activeTaskCount: 3,
  },
  {
    id: "u-ostad",
    fullName: "دکتر شریعتی",
    bitRoles: [{ bitId: "bit-zerobit", bitName: "ZeroBit", role: "mentor" }],
    activeTaskCount: 1,
  },
  {
    id: "u-sara",
    fullName: "سارا محمدی",
    bitRoles: [{ bitId: "bit-road", bitName: "BitRoad", role: "member" }],
    activeTaskCount: 1,
  },
  {
    id: "u-reza",
    fullName: "رضا قاسمی",
    bitRoles: [
      { bitId: "bit-challenge", bitName: "BitChallenge", role: "member" },
    ],
    activeTaskCount: 2,
  },
  {
    id: "u-zahra",
    fullName: "زهرا شریفی",
    bitRoles: [{ bitId: "bit-media", bitName: "BitMedia", role: "coordinator" }],
    activeTaskCount: 2,
  },
  {
    id: "u-mahdi",
    fullName: "مهدی کریمی",
    bitRoles: [
      { bitId: "bit-general", bitName: "عمومی انجمن", role: "coordinator" },
    ],
    activeTaskCount: 1,
  },
];

const GOLDEN_TAGS = [
  { id: "tag-intro", name: "معارفه نودانشجویان" },
  { id: "tag-challenge", name: "بیت‌چلنج" },
  { id: "tag-git", name: "کارگاه گیت" },
];

const SECRETARY_PERMS = resolveEffectivePermissions({
  associationRole: "secretary",
  bitMemberships: [],
});

function makeUsage(inputTotal = 180, outputTotal = 75) {
  return {
    inputTokens: {
      total: inputTotal,
      noCache: inputTotal,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: {
      total: outputTotal,
      text: outputTotal,
      reasoning: 0,
    },
  };
}

function makeMockModel(
  responder: (callIndex: number) => unknown
): MockLanguageModelV4 {
  let callIndex = 0;
  return new MockLanguageModelV4({
    provider: "google.generative-ai",
    modelId: "gemini-2.5-flash",
    doGenerate: async () => {
      callIndex++;
      const payload = responder(callIndex);
      return {
        content: [{ type: "text", text: JSON.stringify(payload) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: makeUsage(),
        warnings: [],
      };
    },
  });
}

function assertValidBitokPlan(tasks: ProposedTask[], ctx: GroundedContext) {
  expect(tasks.length).toBeGreaterThanOrEqual(1);

  const validBitIds = new Set(ctx.allBits.map((b) => b.id));
  const validMemberIds = new Set(ctx.members.map((m) => m.id));
  const indexByTempId = new Map<string, number>();

  tasks.forEach((task, index) => {
    expect(task.tempId.trim().length).toBeGreaterThan(0);
    expect(indexByTempId.has(task.tempId)).toBe(false);
    indexByTempId.set(task.tempId, index);

    expect(task.suggestedBitId).toBeTruthy();
    expect(validBitIds.has(task.suggestedBitId!)).toBe(true);

    if (task.suggestedAssigneeId !== null && task.suggestedAssigneeId !== undefined) {
      expect(validMemberIds.has(task.suggestedAssigneeId)).toBe(true);
    }

    expect(Number.isInteger(task.relativeDaysFromNow)).toBe(true);
    expect(task.relativeDaysFromNow).toBeGreaterThanOrEqual(1);
    expect(task.relativeDaysFromNow).toBeLessThanOrEqual(ctx.maxDeadlineDays);

    if (!ctx.hasBitMedia) {
      expect(task.collaborationMode).toBe("internal");
    }

    if (task.dependsOnTempId !== null) {
      const depIndex = indexByTempId.get(task.dependsOnTempId);
      expect(depIndex).toBeDefined();
      expect(depIndex!).toBeLessThan(index);
      expect(tasks[depIndex!].relativeDaysFromNow).toBeLessThanOrEqual(
        task.relativeDaysFromNow
      );
    }
  });
}

describe("Bitok Golden Eval Suite (Deterministic)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("Scenario 1: Simple single-person activity stays compact (1-3 tasks) with light member and no mentor bloat", async () => {
    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      associationDescription: "انجمن علمی دانشکده مهندسی کامپیوتر",
      primaryBit: GOLDEN_BITS[1], // ZeroBit
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    const { system, prompt } = buildDecomposePrompts(
      ctx,
      "به‌روزرسانی صفحه معرفی اعضا در وب‌سایت انجمن"
    );
    expect(system).toContain("۱ تا ۳ تسک");
    expect(prompt).toContain("علی رضایی [ZeroBit:member] (بار کاری: light)");
    expect(prompt).toContain("دکتر شریعتی [ZeroBit:mentor]");

    const mockModel = makeMockModel(() => ({
      summary: "اجرای سریع در ۲ گام متوالی توسط عضو سبک‌بار ZeroBit بدون درگیر کردن منتور.",
      tasks: [
        {
          tempId: "t1",
          title: "جمع‌آوری اطلاعات و عکس اعضای جدید",
          description: "دریافت بیوگرافی کوتاه و تصویر پروفایل اعضا",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["پیام در گروه هسته", "بهینه‌سازی سایز تصاویر"],
        },
        {
          tempId: "t2",
          title: "اعمال تغییرات صفحه اعضا و انتشار روی سایت",
          description: "به‌روزرسانی کامپوننت اعضا و بررسی نمایش موبایل",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t1",
          subtasks: ["ویرایش صفحه اعضا", "تست پیش‌نمایش و دیپلوی"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "به‌روزرسانی صفحه معرفی اعضا در وب‌سایت انجمن",
      bitName: "ZeroBit",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.repaired).toBe(false);
    expect(result.tasks.length).toBeGreaterThanOrEqual(1);
    expect(result.tasks.length).toBeLessThanOrEqual(3);
    for (const task of result.tasks) {
      expect(task.collaborationMode).toBe("internal");
      expect(task.suggestedBitId).toBe("bit-zerobit");
      expect(task.suggestedAssigneeId).toBe("u-ali");
    }
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 2: BitEvent in BitRoad needing a poster routes visual output to BitMedia via Model A outsourcing", async () => {
    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[2], // BitRoad
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      tagId: "tag-git",
      eventTagName: "کارگاه گیت",
      eventTagBitId: "bit-road",
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    expect(ctx.eventScope).toBe("bit_event");
    expect(ctx.hasBitMedia).toBe(true);

    const mockModel = makeMockModel(() => ({
      summary: "برگزاری کارگاه گیت در BitRoad همراه با برون‌سپاری طراحی پوستر به BitMedia (Model A).",
      tasks: [
        {
          tempId: "t1",
          title: "تعیین سرفصل، مدرس و زمان دقیق کارگاه گیت",
          description: "نهایی‌کردن سرفصل و تاریخ برگزاری با مدرس",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["تماس با مدرس", "تثبیت زمان کلاس"],
        },
        {
          tempId: "t2",
          title: "طراحی پوستر و استوری فراخوان کارگاه گیت",
          description: "تولید اقلام گرافیکی استاندارد بر اساس اطلاعات تاییدشده",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
          priority: "normal",
          relativeDaysFromNow: 5,
          dependsOnTempId: "t1",
          subtasks: ["طراحی پوستر اصلی", "خروجی استوری اطلاع‌رسانی"],
        },
        {
          tempId: "t3",
          title: "باز کردن فرم ثبت‌نام و هماهنگی جلسه اجرا",
          description: "آماده‌سازی لیست شرکت‌کنندگان تا پیش از کارگاه",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 7,
          dependsOnTempId: "t2",
          subtasks: ["انتشار لینک ثبت‌نام", "ارسال یادآور به شرکت‌کنندگان"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه گیت همراه با طراحی پوستر اطلاع‌رسانی",
      bitName: "BitRoad",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.repaired).toBe(false);
    expect(result.warnings).toBeUndefined();
    const posterTask = result.tasks.find((t) => t.title.includes("پوستر"));
    expect(posterTask).toBeDefined();
    expect(posterTask!.suggestedBitId).toBe("bit-media");
    expect(posterTask!.suggestedBitName).toBe("BitMedia");
    expect(posterTask!.collaborationMode).toBe("outsourcing");
    expect(posterTask!.dependsOnTempId).toBe("t1");
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 3: BitEvent in ZeroBit needing copy review uses BitMedia Model B mentorship and stays on ZeroBit", async () => {
    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[1], // ZeroBit
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      tagId: "tag-zerobit-launch",
      eventTagName: "رونمایی پورتال جدید",
      eventTagBitId: "bit-zerobit",
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    const mockModel = makeMockModel(() => ({
      summary: "اجرای رونمایی پورتال در ZeroBit با حفظ مالکیت متن اطلاعیه و مشورت رسانه‌ای با BitMedia (Model B).",
      tasks: [
        {
          tempId: "t1",
          title: "تکمیل تست نهایی و استقرار نسخه عمومی پورتال",
          description: "بررسی باگ‌های پایانی و آماده‌سازی لینک عمومی",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["تست فرم‌ها", "استقرار نسخه نهایی"],
        },
        {
          tempId: "t2",
          title: "نگارش متن معرفی و دعوت‌نامه رونمایی با مشورت BitMedia",
          description: "تدوین متن اطلاعیه در ZeroBit و دریافت بازخورد لحن و ویراستاری از منتور BitMedia",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "پارسا حسینی",
          collaborationMode: "mentorship",
          priority: "normal",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t1",
          subtasks: ["نگارش پیش‌نویس معرفی", "بازبینی متن با BitMedia"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "رونمایی پورتال جدید انجمن با نگارش و بازبینی متن اطلاعیه",
      bitName: "ZeroBit",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.repaired).toBe(false);
    expect(result.warnings).toBeUndefined();
    const copyTask = result.tasks.find((t) =>
      t.collaborationMode === "mentorship"
    );
    expect(copyTask).toBeDefined();
    expect(copyTask!.suggestedBitId).toBe("bit-zerobit");
    expect(copyTask!.suggestedBitName).toBe("ZeroBit");
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 4: Cross-bit Association Event (معارفه نودانشجویان) spans multiple bits with a valid DAG", async () => {
    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[0], // عمومی انجمن
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      tagId: "tag-intro",
      eventTagName: "معارفه نودانشجویان",
      eventTagBitId: null, // Association Event
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    expect(ctx.eventScope).toBe("association_event");

    const mockModel = makeMockModel(() => ({
      summary: "هماهنگی چندبیتی معارفه نودانشجویان میان عمومی انجمن، ZeroBit، BitRoad، BitChallenge و BitMedia.",
      tasks: [
        {
          tempId: "t1",
          title: "اخذ مجوز و رزرو سالن آمفی‌تئاتر معارفه",
          description: "ثبت درخواست رسمی در معاونت فرهنگی و تثبیت زمان مراسم",
          suggestedBitName: "عمومی انجمن",
          suggestedAssigneeName: "مهدی کریمی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["ثبت نامه مجوز", "هماهنگی تجهیزات صدا"],
        },
        {
          tempId: "t2",
          title: "راه‌اندازی صفحه و فرم ثبت‌نام آنلاین نودانشجویان",
          description: "ساخت فرم ثبت‌نام و خروجی لیست شرکت‌کنندگان",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t1",
          subtasks: ["پیاده‌سازی فرم", "تست ارسال ورودی"],
        },
        {
          tempId: "t3",
          title: "طراحی بسته پوستر و تیزر دعوت معارفه نودانشجویان",
          description: "تولید پوستر و بنر اطلاع‌رسانی همراه با لینک ثبت‌نام",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
          priority: "normal",
          relativeDaysFromNow: 6,
          dependsOnTempId: "t2",
          subtasks: ["طراحی پوستر اصلی", "انتشار استوری فراخوان"],
        },
        {
          tempId: "t4",
          title: "آماده‌سازی نقشه راه ترم اول و پنل معرفی بیت‌ها",
          description: "تنظیم اسلایدهای راهنمای مسیر یادگیری برای ورودی‌ها",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 8,
          dependsOnTempId: "t1",
          subtasks: ["تدوین اسلاید معرفی مسیر", "هماهنگی ارائه‌دهنده"],
        },
        {
          tempId: "t5",
          title: "طراحی مینی‌چالش معارفه برای جذب تیم‌های مسابقه",
          description: "آماده‌سازی سوال سرگرم‌کننده ورود به BitChallenge",
          suggestedBitName: "BitChallenge",
          suggestedAssigneeName: "رضا قاسمی",
          collaborationMode: "internal",
          priority: "low",
          relativeDaysFromNow: 9,
          dependsOnTempId: "t1",
          subtasks: ["انتخاب سوال نمونه", "تنظیم داوری سریع"],
        },
        {
          tempId: "t6",
          title: "اجرای مراسم معارفه و جمع‌بندی بازخورد ورودی‌ها",
          description: "مدیریت پذیرش، اجرا و ارسال گزارش نهایی شورا",
          suggestedBitName: "عمومی انجمن",
          suggestedAssigneeName: "مهدی کریمی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 12,
          dependsOnTempId: "t4",
          subtasks: ["چک‌لیست روز مراسم", "ارسال نظرسنجی"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "برگزاری جشن معارفه نودانشجویان با ثبت‌نام آنلاین، مینی‌چالش و پوشش رسانه‌ای",
      bitName: "عمومی انجمن",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.repaired).toBe(false);
    expect(result.tasks.length).toBeGreaterThanOrEqual(5);
    expect(result.tasks.length).toBeLessThanOrEqual(8);
    const distinctBits = new Set(result.tasks.map((t) => t.suggestedBitId));
    expect(distinctBits.size).toBeGreaterThanOrEqual(4);
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 5: Non-Secretary BitChallenge coordinator calling decompose keeps cross-bit BitMedia task suggestedAssigneeId null", async () => {
    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-challenge", role: "coordinator" }],
    });

    const coordCtx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[3], // BitChallenge
      allBits: GOLDEN_BITS,
      permissions: coordPerms,
      members: GOLDEN_MEMBERS,
      tagId: "tag-challenge",
      eventTagName: "بیت‌چلنج",
      eventTagBitId: "bit-challenge",
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    // Privacy check: BitMedia members must not be leaked into Coordinator prompt context
    expect(coordCtx.members.map((m) => m.id)).toEqual(["u-reza"]);
    const { prompt } = buildDecomposePrompts(coordCtx, "برگزاری مسابقه بیت‌چلنج پاییزه");
    expect(prompt).not.toContain("زهرا شریفی");

    // Even if model guesses a BitMedia member name, validator must scrub assignee to null
    const mockModel = makeMockModel(() => ({
      summary: "برنامه اجرایی بیت‌چلنج با برون‌سپاری پوستر به BitMedia.",
      tasks: [
        {
          tempId: "t1",
          title: "طراحی مجموعه سوالات الگوریتمی بیت‌چلنج",
          description: "تدوین و تست کیس‌های مسابقه",
          suggestedBitName: "BitChallenge",
          suggestedAssigneeName: "رضا قاسمی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 3,
          dependsOnTempId: null,
          subtasks: ["انتخاب ۶ سوال", "تست روی داور"],
        },
        {
          tempId: "t2",
          title: "طراحی پوستر و تیزر معرفی بیت‌چلنج",
          description: "تولید بسته گرافیکی فراخوان مسابقه",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
          priority: "normal",
          relativeDaysFromNow: 6,
          dependsOnTempId: "t1",
          subtasks: ["طراحی پوستر", "آماده‌سازی استوری"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "برگزاری مسابقه بیت‌چلنج پاییزه",
      bitName: "BitChallenge",
      groundedContext: coordCtx,
      isSecretary: false,
      coordinatedBitIds: coordPerms.coordinatedBitIds,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0].suggestedBitId).toBe("bit-challenge");
    expect(result.tasks[0].suggestedAssigneeId).toBe("u-reza");
    expect(result.tasks[1].suggestedBitId).toBe("bit-media");
    expect(result.tasks[1].collaborationMode).toBe("outsourcing");
    expect(result.tasks[1].suggestedAssigneeId).toBeNull();
    expect(result.tasks[1].suggestedAssigneeName).toBeNull();
    assertValidBitokPlan(result.tasks, coordCtx);
  });

  it("Scenario 6: Duplicate-heavy event excludes existing tagId tasks, hides cross-bit assignees, and repairs duplicates", async () => {
    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-challenge", role: "coordinator" }],
    });

    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[3], // BitChallenge
      allBits: GOLDEN_BITS,
      permissions: coordPerms,
      members: GOLDEN_MEMBERS,
      tagId: "tag-challenge",
      eventTagName: "بیت‌چلنج",
      eventTagBitId: null,
      tasks: [
        {
          id: "existing-1",
          title: "طراحی پوستر فراخوان بیت‌چلنج",
          bitId: "bit-media",
          bitName: "BitMedia",
          status: "in_progress",
          deletedAt: null,
          assigneeName: "زهرا شریفی",
          tagIds: ["tag-challenge"],
        },
        {
          id: "existing-2",
          title: "راه‌اندازی سامانه ثبت‌نام بیت‌چلنج",
          bitId: "bit-zerobit",
          bitName: "ZeroBit",
          status: "todo",
          deletedAt: null,
          assigneeName: "علی رضایی",
          tagIds: ["tag-challenge"],
        },
      ],
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    // Shared tagId tasks expose raw titles only without leaking assignee or cross-bit status
    expect(ctx.existingTaskTitles).toEqual([
      "طراحی پوستر فراخوان بیت‌چلنج",
      "راه‌اندازی سامانه ثبت‌نام بیت‌چلنج",
    ]);
    expect(ctx.scopedTaskSummaryLines).toEqual([
      "طراحی پوستر فراخوان بیت‌چلنج",
      "راه‌اندازی سامانه ثبت‌نام بیت‌چلنج",
    ]);

    let callCount = 0;
    const mockModel = makeMockModel((callIdx) => {
      callCount = callIdx;
      if (callIdx === 1) {
        // Primary output regenerates 2 near-duplicate tasks (Arabic kaf/yeh + ZWNJ) plus 1 new task -> triggers repair
        return {
          summary: "خروجی اولیه دارای تسک‌های تکراری",
          tasks: [
            {
              tempId: "t1",
              title: "طراحي پوستر فراخوان بيت چلنج\u200c",
              description: "تکراری اول",
              suggestedBitName: "BitMedia",
              suggestedAssigneeName: null,
              collaborationMode: "outsourcing",
              priority: "normal",
              relativeDaysFromNow: 2,
              dependsOnTempId: null,
              subtasks: ["پوستر"],
            },
            {
              tempId: "t2",
              title: "راه اندازی سامانه ثبت نام بيت‌چلنج",
              description: "تکراری دوم",
              suggestedBitName: "ZeroBit",
              suggestedAssigneeName: null,
              collaborationMode: "internal",
              priority: "high",
              relativeDaysFromNow: 3,
              dependsOnTempId: null,
              subtasks: ["ثبت‌نام"],
            },
            {
              tempId: "t3",
              title: "تست نهایی سیستم داوری و جدول امتیازات",
              description: "بررسی ارسال کد نمونه و رتبه‌بندی خودکار",
              suggestedBitName: "BitChallenge",
              suggestedAssigneeName: "رضا قاسمی",
              collaborationMode: "internal",
              priority: "high",
              relativeDaysFromNow: 5,
              dependsOnTempId: null,
              subtasks: ["اجرای ارسال تستی", "بررسی اسکوربورد"],
            },
          ],
        };
      }

      // Repair call returns only missing non-duplicate tasks
      return {
        summary: "تسک‌های تکمیلی بیت‌چلنج بدون تکرار کارهای موجود.",
        tasks: [
          {
            tempId: "t1",
            title: "تست نهایی سیستم داوری و جدول امتیازات",
            description: "بررسی ارسال کد نمونه و رتبه‌بندی خودکار",
            suggestedBitName: "BitChallenge",
            suggestedAssigneeName: "رضا قاسمی",
            collaborationMode: "internal",
            priority: "high",
            relativeDaysFromNow: 4,
            dependsOnTempId: null,
            subtasks: ["اجرای ارسال تستی", "بررسی اسکوربورد"],
          },
          {
            tempId: "t2",
            title: "هماهنگی جوایز و اختتامیه مسابقه بیت‌چلنج",
            description: "تعیین جوایز نفرات برتر و زمان اعلام نتایج",
            suggestedBitName: "BitChallenge",
            suggestedAssigneeName: "رضا قاسمی",
            collaborationMode: "internal",
            priority: "normal",
            relativeDaysFromNow: 7,
            dependsOnTempId: "t1",
            subtasks: ["تهیه لیست جوایز", "تنظیم برنامه اختتامیه"],
          },
        ],
      };
    });

    const result = await decomposeGoalToTasks({
      goal: "تکمیل مراحل باقی‌مانده مسابقه بیت‌چلنج",
      bitName: "BitChallenge",
      groundedContext: ctx,
      isSecretary: false,
      coordinatedBitIds: coordPerms.coordinatedBitIds,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(callCount).toBe(2);
    expect(result.repaired).toBe(true);
    expect(result.tasks).toHaveLength(2);
    for (const task of result.tasks) {
      for (const existingTitle of ctx.existingTaskTitles) {
        expect(computePersianSimilarity(task.title, existingTitle)).toBeLessThan(
          0.75
        );
      }
    }
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 7: Tight 5-day targetDeadline clamps all relativeDaysFromNow <= 5 and enforces prerequisite <= dependent", async () => {
    const ctx = compactContextData({
      associationName: "انجمن علمی کامپیوتر بیتوک",
      primaryBit: GOLDEN_BITS[2], // BitRoad
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      targetDeadline: "2026-12-23T08:00:00.000Z",
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    expect(ctx.maxDeadlineDays).toBe(5);

    const mockModel = makeMockModel(() => ({
      summary: "برنامه فشرده ۵ روزه برای کارگاه فوری",
      tasks: [
        {
          tempId: "t1",
          title: "هماهنگی سریع مدرس و سرفصل فشرده",
          description: "نهایی‌کردن سرفصل در روز اول",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 4,
          dependsOnTempId: null,
          subtasks: ["تماس با مدرس"],
        },
        {
          tempId: "t2",
          title: "طراحی پوستر اطلاع‌رسانی فوری کارگاه",
          description: "انتشار سریع فراخوان در کانال",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
          priority: "high",
          relativeDaysFromNow: 2, // inverted (< prereq 4) -> clamped forward to 4
          dependsOnTempId: "t1",
          subtasks: ["طراحی سریع پوستر"],
        },
        {
          tempId: "t3",
          title: "برگزاری کارگاه و جمع‌بندی نهایی",
          description: "اجرا تا روز پنجم",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 12, // exceeds 5 -> clamped down to 5
          dependsOnTempId: "t2",
          subtasks: ["برگزاری جلسه"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه فشرده پایتون تا ۵ روز آینده",
      bitName: "BitRoad",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.tasks).toHaveLength(3);
    expect(result.tasks[0].relativeDaysFromNow).toBe(4);
    expect(result.tasks[1].relativeDaysFromNow).toBe(4);
    expect(result.tasks[2].relativeDaysFromNow).toBe(5);
    assertValidBitokPlan(result.tasks, ctx);
  });

  it("Scenario 8: Association without BitMedia never emits outsourcing tasks and stays internal", async () => {
    const bitsWithoutMedia = GOLDEN_BITS.filter((b) => b.name !== "BitMedia");
    const membersWithoutMedia = GOLDEN_MEMBERS.filter((m) =>
      m.bitRoles.every((r) => r.bitId !== "bit-media")
    );

    const ctx = compactContextData({
      associationName: "انجمن بدون بیت رسانه",
      primaryBit: bitsWithoutMedia[2], // BitRoad
      allBits: bitsWithoutMedia,
      permissions: SECRETARY_PERMS,
      members: membersWithoutMedia,
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    expect(ctx.hasBitMedia).toBe(false);
    const { prompt } = buildDecomposePrompts(ctx, "برگزاری کارگاه گیت و طراحی پوستر");
    expect(prompt).toContain("BitMedia موجود نیست");

    // Even if model mistakenly proposes outsourcing / BitMedia, validator converts to internal & primaryBit
    const mockModel = makeMockModel(() => ({
      summary: "برنامه داخلی کارگاه بدون BitMedia",
      tasks: [
        {
          tempId: "t1",
          title: "هماهنگی سرفصل و مدرس کارگاه",
          description: "تعیین تاریخ برگزاری",
          suggestedBitName: "BitRoad",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["تایید سرفصل"],
        },
        {
          tempId: "t2",
          title: "آماده‌سازی پوستر و اطلاع‌رسانی داخلی کارگاه",
          description: "طراحی پوستر توسط اعضای خود بیت",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "سارا محمدی",
          collaborationMode: "outsourcing",
          priority: "normal",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t1",
          subtasks: ["ساخت پوستر ساده"],
        },
      ],
    }));

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه گیت و طراحی پوستر",
      bitName: "BitRoad",
      groundedContext: ctx,
      isSecretary: true,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: mockModel,
    });

    expect(result.tasks).toHaveLength(2);
    for (const task of result.tasks) {
      expect(task.collaborationMode).toBe("internal");
      expect(task.suggestedBitId).toBe("bit-road");
    }
    assertValidBitokPlan(result.tasks, ctx);

    // Offline fallback path without BitMedia also stays strictly internal
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;
    const fallbackResult = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه گیت و طراحی پوستر",
      bitName: "BitRoad",
      groundedContext: ctx,
      isSecretary: true,
    });
    expect(fallbackResult.source).toBe("fallback");
    for (const task of fallbackResult.tasks) {
      expect(task.collaborationMode).toBe("internal");
      expect(task.description).not.toContain("BitMedia");
    }
    assertValidBitokPlan(fallbackResult.tasks, ctx);
  });

  it("Validator direct invariant check: preserves single-warning non-repairable plans and flags multi-inversion plans for repair", () => {
    const ctx = compactContextData({
      associationName: "انجمن تست",
      primaryBit: GOLDEN_BITS[1],
      allBits: GOLDEN_BITS,
      permissions: SECRETARY_PERMS,
      members: GOLDEN_MEMBERS,
      targetDeadline: "2026-12-23T08:00:00.000Z",
      now: new Date("2026-12-18T08:00:00.000Z"),
    });

    const report = validateAndGroundTasks(
      [
        {
          tempId: "t1",
          title: "گام اول",
          description: "",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "high",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t2", // inversion 1 (forward dep)
          subtasks: ["الف"],
        },
        {
          tempId: "t2",
          title: "گام دوم",
          description: "",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 5,
          dependsOnTempId: "t1",
          subtasks: ["ب"],
        },
        {
          tempId: "t3",
          title: "گام سوم",
          description: "",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
          collaborationMode: "internal",
          priority: "normal",
          relativeDaysFromNow: 2, // inversion 2 (< prereq t2's 5)
          dependsOnTempId: "t2",
          subtasks: ["ج"],
        },
      ],
      ctx,
      { isSecretary: true }
    );

    expect(report.needsRepair).toBe(true);
    expect(report.criticalViolations.length).toBeGreaterThanOrEqual(1);
    assertValidBitokPlan(report.tasks, ctx);
  });
});

describe("Bitok Command Router Golden Eval Cases", () => {
  const originalEnv = { ...process.env };
  const routerMembers = GOLDEN_MEMBERS.map((m) => ({
    id: m.id,
    fullName: m.fullName,
  }));

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("routes single poster request to BitMedia create_task, multi-step event to create_project, meeting to create_meeting, and safe navigate", async () => {
    const posterRes = await routeAiCommand({
      query: "طراحی پوستر معارفه نودانشجویان",
      bits: GOLDEN_BITS,
      members: routerMembers,
      tags: GOLDEN_TAGS,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: makeMockModel(() => ({
        intent: "create_task",
        summary: "ساخت تسک طراحی پوستر برای BitMedia",
        data: {
          title: "طراحی پوستر معارفه نودانشجویان",
          bitName: "BitMedia",
          assigneeName: null,
          tagName: "معارفه نودانشجویان",
          priority: "normal",
          missingFields: [],
        },
      })),
    });

    expect(posterRes.intent).toBe("create_task");
    expect(posterRes.confidence).toBe("llm");
    expect(posterRes.data.bitId).toBe("bit-media");
    expect(posterRes.data.assigneeId).toBeNull();
    expect(posterRes.data.tagId).toBe("tag-intro");

    const eventRes = await routeAiCommand({
      query: "برگزاری رویداد معارفه نودانشجویان برای ورودی‌های جدید",
      bits: GOLDEN_BITS,
      members: routerMembers,
      tags: GOLDEN_TAGS,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: makeMockModel(() => ({
        intent: "create_project",
        summary: "شروع برنامه‌ریزی هوشمند معارفه نودانشجویان",
        data: {
          goal: "برگزاری رویداد معارفه نودانشجویان برای ورودی‌های جدید",
          bitName: "عمومی انجمن",
          tagName: "معارفه نودانشجویان",
          missingFields: [],
        },
      })),
    });

    expect(eventRes.intent).toBe("create_project");
    expect(eventRes.data.bitId).toBe("bit-general");
    expect(eventRes.data.tagId).toBe("tag-intro");

    const meetingRes = await routeAiCommand({
      query: "ست کردن جلسه هماهنگی کارگاه گیت فردا ساعت ۱۶:۰۰",
      bits: GOLDEN_BITS,
      members: routerMembers,
      tags: GOLDEN_TAGS,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: makeMockModel(() => ({
        intent: "create_meeting",
        summary: "ثبت جلسه هماهنگی کارگاه گیت",
        data: {
          title: "جلسه هماهنگی کارگاه گیت",
          bitName: "BitRoad",
          tagName: "کارگاه گیت",
          startsAtHint: "فردا ساعت ۱۶:۰۰",
          missingFields: [],
        },
      })),
    });

    expect(meetingRes.intent).toBe("create_meeting");
    expect(meetingRes.data.bitId).toBe("bit-road");
    expect(meetingRes.data.tagId).toBe("tag-git");

    const navRes = await routeAiCommand({
      query: "رفتن به گزارش‌ها",
      bits: GOLDEN_BITS,
      members: routerMembers,
      tags: GOLDEN_TAGS,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: makeMockModel(() => ({
        intent: "navigate",
        summary: "انتقال به صفحه گزارش‌ها",
        data: {
          path: "/reports",
          title: "گزارش‌ها",
          missingFields: [],
        },
      })),
    });

    expect(navRes.intent).toBe("navigate");
    expect(navRes.data.path).toBe("/reports");
  });

  it("sanitizes unsafe external navigation paths and nullifies hallucinated entity names", async () => {
    const res = await routeAiCommand({
      query: "باز کردن لینک و ساخت تسک",
      bits: GOLDEN_BITS,
      members: routerMembers,
      tags: GOLDEN_TAGS,
      configOverride: { provider: "gemini", apiKey: "eval-key" },
      _modelOverride: makeMockModel(() => ({
        intent: "navigate",
        summary: "انتقال مشکوک",
        data: {
          bitName: "BitGhost",
          assigneeName: "شخص نامعتبر",
          tagName: "تگ خیالی",
          path: "https://evil.example/phish",
          missingFields: [],
        },
      })),
    });

    expect(res.data.bitId).toBeNull();
    expect(res.data.assigneeId).toBeNull();
    expect(res.data.tagId).toBeNull();
    expect(res.data.path).toBeUndefined();
  });

  it("offline heuristicCommandParse resolves Arabic/Persian variants cleanly without API key", () => {
    const parsed = heuristicCommandParse(
      "طراحی پوستر فوری معارفه نودانشجويان توسط زهرا شريفي برای BitMedia",
      GOLDEN_BITS,
      routerMembers,
      GOLDEN_TAGS
    );

    expect(parsed.confidence).toBe("heuristic");
    expect(parsed.intent).toBe("create_task");
    expect(parsed.data.priority).toBe("high");
    expect(parsed.data.bitId).toBe("bit-media");
    expect(parsed.data.assigneeId).toBe("u-zahra");
    expect(parsed.data.tagId).toBe("tag-intro");
  });
});

const hasLiveKey =
  process.env.AI_EVAL_LIVE === "1" &&
  Boolean(process.env.GEMINI_API_KEY || process.env.AI_API_KEY);

describe.skipIf(!hasLiveKey)(
  "Live AI Golden Eval Benchmark (AI_EVAL_LIVE=1)",
  () => {
    it(
      "Scenario 1 (Live): simple single-person activity produces <= 4 valid grounded tasks",
      async () => {
        const ctx = compactContextData({
          associationName: "انجمن علمی کامپیوتر بیتوک",
          primaryBit: GOLDEN_BITS[1],
          allBits: GOLDEN_BITS,
          permissions: SECRETARY_PERMS,
          members: GOLDEN_MEMBERS,
        });

        const result = await decomposeGoalToTasks({
          goal: "به‌روزرسانی صفحه معرفی اعضا در وب‌سایت انجمن",
          bitName: "ZeroBit",
          groundedContext: ctx,
          isSecretary: true,
        });

        expect(result.source).not.toBe("fallback");
        expect(result.tasks.length).toBeGreaterThanOrEqual(1);
        expect(result.tasks.length).toBeLessThanOrEqual(4);
        assertValidBitokPlan(result.tasks, ctx);
      },
      30_000
    );

    it(
      "Scenario 2 & 7 (Live): BitRoad event with tight 5-day deadline respects <= 5 days and DAG ordering",
      async () => {
        const ctx = compactContextData({
          associationName: "انجمن علمی کامپیوتر بیتوک",
          primaryBit: GOLDEN_BITS[2],
          allBits: GOLDEN_BITS,
          permissions: SECRETARY_PERMS,
          members: GOLDEN_MEMBERS,
          tagId: "tag-git",
          eventTagName: "کارگاه گیت",
          eventTagBitId: "bit-road",
          targetDeadline: new Date(
            Date.now() + 5 * 24 * 60 * 60 * 1000
          ).toISOString(),
        });

        const result = await decomposeGoalToTasks({
          goal: "برگزاری کارگاه گیت با طراحی پوستر در ۵ روز آینده",
          bitName: "BitRoad",
          groundedContext: ctx,
          isSecretary: true,
        });

        expect(result.source).not.toBe("fallback");
        assertValidBitokPlan(result.tasks, ctx);
      },
      30_000
    );

    it(
      "Command Router (Live): routes poster creation to create_task with grounded BitMedia",
      async () => {
        const result = await routeAiCommand({
          query: "طراحی پوستر معارفه نودانشجویان",
          bits: GOLDEN_BITS,
          members: GOLDEN_MEMBERS.map((m) => ({
            id: m.id,
            fullName: m.fullName,
          })),
          tags: GOLDEN_TAGS,
        });

        expect(result.confidence).toBe("llm");
        expect(result.intent).toBe("create_task");
        expect(result.data.bitId).toBe("bit-media");
      },
      20_000
    );
  }
);
