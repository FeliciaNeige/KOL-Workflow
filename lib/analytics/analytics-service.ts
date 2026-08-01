import { countDistribution, countValue, fillMetrics, percentage } from "./analytics-metrics.ts";
import type { AnalyticsCountRow, AnalyticsData, CreatorTypePerformance } from "./analytics-types.ts";

export type AnalyticsDatabase = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results?: T[] }>;
    };
  };
};

async function grouped(db: AnalyticsDatabase, sql: string) {
  return (await db.prepare(sql).bind().all<AnalyticsCountRow>()).results ?? [];
}

async function scalar(db: AnalyticsDatabase, sql: string) {
  return countValue(await db.prepare(sql).bind().first<{ count: number }>());
}

export async function getCreatorAnalytics(db: AnalyticsDatabase): Promise<AnalyticsData> {
  const [typeRows, platformRows, funnelRows, sourceRows, draftRows, sendRows, sentCount, cooperationCount, completedCount] = await Promise.all([
    db.prepare(`
      SELECT COALESCE(profile.creator_type, 'UNSPECIFIED') AS type,
             COUNT(DISTINCT profile.id) AS total_creators,
             COUNT(status.id) AS active_projects,
             SUM(CASE WHEN status.current_status = 'Completed' THEN 1 ELSE 0 END) AS completed_projects
      FROM creator_profiles AS profile
      LEFT JOIN creator_project_status AS status ON status.creator_id = profile.id
      GROUP BY COALESCE(profile.creator_type, 'UNSPECIFIED')
      ORDER BY total_creators DESC, type ASC
    `).bind().all<{ type: string; total_creators: number; active_projects: number; completed_projects: number }>(),
    grouped(db, "SELECT platform AS label, COUNT(*) AS count FROM creator_profiles GROUP BY platform ORDER BY count DESC, platform"),
    grouped(db, "SELECT current_status AS label, COUNT(*) AS count FROM creator_project_status GROUP BY current_status ORDER BY count DESC, current_status"),
    grouped(db, "SELECT source AS label, COUNT(*) AS count FROM creator_profiles GROUP BY source ORDER BY count DESC, source"),
    grouped(db, "SELECT 'DRAFT:' || status AS label, COUNT(*) AS count FROM creator_email_drafts WHERE status IN ('DRAFT','APPROVED','REJECTED') GROUP BY status"),
    grouped(db, "SELECT 'SEND:' || status AS label, COUNT(*) AS count FROM feishu_mail_send_queue WHERE status IN ('SENT','FAILED') GROUP BY status"),
    scalar(db, "SELECT COUNT(*) AS count FROM feishu_mail_send_queue WHERE status = 'SENT'"),
    scalar(db, "SELECT COUNT(*) AS count FROM creator_project_status"),
    scalar(db, "SELECT COUNT(*) AS count FROM creator_project_status WHERE current_status = 'Completed'"),
  ]);
  const creatorTypePerformance: CreatorTypePerformance[] = (typeRows.results ?? []).map((row) => ({
    type: row.type,
    totalCreators: Number(row.total_creators),
    activeProjects: Number(row.active_projects),
    completedProjects: Number(row.completed_projects),
    completionRate: percentage(Number(row.completed_projects), Number(row.active_projects)),
  }));
  const platforms = countDistribution(platformRows);
  const sources = countDistribution(sourceRows);
  const funnel = countDistribution(funnelRows);
  return {
    creatorPerformance: {
      sentCount,
      replyCount: null,
      cooperationCount,
      completedCount,
      replyRate: null,
      note: "Reply metrics are unavailable because Analytics does not read email_messages and no standalone reply-event field exists.",
    },
    platformPerformance: platforms.map((row) => ({ platform: row.label, creatorCount: row.count, percentage: row.percentage })),
    creatorTypePerformance,
    collaborationFunnel: funnel.map((row) => ({ status: row.label, count: row.count, percentage: row.percentage })),
    discoverySourcePerformance: sources.map((row) => ({ source: row.label, creatorCount: row.count, percentage: row.percentage })),
    emailPerformance: fillMetrics([...draftRows, ...sendRows], ["DRAFT:DRAFT", "DRAFT:APPROVED", "DRAFT:REJECTED", "SEND:SENT", "SEND:FAILED"]),
  };
}
