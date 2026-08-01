import type {
  InstagramDiscoveryProvider,
  InstagramProfile,
  InstagramSearchInput,
} from "./instagram-search.ts";

export async function expandInstagramSeedCreators(
  provider: InstagramDiscoveryProvider,
  seeds: InstagramProfile[],
  input: Omit<InstagramSearchInput, "query">,
  maxSeeds = 5,
): Promise<InstagramProfile[]> {
  const expanded: InstagramProfile[] = [];
  const seen = new Set<string>();
  for (const seed of seeds.slice(0, Math.max(0, maxSeeds))) {
    const key = seed.handle.trim().replace(/^@/, "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    expanded.push(...(await provider.expandSeedCreator(seed, input)));
  }
  return expanded;
}
