import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { getDashboardData } from "../lib/dashboard/dashboard-service.ts";
import { distribution, shanghaiDayRange } from "../lib/dashboard/dashboard-metrics.ts";

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async first() { return this.db.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.values) }; }
}

class DashboardDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    for (const migration of readdirSync(new URL("../drizzle/", import.meta.url)).filter((name) => name.endsWith(".sql")).sort()) {
      this.database.exec(readFileSync(new URL(`../drizzle/${migration}`, import.meta.url), "utf8").replaceAll("--> statement-breakpoint", ""));
    }
  }
  prepare(sql) { return new Statement(this.database, sql); }
}

test("dashboard aggregates only existing business tables", async () => {
  const db = new DashboardDb();
  const now = Date.UTC(2026, 7, 2, 4);
  db.database.exec(`
    INSERT INTO creator_profiles(id,name,platform,creator_type,destination,created_at,updated_at) VALUES
      ('c1','A','Instagram','UGC','UGC_CREATOR',1,1),
      ('c2','B','YouTube','DENTAL','PROFESSIONAL',1,1);
    INSERT INTO creator_project_status(creator_id,project,current_status,updated_at) VALUES
      ('c1','Electric Toothbrush','Draft Received',1),
      ('c2','Electric Toothbrush','Address Pending',1);
    INSERT INTO creator_followup_tasks(creator_id,project,task_type,priority,status,title,description,due_at,created_at) VALUES
      ('c1','Electric Toothbrush','REVIEW_DRAFT','BLOCKING','PENDING','a','a',${now},1),
      ('c2','Electric Toothbrush','CONFIRM_ADDRESS','HIGH','IN_PROGRESS','b','b',${now},1);
    INSERT INTO approval_queue(type,target_id,project,status,created_at) VALUES('STATUS_UPDATE','c1','Electric Toothbrush','pending',1);
    INSERT INTO feishu_sync_queue(entity_type,entity_id,operation,payload_json,status,created_at) VALUES('CREATOR_PROFILE','c1','CREATE','{}','PENDING',1);
  `);
  const result = await getDashboardData(db, now);
  assert.deepEqual(result.overview, { totalCreators: 2, activeCollaborations: 2, pendingTasks: 2, pendingApprovals: 1, pendingSync: 3 });
  assert.equal(result.tasks.today, 2);
  assert.deepEqual(result.tasks.byPriority.map(({ label, count }) => [label, count]), [["BLOCKING", 1], ["HIGH", 1]]);
  assert.deepEqual(result.collaborationStages.map(({ label }) => label), ["Address Pending", "Draft Received"]);
});

test("distribution calculates percentages without business classification", () => {
  assert.deepEqual(distribution([{ label: "A", count: 1 }, { label: null, count: 3 }]), [
    { label: "A", count: 1, percentage: 25 },
    { label: "UNSPECIFIED", count: 3, percentage: 75 },
  ]);
});

test("today boundary is based on Asia Shanghai", () => {
  const range = shanghaiDayRange(Date.UTC(2026, 7, 1, 17));
  assert.equal(range.start, Date.UTC(2026, 7, 1, 16));
  assert.equal(range.end, Date.UTC(2026, 7, 2, 16));
});
