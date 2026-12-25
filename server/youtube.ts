import { YoutubeTranscript } from "youtube-transcript";

export interface RawCaptionSegment {
  start: number; // seconds
  duration: number; // seconds
  text: string;
}

export interface YouTubeMetadata {
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Allow bare 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = url.searchParams.get("v");
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }

      const parts = url.pathname.split("/").filter(Boolean);
      const markerIndex = parts.findIndex((p) =>
        ["shorts", "embed", "live", "v"].includes(p)
      );
      if (markerIndex !== -1 && parts[markerIndex + 1]) {
        const candidate = parts[markerIndex + 1];
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Fallback regex
  }

  const regexMatch = trimmed.match(
    /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/
  );
  return regexMatch ? regexMatch[1] : null;
}

export async function fetchYouTubeMetadata(
  videoId: string
): Promise<YouTubeMetadata> {
  const fallback: YouTubeMetadata = {
    videoId,
    title: `YouTube Video (${videoId})`,
    author: "YouTube",
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(oembedUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    return {
      videoId,
      title: data.title || fallback.title,
      author: data.author_name || fallback.author,
      thumbnailUrl: data.thumbnail_url || fallback.thumbnailUrl,
    };
  } catch {
    return fallback;
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code))
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface CaptionTrack {
  baseUrl: string;
  languageCode?: string;
  kind?: string;
  name?: { simpleText?: string; runs?: Array<{ text?: string }> };
}

function pickBestTrack(
  tracks: CaptionTrack[],
  preferredLang?: string
): CaptionTrack | null {
  if (!tracks || tracks.length === 0) return null;

  const pref = preferredLang?.toLowerCase();
  const findByLang = (lang: string, manualOnly: boolean) =>
    tracks.find(
      (t) =>
        t.languageCode?.toLowerCase().startsWith(lang) &&
        (!manualOnly || t.kind !== "asr")
    );

  if (pref && pref !== "original") {
    if (pref === "hindi" || pref === "hinglish") {
      return (
        findByLang("hi", true) ||
        findByLang("hi", false) ||
        findByLang("en", true) ||
        findByLang("en", false) ||
        tracks[0]
      );
    }
    if (pref === "english") {
      return (
        findByLang("en", true) ||
        findByLang("en", false) ||
        tracks.find((t) => t.kind !== "asr") ||
        tracks[0]
      );
    }
  }

  // Prefer manual caption track over auto-generated
  const manualAny = tracks.find((t) => t.kind !== "asr");
  return (
    findByLang("en", true) ||
    findByLang("hi", true) ||
    manualAny ||
    findByLang("en", false) ||
    findByLang("hi", false) ||
    tracks[0]
  );
}

async function downloadCaptionTrack(
  track: CaptionTrack
): Promise<RawCaptionSegment[]> {
  // Try JSON3 first for cleanest timing/segments
  const baseUrl = track.baseUrl;
  const json3Url = baseUrl.includes("fmt=")
    ? baseUrl.replace(/fmt=[^&]+/, "fmt=json3")
    : `${baseUrl}&fmt=json3`;

  try {
    const res = await fetch(json3Url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        events?: Array<{
          tStartMs?: number;
          dDurationMs?: number;
          segs?: Array<{ utf8?: string }>;
        }>;
      };
      if (Array.isArray(json.events)) {
        const segments: RawCaptionSegment[] = [];
        for (const ev of json.events) {
          if (!ev.segs) continue;
          const text = decodeEntities(
            ev.segs.map((s) => s.utf8 || "").join("")
          );
          if (!text) continue;
          segments.push({
            start: (ev.tStartMs || 0) / 1000,
            duration: (ev.dDurationMs || 0) / 1000,
            text,
          });
        }
        if (segments.length > 0) return segments;
      }
    }
  } catch {
    // Fallback to XML
  }

  const xmlRes = await fetch(baseUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(10000),
  });
  if (!xmlRes.ok) return [];

  const xml = await xmlRes.text();
  const segments: RawCaptionSegment[] = [];

  // Format 1: <text start="0.0" dur="2.5">...</text>
  const textRegex =
    /<text\s+start="([\d.]+)"(?:\s+dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = textRegex.exec(xml)) !== null) {
    const text = decodeEntities(match[3].replace(/<[^>]+>/g, ""));
    if (text) {
      segments.push({
        start: parseFloat(match[1]) || 0,
        duration: parseFloat(match[2] || "0") || 0,
        text,
      });
    }
  }
  if (segments.length > 0) return segments;

  // Format 2: <p t="1234" d="567">...</p>
  const pRegex = /<p\s+[^>]*t="(\d+)"(?:\s+d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
  while ((match = pRegex.exec(xml)) !== null) {
    const text = decodeEntities(match[3].replace(/<[^>]+>/g, ""));
    if (text) {
      segments.push({
        start: (parseFloat(match[1]) || 0) / 1000,
        duration: (parseFloat(match[2] || "0") || 0) / 1000,
        text,
      });
    }
  }

  return segments;
}

