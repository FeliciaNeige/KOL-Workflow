import type { CreatorThreadAnalysis } from "../creator-analysis.ts";

export type FollowupTaskType =
  | "FOLLOW_UP_CREATOR_REPLY"
  | "REVIEW_DRAFT"
  | "CONFIRM_ADDRESS"
  | "FOLLOW_UP_SHIPMENT"
  | "FOLLOW_UP_PAYMENT"
  | "CONFIRM_POSTING";

export type FollowupPriority = "BLOCKING" | "HIGH" | "MEDIUM" | "LOW";

export function taskTypeForAnalysis(
  analysis: Pick<CreatorThreadAnalysis, "stage" | "urgency">,
): FollowupTaskType | null {
  switch (analysis.stage) {
    case "Draft Received / Review":
      return "REVIEW_DRAFT";
    case "Address Pending":
      return "CONFIRM_ADDRESS";
    case "Payment Pending":
      return "FOLLOW_UP_PAYMENT";
    default:
      return analysis.urgency === "需要跟进"
        ? "FOLLOW_UP_CREATOR_REPLY"
        : null;
  }
}

export function priorityForAnalysis(
  analysis: Pick<CreatorThreadAnalysis, "urgency">,
): FollowupPriority {
  switch (analysis.urgency) {
    case "阻塞":
      return "BLOCKING";
    case "今日到期":
      return "HIGH";
    case "需要跟进":
      return "MEDIUM";
    case "观察":
    case "终止候选":
      return "LOW";
  }
}

export function dueAtForAnalysis(
  analysis: Pick<CreatorThreadAnalysis, "urgency">,
  now: number,
): number {
  return analysis.urgency === "观察" ? now + 3 * 24 * 60 * 60 * 1000 : now;
}
