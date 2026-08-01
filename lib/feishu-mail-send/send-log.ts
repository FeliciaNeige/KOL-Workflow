export type MailSendDatabase = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number; last_row_id?: number } }>;
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

export async function createMailSendLog(
  db: MailSendDatabase,
  input: { queueId: number; request: unknown; status: string; createdAt: number },
): Promise<number> {
  const result = await db.prepare(`
    INSERT INTO feishu_mail_send_logs
      (queue_id, request_snapshot, status, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(input.queueId, JSON.stringify(input.request), input.status, input.createdAt).run();
  return Number(result.meta?.last_row_id);
}

export async function finishMailSendLog(
  db: MailSendDatabase,
  logId: number,
  input: { response?: unknown; status: "SUCCESS" | "FAILED"; messageId?: string; error?: string },
): Promise<void> {
  await db.prepare(`
    UPDATE feishu_mail_send_logs
    SET response_snapshot = ?, status = ?, message_id = ?, error = ?
    WHERE id = ?
  `).bind(
    input.response === undefined ? null : JSON.stringify(input.response),
    input.status,
    input.messageId ?? null,
    input.error ?? null,
    logId,
  ).run();
}
