import { normalizeAndValidateEmail } from "../contact/email-validator.ts";
import type {
  CreatorDiscoveryAgent,
  RawDiscoveryCandidate,
} from "../creator-router";
import { evaluateInstagramProfile } from "./instagram-evaluator.ts";
import {
  GoogleInstagramDiscoveryProvider,
  searchInstagramProfiles,
  type InstagramDiscoveryProvider,
} from "./instagram-search.ts";

export const instagramDiscoveryAgent: CreatorDiscoveryAgent = {
  key: "instagram-provider-discovery",
  label: "Instagram Discovery Agent",
  async discover(context) {
    return createInstagramDiscoveryAgent(
      new GoogleInstagramDiscoveryProvider(),
    ).discover(context);
  },
};

export function createInstagramDiscoveryAgent(
  provider: InstagramDiscoveryProvider,
): CreatorDiscoveryAgent {
  return {
    key: `instagram:${provider.key}`,
    label: "Instagram Discovery Agent",
    async discover(context): Promise<RawDiscoveryCandidate[]> {
      const profiles = await searchInstagramProfiles(provider, context);
      return profiles.map((profile) => {
        const evaluation = evaluateInstagramProfile(
          profile,
          context.creatorType,
        );
        return {
          name: profile.name ?? profile.handle,
          email: profile.email
            ? normalizeAndValidateEmail(profile.email)
            : null,
          country: profile.country ?? null,
          platform: "Instagram",
          creatorType: evaluation.creatorType,
          profileUrl:
            profile.profileUrl ??
            `https://www.instagram.com/${profile.handle.replace(/^@/, "")}/`,
          source: profile.source || provider.key,
          aiScore: evaluation.aiScore,
          aiReason: evaluation.aiReason,
          bio: profile.bio ?? null,
        };
      });
    },
  };
}
