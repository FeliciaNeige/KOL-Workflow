import type { DiscoveryCreatorType } from "../creator-router";
import type { YouTubeChannel } from "./youtube-channel.ts";

export type YouTubeEvaluation = {
  creatorType: "DENTAL" | "MOM_CREATOR" | "MATERNAL_EXPERT";
  aiScore: number;
  aiReason: string;
};

const signals: Record<YouTubeEvaluation["creatorType"], RegExp[]> = {
  DENTAL: [
    /\bdentist\b/i,
    /\bdental\b/i,
    /orthodont/i,
    /oral health/i,
    /dental hygien/i,
  ],
  MOM_CREATOR: [
    /\bmom\b/i,
    /\bmother(?:hood)?\b/i,
    /parenting/i,
    /family lifestyle/i,
    /\btoddler\b/i,
    /kids? routine/i,
  ],
  MATERNAL_EXPERT: [
    /maternal health/i,
    /lactation/i,
    /\bdoula\b/i,
    /midwi(?:fe|ves)/i,
    /ob-?gyn/i,
    /prenatal/i,
    /perinatal/i,
    /childbirth educator/i,
  ],
};

export function evaluateYouTubeChannel(
  channel: YouTubeChannel,
  requestedType: DiscoveryCreatorType,
): YouTubeEvaluation {
  if (requestedType === "UGC") {
    throw new Error("YouTube evaluator does not support UGC discovery");
  }
  const text = `${channel.title}\n${channel.description}`;
  const matches = Object.entries(signals).map(([creatorType, patterns]) => ({
    creatorType: creatorType as YouTubeEvaluation["creatorType"],
    matched: patterns.filter((pattern) => pattern.test(text)).length,
  }));
  const requested = matches.find((item) => item.creatorType === requestedType);
  matches.sort(
    (left, right) =>
      right.matched - left.matched ||
      Number(right.creatorType === requestedType) -
        Number(left.creatorType === requestedType),
  );
  const classification =
    matches[0].matched > 0 ? matches[0] : (requested ?? matches[0]);
  const audienceScore = audienceQualityScore(channel);
  const aiScore = Math.min(
    100,
    35 + classification.matched * 12 + audienceScore,
  );
  const audience = channel.subscriberCount
    ? `${channel.subscriberCount.toLocaleString("en-US")} subscribers`
    : "subscriber count unavailable";
  const signalReason = classification.matched
    ? `${classification.matched} ${classification.creatorType} relevance signal(s)`
    : `no strong text signal; retained requested type ${requestedType}`;

  return {
    creatorType: classification.creatorType,
    aiScore,
    aiReason: `YouTube evaluator: ${signalReason}; ${audience}.`,
  };
}

function audienceQualityScore(channel: YouTubeChannel): number {
  const subscribers = channel.subscriberCount ?? 0;
  const videos = channel.videoCount ?? 0;
  let score = 0;
  if (subscribers >= 1_000) score += 5;
  if (subscribers >= 10_000) score += 5;
  if (subscribers >= 100_000) score += 5;
  if (videos >= 10) score += 3;
  return score;
}
