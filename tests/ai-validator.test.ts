import { describe, it, expect } from "vitest";
import type { GroundedContext, ProposedTask } from "@/lib/ai/types";
import {
  computePersianSimilarity,
  normalizePersianText,
  validateAndGroundTasks,
} from "@/lib/ai/validator";

function makeContext(overrides: Partial<GroundedContext> = {}): GroundedContext {
  return {
    associationName: "انجمن علمی بیتوک",
    associationDescription: "انجمن علمی مهندسی کامپیوتر",
    primaryBit: {
      id: "bit-zerobit",
      name: "ZeroBit",
      description: "زیرساخت فنی و وب‌سایت",
    },
    allBits: [
      {
        id: "bit-zerobit",
        name: "ZeroBit",
        description: "زیرساخت فنی و وب‌سایت",
      },
      {
        id: "bit-media",
        name: "BitMedia",
        description: "تولید محتوا و طراحی گرافیک",
      },
      {
        id: "bit-road",
        name: "BitRoad",
        description: "کارگاه‌ها و نقشه راه آموزشی",
      },
    ],
    hasBitMedia: true,
    eventScope: "bit_event",
    todayIso: "2026-12-18",
    todayJalali: "۲۷ آذر ۱۴۰۵",
    maxDeadlineDays: 14,
    members: [
      {
        id: "u-ali",
        fullName: "علی رضایی",
        bitRoles: [{ bitId: "bit-zerobit", bitName: "ZeroBit", role: "member" }],
        loadLevel: "light",
      },
      {
        id: "u-zahra",
        fullName: "زهرا شریفی",
        bitRoles: [
          { bitId: "bit-media", bitName: "BitMedia", role: "coordinator" },
        ],
        loadLevel: "moderate",
      },
    ],
    existingTaskTitles: [],
    scopedTaskSummaryLines: [],
    ...overrides,
  };
}

function makeTask(overrides: Partial<ProposedTask> = {}): ProposedTask {
  return {
    tempId: "t1",
    title: "راه‌اندازی صفحه ثبت‌نام",
    description: "ایجاد فرم ثبت‌نام رویداد",
    suggestedBitName: "ZeroBit",
    suggestedAssigneeName: "علی رضایی",
    collaborationMode: "internal",
    priority: "normal",
    relativeDaysFromNow: 3,
    dependsOnTempId: null,
    subtasks: ["ساخت فرم"],
    ...overrides,
  };
}

