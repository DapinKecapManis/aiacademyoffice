import type { TaskStage, TaskStatus } from "@/lib/api";

/** Work stages of a task version, in the order they produce the deliverable. */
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

/** Ribbon steps: a task status or a work stage; labels come from `taskStatus` / `taskStage` in the dictionaries. */
export const RIBBON = [
  { id: "queued", kind: "status" },
  ...STAGES.map((stage) => ({ id: stage, kind: "stage" as const })),
  { id: "needs_review", kind: "status" },
  { id: "done", kind: "status" },
] as const;

const workStep = (stage: TaskStage | null) => (stage ? 1 + STAGES.indexOf(stage) : 1);

/**
 * Where a task stands on the ribbon: steps before `current` are passed, `current` is highlighted.
 * `halted` marks a task that left the normal flow (cancelled/failed) at that step.
 */
export type RibbonState = { current: number; complete: boolean; halted: boolean };

export function ribbonState(status: TaskStatus, stage: TaskStage | null): RibbonState {
  switch (status) {
    case "queued":
      return { current: 0, complete: false, halted: false };
    case "in_progress":
    case "paused":
    case "changes_requested":
      return { current: workStep(stage), complete: false, halted: false };
    case "needs_review":
      return { current: STAGES.length + 1, complete: false, halted: false };
    case "done":
      return { current: STAGES.length + 2, complete: true, halted: false };
    case "failed":
    case "cancelled":
      return { current: stage ? workStep(stage) : 0, complete: false, halted: true };
  }
}
