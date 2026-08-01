export type FeishuCreatorPayload = {
  name: string | null;
  email: string | null;
  country: string | null;
};

export class FeishuPayloadError extends Error {}

export function buildFeishuPayload(payloadJson: string): FeishuCreatorPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    throw new FeishuPayloadError("Sync queue payload_json is invalid JSON.");
  }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
    throw new FeishuPayloadError("Sync queue payload must be an object.");
  }
  const value = parsed as Record<string, unknown>;
  return {
    name: nullableString(value.name),
    email: nullableEmail(value.email),
    country: nullableString(value.country),
  };
}

export function payloadMatchesFields(
  payload: FeishuCreatorPayload,
  fields: Record<string, unknown>,
): boolean {
  return (
    comparable(fields.name) === payload.name &&
    comparable(fields.email)?.toLowerCase() === payload.email?.toLowerCase() &&
    comparable(fields.country) === payload.country
  );
}

function nullableEmail(value: unknown): string | null {
  const email = nullableString(value)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new FeishuPayloadError("Sync queue email is invalid.");
  }
  return email;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function comparable(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
