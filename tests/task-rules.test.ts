import { describe, it, expect } from "vitest";
import {
  wouldCreateDependencyCycle,
  validateStatusTransition,
  isMemberOverloaded,
  assertTermActive,
} from "@/lib/task-rules";

describe("Task rules, dependency cycles, and status transitions", () => {
  it("prevents self-blocking and multi-hop circular dependencies", () => {
    const edges = new Map<string, string | null>([
      ["t1", null],
      ["t2", "t1"], // t2 is blocked by t1
      ["t3", "t2"], // t3 is blocked by t2
    ]);

    // Self-block
    expect(wouldCreateDependencyCycle("t1", "t1", edges)).toBe(true);
    // 2-hop cycle: t1 blocked by t2 while t2 blocked by t1
    expect(wouldCreateDependencyCycle("t1", "t2", edges)).toBe(true);
    // 3-hop cycle: t1 blocked by t3 while t3 -> t2 -> t1
    expect(wouldCreateDependencyCycle("t1", "t3", edges)).toBe(true);
    // Valid non-cyclic block: new t4 blocked by t3
    expect(wouldCreateDependencyCycle("t4", "t3", edges)).toBe(false);
    // Valid update: t3 blocked by t1
    expect(wouldCreateDependencyCycle("t3", "t1", edges)).toBe(false);
  });

  it("enforces mandatory reason or blocker on blocked, pause_requested, and cancelled transitions", () => {
    // blocked without task or reason -> reject
    expect(
      validateStatusTransition({
        status: "blocked",
        blockedByTaskId: null,
        blockReason: "   ",
      }).ok
    ).toBe(false);

    // blocked with short external reason (< 5 chars) and no task -> reject
    expect(
      validateStatusTransition({
        status: "blocked",
        blockedByTaskId: null,
        blockReason: "کم",
      }).ok
    ).toBe(false);

    // blocked with blocking task ID -> accept
    expect(
      validateStatusTransition({
        status: "blocked",
        blockedByTaskId: "task-1",
        blockCategory: "task_dependency",
        blockReason: "",
      }).ok
    ).toBe(true);

    // blocked with valid external reason -> accept
    expect(
      validateStatusTransition({
        status: "blocked",
        blockedByTaskId: null,
        blockCategory: "external_university",
        blockReason: "منتظر امضای معاونت فرهنگی دانشگاه",
      }).ok
    ).toBe(true);

    // pause_requested without reason -> reject
    expect(
      validateStatusTransition({
        status: "pause_requested",
        pauseReason: "",
      }).ok
    ).toBe(false);

    // pause_requested with valid reason -> accept
    expect(
      validateStatusTransition({
        status: "pause_requested",
        pauseCategory: "time_conflict",
        pauseReason: "تداخل شدید با امتحانات پایان‌ترم",
      }).ok
    ).toBe(true);

    // cancelled without reason -> reject
    expect(
      validateStatusTransition({
        status: "cancelled",
        cancelReason: "  ",
      }).ok
    ).toBe(false);

    // cancelled with reason -> accept
    expect(
      validateStatusTransition({
        status: "cancelled",
        cancelCategory: "duplicate",
        cancelReason: "در تسک شماره ۱۴ ادغام شد",
      }).ok
    ).toBe(true);
  });

  it("detects Overloaded members at >= 5 active or >= 2 overdue active tasks", () => {
    expect(isMemberOverloaded(4, 1)).toBe(false);
    expect(isMemberOverloaded(5, 0)).toBe(true);
    expect(isMemberOverloaded(2, 2)).toBe(true);
    expect(isMemberOverloaded(0, 0)).toBe(false);
  });

  it("rejects mutations on archived terms", () => {
    expect(() => assertTermActive(false)).toThrow(
      "این دوره بسته شده و فقط خواندنی است"
    );
    expect(() => assertTermActive(true)).not.toThrow();
  });
});
