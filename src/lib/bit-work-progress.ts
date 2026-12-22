/** A collection contributes its remaining steps to task counts, never an extra parent task. */
export function expandBitWork<T extends {
  id: string; title: string; status: string; assigneeId: string | null; completedAt: string | null;
  steps?: Array<{ id: string; title: string; assigneeId: string; completed: boolean; completedAt?: string | null }> | null;
}>(task: T) {
  if (!task.steps) return [task];
  return task.steps.map(step => ({
    ...task,
    id: task.id + ":" + step.id,
    title: task.title + " · " + step.title,
    assigneeId: step.assigneeId,
    status: step.completed ? "completed" : task.status === "cancelled" ? "cancelled" :
      task.status === "paused" ? "paused" : "in_progress",
    completedAt: step.completed ? step.completedAt ?? null : null,
  }));
}
