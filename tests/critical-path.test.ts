import { describe, it, expect } from "vitest";
import {
  computeEventCriticalPath,
  wouldCreateCycle,
  buildArchifyWorkflowJson,
  type CriticalPathTaskInput,
} from "@/lib/critical-path";

const baseEvent = {
  id: "evt-1",
  name: "رویداد هوش مصنوعی",
  color: "#4f46e5",
  description: "توضیحات رویداد نمونه",
  targetDate: null,
};

function makeTask(
  overrides: Partial<CriticalPathTaskInput> & Pick<CriticalPathTaskInput, "id" | "title">
): CriticalPathTaskInput {
  return {
    bitId: "bit-1",
    bitName: "فنی",
    bitColor: "#0ea5e9",
    status: "in_progress",
    priority: "normal",
    assigneeName: "علی",
    deadline: null,
    createdAt: "2026-01-01T10:00:00.000Z",
    isOverdue: false,
    ...overrides,
  };
}

describe("Event Critical Path Engine", () => {
  it("uses recorded durations and requires complete schedules", () => {
    const plan = (days:number|null) => computeEventCriticalPath({
      event:baseEvent, tasks:[makeTask({id:"a",title:"A",durationDays:days,deadline:"2027-01-02"}),
        makeTask({id:"b",title:"B",durationDays:2,deadline:"2027-02-02"})],
      edges:[{fromTaskId:"a",toTaskId:"b"}],
    });
    expect(plan(1).totalCriticalDays).toBe(3);
    expect(plan(30).totalCriticalDays).toBe(32);
    expect(plan(null).criticalPathIds).toEqual([]);
  });

  it("computes the critical path and slack on a diamond DAG", () => {
    // Diamond: A -> B -> D (longer/blocked branch) and A -> C -> D (shorter/normal branch)
    const tasks: CriticalPathTaskInput[] = [
      makeTask({ id: "A", title: "شروع برنامه", priority: "normal", createdAt: "2026-01-01T08:00:00.000Z" }),
      makeTask({
        id: "B",
        title: "زیرساخت مسدود",
        bitId: "bit-2",
        bitName: "زیرساخت",
        status: "blocked",
        priority: "high",
        createdAt: "2026-01-01T09:00:00.000Z",
      }),
      makeTask({
        id: "C",
        title: "طراحی پوستر",
        bitId: "bit-3",
        bitName: "رسانه",
        status: "in_progress",
        priority: "normal",
        createdAt: "2026-01-01T10:00:00.000Z",
      }),
      makeTask({ id: "D", title: "اجرای نهایی", priority: "normal", createdAt: "2026-01-01T11:00:00.000Z" }),
    ];

    const edges = [
      { fromTaskId: "A", toTaskId: "B" },
      { fromTaskId: "A", toTaskId: "C" },
      { fromTaskId: "B", toTaskId: "D" },
      { fromTaskId: "C", toTaskId: "D" },
    ];

    const result = computeEventCriticalPath({
      event: baseEvent,
      tasks,
      edges,
    });

    expect(result.hasCycle).toBe(false);
    expect(result.criticalPathIds).toEqual(["A", "B", "D"]);

    const nodeById = new Map(result.nodes.map((n) => [n.id, n]));
    expect(nodeById.get("A")?.slack).toBe(0);
    expect(nodeById.get("A")?.isCritical).toBe(true);
    expect(nodeById.get("B")?.slack).toBe(0);
    expect(nodeById.get("B")?.isCritical).toBe(true);
    expect(nodeById.get("D")?.slack).toBe(0);
    expect(nodeById.get("D")?.isCritical).toBe(true);

    expect(nodeById.get("C")?.slack).toBeGreaterThan(0);
    expect(nodeById.get("C")?.isCritical).toBe(false);
  });

  it("detects cycles with wouldCreateCycle and handles cyclic inputs gracefully", () => {
    const existingEdges = [
      { fromTaskId: "A", toTaskId: "B" },
      { fromTaskId: "B", toTaskId: "D" },
      { fromTaskId: "C", toTaskId: "E" },
    ];

    // Direct self-loop
    expect(wouldCreateCycle(existingEdges, "A", "A")).toBe(true);
    // Direct reverse closing A -> B -> D -> A
    expect(wouldCreateCycle(existingEdges, "D", "A")).toBe(true);
    // Valid forward edge
    expect(wouldCreateCycle(existingEdges, "A", "C")).toBe(false);
    expect(wouldCreateCycle(existingEdges, "C", "E")).toBe(false);

    // Cyclic input passed to computeEventCriticalPath should not loop infinitely
    const tasks = [
      makeTask({ id: "A", title: "تسک الف" }),
      makeTask({ id: "B", title: "تسک ب" }),
    ];
    const cyclicEdges = [
      { fromTaskId: "A", toTaskId: "B" },
      { fromTaskId: "B", toTaskId: "A" },
    ];

    const result = computeEventCriticalPath({
      event: baseEvent,
      tasks,
      edges: cyclicEdges,
    });

    expect(result.hasCycle).toBe(true);
    expect(result.nodes.length).toBe(2);
    expect(result.criticalPathIds.length).toBeGreaterThan(0);
  });

  it("scores blocked/overdue critical paths as at_risk/critical and healthy ones as healthy", () => {
    const unhealthyTasks = [
      makeTask({ id: "T1", title: "گره اول", status: "blocked", isOverdue: true }),
      makeTask({ id: "T2", title: "گره دوم", status: "blocked", isOverdue: true }),
    ];
    const unhealthy = computeEventCriticalPath({
      event: baseEvent,
      tasks: unhealthyTasks,
      edges: [{ fromTaskId: "T1", toTaskId: "T2" }],
    });

    expect(["critical", "at_risk"]).toContain(unhealthy.healthStatus);
    expect(unhealthy.healthStatus).toBe("critical");
    expect(unhealthy.healthScore).toBeLessThan(75);
    expect(unhealthy.healthReasons.length).toBeGreaterThan(0);
    expect(unhealthy.healthReasons.some((r) => /[\u0600-\u06FF]/.test(r))).toBe(true);

    const healthyTasks = [
      makeTask({ id: "H1", title: "گام اول", status: "completed" }),
      makeTask({ id: "H2", title: "گام دوم", status: "completed" }),
    ];
    const healthy = computeEventCriticalPath({
      event: baseEvent,
      tasks: healthyTasks,
      edges: [{ fromTaskId: "H1", toTaskId: "H2" }],
    });

    expect(healthy.healthStatus).toBe("healthy");
    expect(healthy.healthScore).toBeGreaterThanOrEqual(75);
    expect(healthy.healthReasons.length).toBeGreaterThan(0);
  });

  it("builds a schema-valid Archify v1 workflow JSON", () => {
    const tasks = [
      makeTask({ id: "N1", title: "برنامه‌ریزی", bitId: "b1", bitName: "اجرایی" }),
      makeTask({ id: "N2", title: "تبلیغات", bitId: "b2", bitName: "رسانه" }),
    ];
    const analysis = computeEventCriticalPath({
      event: baseEvent,
      tasks,
      edges: [{ fromTaskId: "N1", toTaskId: "N2" }],
    });

    const workflow = buildArchifyWorkflowJson(analysis);

    expect(workflow.schema_version).toBe(1);
    expect(workflow.diagram_type).toBe("workflow");
    expect(workflow.mainPath).toEqual(analysis.criticalPathIds);
    expect(workflow.nodes.length).toBe(2);
    expect(workflow.edges.length).toBe(1);
    expect(workflow.lanes.length).toBe(2);
  });
});
