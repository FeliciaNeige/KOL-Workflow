import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { buildFollowupTask } from "../lib/followup-task/task-builder.ts";
import {
  cancelFollowupTask,
  completeFollowupTask,
  createFollowupTask,
  createFollowupTaskFromAnalysis,
  listPendingFollowupTasks,
} from "../lib/followup-task/task-service.ts";
import {
  priorityForAnalysis,
  taskTypeForAnalysis,
} from "../lib/followup-task/task-rules.ts";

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

  async all() {
    return {
      results: this.database
        .prepare(this.sql)
        .all(...this.values)
        .map((row) => ({ ...row })),
    };
  }

  async first() {
    const row = this.database.prepare(this.sql).get(...this.values);
    return row ? { ...row } : null;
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

class TaskDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    for (const migration of readdirSync(new URL("../drizzle/", import.meta.url))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      this.database.exec(
        readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), "utf8")
          .replaceAll("--> statement-breakpoint", ""),
      );
    }
    this.database.exec("PRAGMA foreign_keys = ON");
    this.addCreator("creator-1", "Maya", "maya@example.com");
    this.addCreator("creator-2", "Ava", "ava@example.com");
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
  }

  addCreator(id, name, email) {
    this.database.prepare(`
      INSERT INTO creator_profiles (
        id,name,email,creator_type,destination,created_at,updated_at
      ) VALUES (?, ?, ?, 'UGC', 'UGC_CREATOR', 1, 1)
    `).run(id, name, email);
  }

  rows(sql, ...values) {
    return this.database
      .prepare(sql)
      .all(...values)
      .map((row) => ({ ...row }));
  }
}

function analysis(overrides = {}) {
  return {
    email: "maya@example.com",
    creatorName: "Maya",
    category: "UGC",
    sourceTable: "UGC👖",
    targetTable: null,
    messageCount: 3,
    threadCount: 1,
    latestMessageId: "email-99",
    latestSubject: "Re: collaboration",
    latestAt: 1000,
    latestDirection: "outbound",
    latestSummary: "Waiting for the creator's next step.",
    lastInboundAt: 500,
    lastOutboundAt: 1000,
    silenceDays: 4,
    stage: "Awaiting Creator Reply",
    urgency: "需要跟进",
    evidence: ["Four full days without reply"],
    nextAction: "Send a useful follow-up.",
    messageScenario: "3-day follow-up",
    confidence: "高",
    proposedFields: [],
    transferEligible: false,
    ...overrides,
  };
}

function crm(creatorId = "creator-1") {
  return {
    matchStatus: "matched",
    creatorId,
    profileCreatorType: "UGC",
    project: "Electric Toothbrush",
    classifiedCreatorType: "UGC",
    currentStatus: "Initial Outreach Sent",
    approvalId: null,
    approvalStatus: "not_needed",
  };
}

test("maps Email Agent stages and urgency to task types and priorities", () => {
  assert.equal(taskTypeForAnalysis(analysis()), "FOLLOW_UP_CREATOR_REPLY");
  assert.equal(
    taskTypeForAnalysis(analysis({ stage: "Draft Received / Review", urgency: "观察" })),
    "REVIEW_DRAFT",
  );
  assert.equal(
    taskTypeForAnalysis(analysis({ stage: "Address Pending", urgency: "今日到期" })),
    "CONFIRM_ADDRESS",
  );
  assert.equal(
    taskTypeForAnalysis(analysis({ stage: "Payment Pending", urgency: "阻塞" })),
    "FOLLOW_UP_PAYMENT",
  );
  assert.deepEqual(
    ["阻塞", "今日到期", "需要跟进", "观察", "终止候选"].map((urgency) =>
      priorityForAnalysis({ urgency }),
    ),
    ["BLOCKING", "HIGH", "MEDIUM", "LOW", "LOW"],
  );
});