async function fetchViaInnertube(
  videoId: string,
  preferredLang?: string
): Promise<{
  segments: RawCaptionSegment[];
  languageCode: string;
  durationSeconds?: number;
} | null> {
  try {
    const res = await fetch(
      "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "ANDROID",
              clientVersion: "20.10.38",
              androidSdkVersion: 34,
              hl: "en",
              gl: "US",
            },
          },
          videoId,
        }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: CaptionTrack[];
        };
      };
      videoDetails?: {
        lengthSeconds?: string;
        title?: string;
        author?: string;
      };
    };

    const tracks =
      data.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const best = pickBestTrack(tracks, preferredLang);
    if (!best?.baseUrl) return null;

    const segments = await downloadCaptionTrack(best);
    if (segments.length === 0) return null;

    return {
      segments,
      languageCode: best.languageCode || "unknown",
      durationSeconds: data.videoDetails?.lengthSeconds
        ? Number(data.videoDetails.lengthSeconds)
        : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchViaWatchPage(
  videoId: string,
  preferredLang?: string
): Promise<{
  segments: RawCaptionSegment[];
  languageCode: string;
  durationSeconds?: number;
} | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9,hi;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;
    const html = await res.text();
    const playerMatch = html.match(
      /var\s+ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*(?:var\s|<\/script>)/
    );
    if (!playerMatch?.[1]) return null;

    const player = JSON.parse(playerMatch[1]) as {
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: CaptionTrack[];
        };
      };
      videoDetails?: {
        lengthSeconds?: string;
      };
    };

    const tracks =
      player.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const best = pickBestTrack(tracks, preferredLang);
    if (!best?.baseUrl) return null;

    const segments = await downloadCaptionTrack(best);
    if (segments.length === 0) return null;

    return {
      segments,
      languageCode: best.languageCode || "unknown",
      durationSeconds: player.videoDetails?.lengthSeconds
        ? Number(player.videoDetails.lengthSeconds)
        : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchViaLibrary(
  videoId: string
): Promise<{
  segments: RawCaptionSegment[];
  languageCode: string;
} | null> {
  try {
    const items = await YoutubeTranscript.fetchTranscript(videoId);
    if (!Array.isArray(items) || items.length === 0) return null;

    const segments: RawCaptionSegment[] = items
      .map((item) => ({
        // youtube-transcript returns offset/duration in seconds or ms depending on version
        start: item.offset > 10000 ? item.offset / 1000 : item.offset,
        duration: item.duration > 1000 ? item.duration / 1000 : item.duration,
        text: decodeEntities(item.text || ""),
      }))
      .filter((s) => s.text.length > 0);

    if (segments.length === 0) return null;
    return {
      segments,
      languageCode: items[0]?.lang || "unknown",
    };
  } catch {
    return null;
  }
}

export async function fetchYouTubeCaptions(
  videoId: string,
  preferredLang?: string
): Promise<{
  segments: RawCaptionSegment[];
  languageCode: string;
  durationSeconds?: number;
}> {
  const fromInnertube = await fetchViaInnertube(videoId, preferredLang);
  if (fromInnertube && fromInnertube.segments.length > 0) {
    return fromInnertube;
  }

  const fromWatch = await fetchViaWatchPage(videoId, preferredLang);
  if (fromWatch && fromWatch.segments.length > 0) {
    return fromWatch;
  }

  const fromLib = await fetchViaLibrary(videoId);
  if (fromLib && fromLib.segments.length > 0) {
    return fromLib;
  }

  throw new Error(
    "Captions are not available for this YouTube video. It may have subtitles disabled, be private, or restrict automated caption access. You can download the video or audio file and upload it directly to transcribe with AI."
  );
}

export function groupCaptionSegments(
  raw: RawCaptionSegment[],
  maxChunkSeconds = 18
): RawCaptionSegment[] {
  if (raw.length === 0) return [];
  const grouped: RawCaptionSegment[] = [];
  let current: RawCaptionSegment = { ...raw[0] };

  for (let i = 1; i < raw.length; i++) {
    const next = raw[i];
    const span = next.start + next.duration - current.start;
    const combinedLen = current.text.length + next.text.length;

    if (span <= maxChunkSeconds && combinedLen <= 280) {
      current.text = `${current.text} ${next.text}`.replace(/\s+/g, " ").trim();
      current.duration = next.start + next.duration - current.start;
    } else {
      grouped.push(current);
      current = { ...next };
    }
  }
  grouped.push(current);
  return grouped;
}
