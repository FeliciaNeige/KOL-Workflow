const GOOGLE_SEARCH_URL = "https://customsearch.googleapis.com/customsearch/v1";

export type GoogleSearchResult = {
  title: string;
  link: string;
  snippet: string;
};

type GoogleSearchResponse = {
  items?: { title?: string; link?: string; snippet?: string }[];
  error?: { code?: number; message?: string };
};

export class GoogleSearchError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class GoogleSearchClient {
  private apiKey: string;
  private engineId: string;
  private fetchImpl: typeof fetch;

  constructor(apiKey: string, engineId: string, fetchImpl: typeof fetch = fetch) {
    if (!apiKey.trim() || !engineId.trim()) {
      throw new Error("Google Search API key and engine ID are required");
    }
    this.apiKey = apiKey;
    this.engineId = engineId;
    this.fetchImpl = fetchImpl;
  }

  static fromEnv(fetchImpl: typeof fetch = fetch): GoogleSearchClient {
    const apiKey = process.env.GOOGLE_SEARCH_API_KEY;
    const engineId = process.env.GOOGLE_SEARCH_ENGINE_ID;
    if (!apiKey || !engineId) throw new Error("Missing Google Search configuration");
    return new GoogleSearchClient(apiKey, engineId, fetchImpl);
  }

  async search(query: string, resultCount = 5): Promise<GoogleSearchResult[]> {
    const params = new URLSearchParams({
      key: this.apiKey,
      cx: this.engineId,
      q: query,
      num: String(Math.min(10, Math.max(1, resultCount))),
      safe: "active",
    });
    const response = await this.fetchImpl(`${GOOGLE_SEARCH_URL}?${params}`, {
      headers: { Accept: "application/json" },
    });
    const body = (await response.json().catch(() => ({}))) as GoogleSearchResponse;
    if (!response.ok || body.error) {
      throw new GoogleSearchError(
        response.status || body.error?.code || 502,
        body.error?.message || "Google Search request failed",
      );
    }
    return (body.items ?? [])
      .filter((item) => Boolean(item.link))
      .map((item) => ({
        title: item.title ?? "",
        link: item.link as string,
        snippet: item.snippet ?? "",
      }));
  }
}
