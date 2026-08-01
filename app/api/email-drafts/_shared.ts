import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import {
  EmailDraftError,
  type DraftDatabase,
} from "../../../lib/feishu-mail-draft/draft-agent";

export function getEmailDraftDb(): DraftDatabase {
  if (!env.DB) throw new EmailDraftError(503, "邮件草稿数据库尚未完成配置。");
  return env.DB;
}

export async function requireDraftReviewer(): Promise<string> {
  const user = await getChatGPTUser();
  if (!user?.email) throw new EmailDraftError(401, "请登录后再审核邮件草稿。");
  return user.email;
}

export async function draftIdRequest(request: Request, field = "draftId") {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return Number(body[field]);
}

export function emailDraftErrorResponse(error: unknown): Response {
  if (error instanceof EmailDraftError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json(
    { error: "邮件草稿操作失败，请稍后重试。" },
    { status: 500 },
  );
}
