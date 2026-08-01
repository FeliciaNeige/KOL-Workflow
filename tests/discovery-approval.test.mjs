import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  ApprovalReviewError,
  approveApproval,
  rejectApproval,
} from "../lib/review-approvals.ts";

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
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  async run() {
    return this.execute();
  }

  execute() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return {
      meta: {
        changes: Number(result.changes),
        last_row_id: Number(result.lastInsertRowid),
      },
    };
  }
}

class MigratedDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    const migrations = readdirSync(new URL("../drizzle/", import.meta.url))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const migration of migrations) {
      const sql = readFileSync(
        new URL(`../drizzle/${migration}`, import.meta.url),
        "utf8",
      ).replaceAll("--> statement-breakpoint", "");
      this.database.exec(sql);
    }
    this.database.exec("PRAGMA foreign_keys = ON");
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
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

  rows(sql, ...values) {
    return this.database
      .prepare(sql)
      .all(...values)
      .map((row) => ({ ...row }));
  }

  addCandidate(overrides = {}) {
    const creatorType = overrides.creatorType ?? "UGC";
    const destination = {
      UGC: "UGC_CREATOR",
      DENTAL: "PROFESSIONAL",
      MOM_CREATOR: "TOOTHBRUSH_CREATOR",
      MATERNAL_EXPERT: "TOOTHBRUSH_CREATOR",
    }[creatorType];
    const task = this.database
      .prepare(`
        INSERT INTO creator_discovery_tasks (
          project, creator_type, countries, platform,
          target_count, status, created_at
        ) VALUES ('Electric Toothbrush', ?, 'US', ?, 10, 'completed', 1000)
      `)
      .run(
        creatorType,
        overrides.platform ?? "Instagram",
      );
    const taskId = Number(task.lastInsertRowid);
    const candidate = this.database
      .prepare(`
        INSERT INTO creator_candidates (
          discovery_task_id, name, email, country, platform,
          creator_type, destination, profile_url, source, ai_score, ai_reason,
          review_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 2000)
      `)
      .run(
        taskId,
        overrides.name ?? "Maya Creator",
        Object.hasOwn(overrides, "email")
          ? overrides.email
          : "maya@creator.com",
        overrides.country ?? "US",
        overrides.platform ?? "Instagram",
        creatorType,
        destination,
        overrides.profileUrl ?? "https://instagram.com/maya.creator/",
        overrides.source ?? "mock-instagram-provider",
        overrides.aiScore ?? 88,
        overrides.aiReason ?? "Strong UGC fit",
      );
    return { taskId, candidateId: Number(candidate.lastInsertRowid) };
  }
}

function applyMigration(database, migration) {
  const sql = readFileSync(
    new URL(`../drizzle/${migration}`, import.meta.url),
    "utf8",
  ).replaceAll("--> statement-breakpoint", "");
  database.exec(sql);
}

test("candidate insertion automatically creates a complete NEW_CREATOR approval", () => {
  const db = new MigratedDb();
  const { taskId, candidateId } = db.addCandidate();
  const [approval] = db.rows(`
    SELECT type,action,target_id,project,after_value,ai_reason,
           confidence,status
    FROM approval_queue
  `);
  const snapshot = JSON.parse(approval.after_value);

  assert.equal(approval.type, "NEW_CREATOR");
  assert.equal(approval.action, "ADD_CREATOR");
  assert.equal(approval.target_id, String(candidateId));
  assert.equal(approval.project, "Electric Toothbrush");
  assert.equal(approval.ai_reason, "Strong UGC fit");
  assert.equal(approval.confidence, "88");
  assert.equal(approval.status, "pending");
  assert.deepEqual(snapshot, {
    candidate_id: candidateId,
    name: "Maya Creator",
    email: "maya@creator.com",
    country: "US",
    platform: "Instagram",
    creator_type: "UGC",
    destination: "UGC_CREATOR",
    profile_url: "https://instagram.com/maya.creator/",
    source: "mock-instagram-provider",
    ai_score: 88,
    ai_reason: "Strong UGC fit",
    discovery_task_id: taskId,
  });
});

