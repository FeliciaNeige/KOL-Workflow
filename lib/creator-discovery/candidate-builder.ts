import { findCandidateEmail } from "./contact-finder.ts";
import { destinationForCreatorType } from "./creator-router.ts";
import type {
  DiscoveryContext,
  RawDiscoveryCandidate,
} from "./creator-router";

export type CreatorCandidateRecord = {
  name: string | null;
  email: string | null;
  country: string | null;
  platform: string;
  creatorType: DiscoveryContext["creatorType"];
  destination: ReturnType<typeof destinationForCreatorType>;
  profileUrl: string | null;
  source: string;
  aiScore: number;
  aiReason: string;
  discoveryTaskId: number;
  createdAt: number;
};

export function buildCreatorCandidate(
  raw: RawDiscoveryCandidate,
  context: DiscoveryContext,
  agentSource: string,
  now = Date.now(),
): CreatorCandidateRecord {
  const email = findCandidateEmail(raw);
  const profileUrl = stringValue(raw.profileUrl ?? raw.profile_url);
  const country =
    stringValue(raw.country) ??
    (context.countries.length === 1 ? context.countries[0] : null);
  const aiScore = clampScore(raw.aiScore ?? raw.ai_score);
  const aiReason =
    stringValue(raw.aiReason ?? raw.ai_reason) ??
    candidateReason({ email, profileUrl, country, agentSource });
  const evaluatedCreatorType = raw.creatorType ?? raw.creator_type;
  const creatorType = isCreatorType(evaluatedCreatorType)
    ? evaluatedCreatorType
    : context.creatorType;

  return {
    name: stringValue(raw.name),
    email,
    country,
    platform: stringValue(raw.platform) ?? context.platform,
    creatorType,
    destination: destinationForCreatorType(creatorType),
    profileUrl,
    source: stringValue(raw.source) ?? agentSource,
    aiScore,
    aiReason,
    discoveryTaskId: context.taskId,
    createdAt: now,
  };
}

function isCreatorType(
  value: unknown,
): value is DiscoveryContext["creatorType"] {
  return (
    value === "UGC" ||
    value === "DENTAL" ||
    value === "MOM_CREATOR" ||
    value === "MATERNAL_EXPERT"
  );
}

function clampScore(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function candidateReason(input: {
  email: string | null;
  profileUrl: string | null;
  country: string | null;
  agentSource: string;
}): string {
  const evidence = [
    input.profileUrl ? "profile URL available" : null,
    input.email ? "contact email available" : null,
    input.country ? `country ${input.country}` : null,
  ].filter(Boolean);
  return `${input.agentSource}: ${evidence.join(", ") || "candidate requires enrichment"}`;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
