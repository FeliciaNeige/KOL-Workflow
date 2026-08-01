import { extractValidEmails, selectBestEmail } from "../contact/email-extractor.ts";
import { GoogleSearchClient, type GoogleSearchResult } from "../contact/google-search.ts";
import type { DiscoveryContext } from "../creator-router";
import { expandInstagramSeedCreators } from "./instagram-seed-expander.ts";

export type InstagramProfile = {
  handle: string;
  name?: string | null;
  bio?: string | null;
  email?: string | null;
  country?: string | null;
  profileUrl?: string | null;
  source: string;
  followerCount?: number | null;
  engagementRate?: number | null;
};

export type InstagramSearchInput = {
  query: string;
  creatorType: DiscoveryContext["creatorType"];
  countries: string[];
  limit: number;
};

export interface InstagramDiscoveryProvider {
  key: string;
  keywordSearch(input: InstagramSearchInput): Promise<InstagramProfile[]>;
  expandSeedCreator(
    seed: InstagramProfile,
    input: Omit<InstagramSearchInput, "query">,
  ): Promise<InstagramProfile[]>;
  googleProfileSearch(input: InstagramSearchInput): Promise<InstagramProfile[]>;
}

export async function searchInstagramProfiles(
  provider: InstagramDiscoveryProvider,
  context: DiscoveryContext,
): Promise<InstagramProfile[]> {
  if (context.platform.trim().toLowerCase() !== "instagram") {
    throw new Error("Instagram Discovery Agent only supports Instagram tasks");
  }
  const limit = Math.max(1, context.targetCount);
  const keywordResults: InstagramProfile[] = [];
  for (const keyword of context.keywords) {
    keywordResults.push(
      ...(await provider.keywordSearch({
        query: keyword,
        creatorType: context.creatorType,
        countries: context.countries,
        limit,
      })),
    );
  }

  const seedResults = await expandInstagramSeedCreators(provider, keywordResults, {
    creatorType: context.creatorType,
    countries: context.countries,
    limit,
  });
  const googleResults: InstagramProfile[] = [];
  for (const keyword of context.keywords) {
    googleResults.push(
      ...(await provider.googleProfileSearch({
        query: keyword,
        creatorType: context.creatorType,
        countries: context.countries,
        limit,
      })),
    );
  }
  return deduplicateProfiles([
    ...keywordResults,
    ...seedResults,
    ...googleResults,
  ]);
}

export class GoogleInstagramDiscoveryProvider
  implements InstagramDiscoveryProvider
{
  key = "google-instagram-profile-discovery";
  private google: GoogleSearchClient;

  constructor(google: GoogleSearchClient = GoogleSearchClient.fromEnv()) {
    this.google = google;
  }

  async keywordSearch(input: InstagramSearchInput): Promise<InstagramProfile[]> {
    return this.search(`site:instagram.com ${input.query}`, input.limit);
  }

  async expandSeedCreator(
    seed: InstagramProfile,
    input: Omit<InstagramSearchInput, "query">,
  ): Promise<InstagramProfile[]> {
    return this.search(
      `site:instagram.com similar to @${seed.handle} ${input.creatorType}`,
      input.limit,
    );
  }

  async googleProfileSearch(
    input: InstagramSearchInput,
  ): Promise<InstagramProfile[]> {
    return this.search(
      `site:instagram.com ${input.query} creator profile`,
      input.limit,
    );
  }

  private async search(query: string, limit: number): Promise<InstagramProfile[]> {
    const results = await this.google.search(query, Math.min(10, limit));
    return results
      .map((result) => profileFromGoogleResult(result, this.key))
      .filter((profile): profile is InstagramProfile => profile !== null);
  }
}

function profileFromGoogleResult(
  result: GoogleSearchResult,
  source: string,
): InstagramProfile | null {
  let url: URL;
  try {
    url = new URL(result.link);
  } catch {
    return null;
  }
  if (!/(?:^|\.)instagram\.com$/i.test(url.hostname)) return null;
  const handle = url.pathname.split("/").filter(Boolean)[0];
  if (!handle || /^(?:p|reel|reels|stories|explore|accounts)$/i.test(handle)) {
    return null;
  }
  const context = `${result.title}\n${result.snippet}`;
  const emails = extractValidEmails([context]);
  return {
    handle: handle.replace(/^@/, ""),
    name: result.title.replace(/\s*[-|·].*Instagram.*$/i, "").trim() || null,
    bio: result.snippet,
    email: selectBestEmail(emails, context),
    profileUrl: `https://www.instagram.com/${handle.replace(/^@/, "")}/`,
    source,
  };
}

function deduplicateProfiles(profiles: InstagramProfile[]): InstagramProfile[] {
  const byIdentity = new Map<string, InstagramProfile>();
  for (const profile of profiles) {
    const key = normalizeIdentity(profile);
    if (!key) continue;
    const existing = byIdentity.get(key);
    byIdentity.set(key, existing ? mergeProfiles(existing, profile) : profile);
  }
  return [...byIdentity.values()];
}

function normalizeIdentity(profile: InstagramProfile): string | null {
  const handle = profile.handle.trim().replace(/^@/, "").toLowerCase();
  if (handle) return `handle:${handle}`;
  if (profile.profileUrl) return `url:${profile.profileUrl.toLowerCase()}`;
  return null;
}

function mergeProfiles(
  current: InstagramProfile,
  incoming: InstagramProfile,
): InstagramProfile {
  return {
    ...current,
    name: current.name ?? incoming.name,
    bio: current.bio ?? incoming.bio,
    email: current.email ?? incoming.email,
    country: current.country ?? incoming.country,
    profileUrl: current.profileUrl ?? incoming.profileUrl,
    followerCount: current.followerCount ?? incoming.followerCount,
    engagementRate: current.engagementRate ?? incoming.engagementRate,
  };
}
