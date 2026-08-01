import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  approveEmailDraft,
  generateDraftForTask,
  listDraftsForReview,
  rejectEmailDraft,
} from "../lib/feishu-mail-draft/draft-agent.ts";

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

class DraftDb {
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
    this.database.prepare(`
      INSERT INTO creator_profiles (
        id,name,email,creator_type,destination,created_at,updated_at
      ) VALUES ('creator-1','Maya Collins','maya@example.com','UGC','UGC_CREATOR',1,1)
    `).run();
    this.addMessage({
      id: "mail-1",
      threadId: "feishu-thread-1",
      subject: "Paid UGC collaboration",
      direction: "outbound",
      body: "We would love to discuss a collaboration.",
      sentAt: 100,
    });
    this.addMessage({
      id: "mail-2",
      threadId: "feishu-thread-1",
      subject: "Re: Paid UGC collaboration",
      direction: "inbound",
      body: "My price is $500. Contract, tracking, launch date, and code are not agreed.",
      sentAt: 200,
    });
    this.addMessage({
      id: "unrelated-mail",
      threadId: "other-thread",
      subject: "Unrelated subject",
      direction: "inbound",
      body: "Unrelated content",
      sentAt: 300,
    });
  }

  prepare(sql) {
    return new StatementAdapter(this.database, sql);
  }

  addMessage({ id, threadId, subject, direction, body, sentAt }) {
    this.database.prepare(`
      INSERT INTO email_messages (
        message_id,thread_id,subject,sender_email,recipients_json,sent_at,
        body_text,labels_json,direction,imported_at,updated_at
      ) VALUES (?, ?, ?, 'maya@example.com', '[]', ?, ?, '[]', ?, ?, ?)
    `).run(id, threadId, subject, sentAt, body, direction, sentAt, sentAt);
  }

  addTask(taskType = "FOLLOW_UP_CREATOR_REPLY", sourceEmailId = "mail-2") {
    const result = this.database.prepare(`
      INSERT INTO creator_followup_tasks (
        creator_id,project,task_type,priority,status,title,description,
        source_email_id,due_at,created_at
      ) VALUES (
        'creator-1','Electric Toothbrush',?,'MEDIUM','PENDING',
        'Follow up','Follow up based on the existing thread.',?,1000,1000
      )
    `).run(taskType, sourceEmailId);
    return Number(result.lastInsertRowid);
  }

  rows(sql, ...values) {
    return this.database
      .prepare(sql)
      .all(...values)
      .map((row) => ({ ...row }));
  }
}

test("generates and saves an English draft from a follow-up task", async () => {
  const db = new DraftDb();
  const taskId = db.addTask();

  const draft = await generateDraftForTask(db, taskId, 2000);

  assert.equal(draft.creator_id, "creator-1");
  assert.equal(draft.source_task_id, taskId);
  assert.equal(draft.feishu_thread_id, "feishu-thread-1");
  assert.equal(draft.subject, "Re: Paid UGC collaboration");
  assert.match(draft.body, /^Hi Maya,/);
  assert.match(draft.body, /Thank you for your latest message/);
  assert.match(draft.body, /Best,\nFelicia$/);
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.sent_at, null);
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_email_drafts")[0].count, 1);
});

test("reads only the source Feishu Mail thread context", async () => {
  const db = new DraftDb();
  const taskId = db.addTask();
  const draft = await generateDraftForTask(db, taskId, 2000);

  assert.match(draft.ai_reason, /Used 2 Feishu Mail thread message\(s\)/);
  assert.match(draft.ai_reason, /latest message mail-2 was inbound/);
  assert.doesNotMatch(draft.subject, /Unrelated/);
  assert.doesNotMatch(draft.body, /Unrelated/);
});

test("does not invent restricted commercial, contract, logistics, or posting terms", async () => {
  const db = new DraftDb();
  const taskId = db.addTask();
  const draft = await generateDraftForTask(db, taskId, 2000);
  const content = `${draft.subject}\n${draft.body}`;

  assert.doesNotMatch(content, /\$500|contract|tracking|launch date|discount|promo code/i);
  assert.doesNotMatch(content, /guaranteed|clinically proven|will arrive|will be paid/i);
});

test("returns the saved active draft instead of creating a duplicate", async () => {
  const db = new DraftDb();
  const taskId = db.addTask();
  const first = await generateDraftForTask(db, taskId, 2000);
  const second = await generateDraftForTask(db, taskId, 3000);

  assert.equal(second.id, first.id);
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_email_drafts")[0].count, 1);
});

test("approves and rejects drafts without sending Feishu Mail", async () => {
  const db = new DraftDb();
  const approvedTask = db.addTask("FOLLOW_UP_CREATOR_REPLY");
  const rejectedTask = db.addTask("CONFIRM_ADDRESS");
  const approved = await generateDraftForTask(db, approvedTask, 2000);
  const rejected = await generateDraftForTask(db, rejectedTask, 2100);
  const emailCountBefore = db.rows("SELECT COUNT(*) AS count FROM email_messages")[0].count;

  await approveEmailDraft(db, approved.id, "reviewer@ranvoo.com", 3000);
  await rejectEmailDraft(db, rejected.id, "reviewer@ranvoo.com", 3100);

  assert.deepEqual(
    db.rows(`
      SELECT status,reviewed_at,reviewed_by,sent_at
      FROM creator_email_drafts
      ORDER BY id
    `),
    [
      {
        status: "APPROVED",
        reviewed_at: 3000,
        reviewed_by: "reviewer@ranvoo.com",
        sent_at: null,
      },
      {
        status: "REJECTED",
        reviewed_at: 3100,
        reviewed_by: "reviewer@ranvoo.com",
        sent_at: null,
      },
    ],
  );
  assert.deepEqual(await listDraftsForReview(db), []);
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM email_messages")[0].count, emailCountBefore);
});
