ALTER TABLE `creator_candidates` ADD `destination` text;--> statement-breakpoint
ALTER TABLE `creator_profiles` ADD `destination` text;--> statement-breakpoint

UPDATE creator_candidates
SET destination = CASE creator_type
  WHEN 'UGC' THEN 'UGC_CREATOR'
  WHEN 'DENTAL' THEN 'PROFESSIONAL'
  WHEN 'MOM_CREATOR' THEN 'TOOTHBRUSH_CREATOR'
  WHEN 'MATERNAL_EXPERT' THEN 'TOOTHBRUSH_CREATOR'
  ELSE NULL
END
WHERE destination IS NULL;--> statement-breakpoint

UPDATE creator_profiles
SET destination = CASE creator_type
  WHEN 'UGC' THEN 'UGC_CREATOR'
  WHEN 'DENTAL' THEN 'PROFESSIONAL'
  WHEN 'MOM_CREATOR' THEN 'TOOTHBRUSH_CREATOR'
  WHEN 'MATERNAL_EXPERT' THEN 'TOOTHBRUSH_CREATOR'
  ELSE NULL
END
WHERE destination IS NULL;--> statement-breakpoint

UPDATE approval_queue
SET after_value = json_set(
  after_value,
  '$.destination',
  (
    SELECT candidate.destination
    FROM creator_candidates AS candidate
    WHERE CAST(candidate.id AS TEXT) = approval_queue.target_id
  )
)
WHERE type = 'NEW_CREATOR'
  AND action = 'ADD_CREATOR'
  AND after_value IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM creator_candidates AS candidate
    WHERE CAST(candidate.id AS TEXT) = approval_queue.target_id
  );--> statement-breakpoint

DROP TRIGGER IF EXISTS creator_candidates_create_approval;--> statement-breakpoint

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
      'destination', NEW.destination,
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
