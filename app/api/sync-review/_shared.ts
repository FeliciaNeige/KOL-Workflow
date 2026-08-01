import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import {
  FeishuSyncQueueError,
  type FeishuSyncDatabase,
} from "../../../lib/feishu-sync-queue";

export function getSyncReviewDb(): FeishuSyncDatabase {
  if (!env.DB) {
    throw new FeishuSyncQueueError("同步审核数据库尚未完成配置。", 503);
  }
  return env.DB;
}

export async function requireSyncReviewer(): Promise<string> {
  const user = await getChatGPTUser();
  if (!user?.email) {
    throw new FeishuSyncQueueError("请登录后再进行同步审核。", 401);
  }
  return user.email;
}

export async function syncReviewRequest(request: Request): Promise<number> {
  const body = (await request.json().catch(() => ({}))) as { queueId?: number };
  return Number(body.queueId);
}

export function syncReviewErrorResponse(error: unknown): Response {
  if (error instanceof FeishuSyncQueueError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json(
    { error: "同步审核操作失败，请稍后重试。" },
    { status: 500 },
  );
}
