export type WebsiteDocument = {
  url: string;
  description: string;
  text: string;
  links: string[];
};

export async function fetchWebsiteDocument(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WebsiteDocument> {
  const safeUrl = safePublicUrl(url);
  const response = await fetchImpl(safeUrl, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "RANVOO-Creator-Contact-Enrichment/1.0",
    },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`Website request failed: ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new Error("Website response is not HTML");
  }
  const html = (await response.text()).slice(0, 2_000_000);
  return parseWebsiteDocument(html, response.url || safeUrl);
}

export function parseWebsiteDocument(html: string, url: string): WebsiteDocument {
  const description =
    metaContent(html, "description") ?? metaContent(html, "og:description") ?? "";
  const links = [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)]
    .map((match) => normalizeLink(match[1], url))
    .filter((value): value is string => value !== null);
  const text = decodeHtml(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
  ).trim();
  return { url, description: decodeHtml(description), text, links: [...new Set(links)] };
}

export function externalWebsiteLinks(document: WebsiteDocument): string[] {
  const origin = new URL(document.url).origin;
  return document.links.filter((link) => {
    if (link.startsWith("mailto:")) return false;
    try {
      const parsed = new URL(link);
      return (
        parsed.origin !== origin &&
        !/(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$|(?:^|\.)google\.com$/i.test(
          parsed.hostname,
        )
      );
    } catch {
      return false;
    }
  });
}

function normalizeLink(value: string, baseUrl: string): string | null {
  const decoded = decodeHtml(value.trim());
  if (/^mailto:/i.test(decoded)) return decoded;
  try {
    const url = new URL(decoded, baseUrl);
    const redirected = url.searchParams.get("q") ?? url.searchParams.get("url");
    if (/youtube\.com$/i.test(url.hostname) && redirected) {
      return safePublicUrl(decodeURIComponent(redirected));
    }
    return safePublicUrl(url.toString());
  } catch {
    return null;
  }
}

function safePublicUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only public HTTP websites are supported");
  }
  const hostname = url.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    /^(?:127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(hostname) ||
    hostname === "::1"
  ) {
    throw new Error("Private network URLs are not allowed");
  }
  return url.toString();
}

function metaContent(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const first = new RegExp(
    `<meta\\b[^>]*(?:name|property)=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    "i",
  ).exec(html);
  if (first) return first[1];
  const reversed = new RegExp(
    `<meta\\b[^>]*content=["']([^"']*)["'][^>]*(?:name|property)=["']${escaped}["'][^>]*>`,
    "i",
  ).exec(html);
  return reversed?.[1] ?? null;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#64;/gi, "@");
}
