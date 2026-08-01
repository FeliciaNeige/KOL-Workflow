import { instagramDiscoveryAgent } from "./instagram/instagram-agent.ts";
import { youtubeDiscoveryAgent } from "./youtube/youtube-search.ts";

export type DiscoveryCreatorType =
  | "UGC"
  | "DENTAL"
  | "MOM_CREATOR"
  | "MATERNAL_EXPERT";

export type CreatorDestination =
  | "UGC_CREATOR"
  | "TOOTHBRUSH_CREATOR"
  | "PROFESSIONAL";

export function destinationForCreatorType(
  creatorType: DiscoveryCreatorType,
): CreatorDestination {
  switch (creatorType) {
    case "UGC":
      return "UGC_CREATOR";
    case "DENTAL":
      return "PROFESSIONAL";
    case "MOM_CREATOR":
    case "MATERNAL_EXPERT":
      return "TOOTHBRUSH_CREATOR";
  }
}

export type RawDiscoveryCandidate = {
  name?: string | null;
  email?: string | null;
  country?: string | null;
  platform?: string | null;
  profileUrl?: string | null;
  profile_url?: string | null;
  source?: string | null;
  aiScore?: number | null;
  ai_score?: number | null;
  aiReason?: string | null;
  ai_reason?: string | null;
  creatorType?: DiscoveryCreatorType | null;
  creator_type?: DiscoveryCreatorType | null;
  bio?: string | null;
  contactText?: string | null;
  websiteText?: string | null;
};

export type DiscoveryContext = {
  taskId: number;
  project: string;
  creatorType: DiscoveryCreatorType;
  countries: string[];
  platform: string;
  targetCount: number;
  keywords: string[];
};

export type CreatorDiscoveryAgent = {
  key: string;
  label: string;
  discover(context: DiscoveryContext): Promise<RawDiscoveryCandidate[]>;
};

export type DiscoveryAgentOverrides = Partial<
  Record<DiscoveryCreatorType, CreatorDiscoveryAgent>
>;

const defaultAgents: Record<DiscoveryCreatorType, CreatorDiscoveryAgent> = {
  UGC: instagramDiscoveryAgent,
  DENTAL: youtubeDiscoveryAgent,
  MOM_CREATOR: youtubeDiscoveryAgent,
  MATERNAL_EXPERT: youtubeDiscoveryAgent,
};

export function routeCreatorAgent(
  creatorType: string,
  overrides: DiscoveryAgentOverrides = {},
  platform?: string,
): CreatorDiscoveryAgent {
  if (!isDiscoveryCreatorType(creatorType)) {
    throw new Error(`Unsupported discovery creator_type: ${creatorType}`);
  }
  if (overrides[creatorType]) return overrides[creatorType];
  if (platform?.trim().toLowerCase() === "instagram") {
    return instagramDiscoveryAgent;
  }
  return defaultAgents[creatorType];
}

export function isDiscoveryCreatorType(
  value: string,
): value is DiscoveryCreatorType {
  return Object.hasOwn(defaultAgents, value);
}
