import { it, expect } from "vitest";
import { eventPlan } from "../src/lib/event-plan";
const jobs = [2, 4, 3, 1].map((durationDays, i) => ({
  id: String(i),
  durationDays,
  dueAt: "2027-01-01",
}));
const edges = ["01", "02", "13", "23"].map(([requiresId, taskId]) => ({
  requiresId,
  taskId,
}));
it("computes float for parallel branches and equal paths", () => {
  const plan = eventPlan(jobs, edges)!;
  expect(plan.total).toBe(7);
  expect(plan.nodes.map((n) => n.slack)).toEqual([0, 0, 1, 0]);
  expect(
    eventPlan(
      jobs.map((j) => ({ ...j, durationDays: 1 })),
      edges,
    )?.nodes.every((n) => !n.slack),
  ).toBe(true);
});
it("withholds unreliable plans and rejects cycles and unknown prerequisites", () => {
  expect(eventPlan(jobs, [])).toBeNull();
  expect(
    eventPlan(
      jobs.map((j) => ({ ...j, dueAt: null })),
      edges,
    ),
  ).toBeNull();
  for (const requiresId of ["3", "9"])
    expect(() =>
      eventPlan(jobs, [...edges, { taskId: "0", requiresId }]),
    ).toThrow();
});
