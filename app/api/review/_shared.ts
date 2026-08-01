import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import {
  ApprovalReviewError,
  type ReviewDatabase,
} from "../../../lib/review-approvals";

export function getReviewDb(): ReviewDatabase {
  if (!env.DB) throw new ApprovalReviewError(503, "审核数据库尚未完成配置。");
  return env.DB;
}

export async function requireReviewer(): Promise<string> {
  const user = await getChatGPTUser();
  if (!user?.email) throw new ApprovalReviewError(401, "请登录后再进行审核。");
  return user.email;
}

export function reviewErrorResponse(error: unknown): Response {
  if (error instanceof ApprovalReviewError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json({ error: "审核操作失败，请稍后重试。" }, { status: 500 });
}

export async function reviewRequest(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    approvalId?: number;
    reviewNote?: string;
  };
  return {
    approvalId: Number(body.approvalId),
    reviewNote:
      typeof body.reviewNote === "string" && body.reviewNote.trim()
        ? body.reviewNote.trim()
        : null,
  };
}
