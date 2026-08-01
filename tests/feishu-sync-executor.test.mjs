import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  FeishuSyncExecutionError,
  executeFeishuSyncQueue,
} from "../lib/feishu-sync/executor.ts";
import { buildFeishuPayload } from "../lib/feishu-sync/payload-builder.ts";

class StatementAdapter {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return {
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
    };
  }
}

class ExecutorDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    const migrations = readdirSync(new URL("../drizzle/", import.meta.url))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const migration of migrations) {
      this.database.exec(
        readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), "utf8")
          .replaceAll("--> statement-breakpoint", ""),
      );
    }
    this.database.exec("PRAGMA foreign_keys = ON");
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
  }

  addQueue({
    status = "APPROVED",
    destination = "UGC_CREATOR",
    payload = {
      name: "Maya",
      email: "maya@example.com",
      country: "US",
      source: "must-not-sync",
      ai_score: 99,
      ai_reason: "must-not-sync",
      body_text: "must-not-sync",
    },
  } = {}) {
    const result = this.database.prepare(`
      INSERT INTO feishu_sync_queue (
        entity_type,entity_id,destination,operation,payload_json,status,
        created_at,approved_at,approved_by
      ) VALUES ('CREATOR_PROFILE','creator-1',?,'CREATE',?,?,1,2,'reviewer@ranvoo.com')
    `).run(destination, JSON.stringify(payload), status);
    return Number(result.lastInsertRowid);
  }

  row(sql, ...values) {
    const row = this.database.prepare(sql).get(...values);
    return row ? { ...row } : null;
  }
}

function mockBitable(overrides = {}) {
  const calls = { create: [], update: [], get: [] };
  const client = {
    async listTables() {
      return [{ tableId: "tbl-ugc", name: "UGC合作" }];
    },
    async findCreatorByEmail() {
      return [];
    },
    async createRecord(tableId, fields) {
      calls.create.push({ tableId, fields });
      return { recordId: "rec-created", fields };
    },
    async updateRecord(tableId, recordId, fields) {
      calls.update.push({ tableId, recordId, fields });
      return { recordId, fields };
    },
    async getRecord(tableId, recordId) {
      calls.get.push({ tableId, recordId });
      return {
        recordId,
        fields: { name: "Maya", email: "maya@example.com", country: "US" },
      };
    },
    ...overrides,
  };
  return { client, calls };
}

test("creates and verifies a Feishu record for an approved unmatched queue", async () => {
  const db = new ExecutorDb();
  const queueId = db.addQueue();
  const { client, calls } = mockBitable();

  const result = await executeFeishuSyncQueue(db, queueId, client, 5000);

  assert.deepEqual(result, {
    queueId,
    status: "SUCCESS",
    operation: "CREATE",
    tableId: "tbl-ugc",
    recordId: "rec-created",
  });
  assert.deepEqual(calls.create, [
    {
      tableId: "tbl-ugc",
      fields: { name: "Maya", email: "maya@example.com", country: "US" },
    },
  ]);
  assert.deepEqual(
    db.row("SELECT status,executed_at,error_message FROM feishu_sync_queue"),
    { status: "SUCCESS", executed_at: 5000, error_message: null },
  );
  const log = db.row(
    "SELECT operation,request,response,status,error FROM feishu_sync_execution_logs",
  );
  assert.equal(log.operation, "CREATE");
  assert.equal(log.status, "SUCCESS");
  assert.equal(log.error, null);
  assert.deepEqual(Object.keys(JSON.parse(log.request).payload), [
    "name",
    "email",
    "country",
  ]);
});

test("updates and verifies the single record matched by email", async () => {
  const db = new ExecutorDb();
  const queueId = db.addQueue();
  const { client, calls } = mockBitable({
    async findCreatorByEmail() {
      return [{ recordId: "rec-existing", fields: { email: "maya@example.com" } }];
    },
  });

  const result = await executeFeishuSyncQueue(db, queueId, client, 5100);
  assert.equal(result.operation, "UPDATE");
  assert.equal(result.recordId, "rec-existing");
  assert.deepEqual(calls.update, [
    {
      tableId: "tbl-ugc",
      recordId: "rec-existing",
      fields: { name: "Maya", email: "maya@example.com", country: "US" },
    },
  ]);
  assert.equal(
    db.row("SELECT operation,status FROM feishu_sync_execution_logs").operation,
    "UPDATE",
  );
});

test("blocks duplicate email matches and audits the failure", async () => {
  const db = new ExecutorDb();
  const queueId = db.addQueue();
  const { client, calls } = mockBitable({
    async findCreatorByEmail() {
      return [
        { recordId: "rec-1", fields: {} },
        { recordId: "rec-2", fields: {} },
      ];
    },
  });

  await assert.rejects(
    executeFeishuSyncQueue(db, queueId, client, 5200),
    /matched 2 records/,
  );
  assert.equal(calls.create.length, 0);
  assert.equal(calls.update.length, 0);
  assert.equal(db.row("SELECT status FROM feishu_sync_queue").status, "FAILED");
  const log = db.row(
    "SELECT operation,response,status,error FROM feishu_sync_execution_logs",
  );
  assert.equal(log.operation, "DUPLICATE");
  assert.equal(log.status, "FAILED");
  assert.deepEqual(JSON.parse(log.response).recordIds, ["rec-1", "rec-2"]);
});

test("records API errors and marks the queue FAILED", async () => {
  const db = new ExecutorDb();
  const queueId = db.addQueue();
  const { client } = mockBitable({
    async createRecord() {
      throw new Error("mock Feishu API failure");
    },
  });

  await assert.rejects(
    executeFeishuSyncQueue(db, queueId, client, 5300),
    (error) =>
      error instanceof FeishuSyncExecutionError &&
      error.message === "mock Feishu API failure",
  );
  assert.deepEqual(
    db.row("SELECT status,error_message FROM feishu_sync_queue"),
    { status: "FAILED", error_message: "mock Feishu API failure" },
  );
  assert.deepEqual(
    db.row("SELECT operation,status,error FROM feishu_sync_execution_logs"),
    {
      operation: "CREATE",
      status: "FAILED",
      error: "mock Feishu API failure",
    },
  );
});

test("prevents execution of a non-approved queue and logs the attempt", async () => {
  const db = new ExecutorDb();
  const queueId = db.addQueue({ status: "PENDING" });
  const { client, calls } = mockBitable();

  await assert.rejects(
    executeFeishuSyncQueue(db, queueId, client, 5400),
    /Only APPROVED queue items/,
  );
  assert.equal(db.row("SELECT status FROM feishu_sync_queue").status, "PENDING");
  assert.equal(calls.create.length, 0);
  assert.deepEqual(
    db.row("SELECT operation,status FROM feishu_sync_execution_logs"),
    { operation: "EXECUTE", status: "FAILED" },
  );
});

test("payload builder filters every field outside name, email, and country", () => {
  const payload = buildFeishuPayload(
    JSON.stringify({
      name: " Maya ",
      email: "MAYA@EXAMPLE.COM",
      country: " US ",
      source: "private",
      ai_score: 100,
      ai_reason: "private",
      body_text: "private email body",
    }),
  );
  assert.deepEqual(payload, {
    name: "Maya",
    email: "maya@example.com",
    country: "US",
  });
  assert.deepEqual(Object.keys(payload), ["name", "email", "country"]);
});
