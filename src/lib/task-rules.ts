import { OVERLOAD_THRESHOLDS, type TaskStatus } from "./constants";

export function wouldCreateDependencyCycle(
  taskId: string,
  candidateBlockerId: string | null | undefined,
  edges: Map<string, string | null>
): boolean {
  if (!candidateBlockerId) return false;
  if (candidateBlockerId === taskId) return true;

  const visited = new Set<string>();
  let current: string | null | undefined = candidateBlockerId;

  while (current) {
    if (current === taskId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = edges.get(current) ?? null;
  }

  return false;
}

export interface TransitionValidationInput {
  status: TaskStatus;
  blockedByTaskId?: string | null;
  blockCategory?: string | null;
  blockReason?: string | null;
  pauseCategory?: string | null;
  pauseReason?: string | null;
  cancelCategory?: string | null;
  cancelReason?: string | null;
}

export function validateStatusTransition(
  input: TransitionValidationInput
): { ok: true } | { ok: false; error: string } {
  if (input.status === "blocked") {
    const hasTask = Boolean(input.blockedByTaskId?.trim());
    const hasReason = (input.blockReason ?? "").trim().length >= 5;
    if (!hasTask && !hasReason) {
      return {
        ok: false,
        error:
          "برای متوقف‌کردن تسک، باید تسک مسدودکننده را انتخاب کنید یا توضیح مسئله (حداقل ۵ کاراکتر) را بنویسید.",
      };
    }
  }

  if (input.status === "pause_requested") {
    if ((input.pauseReason ?? "").trim().length < 3) {
      return {
        ok: false,
        error: "برای ثبت درخواست وقفه یا انصراف، نوشتن دلیل الزامی است.",
      };
    }
  }

  if (input.status === "cancelled") {
    if ((input.cancelReason ?? "").trim().length < 3) {
      return {
        ok: false,
        error: "برای لغو تسک، نوشتن دلیل لغو الزامی است.",
      };
    }
  }

  return { ok: true };
}

export function isMemberOverloaded(
  activeCount: number,
  overdueActiveCount: number
): boolean {
  return (
    activeCount >= OVERLOAD_THRESHOLDS.activeTasks ||
    overdueActiveCount >= OVERLOAD_THRESHOLDS.overdueTasks
  );
}

export function assertTermActive(isActive: boolean): void {
  if (!isActive) {
    throw new Error("این دوره بسته شده و فقط خواندنی است");
  }
}
