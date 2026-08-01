INSERT INTO approval_queue (
  type, action, target_id, project, before_value, after_value,
  ai_reason, confidence, status, created_at
)
SELECT
  'NEW_CREATOR',
  'ADD_CREATOR',
  CAST(candidate.id AS TEXT),
  'Electric Toothbrush',
  NULL,
  json_object(
    'candidate_id', candidate.id,
    'name', candidate.name,
    'email', candidate.email,
    'country', candidate.country,
    'platform', candidate.platform,
    'creator_type', candidate.creator_type,
    'profile_url', candidate.profile_url,
    'source', candidate.source,
    'ai_score', candidate.ai_score,
    'ai_reason', candidate.ai_reason,
    'discovery_task_id', candidate.discovery_task_id
  ),
  candidate.ai_reason,
  CAST(COALESCE(candidate.ai_score, 0) AS TEXT),
  'pending',
  candidate.created_at
FROM creator_candidates AS candidate
WHERE NOT EXISTS (
  SELECT 1
  FROM approval_queue AS approval
  WHERE approval.type = 'NEW_CREATOR'
    AND approval.action = 'ADD_CREATOR'
    AND approval.target_id = CAST(candidate.id AS TEXT)
);--> statement-breakpoint

CREATE TRIGGER creator_candidates_create_approval
AFTER INSERT ON creator_candidates
BEGIN
  INSERT INTO approval_queue (
    type, action, target_id, project, before_value, after_value,
    ai_reason, confidence, status, created_at
  ) VALUES (
    'NEW_CREATOR',
    'ADD_CREATOR',
    CAST(NEW.id AS TEXT),
    'Electric Toothbrush',
    NULL,
    json_object(
      'candidate_id', NEW.id,
      'name', NEW.name,
      'email', NEW.email,
      'country', NEW.country,
      'platform', NEW.platform,
      'creator_type', NEW.creator_type,
      'profile_url', NEW.profile_url,
      'source', NEW.source,
      'ai_score', NEW.ai_score,
      'ai_reason', NEW.ai_reason,
      'discovery_task_id', NEW.discovery_task_id
    ),
    NEW.ai_reason,
    CAST(COALESCE(NEW.ai_score, 0) AS TEXT),
    'pending',
    NEW.created_at
  );
END;
