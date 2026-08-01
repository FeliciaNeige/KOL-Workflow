import type { CreatorThreadAnalysis } from "./creator-analysis";

export const ELECTRIC_TOOTHBRUSH_PROJECT = "Electric Toothbrush";
export const STATUS_UPDATE_APPROVAL_TYPE = "STATUS_UPDATE";
export const UPDATE_STATUS_ACTION = "UPDATE_STATUS";

export type ProjectCreatorType =
  | "UGC"
  | "DENTAL"
  | "MOM_CREATOR"
  | "MATERNAL_EXPERT";

export type ProjectClassification = {
  project: typeof ELECTRIC_TOOTHBRUSH_PROJECT;
  creatorType: ProjectCreatorType;
};

export type CreatorProfileMatch = {
  id: string;
  name: string | null;
  email: string | null;
  creatorType: string | null;
};

export type CrmIntegrationResult = {
  matchStatus: "matched" | "unmatched" | "duplicate";
  creatorId: string | null;
  profileCreatorType: string | null;
  project: string | null;
  classifiedCreatorType: ProjectCreatorType | null;
  currentStatus: string | null;
  approvalId: number | null;
  approvalStatus: "created" | "existing" | "not_needed" | "not_created";
};

type D1RunResult = {
  meta?: { last_row_id?: number };
};

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<D1RunResult>;
};

type CrmDatabase = {
  prepare(sql: string): D1Statement;
};

type ProjectStatusRow = {
  current_status: string;
};

type ApprovalRow = {
  id: number;
};

export function classifyCreatorProject(
  analysis: CreatorThreadAnalysis,
): ProjectClassification | null {
  if (analysis.category === "UGC") {
    return {
      project: ELECTRIC_TOOTHBRUSH_PROJECT,
      creatorType: "UGC",
    };
  }
  if (analysis.category === "牙医合作") {
    return {
      project: ELECTRIC_TOOTHBRUSH_PROJECT,
      creatorType: "DENTAL",
    };
  }
  if (analysis.category === "商业化红人") {
    return {
      project: ELECTRIC_TOOTHBRUSH_PROJECT,
      creatorType: isMaternalExpert(analysis)
        ? "MATERNAL_EXPERT"
        : "MOM_CREATOR",
    };
  }
  return null;
}

export async function integrateAnalysisWithCrm(
  db: CrmDatabase,
  analysis: CreatorThreadAnalysis,
  now = Date.now(),
): Promise<CrmIntegrationResult> {
  const classification = classifyCreatorProject(analysis);
  if (!classification) {
    return emptyResult("unmatched");
  }

  const matches = await db
    .prepare(`
      SELECT id, name, email, creator_type
      FROM creator_profiles
      WHERE email = ? COLLATE NOCASE
      LIMIT 2
    `)
    .bind(analysis.email)
    .all<{
      id: string;
      name: string | null;
      email: string | null;
      creator_type: string | null;
    }>();

  if (matches.results.length === 0) {
    return {
      ...emptyResult("unmatched"),
      project: classification.project,
      classifiedCreatorType: classification.creatorType,
    };
  }
  if (matches.results.length > 1) {
    return {
      ...emptyResult("duplicate"),
      project: classification.project,
      classifiedCreatorType: classification.creatorType,
    };
  }

  const profile: CreatorProfileMatch = {
    id: matches.results[0].id,
    name: matches.results[0].name,
    email: matches.results[0].email,
    creatorType: matches.results[0].creator_type,
  };
  const projectStatus = await db
    .prepare(`
      SELECT current_status
      FROM creator_project_status
      WHERE creator_id = ? AND project = ?
      LIMIT 1
    `)
    .bind(profile.id, classification.project)
    .first<ProjectStatusRow>();
  const beforeValue = projectStatus?.current_status ?? null;

  if (beforeValue === analysis.stage) {
    return matchedResult(
      profile,
      classification,
      beforeValue,
      null,
      "not_needed",
    );
  }

  const existingApproval = await db
    .prepare(`
      SELECT id
      FROM approval_queue
      WHERE type = ?
        AND action = ?
        AND target_id = ?
        AND project = ?
        AND COALESCE(before_value, '') = COALESCE(?, '')
        AND COALESCE(after_value, '') = COALESCE(?, '')
        AND status = 'pending'
      LIMIT 1
    `)
    .bind(
      STATUS_UPDATE_APPROVAL_TYPE,
      UPDATE_STATUS_ACTION,
      profile.id,
      classification.project,
      beforeValue,
      analysis.stage,
    )
    .first<ApprovalRow>();

  if (existingApproval) {
    return matchedResult(
      profile,
      classification,
      beforeValue,
      existingApproval.id,
      "existing",
    );
  }

  const inserted = await db
    .prepare(`
      INSERT INTO approval_queue (
        type, action, target_id, project, before_value, after_value,
        ai_reason, confidence, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .bind(
      STATUS_UPDATE_APPROVAL_TYPE,
      UPDATE_STATUS_ACTION,
      profile.id,
      classification.project,
      beforeValue,
      analysis.stage,
      analysis.evidence.join("\n"),
      analysis.confidence,
      now,
    )
    .run();

  return matchedResult(
    profile,
    classification,
    beforeValue,
    inserted.meta?.last_row_id ?? null,
    "created",
  );
}

function isMaternalExpert(analysis: CreatorThreadAnalysis): boolean {
  const context = `${analysis.latestSubject}\n${analysis.latestSummary}`;
  return /maternal expert|maternal health|doula|midwi(?:fe|ves)|lactation|ob-?gyn|pediatrician|therapist|nutritionist|healthcare professional/i.test(
    context,
  );
}

function matchedResult(
  profile: CreatorProfileMatch,
  classification: ProjectClassification,
  currentStatus: string | null,
  approvalId: number | null,
  approvalStatus: CrmIntegrationResult["approvalStatus"],
): CrmIntegrationResult {
  return {
    matchStatus: "matched",
    creatorId: profile.id,
    profileCreatorType: profile.creatorType,
    project: classification.project,
    classifiedCreatorType: classification.creatorType,
    currentStatus,
    approvalId,
    approvalStatus,
  };
}

function emptyResult(
  matchStatus: "unmatched" | "duplicate",
): CrmIntegrationResult {
  return {
    matchStatus,
    creatorId: null,
    profileCreatorType: null,
    project: null,
    classifiedCreatorType: null,
    currentStatus: null,
    approvalId: null,
    approvalStatus: "not_created",
  };
}
