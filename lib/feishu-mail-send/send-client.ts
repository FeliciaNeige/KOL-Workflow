import {
  ensureFeishuSession,
  FEISHU_API_BASE,
} from "../../app/api/auth/feishu/_shared.ts";
import type { ApprovedMailPayload } from "./send-validator.ts";

export type FeishuMailSendResult = { messageId: string; response: unknown };
export type FeishuMailSendClient = {
  sendMail(payload: ApprovedMailPayload, threadId: string): Promise<FeishuMailSendResult>;
};

export class FeishuMailSendClientError extends Error {}

export async function getFeishuMailSendClient(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<{ client: FeishuMailSendClient; setCookie?: string }> {
  const authenticated = await ensureFeishuSession(request);
  if (!authenticated) throw new FeishuMailSendClientError("Feishu OAuth session is invalid.");
  const token = authenticated.session.accessToken;
  return {
    setCookie: authenticated.setCookie,
    client: {
      async sendMail(payload, threadId) {
        const response = await fetcher(`${FEISHU_API_BASE}/mail/v1/user_mailboxes/me/messages/send`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({
            subject: payload.subject,
            body_plain_text: payload.body,
            to: [{ mail_address: payload.recipient_email }],
            thread_id: threadId,
          }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          code?: number; msg?: string; data?: { message_id?: string }; message_id?: string;
        };
        const messageId = result.data?.message_id ?? result.message_id;
        if (!response.ok || (typeof result.code === "number" && result.code !== 0) || !messageId) {
          throw new FeishuMailSendClientError(result.msg ?? `Feishu Mail API failed (${response.status}).`);
        }
        return { messageId, response: result };
      },
    },
  };
}
