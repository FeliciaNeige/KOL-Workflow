import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { MailSendError } from "../../../lib/feishu-mail-send/send-executor";
import type { MailSendDatabase } from "../../../lib/feishu-mail-send/send-log";

export function getMailSendDb(): MailSendDatabase {
  if (!env.DB) throw new MailSendError(503, "邮件发送数据库尚未配置。");
  return env.DB;
}

export async function requireMailSendReviewer(): Promise<string> {
  const user = await getChatGPTUser();
  if (!user?.email) throw new MailSendError(401, "请登录后再审核或执行邮件发送。");
  return user.email;
}

export async function numericBodyId(request: Request, field: string): Promise<number> {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const id = Number(body[field]);
  if (!Number.isInteger(id) || id <= 0) throw new MailSendError(400, `${field} is invalid.`);
  return id;
}

export function mailSendErrorResponse(error: unknown): Response {
  const status = error instanceof MailSendError ? error.statusCode : 500;
  const message = error instanceof Error ? error.message : "邮件发送操作失败。";
  return Response.json({ error: message }, { status });
}
