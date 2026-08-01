import { buildEmailDraft, type DraftThreadMessage } from "./draft-builder.ts";

type RunResult = { meta?: { changes?: number; last_row_id?: number } };

export type DraftStatement = {
  bind(...values: unknown[]): DraftStatement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type DraftDatabase = {
  prepare(sql: string): DraftStatement;
};

export type EmailDraftRow = {
  id: number;
  creator_id: string;
  project: string;
  source_task_id: number;
  feishu_thread_id: string;
  subject: string;
  body: string;
  status: "DRAFT" | "APPROVED" | "REJECTED" | "SENT" | "FAILED";
  ai_reason: string;
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: string | null;
  sent_at: number | null;
  creator_name?: string | null;
  creator_email?: string | null;
  task_type?: string;
};

type TaskContext = {
  id: number;
  creator_id: string;
  project: string;
  task_type: string;
  source_email_id: string | null;
  status: string;
  creator_name: string | null;
  creator_email: string | null;
};

type EmailContext = {
  message_id: string;
  thread_id: string | null;
  subject: string;
  direction: string;
};

export class EmailDraftError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function generateDraftForTask(
  db: DraftDatabase,
  taskId: number,
  now = Date.now(),
): Promise<EmailDraftRow> {
  if (!Number.isInteger(taskId) || taskId <= 0) {
    throw new EmailDraftError(400, "无效的跟进任务 ID。");
  }
  const existing = await db
    .prepare(`
      SELECT * FROM creator_email_drafts
      WHERE source_task_id = ? AND status IN ('DRAFT', 'APPROVED')
      LIMIT 1
    `)
    .bind(taskId)
    .first<EmailDraftRow>();
  if (existing) return existing;

  const task = await db
    .prepare(`
      SELECT task.id, task.creator_id, task.project, task.task_type,
             task.source_email_id, task.status,
             profile.name AS creator_name, profile.email AS creator_email
      FROM creator_followup_tasks AS task
      JOIN creator_profiles AS profile ON profile.id = task.creator_id
      WHERE task.id = ?
      LIMIT 1
    `)
    .bind(taskId)
    .first<TaskContext>();
  if (!task) throw new EmailDraftError(404, "跟进任务不存在。");
  if (!task.source_email_id) {
    throw new EmailDraftError(400, "跟进任务缺少来源飞书邮件。");
  }
  const source = await db
    .prepare(`
      SELECT message_id, thread_id, subject, direction
      FROM email_messages
      WHERE message_id = ?
      LIMIT 1
    `)
    .bind(task.source_email_id)
    .first<EmailContext>();
  if (!source?.thread_id) {
    throw new EmailDraftError(404, "来源邮件或飞书邮件 thread 不存在。");
  }
  const thread = await db
    .prepare(`
      SELECT message_id, thread_id, subject, direction
      FROM email_messages
      WHERE thread_id = ?
      ORDER BY COALESCE(sent_at, imported_at) ASC, message_id ASC
    `)
    .bind(source.thread_id)
    .all<EmailContext>();
  const messages: DraftThreadMessage[] = thread.results.map((message) => ({
    messageId: message.message_id,
    subject: message.subject,
    direction: message.direction,
  }));
  const draft = buildEmailDraft({
    creatorName: task.creator_name,
    taskType: task.task_type,
    threadId: source.thread_id,
    messages,
  });
  const inserted = await db
    .prepare(`
      INSERT INTO creator_email_drafts (
        creator_id, project, source_task_id, feishu_thread_id,
        subject, body, status, ai_reason, created_at,
        reviewed_at, reviewed_by, sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, NULL, NULL, NULL)
    `)
    .bind(
      task.creator_id,
      task.project,
      task.id,
      draft.feishuThreadId,
      draft.subject,
      draft.body,
      draft.aiReason,
      now,
    )
    .run();
  const row = await db
    .prepare("SELECT * FROM creator_email_drafts WHERE id = ?")
    .bind(inserted.meta?.last_row_id)
    .first<EmailDraftRow>();
  if (!row) throw new EmailDraftError(500, "邮件草稿保存失败。");
  return row;
}

export async function listDraftsForReview(
  db: DraftDatabase,
): Promise<EmailDraftRow[]> {
  const rows = await db
    .prepare(`
      SELECT draft.*, profile.name AS creator_name,
             profile.email AS creator_email, task.task_type
      FROM creator_email_drafts AS draft
      JOIN creator_profiles AS profile ON profile.id = draft.creator_id
      JOIN creator_followup_tasks AS task ON task.id = draft.source_task_id
      WHERE draft.status = 'DRAFT'
      ORDER BY draft.created_at ASC, draft.id ASC
    `)
    .all<EmailDraftRow>();
  return rows.results;
}

export async function approveEmailDraft(
  db: DraftDatabase,
  draftId: number,
  reviewer: string,
  now = Date.now(),
): Promise<void> {
  await reviewDraft(db, draftId, "APPROVED", reviewer, now);
}

export async function rejectEmailDraft(
  db: DraftDatabase,
  draftId: number,
  reviewer: string,
  now = Date.now(),
): Promise<void> {
  await reviewDraft(db, draftId, "REJECTED", reviewer, now);
}

async function reviewDraft(
  db: DraftDatabase,
  draftId: number,
  status: "APPROVED" | "REJECTED",
  reviewer: string,
  now: number,
): Promise<void> {
  if (!Number.isInteger(draftId) || draftId <= 0 || !reviewer.trim()) {
    throw new EmailDraftError(400, "无效的草稿审核请求。");
  }
  const result = await db
    .prepare(`
      UPDATE creator_email_drafts
      SET status = ?, reviewed_at = ?, reviewed_by = ?
      WHERE id = ? AND status = 'DRAFT'
    `)
    .bind(status, now, reviewer.trim(), draftId)
    .run();
  if (result.meta?.changes === 0) {
    throw new EmailDraftError(409, "草稿已经审核或不存在。");
  }
}
