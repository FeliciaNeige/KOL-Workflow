import type { CreatorThreadAnalysis } from "../creator-analysis.ts";
import type { CrmIntegrationResult } from "../creator-crm.ts";
import { buildFollowupTask, type FollowupTaskPayload } from "./task-builder.ts";

export type FollowupTaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type FollowupTaskRow = {
  id: number;
  creator_id: string;
  project: string;
  task_type: string;
  priority: string;
  status: FollowupTaskStatus;
  title: string;
  description: string;
  source_email_id: string | null;
  due_at: number;
  created_at: number;
  completed_at: number | null;
  creator_name?: string | null;
  creator_email?: string | null;
};

type RunResult = { meta?: { changes?: number; last_row_id?: number } };

export type FollowupTaskStatement = {
  bind(...values: unknown[]): FollowupTaskStatement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type FollowupTaskDatabase = {
  prepare(sql: string): FollowupTaskStatement;
};

export class FollowupTaskError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function createFollowupTask(
  db: FollowupTaskDatabase,
  task: FollowupTaskPayload,
): Promise<{ task: FollowupTaskRow; result: "created" | "existing" }> {
  const inserted = await db
    .prepare(`
      INSERT OR IGNORE INTO creator_followup_tasks (
        creator_id, project, task_type, priority, status, title,
        description, source_email_id, due_at, created_at, completed_at
      ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, NULL)
    `)
    .bind(
      task.creatorId,
      task.project,
      task.taskType,
      task.priority,
      task.title,
      task.description,
      task.sourceEmailId,
      task.dueAt,
      task.createdAt,
    )
    .run();
  const created = (inserted.meta?.changes ?? 0) > 0;
  const row = created
    ? await db
        .prepare("SELECT * FROM creator_followup_tasks WHERE id = ?")
        .bind(inserted.meta?.last_row_id)
        .first<FollowupTaskRow>()
    : await db
        .prepare(`
          SELECT *
          FROM creator_followup_tasks
          WHERE creator_id = ? AND project = ? AND task_type = ?
            AND status IN ('PENDING', 'IN_PROGRESS')
          LIMIT 1
        `)
        .bind(task.creatorId, task.project, task.taskType)
        .first<FollowupTaskRow>();
  if (!row) throw new FollowupTaskError(500, "跟进任务创建后无法读取。");
  return { task: row, result: created ? "created" : "existing" };
}

export async function createFollowupTaskFromAnalysis(
  db: FollowupTaskDatabase,
  analysis: CreatorThreadAnalysis,
  crm: CrmIntegrationResult,
  now = Date.now(),
): Promise<"created" | "existing" | "not_created"> {
  if (crm.matchStatus !== "matched" || !crm.creatorId || !crm.project) {
    return "not_created";
  }
  const payload = buildFollowupTask(
    analysis,
    crm.creatorId,
    crm.project,
    now,
  );
  if (!payload) return "not_created";
  return (await createFollowupTask(db, payload)).result;
}

export async function listPendingFollowupTasks(
  db: FollowupTaskDatabase,
): Promise<FollowupTaskRow[]> {
  const rows = await db
    .prepare(`
      SELECT task.*, profile.name AS creator_name, profile.email AS creator_email
      FROM creator_followup_tasks AS task
      JOIN creator_profiles AS profile ON profile.id = task.creator_id
      WHERE task.status = 'PENDING'
      ORDER BY
        CASE task.priority
          WHEN 'BLOCKING' THEN 0
          WHEN 'HIGH' THEN 1
          WHEN 'MEDIUM' THEN 2
          ELSE 3
        END,
        task.due_at ASC,
        task.id ASC
    `)
    .all<FollowupTaskRow>();
  return rows.results;
}

export async function completeFollowupTask(
  db: FollowupTaskDatabase,
  taskId: number,
  now = Date.now(),
): Promise<void> {
  await finishTask(db, taskId, "COMPLETED", now);
}

export async function cancelFollowupTask(
  db: FollowupTaskDatabase,
  taskId: number,
  now = Date.now(),
): Promise<void> {
  await finishTask(db, taskId, "CANCELLED", now);
}

async function finishTask(
  db: FollowupTaskDatabase,
  taskId: number,
  status: "COMPLETED" | "CANCELLED",
  now: number,
): Promise<void> {
  if (!Number.isInteger(taskId) || taskId <= 0) {
    throw new FollowupTaskError(400, "无效的跟进任务 ID。");
  }
  const result = await db
    .prepare(`
      UPDATE creator_followup_tasks
      SET status = ?, completed_at = ?
      WHERE id = ? AND status IN ('PENDING', 'IN_PROGRESS')
    `)
    .bind(status, now, taskId)
    .run();
  if (result.meta?.changes === 0) {
    const existing = await db
      .prepare("SELECT id FROM creator_followup_tasks WHERE id = ?")
      .bind(taskId)
      .first<{ id: number }>();
    throw new FollowupTaskError(
      existing ? 409 : 404,
      existing ? "跟进任务已经结束。" : "跟进任务不存在。",
    );
  }
}
