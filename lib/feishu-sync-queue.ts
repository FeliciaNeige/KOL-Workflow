export const FEISHU_SYNC_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "SYNCING",
  "SUCCESS",
  "FAILED",
] as const;

export type FeishuSyncStatus = (typeof FEISHU_SYNC_STATUSES)[number];

type QueueRow = {
  id: number;
  status: string;
};

type RunResult = { meta?: { changes?: number } };

export type FeishuSyncStatement = {
  bind(...values: unknown[]): FeishuSyncStatement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type FeishuSyncDatabase = {
  prepare(sql: string): FeishuSyncStatement;
};

export class FeishuSyncQueueError extends Error {
  status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

export type PendingFeishuSyncItem = {
  id: number;
  entity_type: string;
  entity_id: string;
  destination: string | null;
  operation: string;
  status: "PENDING";
  created_at: number;
  creator_name: string | null;
  payload: {
    name: string | null;
    email: string | null;
    country: string | null;
  };
};

export async function listPendingFeishuSync(
  db: FeishuSyncDatabase,
): Promise<PendingFeishuSyncItem[]> {
  const rows = await db
    .prepare(`
      SELECT id, entity_type, entity_id, destination, operation, status,
             created_at,
             json_extract(payload_json, '$.name') AS payload_name,
             json_extract(payload_json, '$.email') AS payload_email,
             json_extract(payload_json, '$.country') AS payload_country
      FROM feishu_sync_queue
      WHERE status = 'PENDING'
      ORDER BY created_at ASC, id ASC
    `)
    .all<{
      id: number;
      entity_type: string;
      entity_id: string;
      destination: string | null;
      operation: string;
      status: "PENDING";
      created_at: number;
      payload_name: string | null;
      payload_email: string | null;
      payload_country: string | null;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    destination: row.destination,
    operation: row.operation,
    status: row.status,
    created_at: row.created_at,
    creator_name: row.payload_name,
    payload: {
      name: row.payload_name,
      email: row.payload_email,
      country: row.payload_country,
    },
  }));
}

export async function approveFeishuSync(
  db: FeishuSyncDatabase,
  queueId: number,
  approvedBy: string,
  now = Date.now(),
): Promise<void> {
  const reviewer = approvedBy.trim();
  if (!reviewer) {
    throw new FeishuSyncQueueError("approvedBy is required", 400);
  }
  await transition(db, queueId, "PENDING", "APPROVED", {
    approvedAt: now,
    approvedBy: reviewer,
  });
}

export async function rejectFeishuSync(
  db: FeishuSyncDatabase,
  queueId: number,
): Promise<void> {
  await transition(db, queueId, "PENDING", "REJECTED");
}

export async function startFeishuSync(
  db: FeishuSyncDatabase,
  queueId: number,
): Promise<void> {
  await transition(db, queueId, "APPROVED", "SYNCING");
}

export async function completeFeishuSync(
  db: FeishuSyncDatabase,
  queueId: number,
  now = Date.now(),
): Promise<void> {
  await transition(db, queueId, "SYNCING", "SUCCESS", {
    executedAt: now,
    errorMessage: null,
  });
}

export async function failFeishuSync(
  db: FeishuSyncDatabase,
  queueId: number,
  errorMessage: string,
  now = Date.now(),
): Promise<void> {
  const message = errorMessage.trim();
  if (!message) throw new FeishuSyncQueueError("errorMessage is required");
  await transition(db, queueId, "SYNCING", "FAILED", {
    executedAt: now,
    errorMessage: message,
  });
}

async function transition(
  db: FeishuSyncDatabase,
  queueId: number,
  from: FeishuSyncStatus,
  to: FeishuSyncStatus,
  values: {
    approvedAt?: number;
    approvedBy?: string;
    executedAt?: number;
    errorMessage?: string | null;
  } = {},
): Promise<void> {
  if (!Number.isInteger(queueId) || queueId <= 0) {
    throw new FeishuSyncQueueError("Invalid queue ID", 400);
  }
  const existing = await db
    .prepare("SELECT id, status FROM feishu_sync_queue WHERE id = ? LIMIT 1")
    .bind(queueId)
    .first<QueueRow>();
  if (!existing) throw new FeishuSyncQueueError("Sync queue item not found");
  if (existing.status !== from) {
    throw new FeishuSyncQueueError(
      `Invalid sync queue transition: ${existing.status} -> ${to}`,
    );
  }

  const assignments = ["status = ?"];
  const bindings: unknown[] = [to];
  if (Object.hasOwn(values, "approvedAt")) {
    assignments.push("approved_at = ?");
    bindings.push(values.approvedAt);
  }
  if (Object.hasOwn(values, "approvedBy")) {
    assignments.push("approved_by = ?");
    bindings.push(values.approvedBy);
  }
  if (Object.hasOwn(values, "executedAt")) {
    assignments.push("executed_at = ?");
    bindings.push(values.executedAt);
  }
  if (Object.hasOwn(values, "errorMessage")) {
    assignments.push("error_message = ?");
    bindings.push(values.errorMessage);
  }

  const result = await db
    .prepare(`
      UPDATE feishu_sync_queue
      SET ${assignments.join(", ")}
      WHERE id = ? AND status = ?
    `)
    .bind(...bindings, queueId, from)
    .run();
  if (result.meta?.changes === 0) {
    throw new FeishuSyncQueueError("Sync queue item changed concurrently");
  }
}
