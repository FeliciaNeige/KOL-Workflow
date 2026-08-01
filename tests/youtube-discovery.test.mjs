import assert from "node:assert/strict";
import test from "node:test";
import { buildCreatorCandidate } from "../lib/creator-discovery/candidate-builder.ts";
import { expandDiscoveryKeywords } from "../lib/creator-discovery/keyword-expander.ts";
import {
  YouTubeApiError,
  YouTubeClient,
} from "../lib/creator-discovery/youtube/youtube-client.ts";
import { evaluateYouTubeChannel } from "../lib/creator-discovery/youtube/youtube-evaluator.ts";
import {
  createYouTubeDiscoveryAgent,
  discoverYouTubeCreators,
} from "../lib/creator-discovery/youtube/youtube-search.ts";

function context(overrides = {}) {
  const base = {
    taskId: 91,
    project: "Electric Toothbrush",
    creatorType: "DENTAL",
    countries: ["US"],
    platform: "YouTube",
    targetCount: 3,
    keywords: [],
    ...overrides,
  };
  base.keywords = expandDiscoveryKeywords(base).slice(0, 1);
  return base;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("uses mocked YouTube search and channel APIs, then evaluates all three creator types", async () => {
  const requests = [];
  const mockFetch = async (input) => {
    const url = new URL(String(input));
    requests.push(url);
    assert.equal(url.searchParams.get("key"), "test-key");
    if (url.pathname.endsWith("/search")) {
      assert.equal(url.searchParams.get("part"), "snippet");
      assert.equal(url.searchParams.get("type"), "channel");
      assert.match(url.searchParams.get("q"), /Electric Toothbrush/);
      return jsonResponse({
        items: [
          { id: { channelId: "dental-channel" } },
          { id: { channelId: "mom-channel" } },
          { id: { channelId: "maternal-channel" } },
        ],
      });
    }
    if (url.pathname.endsWith("/channels")) {
      assert.equal(
        url.searchParams.get("part"),
        "snippet,statistics,brandingSettings",
      );
      return jsonResponse({
        items: [
          {
            id: "dental-channel",
            snippet: {
              title: "Dr Lee Dental Education",
              description: "Dentist sharing oral health and dental hygiene advice.",
              country: "US",
            },
            statistics: {
              subscriberCount: "12000",
              viewCount: "300000",
              videoCount: "45",
            },
          },
          {
            id: "mom-channel",
            snippet: {
              title: "Everyday Mom Life",
              description: "Parenting, toddler routines and family lifestyle.",
              country: "CA",
            },
            statistics: {
              subscriberCount: "50000",
              viewCount: "1000000",
              videoCount: "100",
            },
          },
          {
            id: "maternal-channel",
            snippet: {
              title: "The Lactation Consultant",
              description: "Maternal health, prenatal and childbirth education.",
              country: "GB",
            },
            statistics: {
              subscriberCount: "8000",
              viewCount: "200000",
              videoCount: "30",
            },
          },
        ],
      });
    }
    throw new Error(`Unexpected YouTube URL: ${url}`);
  };
  const client = new YouTubeClient("test-key", mockFetch);
  const agent = createYouTubeDiscoveryAgent(client);
  const discoveryContext = context();
  const results = await agent.discover(discoveryContext);

  assert.equal(requests.length, 2);
  assert.deepEqual(
    results.map((item) => item.creatorType),
    ["DENTAL", "MOM_CREATOR", "MATERNAL_EXPERT"],
  );
  assert.ok(results.every((item) => item.aiScore > 0));
  assert.ok(results.every((item) => item.aiReason.includes("YouTube evaluator")));
  assert.ok(results.every((item) => item.email === null));

  const candidates = results.map((item) =>
    buildCreatorCandidate(item, discoveryContext, agent.key, 5000),
  );
  assert.ok(candidates.every((item) => item.discoveryTaskId === 91));
  assert.ok(candidates.every((item) => item.platform === "YouTube"));
  assert.ok(candidates.every((item) => item.email === null));
  assert.deepEqual(
    candidates.map((item) => item.creatorType),
    ["DENTAL", "MOM_CREATOR", "MATERNAL_EXPERT"],
  );
  assert.deepEqual(
    candidates.map((item) => item.destination),
    ["PROFESSIONAL", "TOOTHBRUSH_CREATOR", "TOOTHBRUSH_CREATOR"],
  );
});

test("returns no candidates when the mocked YouTube search has no results", async () => {
  const client = new YouTubeClient("test-key", async () =>
    jsonResponse({ items: [] }),
  );
  const results = await discoverYouTubeCreators(client, context());
  assert.deepEqual(results, []);
});

test("surfaces a structured error when the mocked YouTube API fails", async () => {
  const client = new YouTubeClient("test-key", async () =>
    jsonResponse(
      {
        error: {
          code: 403,
          message: "Quota exceeded",
          errors: [{ reason: "quotaExceeded" }],
        },
      },
      403,
    ),
  );
  await assert.rejects(
    discoverYouTubeCreators(client, context()),
    (error) =>
      error instanceof YouTubeApiError &&
      error.status === 403 &&
      error.reason === "quotaExceeded" &&
      error.message === "Quota exceeded",
  );
});

test("evaluator classifies DENTAL, MOM_CREATOR, and MATERNAL_EXPERT", () => {
  const fixtures = [
    ["DENTAL", "Dental hygienist and oral health educator"],
    ["MOM_CREATOR", "Mom sharing parenting and toddler routines"],
    ["MATERNAL_EXPERT", "Doula and lactation consultant"],
  ];
  for (const [expected, description] of fixtures) {
    const evaluation = evaluateYouTubeChannel(
      {
        id: expected,
        title: expected,
        description,
        customUrl: null,
        country: "US",
        subscriberCount: 1000,
        viewCount: 10000,
        videoCount: 20,
      },
      "DENTAL",
    );
    assert.equal(evaluation.creatorType, expected);
    assert.ok(evaluation.aiScore >= 0 && evaluation.aiScore <= 100);
    assert.ok(evaluation.aiReason.length > 0);
  }
});
