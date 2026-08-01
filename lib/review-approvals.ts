export const SUPPORTED_APPROVAL_TYPES = [
  "STATUS_UPDATE",
  "NEW_CREATOR",
  "CREATOR_EDIT",
] as const;

type ApprovalType = (typeof SUPPORTED_APPROVAL_TYPES)[number];

type ApprovalRow = {
  id: number;
  type: string;
  action: string | null;
  target_id: string;
  project: string;
  before_value: string | null;
  after_value: string | null;
  ai_reason: string | null;
  confidence: string | null;
  status: string;
};

type ProjectStatusRow = {
  current_status: string;
};

type CreatorProfileRow = Record<string, unknown> & { id: string };

type CreatorCandidateRow = {
  id: number;
  name: string | null;
  email: string | null;
  country: string | null;
  platform: string | null;
  creator_type: string | null;
  destination: string | null;
  profile_url: string | null;
  source: string | null;
};

type RunResult = { meta?: { last_row_id?: number; changes?: number } };

export type ReviewStatement = {
  bind(...values: unknown[]): ReviewStatement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type ReviewDatabase = {
  prepare(sql: string): ReviewStatement;
  batch<T extends ReviewStatement[]>(statements: T): Promise<unknown>;
};

export class ApprovalReviewError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function approveApproval(
  db: ReviewDatabase,
  approvalId: number,
  reviewer: string,
  reviewNote: string | null,
  now = Date.now(),
): Promise<{ id: number; status: "approved"; type: ApprovalType }> {
  const approval = await pendingApproval(db, approvalId);
  if (!SUPPORTED_APPROVAL_TYPES.includes(approval.type as ApprovalType)) {
    throw new ApprovalReviewError(400, `不支持的审批类型：${approval.type}`);
  }

  switch (approval.type as ApprovalType) {
    case "STATUS_UPDATE":
      await approveStatusUpdate(db, approval, reviewer, reviewNote, now);
      break;
    case "NEW_CREATOR":
      await approveNewCreator(db, approval, reviewer, reviewNote, now);
      break;
    case "CREATOR_EDIT":
      await approveCreatorEdit(db, approval, reviewer, reviewNote, now);
      break;
  }

  return {
    id: approval.id,
    status: "approved",
    type: approval.type as ApprovalType,
  };
}

export async function rejectApproval(
  db: ReviewDatabase,
  approvalId: number,
  reviewer: string,
  reviewNote: string | null,
  now = Date.now(),
): Promise<{ id: number; status: "rejected" }> {
  await pendingApproval(db, approvalId);
  const result = await db
    .prepare(`
      UPDATE approval_queue
      SET status = 'rejected', review_note = ?, reviewed_at = ?, reviewed_by = ?
      WHERE id = ? AND status = 'pending'
    `)
    .bind(reviewNote, now, reviewer, approvalId)
    .run();
  if (result.meta?.changes === 0) {
    throw new ApprovalReviewError(409, "该审批已被其他审核人处理。");
  }
  return { id: approvalId, status: "rejected" };
}

async function approveStatusUpdate(
  db: ReviewDatabase,
  approval: ApprovalRow,
  reviewer: string,
  reviewNote: string | null,
  now: number,
): Promise<void> {
  if (approval.action !== "UPDATE_STATUS" || !approval.after_value) {
    throw new ApprovalReviewError(400, "状态更新审批缺少有效 action 或目标状态。");
  }
  const current = await db
    .prepare(`
      SELECT current_status
      FROM creator_project_status
      WHERE creator_id = ? AND project = ?
      LIMIT 1
    `)
    .bind(approval.target_id, approval.project)
    .first<ProjectStatusRow>();
  const currentValue = current?.current_status ?? null;
  if (currentValue !== approval.before_value) {
    throw new ApprovalReviewError(
      409,
      "Creator 当前状态已变化，请重新生成审批后再审核。",
    );
  }

  const statusStatement = current
    ? db
        .prepare(`
          UPDATE creator_project_status
          SET current_status = ?, updated_at = ?
          WHERE creator_id = ? AND project = ?
        `)
        .bind(approval.after_value, now, approval.target_id, approval.project)
    : db
        .prepare(`
          INSERT INTO creator_project_status (
            creator_id, project, current_status, last_email_id, updated_at
          ) VALUES (?, ?, ?, NULL, ?)
        `)
        .bind(approval.target_id, approval.project, approval.after_value, now);

  await db.batch([
    statusStatement,
    db
      .prepare(`
        INSERT INTO creator_status_history (
          creator_id, project, old_status, new_status, reason, email_id, created_at
        ) VALUES (?, ?, ?, ?, ?, NULL, ?)
      `)
      .bind(
        approval.target_id,
        approval.project,
        approval.before_value,
        approval.after_value,
        approval.ai_reason,
        now,
      ),
    approvedStatement(db, approval.id, reviewer, reviewNote, now),
  ]);
}

async function approveNewCreator(
  db: ReviewDatabase,
  approval: ApprovalRow,
  reviewer: string,
  reviewNote: string | null,
  now: number,
): Promise<void> {
  if (approval.action === "ADD_CREATOR") {
    await approveDiscoveryCandidate(db, approval, reviewer, reviewNote, now);
    return;
  }
  if (approval.action !== "CREATE_CREATOR") {
    throw new ApprovalReviewError(400, "新 Creator 审批包含不支持的 action。");
  }
  const payload = profilePayload(approval.after_value);
  const creatorId = stringValue(payload.id) ?? approval.target_id;
  if (!creatorId) {
    throw new ApprovalReviewError(400, "新 Creator 审批缺少 Creator ID。");
  }
  const existing = await db
    .prepare("SELECT id FROM creator_profiles WHERE id = ? LIMIT 1")
    .bind(creatorId)
    .first<{ id: string }>();
  if (existing) {
    throw new ApprovalReviewError(409, "Creator ID 已存在，不能重复创建。");
  }

  await db.batch([
    db
      .prepare(`
        INSERT INTO creator_profiles (
          id, name, email, country, platform, creator_type, destination,
          profile_url, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        creatorId,
        nullableString(payload.name),
        nullableString(payload.email),
        nullableString(payload.country),
        nullableString(payload.platform),
        nullableString(payload.creator_type ?? payload.creatorType),
        nullableString(payload.destination),
        nullableString(payload.profile_url ?? payload.profileUrl),
        nullableString(payload.source),
        now,
        now,
      ),
    approvedStatement(db, approval.id, reviewer, reviewNote, now),
  ]);
}

async function approveDiscoveryCandidate(
  db: ReviewDatabase,
  approval: ApprovalRow,
  reviewer: string,
  reviewNote: string | null,
  now: number,
): Promise<void> {
  const candidateId = Number(approval.target_id);
  if (!Number.isInteger(candidateId) || candidateId <= 0) {
    throw new ApprovalReviewError(400, "Discovery 审批缺少有效 candidate ID。");
  }
  const candidate = await db
    .prepare(`
      SELECT id, name, email, country, platform, creator_type, destination,
             profile_url, source
      FROM creator_candidates
      WHERE id = ?
      LIMIT 1
    `)
    .bind(candidateId)
    .first<CreatorCandidateRow>();
  if (!candidate) {
    throw new ApprovalReviewError(404, "待审核的 Creator candidate 不存在。");
  }

  const creatorId = `candidate-${candidate.id}`;
  const duplicate = await db
    .prepare(`
      SELECT id
      FROM creator_profiles
      WHERE id = ?
         OR (? IS NOT NULL AND email = ? COLLATE NOCASE)
         OR (? IS NOT NULL AND profile_url = ? COLLATE NOCASE)
      LIMIT 1
    `)
    .bind(
      creatorId,
      candidate.email,
      candidate.email,
      candidate.profile_url,
      candidate.profile_url,
    )
    .first<{ id: string }>();
  if (duplicate) {
    throw new ApprovalReviewError(
      409,
      `Creator 已存在（${duplicate.id}），不能重复创建。`,
    );
  }

  await db.batch([
    db
      .prepare(`
        INSERT INTO creator_profiles (
          id, name, email, country, platform, creator_type, destination,
          profile_url, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        creatorId,
        candidate.name,
        candidate.email,
        candidate.country,
        candidate.platform,
        candidate.creator_type,
        candidate.destination,
        candidate.profile_url,
        candidate.source,
        now,
        now,
      ),
    approvedStatement(db, approval.id, reviewer, reviewNote, now),
  ]);
}

async function approveCreatorEdit(
  db: ReviewDatabase,
  approval: ApprovalRow,
  reviewer: string,
  reviewNote: string | null,
  now: number,
): Promise<void> {
  const existing = await db
    .prepare("SELECT * FROM creator_profiles WHERE id = ? LIMIT 1")
    .bind(approval.target_id)
    .first<CreatorProfileRow>();
  if (!existing) {
    throw new ApprovalReviewError(404, "待编辑的 Creator 不存在。");
  }
  const before = approval.before_value
    ? profilePayload(approval.before_value)
    : {};
  assertBeforeValues(existing, before);
  const changes = profileChanges(profilePayload(approval.after_value));
  if (changes.length === 0) {
    throw new ApprovalReviewError(400, "Creator 编辑审批没有可应用的字段。");
  }

  const assignments = changes.map(([column]) => `${column} = ?`).join(", ");
  await db.batch([
    db
      .prepare(`
        UPDATE creator_profiles
        SET ${assignments}, updated_at = ?
        WHERE id = ?
      `)
      .bind(...changes.map(([, value]) => value), now, approval.target_id),
    approvedStatement(db, approval.id, reviewer, reviewNote, now),
  ]);
}

async function pendingApproval(
  db: ReviewDatabase,
  approvalId: number,
): Promise<ApprovalRow> {
  if (!Number.isInteger(approvalId) || approvalId <= 0) {
    throw new ApprovalReviewError(400, "无效的审批 ID。");
  }
  const approval = await db
    .prepare(`
      SELECT id, type, action, target_id, project, before_value,
             after_value, ai_reason, confidence, status
      FROM approval_queue
      WHERE id = ?
      LIMIT 1
    `)
    .bind(approvalId)
    .first<ApprovalRow>();
  if (!approval) throw new ApprovalReviewError(404, "审批不存在。");
  if (approval.status !== "pending") {
    throw new ApprovalReviewError(409, "该审批已经处理，不能重复审核。");
  }
  return approval;
}

function approvedStatement(
  db: ReviewDatabase,
  approvalId: number,
  reviewer: string,
  reviewNote: string | null,
  now: number,
): ReviewStatement {
  return db
    .prepare(`
      UPDATE approval_queue
      SET status = 'approved', review_note = ?, reviewed_at = ?, reviewed_by = ?
      WHERE id = ? AND status = 'pending'
    `)
    .bind(reviewNote, now, reviewer, approvalId);
}

const editableColumns: Record<string, string> = {
  name: "name",
  email: "email",
  country: "country",
  platform: "platform",
  creator_type: "creator_type",
  creatorType: "creator_type",
  destination: "destination",
  profile_url: "profile_url",
  profileUrl: "profile_url",
  source: "source",
};

function profileChanges(payload: Record<string, unknown>) {
  const byColumn = new Map<string, string | null>();
  for (const [key, column] of Object.entries(editableColumns)) {
    if (Object.hasOwn(payload, key)) {
      byColumn.set(column, nullableString(payload[key]));
    }
  }
  return [...byColumn.entries()];
}

function assertBeforeValues(
  existing: CreatorProfileRow,
  before: Record<string, unknown>,
): void {
  for (const [column, expected] of profileChanges(before)) {
    if ((existing[column] ?? null) !== expected) {
      throw new ApprovalReviewError(
        409,
        `Creator 字段 ${column} 已变化，请重新生成审批。`,
      );
    }
  }
}

function profilePayload(value: string | null): Record<string, unknown> {
  if (!value) throw new ApprovalReviewError(400, "审批缺少变更内容。");
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
      throw new Error("invalid payload");
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new ApprovalReviewError(400, "Creator 审批内容必须是有效 JSON 对象。");
  }
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function nullableString(value: unknown): string | null {
  if (value === null) return null;
  return stringValue(value);
}
