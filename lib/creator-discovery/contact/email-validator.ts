const placeholderDomains = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "domain.com",
  "email.com",
]);

const placeholderLocals = new Set([
  "email",
  "example",
  "name",
  "test",
  "yourname",
  "youremail",
  "username",
  "noreply",
  "no-reply",
  "donotreply",
  "do-not-reply",
]);

export function normalizeAndValidateEmail(value: string): string | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/^mailto:/, "")
    .replace(/[),.;:>]+$/, "");
  if (!isValidEmail(normalized)) return null;
  return normalized;
}

export function isValidEmail(value: string): boolean {
  if (value.length > 254 || /\s/.test(value)) return false;
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain) return false;
  if (
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    domain.includes("..")
  ) {
    return false;
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
  if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(domain)) return false;
  if (domain.split(".").some((label) => !label || label.startsWith("-") || label.endsWith("-"))) {
    return false;
  }
  if (placeholderDomains.has(domain) || placeholderLocals.has(local)) {
    return false;
  }
  if (/^(?:your|sample|fake)[._-]?(?:name|email|address)?$/i.test(local)) {
    return false;
  }
  return true;
}
