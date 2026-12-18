type Job = { id: string; durationDays: number | null; dueAt: string | null };
export type Edge = { taskId: string; requiresId: string };
export function eventPlan(jobs: Job[], edges: Edge[]) {
  const ids = new Set(jobs.map((j) => j.id));
  const next = new Map(jobs.map((j) => [j.id, [] as string[]]));
  const degree = new Map<string, number>(jobs.map((j) => [j.id, 0]));
  for (const { taskId, requiresId } of edges) {
    if (!ids.has(taskId) || !ids.has(requiresId))
      throw Error("پیش‌نیاز باید در همین ایونت باشد.");
    next.get(requiresId)!.push(taskId);
    degree.set(taskId, degree.get(taskId)! + 1);
  }
  const queue = jobs.filter((j) => !degree.get(j.id)).map((j) => j.id);
  const days = new Map(jobs.map((j) => [j.id, j.durationDays ?? 0]));
  const start = new Map<string, number>(jobs.map((j) => [j.id, 0]));
  let total = 0;
  for (const id of queue) {
    const finish = start.get(id)! + days.get(id)!;
    total = Math.max(total, finish);
    for (const child of next.get(id)!) {
      start.set(child, Math.max(start.get(child)!, finish));
      degree.set(child, degree.get(child)! - 1);
      if (!degree.get(child)) queue.push(child);
    }
  }
  if (queue.length !== jobs.length)
    throw Error("این پیش‌نیاز یک چرخه ایجاد می‌کند.");
  if (
    !edges.length ||
    jobs.some(
      (j) =>
        !j.durationDays || !j.dueAt || !Number.isFinite(Date.parse(j.dueAt)),
    )
  )
    return null;
  const latest = new Map<string, number>();
  for (const id of [...queue].reverse()) {
    latest.set(
      id,
      Math.min(total, ...next.get(id)!.map((c) => latest.get(c)!)) -
        days.get(id)!,
    );
  }
  return {
    total,
    nodes: queue.map((id) => ({
      id,
      start: start.get(id)!,
      days: days.get(id)!,
      slack: latest.get(id)! - start.get(id)!,
    })),
  };
}