describe("Deterministic AI Domain Validator", () => {
  it("normalizes Persian text and deduplicates against existingTaskTitles and intra-plan duplicates", () => {
    expect(normalizePersianText("طراحي پوستر معارفه\u200c! ۱۲۳ ٠٤")).toBe(
      "طراحی پوستر معارفه 123 04"
    );
    expect(normalizePersianText("كلاس گيت، نسخه ٢")).toBe("کلاس گیت نسخه 2");

    const sim = computePersianSimilarity(
      "طراحی پوستر معارفه",
      "طراحي پوستر معارفه\u200c"
    );
    expect(sim).toBeGreaterThanOrEqual(0.75);

    const distinctSim = computePersianSimilarity(
      "طراحی پوستر معارفه",
      "رزرو سالن آمفی‌تئاتر"
    );
    expect(distinctSim).toBeLessThan(0.5);

    const ctx = makeContext({
      existingTaskTitles: ["طراحی پوستر معارفه"],
    });

    const report = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحي پوستر معارفه\u200c",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: null,
          collaborationMode: "outsourcing",
        }),
        makeTask({
          tempId: "t2",
          title: "راه‌اندازی فرم ثبت‌نام آنلاین",
          relativeDaysFromNow: 3,
        }),
        makeTask({
          tempId: "t3",
          title: "راه اندازی فرم ثبت نام آنلاین!",
          relativeDaysFromNow: 5,
          dependsOnTempId: "t2",
        }),
      ],
      ctx,
      { isSecretary: true }
    );

    expect(report.tasks).toHaveLength(1);
    expect(report.tasks[0].tempId).toBe("t2");
    expect(report.warnings.length).toBeGreaterThanOrEqual(2);
    expect(report.warnings.join("\n")).not.toContain("طراحی پوستر معارفه");
    expect(report.needsRepair).toBe(true);
    expect(report.criticalViolations.length).toBeGreaterThan(0);

    // Cross-bit tagId existing title must never leak into report.warnings
    const crossBitTitle = "طراحی پوستر معارفه نودانشجویان ۱۴۰۵";
    const crossBitReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحی پوستر معارفه نودانشجویان",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: null,
          collaborationMode: "outsourcing",
        }),
      ],
      makeContext({ existingTaskTitles: [crossBitTitle] }),
      { isSecretary: false, coordinatedBitIds: ["bit-zerobit"] }
    );
    expect(crossBitReport.tasks).toHaveLength(0);
    expect(crossBitReport.warnings.length).toBeGreaterThanOrEqual(1);
    expect(crossBitReport.warnings.join("\n")).not.toContain(crossBitTitle);
  });

  it("grounds unknown bit/assignee names and enforces Coordinator cross-bit privacy guard", () => {
    const ctx = makeContext();

    const coordReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "بهینه‌سازی سرور وب‌سایت",
          suggestedBitName: "بیت نامعتبر",
          suggestedAssigneeName: "عضو خیالی",
        }),
        makeTask({
          tempId: "t2",
          title: "طراحی پوستر فراخوان",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
          relativeDaysFromNow: 5,
        }),
      ],
      ctx,
      {
        isSecretary: false,
        coordinatedBitIds: ["bit-zerobit"],
      }
    );

    expect(coordReport.tasks).toHaveLength(2);

    // Unknown bit falls back to primaryBit; unknown assignee becomes null
    expect(coordReport.tasks[0].suggestedBitId).toBe("bit-zerobit");
    expect(coordReport.tasks[0].suggestedBitName).toBe("ZeroBit");
    expect(coordReport.tasks[0].suggestedAssigneeId).toBeNull();
    expect(coordReport.tasks[0].suggestedAssigneeName).toBeNull();

    // Cross-bit task for non-Secretary Coordinator must scrub assigneeId & assigneeName
    expect(coordReport.tasks[1].suggestedBitId).toBe("bit-media");
    expect(coordReport.tasks[1].suggestedBitName).toBe("BitMedia");
    expect(coordReport.tasks[1].suggestedAssigneeId).toBeNull();
    expect(coordReport.tasks[1].suggestedAssigneeName).toBeNull();

    expect(coordReport.warnings.length).toBeGreaterThanOrEqual(2);
    expect(coordReport.needsRepair).toBe(false);

    // Secretary CAN keep grounded BitMedia assignee
    const secReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحی پوستر فراخوان",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: "زهرا شریفی",
          collaborationMode: "outsourcing",
        }),
      ],
      ctx,
      { isSecretary: true }
    );

    expect(secReport.tasks[0].suggestedAssigneeId).toBe("u-zahra");
    expect(secReport.tasks[0].suggestedAssigneeName).toBe("زهرا شریفی");
  });

  it("strips forward/cyclic/dangling dependsOnTempId and enforces topological deadline clamping", () => {
    const ctx = makeContext({ maxDeadlineDays: 10 });

    const report = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "آماده‌سازی سرفصل کارگاه",
          relativeDaysFromNow: 8,
          dependsOnTempId: "t2", // forward / cyclic reference
        }),
        makeTask({
          tempId: "t2",
          title: "انتشار فرم ثبت‌نام کارگاه",
          relativeDaysFromNow: 4,
          dependsOnTempId: "t1",
        }),
        makeTask({
          tempId: "t3",
          title: "جمع‌بندی نهایی و گزارش",
          relativeDaysFromNow: 25, // exceeds maxDeadlineDays (10)
          dependsOnTempId: "t2",
        }),
      ],
      ctx,
      { isSecretary: true }
    );

    expect(report.tasks).toHaveLength(3);
    expect(report.tasks[0].dependsOnTempId).toBeNull();
    expect(report.tasks[0].relativeDaysFromNow).toBe(8);

    expect(report.tasks[1].dependsOnTempId).toBe("t1");
    expect(report.tasks[1].relativeDaysFromNow).toBeGreaterThanOrEqual(
      report.tasks[0].relativeDaysFromNow
    );
    expect(report.tasks[1].relativeDaysFromNow).toBe(8);

    expect(report.tasks[2].dependsOnTempId).toBe("t2");
    expect(report.tasks[2].relativeDaysFromNow).toBe(10);
    expect(report.tasks.every((t) => t.relativeDaysFromNow >= 1 && t.relativeDaysFromNow <= 10)).toBe(
      true
    );
  });

  it("normalizes missing BitMedia outsourcing without repair and triggers needsRepair only on hard violations", () => {
    const noMediaCtx = makeContext({
      hasBitMedia: false,
      allBits: [
        {
          id: "bit-zerobit",
          name: "ZeroBit",
          description: "زیرساخت فنی و وب‌سایت",
        },
      ],
    });

    const normalizedReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "آماده‌سازی صفحه و بنر رویداد",
          suggestedBitName: "ZeroBit",
          collaborationMode: "outsourcing",
        }),
      ],
      noMediaCtx,
      { isSecretary: true }
    );

    expect(normalizedReport.tasks).toHaveLength(1);
    expect(normalizedReport.tasks[0].collaborationMode).toBe("internal");
    expect(normalizedReport.needsRepair).toBe(false);
    expect(normalizedReport.criticalViolations).toEqual([]);

    // Soft BitMedia Model A/B phrasing mismatch emits warning only (needsRepair stays false)
    const mediaCtx = makeContext({ hasBitMedia: true });
    const softWarningReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحی پوستر رویداد",
          suggestedBitName: "BitMedia",
          suggestedAssigneeName: null,
          collaborationMode: "internal", // Model A should be outsourcing
        }),
      ],
      mediaCtx,
      { isSecretary: true }
    );

    expect(softWarningReport.warnings.length).toBeGreaterThan(0);
    expect(softWarningReport.needsRepair).toBe(false);
    expect(softWarningReport.criticalViolations).toEqual([]);

    // Hard violation: 0 surviving tasks after duplicate filtering -> needsRepair = true
    const zeroRemainingReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحی پوستر معارفه",
        }),
      ],
      makeContext({ existingTaskTitles: ["طراحي پوستر معارفه\u200c"] }),
      { isSecretary: true }
    );

    expect(zeroRemainingReport.tasks).toHaveLength(0);
    expect(zeroRemainingReport.needsRepair).toBe(true);
    expect(zeroRemainingReport.criticalViolations.length).toBeGreaterThan(0);

    // Single duplicate with remaining valid task does NOT require repair
    const singleDupReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "طراحی پوستر معارفه",
        }),
        makeTask({
          tempId: "t2",
          title: "تنظیم چک‌لیست پذیرش",
          dependsOnTempId: "t1", // dangling reference to dropped duplicate
          relativeDaysFromNow: 0, // below min 1
        }),
      ],
      makeContext({ existingTaskTitles: ["طراحی پوستر معارفه"] }),
      { isSecretary: true }
    );

    expect(singleDupReport.tasks).toHaveLength(1);
    expect(singleDupReport.tasks[0].dependsOnTempId).toBeNull();
    expect(singleDupReport.tasks[0].relativeDaysFromNow).toBe(1);
    expect(singleDupReport.needsRepair).toBe(false);

    // >= 2 critical inversions triggers needsRepair = true
    const multiInversionReport = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "مرحله اول آماده‌سازی",
          relativeDaysFromNow: 9,
        }),
        makeTask({
          tempId: "t2",
          title: "مرحله دوم اجرا",
          dependsOnTempId: "t1",
          relativeDaysFromNow: 4,
        }),
        makeTask({
          tempId: "t3",
          title: "مرحله سوم جمع‌بندی",
          dependsOnTempId: "t2",
          relativeDaysFromNow: 2,
        }),
      ],
      makeContext({ maxDeadlineDays: 14 }),
      { isSecretary: true }
    );

    expect(multiInversionReport.tasks[1].relativeDaysFromNow).toBe(9);
    expect(multiInversionReport.tasks[2].relativeDaysFromNow).toBe(9);
    expect(multiInversionReport.needsRepair).toBe(true);
    expect(multiInversionReport.criticalViolations.length).toBeGreaterThan(0);
  });

  it("grounds Arabic-variant member names and strips all assignees when coordinatedBitIds is empty", () => {
    const ctx = makeContext();

    const matched = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "به‌روزرسانی مستندات",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علي رضايي",
        }),
      ],
      ctx,
      { isSecretary: false, coordinatedBitIds: ["bit-zerobit"] }
    );

    expect(matched.tasks[0].suggestedAssigneeId).toBe("u-ali");
    expect(matched.tasks[0].suggestedAssigneeName).toBe("علی رضایی");
    expect(matched.needsRepair).toBe(false);

    const scrubbed = validateAndGroundTasks(
      [
        makeTask({
          tempId: "t1",
          title: "به‌روزرسانی مستندات",
          suggestedBitName: "ZeroBit",
          suggestedAssigneeName: "علی رضایی",
        }),
      ],
      ctx,
      { isSecretary: false, coordinatedBitIds: [] }
    );

    expect(scrubbed.tasks[0].suggestedAssigneeId).toBeNull();
    expect(scrubbed.tasks[0].suggestedAssigneeName).toBeNull();
  });
});
