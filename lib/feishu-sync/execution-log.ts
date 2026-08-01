export type ExecutionRunResult = {
  meta?: { changes?: number; last_row_id?: number };
};

export type ExecutionStatement = {
  bind(...values: unknown[]): ExecutionStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<ExecutionRunResult>;
};

export type ExecutionDatabase = {
  prepare(sql: string): ExecutionStatement;
};

export async function createExecutionLog(
  db: ExecutionDatabase,
  input: {
    queueId: number;
    operation: string;
    request: unknown;
    status: "SYNCING" | "FAILED";
    error?: string | null;
    createdAt: number;
  },
): Promise<number> {
  const result = await db
    .prepare(`
      INSERT INTO feishu_sync_execution_logs (
        queue_id, operation, request, response, status, error, created_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?)
    `)
    .bind(
      input.queueId,
      input.operation,
      JSON.stringify(input.request),
      input.status,
      input.error ?? null,
      input.createdAt,
    )
    .run();
  const id = result.meta?.last_row_id;
  if (!id) throw new Error("Failed to create Feishu sync execution log.");
  return id;
}

export async function finishExecutionLog(
  db: ExecutionDatabase,
  logId: number,
  input: {
    operation: string;
    response?: unknown;
    status: "SUCCESS" | "FAILED";
    error?: string | null;
  },
): Promise<void> {
  const result = await db
    .prepare(`
      UPDATE feishu_sync_execution_logs
      SET operation = ?, response = ?, status = ?, error = ?
      WHERE id = ? AND status = 'SYNCING'
    `)
    .bind(
      input.operation,
      input.response === undefined ? null : JSON.stringify(input.response),
      input.status,
      input.error ?? null,
      logId,
    )
    .run();
  if (result.meta?.changes === 0) {
    throw new Error("Feishu sync execution log is no longer active.");
  }
}
