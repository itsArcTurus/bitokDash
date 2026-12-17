import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveEffectivePermissions } from "@/lib/permissions";
import {
  compactContextData,
  type CompactContextInput,
} from "@/lib/ai/context-builder";
import {
  buildCommandPrompts,
  buildDecomposePrompts,
  buildRepairPrompt,
} from "@/lib/ai/prompts";
import { BITOK_POLICY_VERSION } from "@/lib/ai/policy";

const SAMPLE_BITS = [
  {
    id: "bit-zerobit",
    name: "ZeroBit",
    description: "زیرساخت فنی، سرورها، وب‌سایت و پروژه‌های متن‌باز انجمن",
  },
  {
    id: "bit-media",
    name: "BitMedia",
    description: "تولید محتوا، طراحی گرافیک، تیزر و اطلاع‌رسانی رویدادها",
  },
  {
    id: "bit-road",
    name: "BitRoad",
    description: "نقشه راه یادگیری، بوت‌کمپ‌ها و کارگاه‌های مهارتی",
  },
];

const SAMPLE_MEMBERS: NonNullable<CompactContextInput["members"]> = [
  {
    id: "u-ali",
    fullName: "علی رضایی",
    bitRoles: [
      { bitId: "bit-zerobit", bitName: "ZeroBit", role: "member" },
      { bitId: "bit-media", bitName: "BitMedia", role: "member" },
    ],
    activeTaskCount: 1, // light (0-2)
  },
  {
    id: "u-parsa",
    fullName: "پارسا حسینی",
    bitRoles: [
      { bitId: "bit-zerobit", bitName: "ZeroBit", role: "coordinator" },
    ],
    activeTaskCount: 3, // moderate (3-4)
  },
  {
    id: "u-zahra",
    fullName: "زهرا شریفی",
    bitRoles: [{ bitId: "bit-media", bitName: "BitMedia", role: "coordinator" }],
    activeTaskCount: 5, // heavy (>=5)
  },
  {
    id: "u-niloofar",
    fullName: "نیلوفر راد",
    bitRoles: [{ bitId: "bit-media", bitName: "BitMedia", role: "member" }],
    activeTaskCount: 2, // light
  },
];

