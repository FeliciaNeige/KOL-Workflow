import type { CreatorThreadAnalysis } from "../creator-analysis.ts";
import {
  dueAtForAnalysis,
  priorityForAnalysis,
  taskTypeForAnalysis,
  type FollowupPriority,
  type FollowupTaskType,
} from "./task-rules.ts";

export type FollowupTaskPayload = {
  creatorId: string;
  project: string;
  taskType: FollowupTaskType;
  priority: FollowupPriority;
  title: string;
  description: string;
  sourceEmailId: string | null;
  dueAt: number;
  createdAt: number;
};

const titles: Record<FollowupTaskType, string> = {
  FOLLOW_UP_CREATOR_REPLY: "跟进 Creator 回复",
  REVIEW_DRAFT: "审核 Creator 内容草稿",
  CONFIRM_ADDRESS: "确认 Creator 收件地址",
  FOLLOW_UP_SHIPMENT: "跟进样品物流",
  FOLLOW_UP_PAYMENT: "跟进合作付款",
  CONFIRM_POSTING: "确认内容发布",
};

export function buildFollowupTask(
  analysis: CreatorThreadAnalysis,
  creatorId: string,
  project: string,
  now = Date.now(),
): FollowupTaskPayload | null {
  const taskType = taskTypeForAnalysis(analysis);
  if (!taskType) return null;
  return {
    creatorId,
    project,
    taskType,
    priority: priorityForAnalysis(analysis),
    title: titles[taskType],
    description: buildDescription(analysis),
    sourceEmailId: analysis.latestMessageId || null,
    dueAt: dueAtForAnalysis(analysis, now),
    createdAt: now,
  };
}

function buildDescription(analysis: CreatorThreadAnalysis): string {
  return [
    `当前阶段：${analysis.stage}。`,
    analysis.nextAction,
    analysis.latestSummary,
  ]
    .filter(Boolean)
    .join(" ");
}