test("creates a database task from a matched Email Agent result", async () => {
  const db = new TaskDb();
  const result = await createFollowupTaskFromAnalysis(
    db,
    analysis(),
    crm(),
    2000,
  );

  assert.equal(result, "created");
  assert.deepEqual(
    db.rows(`
      SELECT creator_id,project,task_type,priority,status,source_email_id,
             due_at,created_at,completed_at
      FROM creator_followup_tasks
    `),
    [
      {
        creator_id: "creator-1",
        project: "Electric Toothbrush",
        task_type: "FOLLOW_UP_CREATOR_REPLY",
        priority: "MEDIUM",
        status: "PENDING",
        source_email_id: "email-99",
        due_at: 2000,
        created_at: 2000,
        completed_at: null,
      },
    ],
  );
});

test("prevents duplicate open tasks but allows the same task for another Creator", async () => {
  const db = new TaskDb();
  assert.equal(
    await createFollowupTaskFromAnalysis(db, analysis(), crm("creator-1"), 2000),
    "created",
  );
  assert.equal(
    await createFollowupTaskFromAnalysis(db, analysis(), crm("creator-1"), 2100),
    "existing",
  );
  assert.equal(
    await createFollowupTaskFromAnalysis(db, analysis(), crm("creator-2"), 2200),
    "created",
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_followup_tasks")[0].count, 2);
});

test("completes a pending task and removes it from the pending list", async () => {
  const db = new TaskDb();
  const payload = buildFollowupTask(analysis(), "creator-1", "Electric Toothbrush", 2000);
  const created = await createFollowupTask(db, payload);

  await completeFollowupTask(db, created.task.id, 3000);

  assert.deepEqual(
    db.rows("SELECT status,completed_at FROM creator_followup_tasks"),
    [{ status: "COMPLETED", completed_at: 3000 }],
  );
  assert.deepEqual(await listPendingFollowupTasks(db), []);
});

test("cancels an open task and permits a new task of the same type", async () => {
  const db = new TaskDb();
  const payload = buildFollowupTask(analysis(), "creator-1", "Electric Toothbrush", 2000);
  const first = await createFollowupTask(db, payload);
  await cancelFollowupTask(db, first.task.id, 3000);
  const second = await createFollowupTask(db, { ...payload, createdAt: 4000 });

  assert.equal(second.result, "created");
  assert.deepEqual(
    db.rows("SELECT status FROM creator_followup_tasks ORDER BY id"),
    [{ status: "CANCELLED" }, { status: "PENDING" }],
  );
});

test("task operations do not modify other CRM or sync tables", async () => {
  const db = new TaskDb();
  const protectedCountsBefore = {
    profiles: db.rows("SELECT COUNT(*) AS count FROM creator_profiles")[0].count,
    statuses: db.rows("SELECT COUNT(*) AS count FROM creator_project_status")[0].count,
    approvals: db.rows("SELECT COUNT(*) AS count FROM approval_queue")[0].count,
    syncQueue: db.rows("SELECT COUNT(*) AS count FROM feishu_sync_queue")[0].count,
    executionLogs: db.rows("SELECT COUNT(*) AS count FROM feishu_sync_execution_logs")[0].count,
    emails: db.rows("SELECT COUNT(*) AS count FROM email_messages")[0].count,
  };
  const payload = buildFollowupTask(analysis(), "creator-1", "Electric Toothbrush", 2000);
  const created = await createFollowupTask(db, payload);
  await completeFollowupTask(db, created.task.id, 3000);

  assert.deepEqual(
    {
      profiles: db.rows("SELECT COUNT(*) AS count FROM creator_profiles")[0].count,
      statuses: db.rows("SELECT COUNT(*) AS count FROM creator_project_status")[0].count,
      approvals: db.rows("SELECT COUNT(*) AS count FROM approval_queue")[0].count,
      syncQueue: db.rows("SELECT COUNT(*) AS count FROM feishu_sync_queue")[0].count,
      executionLogs: db.rows("SELECT COUNT(*) AS count FROM feishu_sync_execution_logs")[0].count,
      emails: db.rows("SELECT COUNT(*) AS count FROM email_messages")[0].count,
    },
    protectedCountsBefore,
  );
});
