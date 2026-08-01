import { createFollowupTask, type FollowupTaskDatabase } from "../followup-task/task-service.ts";
import { buildScheduledTask } from "./scheduler-builder.ts";
import { isSchedulerRuleDue, schedulerRuleForStatus } from "./scheduler-rules.ts";

type SchedulerRow = {
  creator_id: string;
  project: string;
  current_status: string;
  status_updated_at: number;
  creator_name: string | null;
};

export type SchedulerRunResult = { created: number; skipped: number; errors: number };

export async function runFollowupScheduler(
  db: FollowupTaskDatabase,
  now = Date.now(),
): Promise<SchedulerRunResult> {
  const rows = await db.prepare(`
    SELECT status.creator_id, status.project, status.current_status,
           status.updated_at AS status_updated_at, profile.name AS creator_name
    FROM creator_project_status AS status
    JOIN creator_profiles AS profile ON profile.id = status.creator_id
    ORDER BY status.id ASC
  `).all<SchedulerRow>();

  const result: SchedulerRunResult = { created: 0, skipped: 0, errors: 0 };
  for (const row of rows.results) {
    try {
      const rule = schedulerRuleForStatus(row.current_status);
      if (!rule) {
        result.skipped += 1;
        continue;
      }
      const completed = rule.requireNoCompletedTaskSinceStatus
        ? await db.prepare(`
            SELECT MAX(completed_at) AS completed_at
            FROM creator_followup_tasks
            WHERE creator_id = ? AND project = ? AND task_type = ?
              AND status = 'COMPLETED'
          `).bind(row.creator_id, row.project, rule.taskType).first<{ completed_at: number | null }>()
        : null;
      if (!isSchedulerRuleDue(rule, row.status_updated_at, completed?.completed_at ?? null, now)) {
        result.skipped += 1;
        continue;
      }
      const created = await createFollowupTask(db, buildScheduledTask({
        creatorId: row.creator_id,
        project: row.project,
        rule,
        now,
      }));
      if (created.result === "created") result.created += 1;
      else result.skipped += 1;
    } catch {
      result.errors += 1;
    }
  }
  return result;
}
