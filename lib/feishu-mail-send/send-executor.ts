import { createMailSendLog, finishMailSendLog, type MailSendDatabase } from "./send-log.ts";
import type { FeishuMailSendClient } from "./send-client.ts";
import { buildApprovedMailPayload, validateApprovedSnapshot } from "./send-validator.ts";

export class MailSendError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

type QueueDetail = {
  id: number; draft_id: number; creator_id: string; feishu_thread_id: string;
  recipient_email: string; subject: string; body: string; status: string;
  draft_status: string; draft_subject: string; draft_body: string;
  source_task_id: number; current_email: string | null;
  task_id: number | null; task_type: string | null; task_status: string | null;
};

export async function createMailSendQueue(db: MailSendDatabase, draftId: number, now = Date.now()) {
  const draft = await db.prepare(`
    SELECT d.id, d.creator_id, d.feishu_thread_id, d.subject, d.body, d.status,
           p.email AS recipient_email
    FROM creator_email_drafts d JOIN creator_profiles p ON p.id = d.creator_id
    WHERE d.id = ? LIMIT 1
  `).bind(draftId).first<{ id: number; creator_id: string; feishu_thread_id: string; subject: string; body: string; status: string; recipient_email: string | null }>();
  if (!draft) throw new MailSendError(404, "Approved draft not found.");
  if (draft.status !== "APPROVED") throw new MailSendError(409, "Only APPROVED drafts can enter the send queue.");
  const payload = buildApprovedMailPayload({ recipientEmail: draft.recipient_email ?? "", subject: draft.subject, body: draft.body });
  try {
    const inserted = await db.prepare(`
      INSERT INTO feishu_mail_send_queue
        (draft_id, creator_id, feishu_thread_id, recipient_email, subject, body, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `).bind(draft.id, draft.creator_id, draft.feishu_thread_id, payload.recipient_email, payload.subject, payload.body, now).run();
    return { id: Number(inserted.meta?.last_row_id), status: "PENDING" as const };
  } catch {
    const existing = await db.prepare(`SELECT id, status FROM feishu_mail_send_queue WHERE draft_id = ? AND status IN ('PENDING','APPROVED','SENDING') LIMIT 1`).bind(draftId).first<{ id: number; status: string }>();
    if (existing) throw new MailSendError(409, `Draft already has an active send queue (${existing.id}).`);
    throw new MailSendError(500, "Unable to create send queue.");
  }
}

export async function reviewMailSendQueue(db: MailSendDatabase, queueId: number, decision: "APPROVED" | "REJECTED", reviewer: string, now = Date.now()) {
  const result = await db.prepare(`
    UPDATE feishu_mail_send_queue
    SET status = ?, approved_at = CASE WHEN ? = 'APPROVED' THEN ? ELSE NULL END,
        approved_by = CASE WHEN ? = 'APPROVED' THEN ? ELSE NULL END
    WHERE id = ? AND status = 'PENDING'
  `).bind(decision, decision, now, decision, reviewer, queueId).run();
  if (result.meta?.changes === 0) throw new MailSendError(409, "Only PENDING send queues can be reviewed.");
}

export async function listMailSendQueue(db: MailSendDatabase) {
  const result = await db.prepare(`
    SELECT q.id, q.draft_id, q.creator_id, p.name AS creator_name, q.feishu_thread_id,
           q.recipient_email, q.subject, q.body, q.status, q.created_at
    FROM feishu_mail_send_queue q JOIN creator_profiles p ON p.id = q.creator_id
    WHERE q.status IN ('PENDING','APPROVED','SENDING') ORDER BY q.created_at ASC, q.id ASC
  `).bind().all<Record<string, unknown>>();
  return result.results ?? [];
}

export async function executeMailSendQueue(db: MailSendDatabase, queueId: number, client: FeishuMailSendClient, now = Date.now()) {
  const claim = await db.prepare(`UPDATE feishu_mail_send_queue SET status='SENDING', error_message=NULL WHERE id=? AND status='APPROVED'`).bind(queueId).run();
  if (claim.meta?.changes === 0) throw new MailSendError(409, "Only APPROVED send queues can execute.");
  const detail = await db.prepare(`
    SELECT q.id, q.draft_id, q.creator_id, q.feishu_thread_id, q.recipient_email, q.subject, q.body, q.status,
           d.status AS draft_status, d.subject AS draft_subject, d.body AS draft_body, d.source_task_id,
           p.email AS current_email, t.id AS task_id, t.task_type, t.status AS task_status
    FROM feishu_mail_send_queue q
    JOIN creator_email_drafts d ON d.id=q.draft_id
    JOIN creator_profiles p ON p.id=q.creator_id
    LEFT JOIN creator_followup_tasks t ON t.id=d.source_task_id
    WHERE q.id=? LIMIT 1
  `).bind(queueId).first<QueueDetail>();
  if (!detail) throw new MailSendError(404, "Send queue details not found.");
  const request = buildApprovedMailPayload({ recipientEmail: detail.recipient_email, subject: detail.subject, body: detail.body });
  const logId = await createMailSendLog(db, { queueId, request, status: "SENDING", createdAt: now });
  try {
    const payload = validateApprovedSnapshot({ queue: request, draftStatus: detail.draft_status, draftSubject: detail.draft_subject, draftBody: detail.draft_body, currentRecipientEmail: detail.current_email });
    const sent = await client.sendMail(payload, detail.feishu_thread_id);
    const warning = detail.task_id === null ? "source task not found" : undefined;
    await db.prepare(`UPDATE feishu_mail_send_queue SET status='SENT', sent_at=?, message_id=?, error_message=NULL WHERE id=? AND status='SENDING'`).bind(now, sent.messageId, queueId).run();
    await db.prepare(`UPDATE creator_email_drafts SET status='SENT', sent_at=? WHERE id=? AND status='APPROVED'`).bind(now, detail.draft_id).run();
    if (detail.task_id !== null && detail.task_type === "FOLLOW_UP_CREATOR_REPLY" && (detail.task_status === "PENDING" || detail.task_status === "IN_PROGRESS")) {
      await db.prepare(`UPDATE creator_followup_tasks SET status='COMPLETED', completed_at=? WHERE id=? AND status IN ('PENDING','IN_PROGRESS')`).bind(now, detail.task_id).run();
    }
    await finishMailSendLog(db, logId, { response: { message_id: sent.messageId, ...(warning ? { warning } : {}) }, status: "SUCCESS", messageId: sent.messageId });
    return { queueId, status: "SENT" as const, messageId: sent.messageId, warning };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Feishu Mail error.";
    await db.prepare(`UPDATE feishu_mail_send_queue SET status='FAILED', error_message=? WHERE id=? AND status='SENDING'`).bind(message, queueId).run();
    await finishMailSendLog(db, logId, { status: "FAILED", error: message });
    throw error instanceof MailSendError ? error : new MailSendError(502, message);
  }
}
