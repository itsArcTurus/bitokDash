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
  intent: "create_meeting" | "create_project" | "create_task" | "navigate";
  confidence: "llm" | "heuristic";
  summary: string;
  usage?: AiUsage;
  data: {
    title?: string;
    goal?: string;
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
