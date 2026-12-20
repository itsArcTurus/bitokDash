import type { TaskStatus } from "@/lib/constants";

export interface DrillNode {
  key: string;
  label: string;
  count: number;
  secondaryCount?: number;
  secondaryLabel?: string;
  color: string;
  targetHref: string;
}

export interface DrillLeafTask {
  id: string;
  title: string;
  bitName: string;
  bitColor: string;
  status: TaskStatus;
  assigneeName: string | null;
  deadlineLabel: string;
  isOverdue: boolean;
  reason?: string | null;
  href?: string;
}

export interface PowerBiTree {
  rootTitle: string;
  level0: DrillNode[];
  level1ByKey: Record<string, { title: string; targetHref: string; nodes: DrillNode[] }>;
  level2ByCompositeKey: Record<
    string,
    { title: string; subtitle: string; targetHref: string; tasks: DrillLeafTask[] }
  >;
}
