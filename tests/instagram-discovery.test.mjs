import assert from "node:assert/strict";
import test from "node:test";
import { buildCreatorCandidate } from "../lib/creator-discovery/candidate-builder.ts";
import { createInstagramDiscoveryAgent } from "../lib/creator-discovery/instagram/instagram-agent.ts";
import { evaluateInstagramProfile } from "../lib/creator-discovery/instagram/instagram-evaluator.ts";
import { searchInstagramProfiles } from "../lib/creator-discovery/instagram/instagram-search.ts";

function context(creatorType, overrides = {}) {
  return {
    taskId: 701,
    project: "Electric Toothbrush",
    creatorType,
    countries: ["US"],
    platform: "Instagram",
    targetCount: 10,
    keywords: [`Electric Toothbrush ${creatorType} Instagram US`],
    ...overrides,
  };
}

function provider(overrides = {}) {
  return {
    key: "mock-instagram-provider",
    async keywordSearch() {
      return [];
    },
    async expandSeedCreator() {
      return [];
    },
    async googleProfileSearch() {
      return [];
    },
    ...overrides,
  };
}

test("discovers and routes an Instagram UGC creator into UGC红人", async () => {
  const mock = provider({
    async keywordSearch() {
      return [
        {
          handle: "maya.ugc",
          name: "Maya UGC",
          bio: "UGC creator making product demos and reviews",
          email: "maya@creator.com",
          country: "US",
          source: "mock-keyword-search",
          followerCount: 12000,
          engagementRate: 0.06,
        },
      ];
    },
  });
  const discoveryContext = context("UGC");
  const agent = createInstagramDiscoveryAgent(mock);
  const [result] = await agent.discover(discoveryContext);
  const candidate = buildCreatorCandidate(result, discoveryContext, agent.key, 9000);

  assert.equal(result.creatorType, "UGC");
  assert.match(result.aiReason, /route to UGC红人/);
  assert.equal(result.platform, "Instagram");
  assert.equal(candidate.discoveryTaskId, 701);
  assert.equal(candidate.creatorType, "UGC");
  assert.equal(candidate.destination, "UGC_CREATOR");
  assert.equal(candidate.source, "mock-keyword-search");
});

test("discovers and routes a Dental professional into 专业人员", async () => {
  const mock = provider({
    async keywordSearch() {
      return [
        {
          handle: "dr.lee.smiles",
          name: "Dr Lee",
          bio: "Dentist and oral health educator",
          country: "US",
          source: "mock-dental-provider",
        },
      ];
    },
  });
  const [result] = await createInstagramDiscoveryAgent(mock).discover(
    context("DENTAL"),
  );

  assert.equal(result.creatorType, "DENTAL");
  assert.match(result.aiReason, /route to 专业人员/);
  assert.equal(result.profileUrl, "https://www.instagram.com/dr.lee.smiles/");
});

test("discovers and routes a Mom Creator into 牙刷红人", async () => {
  const mock = provider({
    async googleProfileSearch() {
      return [
        {
          handle: "ava.mom.life",
          name: "Ava",
          bio: "Mom sharing parenting, toddler and family lifestyle",
          source: "mock-google-profile-search",
        },
      ];
    },
  });
  const [result] = await createInstagramDiscoveryAgent(mock).discover(
    context("MOM_CREATOR"),
  );

  assert.equal(result.creatorType, "MOM_CREATOR");
  assert.match(result.aiReason, /route to 牙刷红人/);
  assert.equal(result.source, "mock-google-profile-search");
});

test("supports Maternal Expert routing into 牙刷红人", () => {
  const evaluation = evaluateInstagramProfile(
    {
      handle: "birth.with.emma",
      bio: "Doula and lactation consultant focused on maternal health",
      source: "mock-evaluator",
    },
    "MATERNAL_EXPERT",
  );
  assert.equal(evaluation.creatorType, "MATERNAL_EXPERT");
  assert.equal(evaluation.destination, "牙刷红人");
});

test("expands keyword results through seed creators", async () => {
  const calls = [];
  const mock = provider({
    async keywordSearch() {
      calls.push("keyword");
      return [
        {
          handle: "seed.creator",
          bio: "Mom creator",
          source: "mock-keyword",
        },
      ];
    },
    async expandSeedCreator(seed) {
      calls.push(`seed:${seed.handle}`);
      return [
        {
          handle: "expanded.creator",
          bio: "Parenting creator",
          source: "mock-seed-expansion",
        },
      ];
    },
    async googleProfileSearch() {
      calls.push("google");
      return [];
    },
  });
  const results = await searchInstagramProfiles(mock, context("MOM_CREATOR"));

  assert.deepEqual(calls, ["keyword", "seed:seed.creator", "google"]);
  assert.deepEqual(
    results.map((item) => item.handle),
    ["seed.creator", "expanded.creator"],
  );
});

test("keeps email null when the provider has no verified email", async () => {
  const mock = provider({
    async keywordSearch() {
      return [
        {
          handle: "no.email.creator",
          bio: "UGC product creator",
          source: "mock-no-email",
        },
      ];
    },
  });
  const discoveryContext = context("UGC");
  const agent = createInstagramDiscoveryAgent(mock);
  const [result] = await agent.discover(discoveryContext);
  const candidate = buildCreatorCandidate(result, discoveryContext, agent.key);

  assert.equal(result.email, null);
  assert.equal(candidate.email, null);
});

test("propagates provider API failure so the discovery task can fail safely", async () => {
  const mock = provider({
    async keywordSearch() {
      throw new Error("mock Instagram provider failure");
    },
  });
  await assert.rejects(
    createInstagramDiscoveryAgent(mock).discover(context("UGC")),
    /mock Instagram provider failure/,
  );
});
