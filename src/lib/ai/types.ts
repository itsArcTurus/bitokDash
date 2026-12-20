import type { TaskPriority } from "../constants";

export type AiTier = "router" | "decomposer" | "repair";

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AiConfigOverride {
  provider?: "gemini" | "openai";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export interface AiRuntimeConfig {
  provider: "gemini" | "openai";
  apiKey: string;
  baseUrl?: string;
  model: string;
  explicitModel: boolean;
}

export interface ProposedTask {
  tempId: string;
  title: string;
  description: string;
  suggestedBitName?: string | null;
  suggestedBitId?: string | null;
  suggestedAssigneeName?: string | null;
  suggestedAssigneeId?: string | null;
  collaborationMode?: "internal" | "outsourcing" | "mentorship";
  priority: TaskPriority;
  relativeDaysFromNow: number;
  dependsOnTempId: string | null;
  subtasks: string[];
}

export interface DecomposeResult {
  source: "gemini" | "openai_compatible" | "fallback";
  model?: string;
  summary: string;
  tasks: ProposedTask[];
  errorDetail?: string;
  usage?: AiUsage;
  repaired?: boolean;
  warnings?: string[];
}

export type LoadLevel = "light" | "moderate" | "heavy";

export interface GroundedBit {
  id: string;
  name: string;
  description: string;
}

export interface GroundedMember {
  id: string;
  fullName: string;
  bitRoles: Array<{
    bitId: string;
    bitName: string;
    role: "coordinator" | "mentor" | "member";
  }>;
  loadLevel: LoadLevel;
}

export interface GroundedContext {
  historicalExamples?: string;
  associationName: string;
  associationDescription: string;
  primaryBit: GroundedBit;
  allBits: GroundedBit[];
  hasBitMedia: boolean;
  eventTagName?: string;
  eventScope: "bit_event" | "association_event" | "unspecified";
  todayIso: string;
  todayJalali: string;
  maxDeadlineDays: number;
  members: GroundedMember[];
  existingTaskTitles: string[];
  scopedTaskSummaryLines: string[];
}

export interface ValidationReport {
  tasks: ProposedTask[];
  warnings: string[];
  criticalViolations: string[];
  needsRepair: boolean;
}

export interface AiCommandResponse {
  intent:
    | "create_meeting"
    | "create_project"
    | "create_task"
    | "navigate"
    | "ask_ai"
    | "decompose_task";
  confidence: "llm" | "heuristic";
  summary: string;
  usage?: AiUsage;
  data: {
    title?: string;
    goal?: string;
    question?: string;
    bitId?: string | null;
    bitName?: string | null;
    assigneeId?: string | null;
    assigneeName?: string | null;
    tagId?: string | null;
    tagName?: string | null;
    priority?: TaskPriority;
    location?: string;
    startsAtHint?: string;
    path?: string;
    missingFields?: string[];
  };
}

export type ProposedAiAction =
  | {
      id: string;
      type: "create_subtasks";
      label: string;
      taskId: string;
      taskTitle: string;
      subtasks: Array<{
        title: string;
        description?: string;
        assigneeId?: string | null;
        assigneeName?: string | null;
      }>;
    }
  | {
      id: string;
      type: "create_tasks";
      label: string;
      eventId: string;
      eventTitle: string;
      roleId?: string | null;
      roleTitle?: string | null;
      tasks: Array<{
        title: string;
        description?: string;
        assigneeId?: string | null;
        assigneeName?: string | null;
      }>;
    }
  | {
      id: string;
      type: "assign_task";
      label: string;
      taskId: string;
      taskTitle: string;
      assigneeId: string | null;
      assigneeName: string | null;
    }
  | {
      id: string;
      type: "complete_task";
      label: string;
      taskId: string;
      taskTitle: string;
    }
  | {
      id: string;
      type: "resume_task";
      label: string;
      taskId: string;
      taskTitle: string;
    }
  | {
      id: string;
      type: "submit_request";
      label: string;
      taskId: string;
      taskTitle: string;
      kind: "pause" | "withdrawal";
      reason: string;
    }
  | {
      id: string;
      type: "resolve_request";
      label: string;
      requestId: string;
      taskId: string;
      taskTitle: string;
      decision: "approved" | "rejected";
      decisionNote?: string;
    }
  | {
      id: string;
      type: "navigate";
      label: string;
      path: string;
    };

export type AskAiTabKey =
  | "home"
  | "events"
  | "event_detail"
  | "tasks"
  | "bits"
  | "bit_detail"
  | "tags"
  | "meetings"
  | "members"
  | "dashboard"
  | "reports"
  | "settings"
  | "trash";

export interface AskAiCircleSummary {
  id: string;
  parentId?: string | null;
  slug?: string | null;
  title: string;
  kind: "association" | "bit" | "event" | "workgroup";
  status: "active" | "completed" | "archived";
  ownerName: string;
  canManage: boolean;
  userRelation?: string;
}

export interface AskAiTaskSummary {
  id: string;
  title: string;
  description: string;
  status: string;
  eventId: string;
  eventTitle: string;
  bitTitle?: string;
  roleId: string | null;
  roleTitle?: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  dueAt: string | null;
  canManage: boolean;
  canComplete: boolean;
  canResume?: boolean;
  subtasksTotal?: number;
  subtasksDone?: number;
  sourceKind?: "event" | "standalone";
}

export interface AskAiMemberSummary {
  id: string;
  fullName: string;
  loadLevel?: LoadLevel;
  activeCount?: number;
}

export interface AskAiRoleSummary {
  id: string;
  circleId: string;
  title: string;
  mentorId: string | null;
  mentorName: string | null;
  canManage: boolean;
}

export interface AskAiCollaborationSummary {
  id: string;
  eventId: string;
  eventTitle: string;
  requestingBitTitle: string;
  providingBitTitle: string;
  mode: "outsourcing" | "mentorship";
  description: string;
}

export interface AskAiSummaryCounts {
  totalVisibleCircles: number;
  activeEvents: number;
  visibleTasks: number;
  myActiveTasks: number;
  unassignedTasks: number;
  pausedTasks: number;
  overdueTasks: number;
  pendingRequests: number;
  upcomingMeetings: number;
  standaloneTasks: number;
}

export interface AskAiContext {
  historicalExamples?: string;
  userId: string;
  userFullName: string;
  isSecretary: boolean;
  userRoleSummary?: string;
  todayIso: string;
  todayJalali: string;
  activeTab?: AskAiTabKey;
  activePath?: string;
  focusedCircleId?: string;
  focusedTaskId?: string;
  summaryCounts?: AskAiSummaryCounts;
  circles: AskAiCircleSummary[];
  tasks: AskAiTaskSummary[];
  standaloneTasks?: Array<{
    id: string;
    title: string;
    bitId: string | null;
    bitName: string | null;
    status: string;
    assigneeId: string | null;
    assigneeName: string | null;
    dueAt: string | null;
  }>;
  membersByCircle: Record<string, AskAiMemberSummary[]>;
  rolesByEvent?: Record<string, AskAiRoleSummary[]>;
  collaborations?: AskAiCollaborationSummary[];
  pendingRequests: Array<{
    id: string;
    taskId: string;
    taskTitle: string;
    eventId?: string;
    kind: "pause" | "withdrawal";
    reason: string;
    requesterName: string;
    reviewerId: string;
  }>;
  upcomingMeetings: Array<{
    id: string;
    title: string;
    startsAt: string;
    location: string;
    circleTitle: string | null;
  }>;
}

export interface AskAiResult {
  source: "gemini" | "openai_compatible" | "fallback";
  model?: string;
  answer: string;
  proposedActions: ProposedAiAction[];
  usage?: AiUsage;
  warnings?: string[];
  errorDetail?: string;
}
