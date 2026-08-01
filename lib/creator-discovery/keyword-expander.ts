import type { DiscoveryCreatorType } from "./creator-router";

const typeKeywords: Record<DiscoveryCreatorType, string[]> = {
  UGC: ["UGC creator", "product demo creator", "oral care UGC"],
  DENTAL: ["dentist", "dental professional", "oral health expert"],
  MOM_CREATOR: ["mom creator", "parenting creator", "family lifestyle"],
  MATERNAL_EXPERT: [
    "maternal health expert",
    "lactation consultant",
    "doula",
    "midwife",
  ],
};

export function expandDiscoveryKeywords(input: {
  project: string;
  creatorType: DiscoveryCreatorType;
  countries: string[];
  platform: string;
}): string[] {
  const locations = input.countries.length ? input.countries : [""];
  const keywords = typeKeywords[input.creatorType].flatMap((keyword) =>
    locations.map((country) =>
      [input.project, keyword, input.platform, country]
        .filter(Boolean)
        .join(" "),
    ),
  );
  return [...new Set(keywords)];
}

export function parseTaskCountries(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return uniqueStrings(parsed);
    }
  } catch {
    // Fall back to comma-separated task values.
  }
  return uniqueStrings(trimmed.split(/[,;\n]/));
}

function uniqueStrings(values: unknown[]): string[] {
  return [
    ...new Set(
      values
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}
