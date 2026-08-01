import type { BitableClient, BitableRecord } from "./bitable-client.ts";
import {
  createExecutionLog,
  finishExecutionLog,
  type ExecutionDatabase,
} from "./execution-log.ts";
import {
  buildFeishuPayload,
  payloadMatchesFields,
  type FeishuCreatorPayload,
} from "./payload-builder.ts";
import { getTable } from "./table-resolver.ts";

type QueueRow = {
  id: number;
  entity_type: string;
  entity_id: string;
  destination: string | null;
  operation: string;
  payload_json: string;
  status: string;
};

export type ExecutorBitableClient = Pick<
  BitableClient,
  | "listTables"
  | "findCreatorByEmail"
  | "createRecord"
  | "updateRecord"
  | "getRecord"
>;

export class FeishuSyncExecutionError extends Error {}

export type FeishuSyncExecutionResult = {
  queueId: number;
  status: "SUCCESS";
  operation: "CREATE" | "UPDATE";
  tableId: string;
  recordId: string;
};

export async function executeFeishuSyncQueue(
  db: ExecutionDatabase,
  queueId: number,
  bitable: ExecutorBitableClient,
  now = Date.now(),
): Promise<FeishuSyncExecutionResult> {
  if (!Number.isInteger(queueId) || queueId <= 0) {
    throw new FeishuSyncExecutionError("Invalid sync queue ID.");
  }
  const queue = await db
    .prepare(`
      SELECT id, entity_type, entity_id, destination, operation,
             payload_json, status
      FROM feishu_sync_queue
      WHERE id = ?
      LIMIT 1
    `)
    .bind(queueId)
    .first<QueueRow>();
  if (!queue) throw new FeishuSyncExecutionError("Sync queue item not found.");
  if (queue.status !== "APPROVED") {
    await createExecutionLog(db, {
      queueId,
      operation: "EXECUTE",
      request: { queueId, destination: queue.destination },
      status: "FAILED",
      error: `Queue status is ${queue.status}, expected APPROVED.`,
      createdAt: now,
    });
    throw new FeishuSyncExecutionError(
      `Only APPROVED queue items can execute; current status is ${queue.status}.`,
    );
  }

  const claim = await db
    .prepare(`
      UPDATE feishu_sync_queue
      SET status = 'SYNCING', error_message = NULL
      WHERE id = ? AND status = 'APPROVED'
    `)
    .bind(queueId)
    .run();
  if (claim.meta?.changes === 0) {
    await createExecutionLog(db, {
      queueId,
      operation: "EXECUTE",
      request: { queueId, destination: queue.destination },
      status: "FAILED",
      error: "Queue item was claimed concurrently.",
      createdAt: now,
    });
    throw new FeishuSyncExecutionError("Queue item was claimed concurrently.");
  }

  const auditPayload = safePayload(queue.payload_json);
  const logId = await createExecutionLog(db, {
    queueId,
    operation: "EXECUTE",
    request: {
      entityType: queue.entity_type,
      entityId: queue.entity_id,
      destination: queue.destination,
      payload: auditPayload,
    },
    status: "SYNCING",
    createdAt: now,
  });

  let operation = "EXECUTE";
  let failureResponse: unknown;
  try {
    if (!queue.destination) {
      throw new FeishuSyncExecutionError("Sync queue destination is missing.");
    }
    const payload = buildFeishuPayload(queue.payload_json);
    if (!payload.email) {
      throw new FeishuSyncExecutionError(
        "Creator email is required for duplicate-safe Feishu sync.",
      );
    }
    const table = await getTable(bitable, queue.destination);
    const matches = await bitable.findCreatorByEmail(table.tableId, payload.email);
    if (matches.length > 1) {
      operation = "DUPLICATE";
      failureResponse = {
        tableId: table.tableId,
        recordIds: matches.map((record) => record.recordId),
      };
      throw new FeishuSyncExecutionError(
        `Duplicate Creator email matched ${matches.length} records.`,
      );
    }

    let written: BitableRecord;
    if (matches.length === 0) {
      operation = "CREATE";
      written = await bitable.createRecord(table.tableId, payload);
    } else {
      operation = "UPDATE";
      written = await bitable.updateRecord(
        table.tableId,
        matches[0].recordId,
        payload,
      );
    }

    const verified = await bitable.getRecord(table.tableId, written.recordId);
    if (!payloadMatchesFields(payload, verified.fields)) {
      throw new FeishuSyncExecutionError(
        "Feishu verification failed: stored fields do not match approved payload.",
      );
    }
    const response = {
      tableId: table.tableId,
      recordId: verified.recordId,
      fields: buildFeishuPayload(JSON.stringify(verified.fields)),
    };
    const completed = await db
      .prepare(`
        UPDATE feishu_sync_queue
        SET status = 'SUCCESS', executed_at = ?, error_message = NULL
        WHERE id = ? AND status = 'SYNCING'
      `)
      .bind(now, queueId)
      .run();
    if (completed.meta?.changes === 0) {
      throw new FeishuSyncExecutionError(
        "Sync queue state changed before completion.",
      );
    }
    await finishExecutionLog(db, logId, {
      operation,
      response,
      status: "SUCCESS",
    });
    return {
      queueId,
      status: "SUCCESS",
      operation: operation as "CREATE" | "UPDATE",
      tableId: table.tableId,
      recordId: verified.recordId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown sync error.";
    await db
      .prepare(`
        UPDATE feishu_sync_queue
        SET status = 'FAILED', executed_at = ?, error_message = ?
        WHERE id = ? AND status = 'SYNCING'
      `)
      .bind(now, message, queueId)
      .run();
    await finishExecutionLog(db, logId, {
      operation,
      response: failureResponse,
      status: "FAILED",
      error: message,
    });
    throw error instanceof FeishuSyncExecutionError
      ? error
      : new FeishuSyncExecutionError(message);
  }
}

function safePayload(payloadJson: string): FeishuCreatorPayload | null {
  try {
    return buildFeishuPayload(payloadJson);
  } catch {
    return null;
  }
}
