import {
  getReviewDb,
  requireReviewer,
  reviewErrorResponse,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await requireReviewer();
    const approvals = await getReviewDb()
      .prepare(`
        SELECT
          q.id, q.type, q.action, q.target_id, q.project,
          q.before_value, q.after_value, q.ai_reason, q.confidence,
          q.status, q.created_at,
          p.name AS creator_name, p.email AS creator_email,
          candidate.name AS candidate_name,
          candidate.email AS candidate_email,
          candidate.country AS candidate_country,
          candidate.platform AS candidate_platform,
          candidate.creator_type AS candidate_creator_type,
          candidate.destination AS candidate_destination,
          candidate.profile_url AS candidate_profile_url,
          candidate.source AS candidate_source,
          candidate.ai_score AS candidate_ai_score,
          candidate.ai_reason AS candidate_ai_reason,
          candidate.discovery_task_id AS candidate_discovery_task_id
        FROM approval_queue q
        LEFT JOIN creator_profiles p ON p.id = q.target_id
        LEFT JOIN creator_candidates AS candidate
          ON q.type = 'NEW_CREATOR'
         AND q.action = 'ADD_CREATOR'
         AND CAST(candidate.id AS TEXT) = q.target_id
        WHERE q.status = 'pending'
        ORDER BY q.created_at ASC, q.id ASC
      `)
      .all();
    return Response.json(
      { items: approvals.results },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return reviewErrorResponse(error);
  }
}
