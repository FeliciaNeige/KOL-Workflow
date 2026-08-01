import { countOf, distribution, shanghaiDayRange } from "./dashboard-metrics.ts";
import type { DashboardCountRow, DashboardData } from "./dashboard-types.ts";

export type DashboardDatabase = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

async function count(db: DashboardDatabase, sql: string, ...values: unknown[]) {
  return countOf(await db.prepare(sql).bind(...values).first<{ count: number }>());
}

async function grouped(db: DashboardDatabase, sql: string, ...values: unknown[]) {
  const result = await db.prepare(sql).bind(...values).all<DashboardCountRow>();
  return distribution(result.results ?? []);
}

export async function getDashboardData(
  db: DashboardDatabase,
  now = Date.now(),
): Promise<DashboardData> {
  const { start, end } = shanghaiDayRange(now);
  const [
    totalCreators, activeCollaborations, pendingTasks, pendingApprovals, pendingSync,
    todayTasks, priorities, stages, creatorTypes, destinations, platforms,
    drafts, sends, approvalTypes, syncStatus,
  ] = await Promise.all([
    count(db, "SELECT COUNT(*) AS count FROM creator_profiles"),
    count(db, "SELECT COUNT(*) AS count FROM creator_project_status"),
    count(db, "SELECT COUNT(*) AS count FROM creator_followup_tasks WHERE status IN ('PENDING','IN_PROGRESS')"),
    count(db, "SELECT COUNT(*) AS count FROM approval_queue WHERE LOWER(status) = 'pending'"),
    count(db, "SELECT COUNT(*) AS count FROM feishu_sync_queue WHERE status = 'PENDING'"),
    count(db, "SELECT COUNT(*) AS count FROM creator_followup_tasks WHERE status IN ('PENDING','IN_PROGRESS') AND due_at >= ? AND due_at < ?", start, end),
    grouped(db, "SELECT priority AS label, COUNT(*) AS count FROM creator_followup_tasks WHERE status IN ('PENDING','IN_PROGRESS') GROUP BY priority ORDER BY CASE priority WHEN 'BLOCKING' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 WHEN 'LOW' THEN 4 ELSE 5 END"),
    grouped(db, "SELECT current_status AS label, COUNT(*) AS count FROM creator_project_status GROUP BY current_status ORDER BY count DESC, current_status"),
    grouped(db, "SELECT creator_type AS label, COUNT(*) AS count FROM creator_profiles GROUP BY creator_type ORDER BY count DESC, creator_type"),
    grouped(db, "SELECT destination AS label, COUNT(*) AS count FROM creator_profiles GROUP BY destination ORDER BY count DESC, destination"),
    grouped(db, "SELECT platform AS label, COUNT(*) AS count FROM creator_profiles GROUP BY platform ORDER BY count DESC, platform"),
    grouped(db, "SELECT status AS label, COUNT(*) AS count FROM creator_email_drafts GROUP BY status ORDER BY count DESC, status"),
    grouped(db, "SELECT status AS label, COUNT(*) AS count FROM feishu_mail_send_queue GROUP BY status ORDER BY count DESC, status"),
    grouped(db, "SELECT type AS label, COUNT(*) AS count FROM approval_queue WHERE LOWER(status) = 'pending' GROUP BY type ORDER BY count DESC, type"),
    grouped(db, "SELECT status AS label, COUNT(*) AS count FROM feishu_sync_queue GROUP BY status ORDER BY count DESC, status"),
  ]);
  return {
    overview: { totalCreators, activeCollaborations, pendingTasks, pendingApprovals, pendingSync },
    tasks: { today: todayTasks, pending: pendingTasks, byPriority: priorities },
    collaborationStages: stages,
    creatorTypes,
    destinations,
    platforms,
    emailPerformance: { drafts, sends },
    approvals: { pending: pendingApprovals, byType: approvalTypes },
    syncStatus,
    generatedAt: now,
  };
}
