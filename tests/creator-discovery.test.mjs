import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { buildCreatorCandidate } from "../lib/creator-discovery/candidate-builder.ts";
import { findCandidateEmail } from "../lib/creator-discovery/contact-finder.ts";
import { runDiscoveryTask } from "../lib/creator-discovery/discovery-agent.ts";
import {
  expandDiscoveryKeywords,
  parseTaskCountries,
} from "../lib/creator-discovery/keyword-expander.ts";
import { routeCreatorAgent } from "../lib/creator-discovery/creator-router.ts";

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
    return this.execute();
  }

  execute() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

class DiscoveryDb {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(`
      CREATE TABLE creator_profiles (
        id TEXT PRIMARY KEY NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE creator_discovery_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        project TEXT NOT NULL,
        creator_type TEXT NOT NULL,
        countries TEXT NOT NULL,
        platform TEXT NOT NULL,
        target_count INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      );
      CREATE TABLE creator_candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        discovery_task_id INTEGER REFERENCES creator_discovery_tasks(id),
        name TEXT,
        email TEXT,
        country TEXT,
        platform TEXT,
        creator_type TEXT,
        destination TEXT,
        profile_url TEXT,
        source TEXT,
        ai_score INTEGER,
        ai_reason TEXT,
        review_status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      );
    `);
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
}

test("routes default discovery agents by creator type", () => {
  const expected = {
    UGC: "instagram-provider-discovery",
    DENTAL: "youtube-data-api-v3",
    MOM_CREATOR: "youtube-data-api-v3",
    MATERNAL_EXPERT: "youtube-data-api-v3",
  };
  for (const [creatorType, key] of Object.entries(expected)) {
    const agent = routeCreatorAgent(creatorType);
    assert.equal(agent.key, key);
  }
  assert.equal(
    routeCreatorAgent("DENTAL", {}, "Instagram").key,
    "instagram-provider-discovery",
  );
});

test("expands keywords across countries and parses task country formats", () => {
  assert.deepEqual(parseTaskCountries('["US", "CA", "US"]'), ["US", "CA"]);
  assert.deepEqual(parseTaskCountries("US, UK;CA"), ["US", "UK", "CA"]);
  const keywords = expandDiscoveryKeywords({
    project: "Electric Toothbrush",
    creatorType: "DENTAL",
    countries: ["US", "CA"],
    platform: "Instagram",
  });
  assert.equal(keywords.length, 6);
  assert.ok(keywords.includes("Electric Toothbrush dentist Instagram US"));
});

test("builds a complete candidate and finds contact email from public text", () => {
  const raw = {
    name: "Dr. Maya",
    bio: "Dental educator — partnerships: MAYA@EXAMPLE.COM",
    profileUrl: "https://example.com/maya",
    aiScore: 107,
  };
  assert.equal(findCandidateEmail(raw), "maya@example.com");
  assert.deepEqual(
    buildCreatorCandidate(
      raw,
      {
        taskId: 8,
        project: "Electric Toothbrush",
        creatorType: "DENTAL",
        countries: ["US"],
        platform: "Instagram",
        targetCount: 20,
        keywords: [],
      },
      "dental-test-agent",
      1000,
    ),
    {
      name: "Dr. Maya",
      email: "maya@example.com",
      country: "US",
      platform: "Instagram",
      creatorType: "DENTAL",
      destination: "PROFESSIONAL",
      profileUrl: "https://example.com/maya",
      source: "dental-test-agent",
      aiScore: 100,
      aiReason:
        "dental-test-agent: profile URL available, contact email available, country US",
      discoveryTaskId: 8,
      createdAt: 1000,
    },
  );
});

test("reads a task and writes every accepted result only to creator_candidates", async () => {
  const db = new DiscoveryDb();
  const task = db.database
    .prepare(`
      INSERT INTO creator_discovery_tasks (
        project, creator_type, countries, platform,
        target_count, status, created_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(
      "Electric Toothbrush",
      "MOM_CREATOR",
      '["US"]',
      "Instagram",
      1,
      1,
    );
  const taskId = Number(task.lastInsertRowid);
  let receivedContext;
  const result = await runDiscoveryTask(
    db,
    taskId,
    {
      MOM_CREATOR: {
        key: "mom-test-agent",
        label: "Mom Test Agent",
        async discover(context) {
          receivedContext = context;
          return [
            {
              name: "Ava Mom",
              contactText: "hello@avamom.example",
              profile_url: "https://instagram.com/avamom",
              source: "manual-research-fixture",
              ai_score: 88,
              ai_reason: "Strong parenting and self-care fit",
            },
            { name: "Second result" },
          ];
        },
      },
    },
    2000,
  );

  assert.equal(receivedContext.taskId, taskId);
  assert.ok(receivedContext.keywords.length > 0);
  assert.deepEqual(result, {
    taskId,
    agent: "mom-test-agent",
    status: "completed",
    discovered: 2,
    inserted: 2,
    keywords: receivedContext.keywords,
  });
  assert.deepEqual(
    db.rows(`
      SELECT discovery_task_id,name,email,country,platform,creator_type,
             destination,profile_url,source,ai_score,ai_reason,review_status,created_at
      FROM creator_candidates
    `),
    [
      {
        discovery_task_id: taskId,
        name: "Ava Mom",
        email: "hello@avamom.example",
        country: "US",
        platform: "Instagram",
        creator_type: "MOM_CREATOR",
        destination: "TOOTHBRUSH_CREATOR",
        profile_url: "https://instagram.com/avamom",
        source: "manual-research-fixture",
        ai_score: 88,
        ai_reason: "Strong parenting and self-care fit",
        review_status: "pending",
        created_at: 2000,
      },
      {
        discovery_task_id: taskId,
        name: "Second result",
        email: null,
        country: "US",
        platform: "Instagram",
        creator_type: "MOM_CREATOR",
        destination: "TOOTHBRUSH_CREATOR",
        profile_url: null,
        source: "mom-test-agent",
        ai_score: 0,
        ai_reason: "mom-test-agent: country US",
        review_status: "pending",
        created_at: 2000,
      },
    ],
  );
  assert.equal(
    db.rows("SELECT status FROM creator_discovery_tasks")[0].status,
    "completed",
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_profiles")[0].count, 0);
});

test("marks a claimed task failed when an injected agent fails", async () => {
  const db = new DiscoveryDb();
  const task = db.database
    .prepare(`
      INSERT INTO creator_discovery_tasks (
        project, creator_type, countries, platform,
        target_count, status, created_at
      ) VALUES ('Electric Toothbrush','UGC','US','Instagram',5,'pending',1)
    `)
    .run();
  const taskId = Number(task.lastInsertRowid);

  await assert.rejects(
    runDiscoveryTask(db, taskId, {
      UGC: {
        key: "failing-test-agent",
        label: "Failing Test Agent",
        async discover() {
          throw new Error("fixture failure");
        },
      },
    }),
    /fixture failure/,
  );
  assert.equal(
    db.rows("SELECT status FROM creator_discovery_tasks")[0].status,
    "failed",
  );
  assert.equal(db.rows("SELECT COUNT(*) AS count FROM creator_candidates")[0].count, 0);
});
