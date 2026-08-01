import type { FollowupTaskPayload } from "../followup-task/task-builder.ts";
import type { SchedulerRule } from "./scheduler-rules.ts";

const copy = {
  FOLLOW_UP_CREATOR_REPLY: {
    title: "Follow up creator reply",
    description: "根据当前合作状态提醒运营跟进 Creator。",
  },
  REVIEW_DRAFT: {
    title: "Review creator draft",
    description: "根据当前合作状态提醒运营审核 Creator 草稿。",
  },
  FOLLOW_UP_PAYMENT: {
    title: "Follow up payment",
    description: "根据当前合作状态提醒运营跟进付款事项。",
  },
  CONFIRM_ADDRESS: {
    title: "Confirm creator address",
    description: "根据当前合作状态提醒运营确认 Creator 地址。",
  },
} as const;

export function buildScheduledTask(input: {
  creatorId: string;
  project: string;
  rule: SchedulerRule;
  now: number;
}): FollowupTaskPayload {
  const content = copy[input.rule.taskType as keyof typeof copy];
  if (!content) throw new Error(`Scheduler task copy is missing for ${input.rule.taskType}.`);
  return {
    creatorId: input.creatorId,
    project: input.project,
    taskType: input.rule.taskType,
    priority: input.rule.priority,
    title: content.title,
    description: content.description,
    sourceEmailId: null,
    dueAt: input.now,
    createdAt: input.now,
  };
}
