import { tr } from "@/i18n";
import type { ExamKind, TaskType } from "@/types";

// Labels are getters, so they are read in the current language each time they are used.
export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  get homework() { return tr().planner.taskTypes.homework; },
  get exam() { return tr().planner.taskTypes.exam; },
};

// Internal keys (oral/quiz/major) are kept stable for the stored data - only the
// user-facing labels below changed to match the school's actual terminology.
export const EXAM_KIND_LABELS: Record<ExamKind, string> = {
  get oral() { return tr().planner.examKinds.oral; },
  get quiz() { return tr().planner.examKinds.quiz; },
  get major() { return tr().planner.examKinds.major; },
};

export const EXAM_KINDS: ExamKind[] = ["oral", "quiz", "major"];
