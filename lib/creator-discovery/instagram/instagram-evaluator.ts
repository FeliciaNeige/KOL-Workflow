import type { DiscoveryCreatorType } from "../creator-router";
import type { InstagramProfile } from "./instagram-search.ts";

export type InstagramDestination = "UGC红人" | "专业人员" | "牙刷红人";

export type InstagramEvaluation = {
  creatorType: DiscoveryCreatorType;
  destination: InstagramDestination;
  aiScore: number;
  aiReason: string;
};

const signals: Record<DiscoveryCreatorType, RegExp[]> = {
  UGC: [/\bugc\b/i, /content creator/i, /product demo/i, /product review/i],
  DENTAL: [/\bdentist\b/i, /\bdental\b/i, /orthodont/i, /oral health/i, /hygienist/i],
  MOM_CREATOR: [/\bmom\b/i, /motherhood/i, /parenting/i, /family lifestyle/i, /toddler/i],
  MATERNAL_EXPERT: [/maternal health/i, /lactation/i, /\bdoula\b/i, /midwi(?:fe|ves)/i, /prenatal/i],
};

const destinations: Record<DiscoveryCreatorType, InstagramDestination> = {
  UGC: "UGC红人",
  DENTAL: "专业人员",
  MOM_CREATOR: "牙刷红人",
  MATERNAL_EXPERT: "牙刷红人",
};

export function evaluateInstagramProfile(
  profile: InstagramProfile,
  requestedType: DiscoveryCreatorType,
): InstagramEvaluation {
  const text = `${profile.handle}\n${profile.name ?? ""}\n${profile.bio ?? ""}`;
  const scores = Object.entries(signals).map(([creatorType, patterns]) => ({
    creatorType: creatorType as DiscoveryCreatorType,
    matches: patterns.filter((pattern) => pattern.test(text)).length,
  }));
  scores.sort(
    (left, right) =>
      right.matches - left.matches ||
      Number(right.creatorType === requestedType) - Number(left.creatorType === requestedType),
  );
  const best = scores[0].matches > 0
    ? scores[0]
    : scores.find((item) => item.creatorType === requestedType) ?? scores[0];
  const audience = audienceScore(profile);
  const aiScore = Math.min(100, 35 + best.matches * 13 + audience);
  const destination = destinations[best.creatorType];
  return {
    creatorType: best.creatorType,
    destination,
    aiScore,
    aiReason: `Instagram evaluator: ${best.matches || 0} ${best.creatorType} relevance signal(s); route to ${destination}; source ${profile.source}.`,
  };
}

function audienceScore(profile: InstagramProfile): number {
  const followers = profile.followerCount ?? 0;
  const engagement = profile.engagementRate ?? 0;
  let score = 0;
  if (followers >= 1_000) score += 5;
  if (followers >= 10_000) score += 5;
  if (followers >= 100_000) score += 5;
  if (engagement >= 0.02) score += 5;
  if (engagement >= 0.05) score += 5;
  return score;
}