describe("AI Policy, Prompts & Grounded Context Builder", () => {
  it("enforces RBAC privacy for non-Secretary Coordinator vs Secretary and computes loadLevel", () => {
    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-zerobit", role: "coordinator" }],
    });

    const coordCtx = compactContextData({
      associationName: "انجمن علمی بیتوک",
      associationDescription: "انجمن علمی کامپیوتر",
      primaryBit: SAMPLE_BITS[0],
      allBits: SAMPLE_BITS,
      permissions: coordPerms,
      members: SAMPLE_MEMBERS,
      tasks: [],
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    // Members belonging only to bit-media must be excluded for ZeroBit coordinator
    const coordMemberIds = coordCtx.members.map((m) => m.id);
    expect(coordMemberIds).toContain("u-ali");
    expect(coordMemberIds).toContain("u-parsa");
    expect(coordMemberIds).not.toContain("u-zahra");
    expect(coordMemberIds).not.toContain("u-niloofar");

    // Multi-bit member Ali should only expose ZeroBit role to ZeroBit coordinator
    const aliForCoord = coordCtx.members.find((m) => m.id === "u-ali")!;
    expect(aliForCoord.bitRoles.map((r) => r.bitId)).toEqual(["bit-zerobit"]);
    expect(aliForCoord.loadLevel).toBe("light");

    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    const secCtx = compactContextData({
      associationName: "انجمن علمی بیتوک",
      associationDescription: "انجمن علمی کامپیوتر",
      primaryBit: SAMPLE_BITS[0],
      allBits: SAMPLE_BITS,
      permissions: secPerms,
      members: SAMPLE_MEMBERS,
      tasks: [],
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    expect(secCtx.members).toHaveLength(4);
    expect(secCtx.members.find((m) => m.id === "u-ali")?.loadLevel).toBe(
      "light"
    );
    expect(secCtx.members.find((m) => m.id === "u-parsa")?.loadLevel).toBe(
      "moderate"
    );
    expect(secCtx.members.find((m) => m.id === "u-zahra")?.loadLevel).toBe(
      "heavy"
    );
    expect(secCtx.hasBitMedia).toBe(true);
  });

  it("compacts scopedTaskSummaryLines within 25 items and 1200 chars, prioritizing tagId then bitId, omitting assignees/cancelled/deleted", () => {
    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    const tasks: NonNullable<CompactContextInput["tasks"]> = [];

    // 15 shared tagId tasks (some across other bits, with assignees that MUST be omitted)
    for (let i = 1; i <= 15; i++) {
      tasks.push({
        id: `tag-task-${i}`,
        title: `تسک مشترک رویداد شماره ${i} برای هماهنگی عمومی`,
        bitId: i % 2 === 0 ? "bit-media" : "bit-road",
        bitName: i % 2 === 0 ? "BitMedia" : "BitRoad",
        status: "in_progress",
        deletedAt: null,
        assigneeName: "زهرا شریفی",
        tagIds: ["tag-event-1"],
      });
    }

    // 15 target bitId tasks (without the tag)
    for (let i = 1; i <= 15; i++) {
      tasks.push({
        id: `bit-task-${i}`,
        title: `تسک اختصاصی زیرساخت شماره ${i} در سرور اصلی`,
        bitId: "bit-zerobit",
        bitName: "ZeroBit",
        status: "in_progress",
        deletedAt: null,
        assigneeName: "پارسا حسینی",
        tagIds: [],
      });
    }

    // 6 unrelated bit tasks (not in tagId and not in primaryBit)
    for (let i = 1; i <= 6; i++) {
      tasks.push({
        id: `unrelated-${i}`,
        title: `تسک نامرتبط شماره ${i}`,
        bitId: "bit-road",
        bitName: "BitRoad",
        status: "in_progress",
        deletedAt: null,
        assigneeName: "علی رضایی",
        tagIds: [],
      });
    }

    // 2 cancelled and 2 deleted tasks (must be excluded even if matching tagId/bitId)
    tasks.push(
      {
        id: "cancelled-tag",
        title: "تسک لغوشده رویداد",
        bitId: "bit-media",
        bitName: "BitMedia",
        status: "cancelled",
        deletedAt: null,
        tagIds: ["tag-event-1"],
      },
      {
        id: "cancelled-bit",
        title: "تسک لغوشده بیت",
        bitId: "bit-zerobit",
        bitName: "ZeroBit",
        status: "cancelled",
        deletedAt: null,
        tagIds: [],
      },
      {
        id: "deleted-tag",
        title: "تسک حذف‌شده رویداد",
        bitId: "bit-road",
        bitName: "BitRoad",
        status: "in_progress",
        deletedAt: "2026-12-10T10:00:00.000Z",
        tagIds: ["tag-event-1"],
      },
      {
        id: "deleted-bit",
        title: "تسک حذف‌شده بیت",
        bitId: "bit-zerobit",
        bitName: "ZeroBit",
        status: "in_progress",
        deletedAt: "2026-12-10T10:00:00.000Z",
        tagIds: [],
      }
    );

    const ctx = compactContextData({
      associationName: "انجمن علمی بیتوک",
      primaryBit: SAMPLE_BITS[0],
      allBits: SAMPLE_BITS,
      permissions: secPerms,
      members: SAMPLE_MEMBERS,
      tasks,
      tagId: "tag-event-1",
      eventTagName: "مسابقه پاییز",
      eventTagBitId: null,
    });

    expect(ctx.eventScope).toBe("association_event");
    expect(ctx.scopedTaskSummaryLines.length).toBeLessThanOrEqual(25);
    expect(ctx.scopedTaskSummaryLines.length).toBeGreaterThan(15);

    const joined = ctx.scopedTaskSummaryLines.join("\n");
    expect(joined.length).toBeLessThanOrEqual(1200);

    // Excluded cancelled/deleted and unrelated tasks
    expect(joined).not.toContain("تسک لغوشده");
    expect(joined).not.toContain("تسک حذف‌شده");
    expect(joined).not.toContain("تسک نامرتبط");

    // Assignee names must NOT appear anywhere in tagId lines (or prompt lines)
    expect(joined).not.toContain("زهرا شریفی");
    expect(joined).not.toContain("پارسا حسینی");

    // Priority order: all 15 tagId lines come first as raw titles without status/bit prefix
    for (let i = 0; i < 15; i++) {
      expect(ctx.scopedTaskSummaryLines[i]).toContain(
        `تسک مشترک رویداد شماره ${i + 1}`
      );
      expect(ctx.scopedTaskSummaryLines[i]).not.toContain("BitMedia");
      expect(ctx.scopedTaskSummaryLines[i]).not.toContain("in_progress");
    }

    // Remaining slots come from target bitId
    expect(ctx.scopedTaskSummaryLines[15]).toContain(
      "تسک اختصاصی زیرساخت شماره 1"
    );
  });

  it("places static Bitok policy and 3 exemplars in system prompt, dynamic context in prompt, and detects missing BitMedia", () => {
    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    const noMediaBits = SAMPLE_BITS.filter((b) => b.id !== "bit-media");
    const ctxA = compactContextData({
      associationName: "انجمن نورا",
      associationDescription: "انجمن هوش مصنوعی",
      primaryBit: noMediaBits[0],
      allBits: noMediaBits,
      permissions: secPerms,
      members: [],
      tasks: [],
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    const ctxB = compactContextData({
      associationName: "انجمن علمی بیتوک",
      associationDescription: "انجمن مهندسی کامپیوتر",
      primaryBit: SAMPLE_BITS[0],
      allBits: SAMPLE_BITS,
      permissions: secPerms,
      members: SAMPLE_MEMBERS,
      tasks: [
        {
          id: "t1",
          title: "ثبت دامنه",
          bitId: "bit-zerobit",
          bitName: "ZeroBit",
          status: "in_progress",
          deletedAt: null,
          tagIds: [],
        },
      ],
      now: new Date("2026-12-18T10:00:00.000Z"),
    });

    expect(ctxA.hasBitMedia).toBe(false);
    expect(ctxB.hasBitMedia).toBe(true);

    const p1 = buildDecomposePrompts(ctxA, "راه‌اندازی صفحه وب ساده");
    const p2 = buildDecomposePrompts(ctxB, "برگزاری هکاتون پاییز");

    // Cacheable static prefix: system prompt must be byte-for-byte identical across goals & contexts
    expect(p1.system).toBe(p2.system);
    expect(p1.system).toContain(BITOK_POLICY_VERSION);
    expect(p1.system).toContain("BitMedia");
    expect(p1.system).toContain("outsourcing");
    expect(p1.system).toContain("mentorship");

    // Dynamic context goes in prompt
    expect(p2.prompt).toContain("انجمن علمی بیتوک");
    expect(p2.prompt).toContain("ZeroBit");
    expect(p2.prompt).toContain("پارسا حسینی");
    expect(p2.prompt).toContain("ثبت دامنه");
    expect(p2.prompt).toContain("برگزاری هکاتون پاییز");
    expect(p1.prompt).toContain("BitMedia موجود نیست");

    // Also verify command and repair prompts keep static system vs dynamic prompt separation
    const cmd = buildCommandPrompts({
      bits: SAMPLE_BITS,
      members: [{ id: "u-ali", fullName: "علی رضایی" }],
      tags: [{ id: "tag-1", name: "معارفه پاییز" }],
      query: "طراحی پوستر معارفه",
    });
    const cmd2 = buildCommandPrompts({
      bits: noMediaBits,
      members: [],
      tags: [],
      query: "جلسه هماهنگی فردا ساعت ۱۴",
    });
    expect(cmd.system).toBe(cmd2.system);
    expect(cmd.system).not.toContain("طراحی پوستر معارفه");
    expect(cmd.prompt).toContain("BitMedia");
    expect(cmd.prompt).toContain("علی رضایی");
    expect(cmd.prompt).toContain("معارفه پاییز");
    expect(cmd.prompt).toContain("طراحی پوستر معارفه");

    const repair = buildRepairPrompt({
      ctx: ctxB,
      originalJson: '{"summary":"x","tasks":[]}',
      violations: ["تعداد تسک معتبر صفر است"],
    });
    expect(repair.system).not.toContain('{"summary":"x","tasks":[]}');
    expect(repair.prompt).toContain("تعداد تسک معتبر صفر است");
    expect(repair.prompt).toContain("ZeroBit");
  });

  it("calculates and clamps maxDeadlineDays between 1 and 180 and defaults to 60", () => {
    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });
    const now = new Date("2026-12-18T10:00:00.000Z");

    const baseInput = {
      associationName: "انجمن علمی بیتوک",
      primaryBit: SAMPLE_BITS[0],
      allBits: SAMPLE_BITS,
      permissions: secPerms,
      members: [],
      tasks: [],
      now,
    };

    expect(compactContextData({ ...baseInput }).maxDeadlineDays).toBe(60);
    expect(
      compactContextData({ ...baseInput, targetDeadline: null }).maxDeadlineDays
    ).toBe(60);
    expect(
      compactContextData({ ...baseInput, targetDeadline: "invalid-date" })
        .maxDeadlineDays
    ).toBe(60);

    // Past deadline -> clamp to 1
    expect(
      compactContextData({
        ...baseInput,
        targetDeadline: "2026-12-10T10:00:00.000Z",
      }).maxDeadlineDays
    ).toBe(1);

    // Exact 14 days
    expect(
      compactContextData({
        ...baseInput,
        targetDeadline: "2027-01-01T10:00:00.000Z",
      }).maxDeadlineDays
    ).toBe(14);

    // Far future (> 180 days) -> clamp to 180
    expect(
      compactContextData({
        ...baseInput,
        targetDeadline: "2027-10-01T10:00:00.000Z",
      }).maxDeadlineDays
    ).toBe(180);
  });
});

interface MockDbFixture {
  assocBits: Array<{ id: string; name: string; description: string }>;
  tagRow: { id: string; name: string; bitId: string | null } | null;
  memberRoleRows: Array<{
    userId: string;
    fullName: string;
    bitId: string;
    bitName: string;
    role: "coordinator" | "member" | "mentor";
  }>;
  tagTaskRows: Array<{
    id: string;
    title: string;
    bitId: string;
    status: string;
  }>;
  bitTaskRows: Array<{
    id: string;
    title: string;
    bitId: string;
    status: string;
  }>;
  activeCountRows: Array<{ assigneeId: string | null; activeCount: number }>;
}

async function setupMockedContextBuilder(fixture: MockDbFixture) {
  vi.resetModules();

  vi.doMock("drizzle-orm", async (importOriginal) => {
    const actual = await importOriginal<typeof import("drizzle-orm")>();
    return {
      ...actual,
      inArray: vi.fn(actual.inArray),
    };
  });

  const schema = await import("@/db/schema");
  const { bitMemberships, bits, tags, tasks, taskTags } = schema;

  const dbSelectMock = vi.fn(() => {
    let fromTable: unknown = null;
    let joinedTaskTags = false;
    let hasGroupBy = false;

    const resolveRows = () => {
      if (fromTable === bits) return fixture.assocBits;
      if (fromTable === tags) return fixture.tagRow ? [fixture.tagRow] : [];
      if (fromTable === bitMemberships) return fixture.memberRoleRows;
      if (fromTable === tasks) {
        if (hasGroupBy) return fixture.activeCountRows;
        return joinedTaskTags ? fixture.tagTaskRows : fixture.bitTaskRows;
      }
      return [];
    };

    const chain: Record<string, unknown> = {
      from: vi.fn((table: unknown) => {
        fromTable = table;
        return chain;
      }),
      innerJoin: vi.fn((table: unknown) => {
        if (table === taskTags) {
          joinedTaskTags = true;
        }
        return chain;
      }),
      where: vi.fn(() => chain),
      orderBy: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      groupBy: vi.fn(() => {
        hasGroupBy = true;
        return chain;
      }),
      then: (
        onFulfilled?: (value: unknown[]) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) => Promise.resolve(resolveRows()).then(onFulfilled, onRejected),
    };

    return chain;
  });

  vi.doMock("@/db", () => ({
    db: {
      select: dbSelectMock,
    },
  }));

  const { buildDecomposeContextFromDb } = await import(
    "@/lib/ai/context-builder"
  );
  const { inArray } = await import("drizzle-orm");

  return {
    buildDecomposeContextFromDb,
    dbSelectMock,
    inArrayMock: vi.mocked(inArray),
    schema,
  };
}

describe("buildDecomposeContextFromDb (Drizzle-mocked)", () => {
  afterEach(() => {
    vi.doUnmock("@/db");
    vi.doUnmock("drizzle-orm");
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("scopes member query to coordinatedBitIds and anonymizes cross-bit tagId tasks for non-Secretary Coordinator", async () => {
    const { buildDecomposeContextFromDb, dbSelectMock, inArrayMock, schema } =
      await setupMockedContextBuilder({
        assocBits: SAMPLE_BITS,
        tagRow: { id: "tag-event-1", name: "رویداد پاییز", bitId: null },
        memberRoleRows: [
          {
            userId: "u-ali",
            fullName: "علی رضایی",
            bitId: "bit-zerobit",
            bitName: "ZeroBit",
            role: "member",
          },
          {
            userId: "u-parsa",
            fullName: "پارسا حسینی",
            bitId: "bit-zerobit",
            bitName: "ZeroBit",
            role: "coordinator",
          },
        ],
        tagTaskRows: [
          {
            id: "task-tag-media",
            title: "طراحی پوستر فراخوان پاییز",
            bitId: "bit-media",
            status: "in_progress",
          },
          {
            id: "task-tag-road",
            title: "هماهنگی سالن کارگاه پاییز",
            bitId: "bit-road",
            status: "todo",
          },
        ],
        bitTaskRows: [
          {
            id: "task-bit-zero",
            title: "راه‌اندازی صفحه ثبت‌نام",
            bitId: "bit-zerobit",
            status: "in_progress",
          },
        ],
        activeCountRows: [
          { assigneeId: "u-ali", activeCount: 1 },
          { assigneeId: "u-parsa", activeCount: 3 },
        ],
      });

    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-zerobit", role: "coordinator" }],
    });

    const ctx = await buildDecomposeContextFromDb({
      associationId: "assoc-1",
      associationName: "انجمن علمی بیتوک",
      associationDescription: "انجمن علمی کامپیوتر",
      termId: "term-1",
      permissions: coordPerms,
      bit: SAMPLE_BITS[0],
      tagId: "tag-event-1",
    });

    expect(dbSelectMock).toHaveBeenCalledTimes(6);

    // Member membership query must scope to coordinatedBitIds
    expect(inArrayMock).toHaveBeenCalledWith(schema.bitMemberships.bitId, [
      "bit-zerobit",
    ]);
    // Active task count query must scope to authorizedUserIds
    expect(inArrayMock).toHaveBeenCalledWith(schema.tasks.assigneeId, [
      "u-ali",
      "u-parsa",
    ]);

    expect(ctx.members).toHaveLength(2);
    expect(ctx.members.map((m) => m.id).sort()).toEqual(["u-ali", "u-parsa"]);
    expect(ctx.members.find((m) => m.id === "u-ali")?.loadLevel).toBe("light");
    expect(ctx.members.find((m) => m.id === "u-parsa")?.loadLevel).toBe(
      "moderate"
    );

    expect(ctx.eventScope).toBe("association_event");
    expect(ctx.eventTagName).toBe("رویداد پاییز");
    expect(ctx.existingTaskTitles).toEqual([
      "طراحی پوستر فراخوان پاییز",
      "هماهنگی سالن کارگاه پاییز",
      "راه‌اندازی صفحه ثبت‌نام",
    ]);

    // Shared tagId tasks must remain raw titles without cross-bit names or statuses
    expect(ctx.scopedTaskSummaryLines[0]).toBe("طراحی پوستر فراخوان پاییز");
    expect(ctx.scopedTaskSummaryLines[1]).toBe("هماهنگی سالن کارگاه پاییز");
    expect(ctx.scopedTaskSummaryLines[0]).not.toContain("BitMedia");
    expect(ctx.scopedTaskSummaryLines[1]).not.toContain("BitRoad");
    expect(ctx.scopedTaskSummaryLines[0]).not.toContain("in_progress");
    expect(ctx.scopedTaskSummaryLines[2]).toContain("[ZeroBit]");
  });

  it("loads full association member and workload visibility for Secretary without bit scoping", async () => {
    const { buildDecomposeContextFromDb, dbSelectMock, inArrayMock, schema } =
      await setupMockedContextBuilder({
        assocBits: SAMPLE_BITS,
        tagRow: null,
        memberRoleRows: [
          {
            userId: "u-ali",
            fullName: "علی رضایی",
            bitId: "bit-zerobit",
            bitName: "ZeroBit",
            role: "member",
          },
          {
            userId: "u-ali",
            fullName: "علی رضایی",
            bitId: "bit-media",
            bitName: "BitMedia",
            role: "member",
          },
          {
            userId: "u-parsa",
            fullName: "پارسا حسینی",
            bitId: "bit-zerobit",
            bitName: "ZeroBit",
            role: "coordinator",
          },
          {
            userId: "u-zahra",
            fullName: "زهرا شریفی",
            bitId: "bit-media",
            bitName: "BitMedia",
            role: "coordinator",
          },
          {
            userId: "u-sara",
            fullName: "سارا محمدی",
            bitId: "bit-road",
            bitName: "BitRoad",
            role: "member",
          },
        ],
        tagTaskRows: [],
        bitTaskRows: [
          {
            id: "task-1",
            title: "پایش سرور",
            bitId: "bit-zerobit",
            status: "todo",
          },
        ],
        activeCountRows: [
          { assigneeId: "u-ali", activeCount: 1 },
          { assigneeId: "u-parsa", activeCount: 3 },
          { assigneeId: "u-zahra", activeCount: 5 },
        ],
      });

    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    const ctx = await buildDecomposeContextFromDb({
      associationId: "assoc-1",
      associationName: "انجمن علمی بیتوک",
      associationDescription: "انجمن علمی کامپیوتر",
      termId: "term-1",
      permissions: secPerms,
      bit: SAMPLE_BITS[0],
      tagId: null,
    });

    // Without tagId: assocBits + memberRoleRows + bitTaskRows + activeCountRows = 4 queries
    expect(dbSelectMock).toHaveBeenCalledTimes(4);

    // Secretary must NOT filter bitMemberships by coordinatedBitIds
    const bitIdFilterCalls = inArrayMock.mock.calls.filter(
      ([col]) => col === schema.bitMemberships.bitId
    );
    expect(bitIdFilterCalls).toHaveLength(0);

    // Active counts fetched for all 4 association members
    expect(inArrayMock).toHaveBeenCalledWith(schema.tasks.assigneeId, [
      "u-ali",
      "u-parsa",
      "u-zahra",
      "u-sara",
    ]);

    expect(ctx.hasBitMedia).toBe(true);
    expect(ctx.eventScope).toBe("unspecified");
    expect(ctx.members).toHaveLength(4);
    expect(ctx.members.find((m) => m.id === "u-ali")?.bitRoles).toHaveLength(2);
    expect(ctx.members.find((m) => m.id === "u-ali")?.loadLevel).toBe("light");
    expect(ctx.members.find((m) => m.id === "u-parsa")?.loadLevel).toBe(
      "moderate"
    );
    expect(ctx.members.find((m) => m.id === "u-zahra")?.loadLevel).toBe(
      "heavy"
    );
    expect(ctx.members.find((m) => m.id === "u-sara")?.loadLevel).toBe("light");
  });
});
