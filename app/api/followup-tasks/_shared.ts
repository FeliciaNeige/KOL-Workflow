import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import {
  FollowupTaskError,
  type FollowupTaskDatabase,
} from "../../../lib/followup-task/task-service";

export function getFollowupTaskDb(): FollowupTaskDatabase {
  if (!env.DB) {
    throw new FollowupTaskError(503, "跟进任务数据库尚未完成配置。");
  }
  return env.DB;
}

export async function requireTaskUser(): Promise<string> {
  const user = await getChatGPTUser();
  if (!user?.email) throw new FollowupTaskError(401, "请登录后再管理跟进任务。");
  return user.email;
}

export function followupTaskErrorResponse(error: unknown): Response {
  if (error instanceof FollowupTaskError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json(
    { error: "跟进任务操作失败，请稍后重试。" },
    { status: 500 },
  );
}
