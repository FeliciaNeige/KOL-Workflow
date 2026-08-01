import type { RawDiscoveryCandidate } from "./creator-router";

const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function findCandidateEmail(
  candidate: RawDiscoveryCandidate,
): string | null {
  const direct = normalizeEmail(candidate.email);
  if (direct) return direct;

  const context = [
    candidate.contactText,
    candidate.bio,
    candidate.websiteText,
  ]
    .filter((value): value is string => typeof value === "string")
    .join("\n");
  for (const match of context.match(emailPattern) ?? []) {
    const normalized = normalizeEmail(match);
    if (normalized) return normalized;
  }
  return null;
}

function normalizeEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase().replace(/[),.;:]+$/, "");
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    ? normalized
    : null;
}
