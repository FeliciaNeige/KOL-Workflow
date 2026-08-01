import { normalizeAndValidateEmail } from "./email-validator.ts";

const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,63}/gi;

export function extractValidEmails(values: Array<string | null | undefined>): string[] {
  const emails: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const decoded = safeDecode(value.replace(/&#64;|\[at\]/gi, "@"));
    for (const match of decoded.match(emailPattern) ?? []) {
      const email = normalizeAndValidateEmail(match);
      if (email) emails.push(email);
    }
  }
  return [...new Set(emails)];
}

export function selectBestEmail(
  emails: string[],
  context = "",
): string | null {
  const valid = emails
    .map(normalizeAndValidateEmail)
    .filter((email): email is string => email !== null);
  if (valid.length === 0) return null;
  return [...new Set(valid)]
    .map((email, index) => ({ email, index, score: emailScore(email, context) }))
    .sort((left, right) => right.score - left.score || left.index - right.index)[0]
    .email;
}

function emailScore(email: string, context: string): number {
  const local = email.split("@")[0];
  let score = 0;
  if (/business|collab|partnership|partner|booking|workwith/i.test(local)) score += 40;
  if (/contact|hello|info|inquir/i.test(local)) score += 25;
  if (/support|privacy|legal|admin|webmaster/i.test(local)) score -= 25;
  const position = context.toLowerCase().indexOf(email.toLowerCase());
  if (position >= 0) {
    const nearby = context.slice(Math.max(0, position - 80), position + email.length + 80);
    if (/business|collab|partnership|inquir|contact/i.test(nearby)) score += 20;
  }
  return score;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
