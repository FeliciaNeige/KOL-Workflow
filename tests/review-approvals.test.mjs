import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  ApprovalReviewError,
  approveApproval,
  rejectApproval,
} from "../lib/review-approvals.ts";

class D1StatementAdapter {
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
    return { results: this.database.prepare(this.sql).all(...this.values) };
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  async run() {
    return this.execute();
  }

  execute() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return {
      meta: {
        last_row_id: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      },
    };
  }
}

class D1Adapter {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(`
      CREATE TABLE creator_profiles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT,
        email TEXT,
        country TEXT,
        platform TEXT,
        creator_type TEXT,
        destination TEXT,
        profile_url TEXT,
        source TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE creator_project_status (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        creator_id TEXT NOT NULL REFERENCES creator_profiles(id),
        project TEXT NOT NULL,
        current_status TEXT NOT NULL,
        last_email_id TEXT,
        updated_at INTEGER NOT NULL,
        UNIQUE (creator_id, project)
      );
      CREATE TABLE creator_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        creator_id TEXT NOT NULL REFERENCES creator_profiles(id),
        project TEXT NOT NULL,
        old_status TEXT,
        new_status TEXT NOT NULL,
        reason TEXT,
        email_id TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE approval_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        type TEXT NOT NULL,
        action TEXT,
        target_id TEXT NOT NULL,
        project TEXT NOT NULL,
        before_value TEXT,
        after_value TEXT,
        ai_reason TEXT,
        confidence TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        review_note TEXT,
        reviewed_at INTEGER,
        reviewed_by TEXT,
        created_at INTEGER NOT NULL
      );
    `);
  }

  prepare(sql) {
    return new D1StatementAdapter(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => statement.execute());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  sql(sql, ...values) {
    return this.database
      .prepare(sql)
      .all(...values)
      .map((row) => ({ ...row }));
  }
}

function insertProfile(db, id = "creator-1") {
  db.database
    .prepare(
      "INSERT INTO creator_profiles (id,name,email,created_at,updated_at) VALUES (?,?,?,?,?)",
    )
    .run(id, "Maya", "maya@example.com", 1, 1);
}

function insertApproval(db, values) {
  const result = db.database
    .prepare(`
      INSERT INTO approval_queue (
        type, action, target_id, project, before_value, after_value,
        ai_reason, confidence, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      values.type,
      values.action,
      values.targetId,
      values.project ?? "Electric Toothbrush",
      values.beforeValue ?? null,
      values.afterValue ?? null,
      values.aiReason ?? "AI evidence",
      values.confidence ?? "高",
      1,
    );
  return Number(result.lastInsertRowid);
}

test("approves a status update and writes status history atomically", async () => {
  const db = new D1Adapter();
  insertProfile(db);
  db.database
    .prepare(
      "INSERT INTO creator_project_status (creator_id,project,current_status,updated_at) VALUES (?,?,?,?)",
    )
    .run("creator-1", "Electric Toothbrush", "New", 1);
  const id = insertApproval(db, {
    type: "STATUS_UPDATE",
    action: "UPDATE_STATUS",
    targetId: "creator-1",
    beforeValue: "New",
    afterValue: "Collaboration Agreed",
  });

  await approveApproval(db, id, "reviewer@ranvoo.com", "Confirmed", 2000);

  assert.equal(
    db.sql("SELECT current_status FROM creator_project_status")[0]
      .current_status,
    "Collaboration Agreed",
  );
  assert.deepEqual(db.sql("SELECT old_status,new_status,reason FROM creator_status_history"), [
    {
      old_status: "New",
      new_status: "Collaboration Agreed",
      reason: "AI evidence",
    },
  ]);
  assert.deepEqual(
    db.sql("SELECT status,review_note,reviewed_at,reviewed_by FROM approval_queue"),
    [
      {
        status: "approved",
        review_note: "Confirmed",
        reviewed_at: 2000,
        reviewed_by: "reviewer@ranvoo.com",
      },
    ],
  );
});

test("blocks a stale status approval without changing CRM data", async () => {
  const db = new D1Adapter();
  insertProfile(db);
  db.database
    .prepare(
      "INSERT INTO creator_project_status (creator_id,project,current_status,updated_at) VALUES (?,?,?,?)",
    )
    .run("creator-1", "Electric Toothbrush", "Published", 1);
  const id = insertApproval(db, {
    type: "STATUS_UPDATE",
    action: "UPDATE_STATUS",
    targetId: "creator-1",
    beforeValue: "New",
    afterValue: "Collaboration Agreed",
  });

  await assert.rejects(
    approveApproval(db, id, "reviewer@ranvoo.com", null, 2000),
    (error) => error instanceof ApprovalReviewError && error.status === 409,
  );
  assert.equal(db.sql("SELECT status FROM approval_queue")[0].status, "pending");
  assert.equal(db.sql("SELECT COUNT(*) AS count FROM creator_status_history")[0].count, 0);
});

test("reject only updates the approval audit fields", async () => {
  const db = new D1Adapter();
  insertProfile(db);
  const id = insertApproval(db, {
    type: "CREATOR_EDIT",
    action: "UPDATE_CREATOR",
    targetId: "creator-1",
    afterValue: JSON.stringify({ country: "US" }),
  });

  await rejectApproval(db, id, "reviewer@ranvoo.com", "Wrong country", 3000);

  assert.deepEqual(
    db.sql("SELECT status,review_note,reviewed_at,reviewed_by FROM approval_queue"),
    [
      {
        status: "rejected",
        review_note: "Wrong country",
        reviewed_at: 3000,
        reviewed_by: "reviewer@ranvoo.com",
      },
    ],
  );
  assert.equal(db.sql("SELECT country FROM creator_profiles")[0].country, null);
  assert.equal(db.sql("SELECT COUNT(*) AS count FROM creator_status_history")[0].count, 0);
});

test("approves new Creator and Creator edit payloads with CRM fields only", async () => {
  const db = new D1Adapter();
  const newId = insertApproval(db, {
    type: "NEW_CREATOR",
    action: "CREATE_CREATOR",
    targetId: "external-7",
    afterValue: JSON.stringify({
      name: "Ava",
      email: "ava@example.com",
      creator_type: "MOM_CREATOR",
      ignored_field: "not written",
    }),
  });
  await approveApproval(db, newId, "reviewer@ranvoo.com", null, 4000);

  const editId = insertApproval(db, {
    type: "CREATOR_EDIT",
    action: "UPDATE_CREATOR",
    targetId: "external-7",
    beforeValue: JSON.stringify({ name: "Ava" }),
    afterValue: JSON.stringify({ country: "US", platform: "Instagram" }),
  });
  await approveApproval(db, editId, "reviewer@ranvoo.com", null, 5000);

  assert.deepEqual(
    db.sql(
      "SELECT id,name,email,country,platform,creator_type,updated_at FROM creator_profiles",
    ),
    [
      {
        id: "external-7",
        name: "Ava",
        email: "ava@example.com",
        country: "US",
        platform: "Instagram",
        creator_type: "MOM_CREATOR",
        updated_at: 5000,
      },
    ],
  );
});
