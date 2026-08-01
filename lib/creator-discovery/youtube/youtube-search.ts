import type {
  CreatorDiscoveryAgent,
  DiscoveryContext,
  RawDiscoveryCandidate,
} from "../creator-router";
import {
  channelIdsFromSearch,
  loadYouTubeChannels,
  type YouTubeSearchResponse,
} from "./youtube-channel.ts";
import { YouTubeClient } from "./youtube-client.ts";
import { evaluateYouTubeChannel } from "./youtube-evaluator.ts";

export const youtubeDiscoveryAgent: CreatorDiscoveryAgent = {
  key: "youtube-data-api-v3",
  label: "YouTube Discovery Agent",
  async discover(context) {
    return discoverYouTubeCreators(YouTubeClient.fromEnv(), context);
  },
};

export function createYouTubeDiscoveryAgent(
  client: YouTubeClient,
): CreatorDiscoveryAgent {
  return {
    key: "youtube-data-api-v3",
    label: "YouTube Discovery Agent",
    discover(context) {
      return discoverYouTubeCreators(client, context);
    },
  };
}

export async function discoverYouTubeCreators(
  client: YouTubeClient,
  context: DiscoveryContext,
): Promise<RawDiscoveryCandidate[]> {
  if (context.creatorType === "UGC") {
    throw new Error("YouTube discovery supports DENTAL, MOM_CREATOR, and MATERNAL_EXPERT only");
  }
  if (context.targetCount <= 0 || context.keywords.length === 0) return [];

  const channelIds = new Set<string>();
  for (const keyword of context.keywords) {
    const remaining = Math.max(1, context.targetCount - channelIds.size);
    const response = await client.get<YouTubeSearchResponse>("search", {
      part: "snippet",
      type: "channel",
      q: keyword,
      maxResults: Math.min(50, remaining),
    });
    for (const channelId of channelIdsFromSearch(response)) {
      channelIds.add(channelId);
      if (channelIds.size >= context.targetCount) break;
    }
    if (channelIds.size >= context.targetCount) break;
  }

  if (channelIds.size === 0) return [];
  const channels = await loadYouTubeChannels(client, [...channelIds]);
  return channels.map((channel) => {
    const evaluation = evaluateYouTubeChannel(channel, context.creatorType);
    return {
      name: channel.title,
      email: null,
      country: channel.country,
      platform: "YouTube",
      creatorType: evaluation.creatorType,
      profileUrl: `https://www.youtube.com/channel/${channel.id}`,
      source: "youtube-data-api-v3",
      aiScore: evaluation.aiScore,
      aiReason: evaluation.aiReason,
      bio: channel.description,
    };
  });
}
