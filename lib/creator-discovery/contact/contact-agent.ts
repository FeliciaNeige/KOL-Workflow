import { extractValidEmails, selectBestEmail } from "./email-extractor.ts";
import { normalizeAndValidateEmail } from "./email-validator.ts";
import { GoogleSearchClient, type GoogleSearchResult } from "./google-search.ts";
import {
  externalWebsiteLinks,
  fetchWebsiteDocument,
  type WebsiteDocument,
} from "./website-parser.ts";
import { loadYouTubeChannels } from "../youtube/youtube-channel.ts";
import { YouTubeClient } from "../youtube/youtube-client.ts";

type CandidateRow = {
  id: number;
  name: string | null;
  email: string | null;
  platform: string | null;
  profile_url: string | null;
  source: string | null;
};

type RunResult = { meta?: { changes?: number } };

export type ContactStatement = {
  bind(...values: unknown[]): ContactStatement;
  first<T>(): Promise<T | null>;
  run(): Promise<RunResult>;
};

export type ContactDatabase = {
  prepare(sql: string): ContactStatement;
};

export type ContactAgentDependencies = {
  youtubeDescription?: (candidate: CandidateRow) => Promise<string | null>;
  channelDocument?: (candidate: CandidateRow) => Promise<WebsiteDocument | null>;
  fetchWebsite?: (url: string) => Promise<WebsiteDocument>;
  googleSearch?: (query: string) => Promise<GoogleSearchResult[]>;
};

export type ContactEnrichmentResult = {
  candidateId: number;
  status: "enriched" | "not_found" | "already_present" | "conflict";
  email: string | null;
  foundAt: "youtube_description" | "channel_links" | "website" | "google_search" | null;
};

export async function enrichCandidateContact(
  db: ContactDatabase,
  candidateId: number,
  dependencies: ContactAgentDependencies = {},
): Promise<ContactEnrichmentResult> {
  if (!Number.isInteger(candidateId) || candidateId <= 0) {
    throw new Error("Invalid creator candidate ID");
  }
  const candidate = await db
    .prepare(`
      SELECT id, name, email, platform, profile_url, source
      FROM creator_candidates
      WHERE id = ?
      LIMIT 1
    `)
    .bind(candidateId)
    .first<CandidateRow>();
  if (!candidate) throw new Error("Creator candidate not found");
  const existingEmail = candidate.email
    ? normalizeAndValidateEmail(candidate.email)
    : null;
  if (existingEmail) {
    return result(candidate.id, "already_present", existingEmail, null);
  }

  const fetchWebsite = dependencies.fetchWebsite ?? fetchWebsiteDocument;
  let channelDocument: WebsiteDocument | null = null;

  const description = await safely(() =>
    dependencies.youtubeDescription
      ? dependencies.youtubeDescription(candidate)
      : loadYouTubeDescription(candidate),
  );
  const fromDescription = bestFrom([description], description ?? "");
  if (fromDescription) {
    return saveEmail(db, candidate, fromDescription, "youtube_description");
  }

  channelDocument = await safely(() =>
    dependencies.channelDocument
      ? dependencies.channelDocument(candidate)
      : candidate.profile_url
        ? fetchWebsite(candidate.profile_url)
        : Promise.resolve(null),
  );
  const fromLinks = channelDocument
    ? bestFrom(channelDocument.links, channelDocument.links.join("\n"))
    : null;
  if (fromLinks) {
    return saveEmail(db, candidate, fromLinks, "channel_links");
  }

  const websiteLinks = channelDocument
    ? externalWebsiteLinks(channelDocument).slice(0, 5)
    : [];
  for (const link of websiteLinks) {
    const website = await safely(() => fetchWebsite(link));
    if (!website) continue;
    const email = bestFrom(
      [website.description, website.text, ...website.links],
      `${website.description}\n${website.text}`,
    );
    if (email) return saveEmail(db, candidate, email, "website");
  }

  const googleResults = await safely(() =>
    dependencies.googleSearch
      ? dependencies.googleSearch(searchQuery(candidate))
      : GoogleSearchClient.fromEnv().search(searchQuery(candidate)),
  );
  if (googleResults) {
    const snippetEmail = bestFrom(
      googleResults.flatMap((item) => [item.title, item.snippet, item.link]),
      googleResults.map((item) => item.snippet).join("\n"),
    );
    if (snippetEmail) {
      return saveEmail(db, candidate, snippetEmail, "google_search");
    }
    for (const searchResult of googleResults.slice(0, 5)) {
      const website = await safely(() => fetchWebsite(searchResult.link));
      if (!website) continue;
      const email = bestFrom(
        [website.description, website.text, ...website.links],
        `${website.description}\n${website.text}`,
      );
      if (email) return saveEmail(db, candidate, email, "google_search");
    }
  }

  return result(candidate.id, "not_found", null, null);
}

async function loadYouTubeDescription(
  candidate: CandidateRow,
): Promise<string | null> {
  if (candidate.platform?.toLowerCase() !== "youtube" || !candidate.profile_url) {
    return null;
  }
  const channelId = channelIdFromUrl(candidate.profile_url);
  if (!channelId) return null;
  const channels = await loadYouTubeChannels(YouTubeClient.fromEnv(), [channelId]);
  return channels[0]?.description ?? null;
}

async function saveEmail(
  db: ContactDatabase,
  candidate: CandidateRow,
  email: string,
  foundAt: NonNullable<ContactEnrichmentResult["foundAt"]>,
): Promise<ContactEnrichmentResult> {
  const valid = normalizeAndValidateEmail(email);
  if (!valid) return result(candidate.id, "not_found", null, null);
  const update = await db
    .prepare(`
      UPDATE creator_candidates
      SET email = ?
      WHERE id = ? AND COALESCE(email, '') = COALESCE(?, '')
    `)
    .bind(valid, candidate.id, candidate.email)
    .run();
  if (update.meta?.changes === 0) {
    return result(candidate.id, "conflict", null, null);
  }
  return result(candidate.id, "enriched", valid, foundAt);
}

function bestFrom(values: Array<string | null | undefined>, context: string) {
  return selectBestEmail(extractValidEmails(values), context);
}

function channelIdFromUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/\/channel\/([^/?#]+)/i);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function searchQuery(candidate: CandidateRow): string {
  return [candidate.name, candidate.profile_url, "business email contact"]
    .filter(Boolean)
    .join(" ");
}

async function safely<T>(operation: () => Promise<T>): Promise<T | null> {
  try {
    return await operation();
  } catch {
    return null;
  }
}

function result(
  candidateId: number,
  status: ContactEnrichmentResult["status"],
  email: string | null,
  foundAt: ContactEnrichmentResult["foundAt"],
): ContactEnrichmentResult {
  return { candidateId, status, email, foundAt };
}
