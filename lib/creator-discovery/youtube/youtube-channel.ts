import type { YouTubeClient } from "./youtube-client.ts";

export type YouTubeChannel = {
  id: string;
  title: string;
  description: string;
  customUrl: string | null;
  country: string | null;
  subscriberCount: number | null;
  viewCount: number | null;
  videoCount: number | null;
};

export type YouTubeSearchResponse = {
  items?: {
    id?: { channelId?: string };
    snippet?: { channelId?: string };
  }[];
};

type YouTubeChannelsResponse = {
  items?: {
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      customUrl?: string;
      country?: string;
    };
    statistics?: {
      subscriberCount?: string;
      viewCount?: string;
      videoCount?: string;
      hiddenSubscriberCount?: boolean;
    };
    brandingSettings?: {
      channel?: { country?: string };
    };
  }[];
};

export function channelIdsFromSearch(response: YouTubeSearchResponse): string[] {
  return [
    ...new Set(
      (response.items ?? [])
        .map((item) => item.id?.channelId ?? item.snippet?.channelId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
}

export async function loadYouTubeChannels(
  client: YouTubeClient,
  channelIds: string[],
): Promise<YouTubeChannel[]> {
  const channels: YouTubeChannel[] = [];
  for (let index = 0; index < channelIds.length; index += 50) {
    const ids = channelIds.slice(index, index + 50);
    const response = await client.get<YouTubeChannelsResponse>("channels", {
      part: "snippet,statistics,brandingSettings",
      id: ids.join(","),
      maxResults: 50,
    });
    channels.push(
      ...(response.items ?? [])
        .map(normalizeYouTubeChannel)
        .filter((channel): channel is YouTubeChannel => channel !== null),
    );
  }
  return channels;
}

function normalizeYouTubeChannel(
  value: NonNullable<YouTubeChannelsResponse["items"]>[number],
): YouTubeChannel | null {
  if (!value.id || !value.snippet?.title) return null;
  return {
    id: value.id,
    title: value.snippet.title,
    description: value.snippet.description ?? "",
    customUrl: value.snippet.customUrl ?? null,
    country:
      value.snippet.country ?? value.brandingSettings?.channel?.country ?? null,
    subscriberCount: value.statistics?.hiddenSubscriberCount
      ? null
      : numberValue(value.statistics?.subscriberCount),
    viewCount: numberValue(value.statistics?.viewCount),
    videoCount: numberValue(value.statistics?.videoCount),
  };
}

function numberValue(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
