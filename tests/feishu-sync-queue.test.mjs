import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  FeishuSyncQueueError,
  approveFeishuSync,
  completeFeishuSync,
  failFeishuSync,
  listPendingFeishuSync,
  rejectFeishuSync,
  startFeishuSync,
} from "../lib/feishu-sync-queue.ts";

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

  async all() {
    return {
      results: this.database
        .prepare(this.sql)
        .all(...this.values)
        .map((row) => ({ ...row })),
    };
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

function migrationNames() {
  return readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function applyMigration(database, migration) {
  database.exec(
    readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), "utf8")
      .replaceAll("--> statement-breakpoint", ""),
  );
}

class QueueDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    for (const migration of migrationNames()) {
      applyMigration(this.database, migration);
    }
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
  }

  addProfile(id = "creator-queue-1") {
    this.database.prepare(`
      INSERT INTO creator_profiles (
        id,name,email,country,platform,creator_type,destination,
        profile_url,source,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id,
      "Maya Creator",
      "maya@example.com",
      "US",
      "Instagram",
      "UGC",
      "UGC_CREATOR",
      "https://instagram.com/maya",
      "private-discovery-source",
      1000,
      1000,
    );
    return Number(
      this.database
        .prepare("SELECT id FROM feishu_sync_queue WHERE entity_id = ?")
        .get(id).id,
    );
  }

  row(sql, ...values) {
    const row = this.database.prepare(sql).get(...values);
    return row ? { ...row } : null;
  }
}

test("profile creation creates one pending Feishu sync queue item", () => {
  const db = new QueueDb();
  const queueId = db.addProfile();
  const row = db.row("SELECT * FROM feishu_sync_queue WHERE id = ?", queueId);

  assert.equal(row.entity_type, "CREATOR_PROFILE");
  assert.equal(row.entity_id, "creator-queue-1");
  assert.equal(row.destination, "UGC_CREATOR");
  assert.equal(row.operation, "CREATE");
  assert.equal(row.status, "PENDING");
  assert.equal(row.created_at, 1000);
  assert.equal(row.approved_at, null);
  assert.equal(row.executed_at, null);
  assert.equal(row.error_message, null);
});

test("queue payload includes only name, email, and country", () => {
  const db = new QueueDb();
  const queueId = db.addProfile();
  const payload = JSON.parse(
    db.row("SELECT payload_json FROM feishu_sync_queue WHERE id = ?", queueId)
      .payload_json,
  );

  assert.deepEqual(payload, {
    name: "Maya Creator",
    email: "maya@example.com",
    country: "US",
  });
  for (const forbidden of [
    "ai_score",
    "ai_reason",
    "source",
    "body_text",
    "body_html",
    "email_content",
  ]) {
    assert.equal(Object.hasOwn(payload, forbidden), false);
  }
});

test("pending review list exposes only the payload whitelist", async () => {
  const db = new QueueDb();
  const queueId = db.addProfile();
  const items = await listPendingFeishuSync(db);

  assert.deepEqual(items, [
    {
      id: queueId,
      entity_type: "CREATOR_PROFILE",
      entity_id: "creator-queue-1",
      destination: "UGC_CREATOR",
      operation: "CREATE",
      status: "PENDING",
      created_at: 1000,
      creator_name: "Maya Creator",
      payload: {
        name: "Maya Creator",
        email: "maya@example.com",
        country: "US",
      },
    },
  ]);
  assert.deepEqual(Object.keys(items[0].payload), ["name", "email", "country"]);
});

test("queue follows PENDING to APPROVED to SYNCING to SUCCESS", async () => {
  const db = new QueueDb();
  const queueId = db.addProfile();

  await approveFeishuSync(db, queueId, "reviewer@ranvoo.com", 2000);
  assert.deepEqual(
    db.row(
      "SELECT status,approved_at,approved_by FROM feishu_sync_queue WHERE id = ?",
      queueId,
    ),
    {
      status: "APPROVED",
      approved_at: 2000,
      approved_by: "reviewer@ranvoo.com",
    },
  );
  await startFeishuSync(db, queueId);
  assert.equal(
    db.row("SELECT status FROM feishu_sync_queue WHERE id = ?", queueId).status,
    "SYNCING",
  );
  await completeFeishuSync(db, queueId, 3000);
  assert.deepEqual(
    db.row(
      "SELECT status,executed_at,error_message FROM feishu_sync_queue WHERE id = ?",
      queueId,
    ),
    { status: "SUCCESS", executed_at: 3000, error_message: null },
  );
  await assert.rejects(
    startFeishuSync(db, queueId),
    (error) => error instanceof FeishuSyncQueueError,
  );
});

test("a syncing item can transition to FAILED with an error", async () => {
  const db = new QueueDb();
  const queueId = db.addProfile();
  await approveFeishuSync(db, queueId, "reviewer@ranvoo.com", 2000);
  await startFeishuSync(db, queueId);
  await failFeishuSync(db, queueId, "Provider unavailable", 3100);

  assert.deepEqual(
    db.row(
      "SELECT status,executed_at,error_message FROM feishu_sync_queue WHERE id = ?",
      queueId,
    ),
    {
      status: "FAILED",
      executed_at: 3100,
      error_message: "Provider unavailable",
    },
  );
});

test("reject changes only a pending item to REJECTED", async () => {
  const db = new QueueDb();
  const queueId = db.addProfile();
  await rejectFeishuSync(db, queueId);

  assert.equal(
    db.row("SELECT status FROM feishu_sync_queue WHERE id = ?", queueId).status,
    "REJECTED",
  );
  assert.deepEqual(await listPendingFeishuSync(db), []);
  await assert.rejects(
    approveFeishuSync(db, queueId, "reviewer@ranvoo.com", 2000),
    (error) => error instanceof FeishuSyncQueueError,
  );
});

test("migration preserves existing Creator data without retroactive sync", () => {
  const database = new DatabaseSync(":memory:");
  const migrations = migrationNames();
  const queueMigrationIndex = migrations.findIndex((name) =>
    name.startsWith("0008_"),
  );
  assert.notEqual(queueMigrationIndex, -1);
  const queueMigration = migrations[queueMigrationIndex];
  for (const migration of migrations.slice(0, queueMigrationIndex)) {
    applyMigration(database, migration);
  }
  database.prepare(`
    INSERT INTO creator_profiles (
      id,name,email,country,creator_type,destination,created_at,updated_at
    ) VALUES ('legacy-profile','Legacy','legacy@example.com','CA','DENTAL','PROFESSIONAL',1,1)
  `).run();

  applyMigration(database, queueMigration);

  assert.deepEqual(
    { ...database.prepare("SELECT id,name FROM creator_profiles").get() },
    { id: "legacy-profile", name: "Legacy" },
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM feishu_sync_queue").get().count,
    0,
  );
});

test("review migration preserves queue rows and keeps automatic queue creation", () => {
  const database = new DatabaseSync(":memory:");
  const migrations = migrationNames();
  const reviewMigrationIndex = migrations.findIndex((name) =>
    name.startsWith("0009_"),
  );
  assert.notEqual(reviewMigrationIndex, -1);
  for (const migration of migrations.slice(0, reviewMigrationIndex)) {
    applyMigration(database, migration);
  }
  database.prepare(`
    INSERT INTO creator_profiles (
      id,name,email,country,creator_type,destination,created_at,updated_at
    ) VALUES ('before-review','Before','before@example.com','US','UGC','UGC_CREATOR',1,1)
  `).run();
  const originalQueueId = Number(
    database.prepare("SELECT id FROM feishu_sync_queue").get().id,
  );

  applyMigration(database, migrations[reviewMigrationIndex]);

  assert.deepEqual(
    {
      ...database
        .prepare("SELECT id,status,approved_by FROM feishu_sync_queue WHERE id = ?")
        .get(originalQueueId),
    },
    { id: originalQueueId, status: "PENDING", approved_by: null },
  );
  database.prepare(`
    INSERT INTO creator_profiles (
      id,name,email,country,creator_type,destination,created_at,updated_at
    ) VALUES ('after-review','After','after@example.com','CA','DENTAL','PROFESSIONAL',2,2)
  `).run();
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM feishu_sync_queue").get().count,
    2,
  );
});
