import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyCreatorProject,
  integrateAnalysisWithCrm,
} from "../lib/creator-crm.ts";

function analysis(overrides = {}) {
  return {
    email: "creator@example.com",
    creatorName: "Creator",
    category: "UGC",
    sourceTable: "UGC👖",
    targetTable: null,
    messageCount: 1,
    threadCount: 1,
    latestMessageId: "mail-1",
    latestSubject: "Paid collaboration",
    latestAt: 1,
    latestDirection: "inbound",
    latestSummary: "Let's move forward.",
    lastInboundAt: 1,
    lastOutboundAt: null,
    silenceDays: 0,
    stage: "Collaboration Agreed",
    urgency: "阻塞",
    evidence: ["最新来信明确接受合作"],
    nextAction: "Prepare next step",
    messageScenario: "确定合作",
    confidence: "高",
    proposedFields: [],
    transferEligible: true,
    ...overrides,
  };
}

class FakeDb {
  constructor({ profiles = [], statuses = [], approvals = [] } = {}) {
    this.profiles = profiles;
    this.statuses = statuses;
    this.approvals = approvals;
  }

  prepare(sql) {
    const database = this;
    let values = [];
    return {
      bind(...nextValues) {
        values = nextValues;
        return this;
      },
      async all() {
        if (!sql.includes("FROM creator_profiles")) {
          throw new Error(`Unexpected all query: ${sql}`);
        }
        const email = String(values[0]).toLowerCase();
        return {
          results: database.profiles
            .filter((profile) => profile.email?.toLowerCase() === email)
            .slice(0, 2)
            .map((profile) => ({
              id: profile.id,
              name: profile.name ?? null,
              email: profile.email ?? null,
              creator_type: profile.creatorType ?? null,
            })),
        };
      },
      async first() {
        if (sql.includes("FROM creator_project_status")) {
          const [creatorId, project] = values;
          const status = database.statuses.find(
            (item) =>
              item.creatorId === creatorId && item.project === project,
          );
          return status ? { current_status: status.currentStatus } : null;
        }
        if (sql.includes("FROM approval_queue")) {
          const [type, action, targetId, project, beforeValue, afterValue] =
            values;
          const approval = database.approvals.find(
            (item) =>
              item.type === type &&
              item.action === action &&
              item.targetId === targetId &&
              item.project === project &&
              (item.beforeValue ?? "") === (beforeValue ?? "") &&
              (item.afterValue ?? "") === (afterValue ?? "") &&
              item.status === "pending",
          );
          return approval ? { id: approval.id } : null;
        }
        throw new Error(`Unexpected first query: ${sql}`);
      },
      async run() {
        if (!sql.includes("INSERT INTO approval_queue")) {
          throw new Error(`Unexpected run query: ${sql}`);
        }
        const [
          type,
          action,
          targetId,
          project,
          beforeValue,
          afterValue,
          aiReason,
          confidence,
          createdAt,
        ] = values;
        const id = database.approvals.length + 1;
        database.approvals.push({
          id,
          type,
          action,
          targetId,
          project,
          beforeValue,
          afterValue,
          aiReason,
          confidence,
          status: "pending",
          createdAt,
        });
        return { meta: { last_row_id: id } };
      },
    };
  }
}

test("maps existing categories to the Electric Toothbrush project", () => {
  assert.deepEqual(classifyCreatorProject(analysis()), {
    project: "Electric Toothbrush",
    creatorType: "UGC",
  });
  assert.equal(
    classifyCreatorProject(analysis({ category: "牙医合作" })).creatorType,
    "DENTAL",
  );
  assert.equal(
    classifyCreatorProject(
      analysis({ category: "商业化红人", latestSummary: "Mom lifestyle" }),
    ).creatorType,
    "MOM_CREATOR",
  );
  assert.equal(
    classifyCreatorProject(
      analysis({
        category: "商业化红人",
        latestSummary: "I am a certified lactation consultant.",
      }),
    ).creatorType,
    "MATERNAL_EXPERT",
  );
});

test("does not create a profile or approval when email is unmatched", async () => {
  const db = new FakeDb();
  const result = await integrateAnalysisWithCrm(db, analysis(), 1000);

  assert.equal(result.matchStatus, "unmatched");
  assert.equal(result.approvalStatus, "not_created");
  assert.equal(db.profiles.length, 0);
  assert.equal(db.approvals.length, 0);
});

test("creates a pending status approval for a matched creator", async () => {
  const db = new FakeDb({
    profiles: [
      {
        id: "external-creator-1",
        email: "CREATOR@example.com",
        creatorType: "UGC",
      },
    ],
    statuses: [
      {
        creatorId: "external-creator-1",
        project: "Electric Toothbrush",
        currentStatus: "Awaiting Creator Reply",
      },
    ],
  });
  const result = await integrateAnalysisWithCrm(db, analysis(), 1000);

  assert.equal(result.matchStatus, "matched");
  assert.equal(result.approvalStatus, "created");
  assert.deepEqual(db.approvals[0], {
    id: 1,
    type: "STATUS_UPDATE",
    action: "UPDATE_STATUS",
    targetId: "external-creator-1",
    project: "Electric Toothbrush",
    beforeValue: "Awaiting Creator Reply",
    afterValue: "Collaboration Agreed",
    aiReason: "最新来信明确接受合作",
    confidence: "高",
    status: "pending",
    createdAt: 1000,
  });
});

test("reuses an identical pending approval", async () => {
  const db = new FakeDb({
    profiles: [{ id: "creator-1", email: "creator@example.com" }],
  });

  const first = await integrateAnalysisWithCrm(db, analysis(), 1000);
  const second = await integrateAnalysisWithCrm(db, analysis(), 2000);

  assert.equal(first.approvalStatus, "created");
  assert.equal(second.approvalStatus, "existing");
  assert.equal(second.approvalId, first.approvalId);
  assert.equal(db.approvals.length, 1);
});

test("does not enqueue an approval when the CRM status is unchanged", async () => {
  const db = new FakeDb({
    profiles: [{ id: "creator-1", email: "creator@example.com" }],
    statuses: [
      {
        creatorId: "creator-1",
        project: "Electric Toothbrush",
        currentStatus: "Collaboration Agreed",
      },
    ],
  });

  const result = await integrateAnalysisWithCrm(db, analysis(), 1000);
  assert.equal(result.approvalStatus, "not_needed");
  assert.equal(db.approvals.length, 0);
});
