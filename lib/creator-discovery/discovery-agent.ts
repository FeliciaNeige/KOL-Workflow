import { buildCreatorCandidate } from "./candidate-builder.ts";
import {
  expandDiscoveryKeywords,
  parseTaskCountries,
} from "./keyword-expander.ts";
import {
  isDiscoveryCreatorType,
  routeCreatorAgent,
  type DiscoveryAgentOverrides,
  type DiscoveryContext,
} from "./creator-router.ts";

type DiscoveryTaskRow = {
  id: number;
  project: string;
  creator_type: string;
  countries: string;
  platform: string;
  target_count: number;
  status: string;
};

type RunResult = { meta?: { changes?: number } };

export type DiscoveryStatement = {
  bind(...values: unknown[]): DiscoveryStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type DiscoveryDatabase = {
  prepare(sql: string): DiscoveryStatement;
  batch<T extends DiscoveryStatement[]>(statements: T): Promise<unknown>;
};

export type DiscoveryRunResult = {
  taskId: number;
  agent: string;
  status: "completed";
  discovered: number;
  inserted: number;
  keywords: string[];
};

export async function runDiscoveryTask(
  db: DiscoveryDatabase,
  taskId: number,
  overrides: DiscoveryAgentOverrides = {},
  now = Date.now(),
): Promise<DiscoveryRunResult> {
  if (!Number.isInteger(taskId) || taskId <= 0) {
    throw new Error("Invalid discovery task ID");
  }
  const task = await db
    .prepare(`
      SELECT id, project, creator_type, countries, platform,
             target_count, status
      FROM creator_discovery_tasks
      WHERE id = ?
      LIMIT 1
    `)
    .bind(taskId)
    .first<DiscoveryTaskRow>();
  if (!task) throw new Error("Discovery task not found");
  if (task.status !== "pending") {
    throw new Error(`Discovery task is not pending: ${task.status}`);
  }
  if (!isDiscoveryCreatorType(task.creator_type)) {
    throw new Error(`Unsupported discovery creator_type: ${task.creator_type}`);
  }

  const claimed = await db
    .prepare(`
      UPDATE creator_discovery_tasks
      SET status = 'running'
      WHERE id = ? AND status = 'pending'
    `)
    .bind(task.id)
    .run();
  if (claimed.meta?.changes === 0) {
    throw new Error("Discovery task was claimed by another worker");
  }

  try {
    const countries = parseTaskCountries(task.countries);
    const context: DiscoveryContext = {
      taskId: task.id,
      project: task.project,
      creatorType: task.creator_type,
      countries,
      platform: task.platform,
      targetCount: Math.max(0, task.target_count),
      keywords: [],
    };
    context.keywords = expandDiscoveryKeywords(context);
    const agent = routeCreatorAgent(
      context.creatorType,
      overrides,
      context.platform,
    );
    const rawCandidates = await agent.discover(context);
    const candidates = rawCandidates.map((raw) =>
      buildCreatorCandidate(raw, context, agent.key, now),
    );

    await db.batch([
      ...candidates.map((candidate) =>
        db
          .prepare(`
            INSERT INTO creator_candidates (
              discovery_task_id, name, email, country, platform,
              creator_type, destination, profile_url, source, ai_score, ai_reason,
              review_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
          `)
          .bind(
            candidate.discoveryTaskId,
            candidate.name,
            candidate.email,
            candidate.country,
            candidate.platform,
            candidate.creatorType,
            candidate.destination,
            candidate.profileUrl,
            candidate.source,
            candidate.aiScore,
            candidate.aiReason,
            candidate.createdAt,
          ),
      ),
      db
        .prepare(`
          UPDATE creator_discovery_tasks
          SET status = 'completed'
          WHERE id = ? AND status = 'running'
        `)
        .bind(task.id),
    ]);

    return {
      taskId: task.id,
      agent: agent.key,
      status: "completed",
      discovered: rawCandidates.length,
      inserted: candidates.length,
      keywords: context.keywords,
    };
  } catch (error) {
    await db
      .prepare(`
        UPDATE creator_discovery_tasks
        SET status = 'failed'
        WHERE id = ? AND status = 'running'
      `)
      .bind(task.id)
      .run();
    throw error;
  }
}
