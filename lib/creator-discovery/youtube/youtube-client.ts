const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";

type YouTubeErrorResponse = {
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string; message?: string }[];
  };
};

export class YouTubeApiError extends Error {
  status: number;
  reason: string | null;

  constructor(status: number, message: string, reason: string | null = null) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export class YouTubeClient {
  private apiKey: string;
  private fetchImpl: typeof fetch;

  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    if (!apiKey.trim()) throw new Error("YouTube API key is required");
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  static fromEnv(fetchImpl: typeof fetch = fetch): YouTubeClient {
    const apiKey = process.env.YOUTUBE_API_KEY;
    if (!apiKey) throw new Error("Missing YOUTUBE_API_KEY");
    return new YouTubeClient(apiKey, fetchImpl);
  }

  async get<T>(
    resource: "search" | "channels",
    parameters: Record<string, string | number | undefined>,
  ): Promise<T> {
    const query = new URLSearchParams({ key: this.apiKey });
    for (const [name, value] of Object.entries(parameters)) {
      if (value !== undefined) query.set(name, String(value));
    }
    const response = await this.fetchImpl(
      `${YOUTUBE_API_BASE}/${resource}?${query.toString()}`,
      { headers: { Accept: "application/json" } },
    );
    const body = (await response.json().catch(() => ({}))) as
      | T
      | YouTubeErrorResponse;
    if (!response.ok || (body as YouTubeErrorResponse).error) {
      const error = (body as YouTubeErrorResponse).error;
      const reason = error?.errors?.[0]?.reason ?? null;
      throw new YouTubeApiError(
        response.status || error?.code || 502,
        error?.message || "YouTube Data API request failed",
        reason,
      );
    }
    return body as T;
  }
}
