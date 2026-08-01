import type { FollowupPriority, FollowupTaskType } from "../followup-task/task-rules.ts";

const DAY = 24 * 60 * 60 * 1000;

export type SchedulerRule = {
  currentStatus: string;
  taskType: FollowupTaskType;
  priority: FollowupPriority;
  minimumAgeMs: number;
  requireNoCompletedTaskSinceStatus: boolean;
};

export const schedulerRules: readonly SchedulerRule[] = [
  { currentStatus: "Awaiting Creator Reply", taskType: "FOLLOW_UP_CREATOR_REPLY", priority: "MEDIUM", minimumAgeMs: 3 * DAY, requireNoCompletedTaskSinceStatus: false },
  { currentStatus: "Draft Received / Review", taskType: "REVIEW_DRAFT", priority: "HIGH", minimumAgeMs: DAY, requireNoCompletedTaskSinceStatus: true },
  { currentStatus: "Payment Pending", taskType: "FOLLOW_UP_PAYMENT", priority: "HIGH", minimumAgeMs: 3 * DAY, requireNoCompletedTaskSinceStatus: false },
  { currentStatus: "Address Pending", taskType: "CONFIRM_ADDRESS", priority: "MEDIUM", minimumAgeMs: 2 * DAY, requireNoCompletedTaskSinceStatus: false },
];

export function schedulerRuleForStatus(status: string): SchedulerRule | null {
  return schedulerRules.find((rule) => rule.currentStatus === status) ?? null;
}

export function isSchedulerRuleDue(
  rule: SchedulerRule,
  statusUpdatedAt: number,
  lastCompletedAt: number | null,
  now: number,
): boolean {
  if (now - statusUpdatedAt < rule.minimumAgeMs) return false;
  return !rule.requireNoCompletedTaskSinceStatus || lastCompletedAt === null || lastCompletedAt < statusUpdatedAt;
}