test("approving Discovery creates creator_profiles and retains candidate", async () => {
  const db = new MigratedDb();
  const { candidateId } = db.addCandidate();
  const approvalId = db.rows("SELECT id FROM approval_queue")[0].id;

  await approveApproval(db, approvalId, "reviewer@ranvoo.com", "Approved", 3000);

  assert.deepEqual(
    db.rows(`
      SELECT id,name,email,country,platform,creator_type,destination,profile_url,source
      FROM creator_profiles
    `),
    [
      {
        id: `candidate-${candidateId}`,
        name: "Maya Creator",
        email: "maya@creator.com",
        country: "US",
        platform: "Instagram",
        creator_type: "UGC",
        destination: "UGC_CREATOR",
        profile_url: "https://instagram.com/maya.creator/",
        source: "mock-instagram-provider",
      },
    ],
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_candidates")[0].count, 1);
  assert.equal(db.rows("SELECT status FROM approval_queue")[0].status, "approved");
});

test("rejecting Discovery only changes approval and retains candidate", async () => {
  const db = new MigratedDb();
  db.addCandidate();
  const approvalId = db.rows("SELECT id FROM approval_queue")[0].id;

  await rejectApproval(db, approvalId, "reviewer@ranvoo.com", "Not a fit", 3000);

  assert.equal(db.rows("SELECT status FROM approval_queue")[0].status, "rejected");
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_candidates")[0].count, 1);
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_profiles")[0].count, 0);
});

test("duplicate email or profile URL prevents Creator creation", async () => {
  const db = new MigratedDb();
  db.database.prepare(`
    INSERT INTO creator_profiles (
      id,name,email,profile_url,created_at,updated_at
    ) VALUES ('existing','Existing','maya@creator.com','https://other.example/profile',1,1)
  `).run();
  db.addCandidate();
  const approvalId = db.rows("SELECT id FROM approval_queue")[0].id;

  await assert.rejects(
    approveApproval(db, approvalId, "reviewer@ranvoo.com", null, 3000),
    (error) => error instanceof ApprovalReviewError && error.status === 409,
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_profiles")[0].count, 1);
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_candidates")[0].count, 1);
  assert.equal(db.rows("SELECT status FROM approval_queue")[0].status, "pending");
});

test("a candidate with no email can still be approved", async () => {
  const db = new MigratedDb();
  const { candidateId } = db.addCandidate({ email: null });
  const approvalId = db.rows("SELECT id FROM approval_queue")[0].id;

  await approveApproval(db, approvalId, "reviewer@ranvoo.com", null, 3000);

  assert.deepEqual(
    db.rows("SELECT id,email FROM creator_profiles"),
    [{ id: `candidate-${candidateId}`, email: null }],
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_candidates")[0].count, 1);
});

test("destination migration preserves and backfills existing CRM data", () => {
  const database = new DatabaseSync(":memory:");
  const migrations = readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const destinationMigrationIndex = migrations.findIndex((name) =>
    name.startsWith("0007_"),
  );
  assert.notEqual(destinationMigrationIndex, -1);
  const destinationMigration = migrations[destinationMigrationIndex];

  for (const migration of migrations.slice(0, destinationMigrationIndex)) {
    applyMigration(database, migration);
  }
  database.prepare(`
    INSERT INTO creator_profiles (
      id,name,email,creator_type,created_at,updated_at
    ) VALUES ('legacy-dental','Legacy Dentist','dentist@example.com','DENTAL',1,1)
  `).run();
  const candidate = database.prepare(`
    INSERT INTO creator_candidates (
      name,creator_type,platform,source,ai_score,ai_reason,review_status,created_at
    ) VALUES ('Legacy Mom','MOM_CREATOR','YouTube','legacy-import',75,'Legacy candidate','pending',2)
  `).run();
  const candidateId = Number(candidate.lastInsertRowid);

  applyMigration(database, destinationMigration);

  assert.deepEqual(
    database
      .prepare("SELECT id,destination FROM creator_profiles")
      .all()
      .map((row) => ({ ...row })),
    [{ id: "legacy-dental", destination: "PROFESSIONAL" }],
  );
  assert.deepEqual(
    database
      .prepare("SELECT id,destination FROM creator_candidates")
      .all()
      .map((row) => ({ ...row })),
    [{ id: candidateId, destination: "TOOTHBRUSH_CREATOR" }],
  );
  const approval = database
    .prepare("SELECT after_value FROM approval_queue WHERE target_id = ?")
    .get(String(candidateId));
  assert.equal(JSON.parse(approval.after_value).destination, "TOOTHBRUSH_CREATOR");
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM creator_profiles").get().count,
    1,
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM creator_candidates").get().count,
    1,
  );
});
