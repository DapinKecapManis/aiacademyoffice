import type {
  Activity,
  Agent,
  AgentTool,
  Comment,
  Delivery,
  DeliveryStatus,
  Floor,
  Profile,
  Task,
  TaskMode,
  TaskStage,
  TaskStatus,
  Trip,
  WebStep,
} from "@/lib/api";

export type AgentRecord = Agent & {
  statusSince: string;
  trip: Trip | null;
  activityLog: Activity[];
  leaveAt: string | null;
};

export type TaskRecord = Task & {
  deliveryId: number | null;
  isRoot: boolean;
  rootTaskId: number;
  managerTaskId: number | null;
  pipelineStep: number;
  attempt: number;
  result: string;
  sources: string[];
  activity: WebStep[];
  error: string | null;
  errorCode: string | null;
  runStartedAt: string | null;
  sourceMaterial: string;
  createdByUser: boolean;
};

export type DeliveryRecord = Delivery & {
  title: string;
  description: string;
  mode: TaskMode;
  terms: string[];
  sourceMaterial: string;
  result: string;
  sources: string[];
  updatedAt: string;
};

export type StoreState = {
  version: number;
  createdAt: string;
  profile: Profile;
  floors: Floor[];
  agents: AgentRecord[];
  tasks: TaskRecord[];
  comments: Record<number, Comment[]>;
  deliveries: DeliveryRecord[];
  modelCooldowns: Record<string, string>;
  nextIds: { task: number; comment: number; delivery: number };
  revision: number;
};

export type DeliveryInput = {
  title: string;
  description: string;
  mode: TaskMode;
  terms: string[];
  files: { name: string; text: string }[];
};

export type StageAction = "approve" | "request-changes" | "pause" | "resume" | "retry" | "cancel";

export const STAGES: TaskStage[] = [
  "plan",
  "research",
  "draft",
  "humanizer",
  "paraphraser",
  "language_editor",
  "document_formatter",
  "citation_specialist",
  "academic_reviewer",
  "self_check",
  "final_checker",
];

export const DELIVERY_FILES = [
  { name: "result.docx", label: "Word document" },
  { name: "result.pdf", label: "PDF document" },
  { name: "result.txt", label: "Plain text" },
  { name: "result.md", label: "Markdown" },
];

export const DELIVERY_STATUS_BY_TASK: Record<TaskStatus, DeliveryStatus> = {
  queued: "assigned",
  in_progress: "in_progress",
  paused: "assigned",
  needs_review: "reviewing",
  changes_requested: "in_progress",
  done: "ready",
  failed: "failed",
  cancelled: "failed",
};

export const ROLE_KEYS = {
  ceo: "ceo",
  manager: "academic_manager",
};

export function agentTools(value: unknown): AgentTool[] {
  return Array.isArray(value) && value.every((item) => item === "jobs") ? value : [];
}
