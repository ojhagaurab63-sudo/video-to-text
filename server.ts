import "dotenv/config";
import express from "express";
import fs from "fs";
import multer from "multer";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import {
  ai,
  audioAi,
  countWords,
  getGeminiErrorDetails,
  safeJsonParse,
} from "./server/gemini.ts";
import {
  extractYouTubeVideoId,
  fetchYouTubeCaptions,
  fetchYouTubeMetadata,
  groupCaptionSegments,
} from "./server/youtube.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "8mb" }));

const ALLOWED_MEDIA_EXTS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".avi",
  ".m4v",
  ".mp3",
  ".wav",
  ".m4a",
  ".ogg",
  ".flac",
  ".aac",
  ".opus",
]);

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, os.tmpdir()),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      cb(null, `scriptcut-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const isMediaMime =
      file.mimetype.startsWith("video/") || file.mimetype.startsWith("audio/");
    if (isMediaMime || ALLOWED_MEDIA_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "Unsupported file format. Upload a video (MP4, MOV, WebM, MKV) or audio (MP3, WAV, M4A, OGG) file."
        )
      );
    }
  },
});

function inferMimeType(fileName: string, providedMime?: string): string {
  if (
    providedMime &&
    (providedMime.startsWith("video/") || providedMime.startsWith("audio/")) &&
    providedMime !== "application/octet-stream"
  ) {
    return providedMime;
  }
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
    ".opus": "audio/opus",
  };
  return map[ext] || "video/mp4";
}

function languageInstruction(targetLanguage: string): string {
  switch (targetLanguage) {
    case "english":
      return "Write the complete script in natural, fluent English.";
    case "hindi":
      return "Write the complete script in clean Hindi using Devanagari script (हिन्दी).";
    case "hinglish":
      return "Write the complete script in natural Hinglish (Hindi written in Roman/Latin alphabet, mixed naturally with common English terms just as creators speak).";
    default:
      return "Preserve the EXACT original spoken language and script style (if Hindi keep Hindi/Devanagari or Roman as spoken, if English keep English, if Hinglish keep Hinglish).";
  }
}

function formatSecondsSimple(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface StructuredScriptResponse {
  language: string;
  fullScript: string;
  segments: Array<{
    start: number;
    speaker?: string;
    text: string;
  }>;
}

const SCRIPT_SCHEMA = {
  type: "object",
  properties: {
    language: {
      type: "string",
      description: "Detected or output language name, e.g. English, Hindi, Hinglish.",
    },
    fullScript: {
      type: "string",
      description:
        "Complete, cleanly punctuated, paragraph-formatted script text with blank lines between paragraphs. Do NOT summarize or omit spoken content.",
    },
    segments: {
      type: "array",
      description: "Chronological timestamped script segments.",
      items: {
        type: "object",
        properties: {
          start: {
            type: "number",
            description: "Start time in seconds from the beginning of the media.",
          },
          speaker: {
            type: "string",
            description: "Speaker label if multiple speakers are clearly distinguishable, otherwise omit or leave empty string.",
          },
          text: {
            type: "string",
            description: "Exact spoken text for this segment.",
          },
        },
        required: ["start", "text"],
      },
    },
  },
  required: ["language", "fullScript", "segments"],
};

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    overview: {
      type: "string",
      description: "Concise 2-4 sentence executive summary of the video script.",
    },
    keyTakeaways: {
      type: "array",
      items: { type: "string" },
      description: "4 to 6 specific, actionable takeaways from the script.",
    },
    chapters: {
      type: "array",
      description: "Logical chapter outline based on the transcript timestamps.",
      items: {
        type: "object",
        properties: {
          time: { type: "string", description: "Formatted timestamp like 00:00 or 01:45." },
          startSeconds: { type: "number", description: "Start time in seconds." },
          title: { type: "string", description: "Short, clear chapter title." },
        },
        required: ["time", "startSeconds", "title"],
      },
    },
  },
  required: ["overview", "keyTakeaways", "chapters"],
};

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/youtube-info", async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    res.status(400).json({ error: "Please enter a valid YouTube video URL." });
    return;
  }

  const meta = await fetchYouTubeMetadata(videoId);
  res.json(meta);
});

app.post("/api/transcribe-youtube", async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const targetLanguage = String(req.body?.targetLanguage || "original");
  const formatStyle = String(req.body?.formatStyle || "paragraphs");

  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    res.status(400).json({ error: "Please paste a valid YouTube video link." });
    return;
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const meta = await fetchYouTubeMetadata(videoId);

  // Strategy 1 (Primary): Native YouTube video URI transcription via Gemini Helium.
  // Works reliably even on cloud/datacenter IPs and videos without closed captions.
  if (process.env.GEMINI_API_KEY) {
    try {
      const speakerRule =
        formatStyle === "speakers"
          ? "Include clear speaker labels (e.g. Speaker 1, Speaker 2) when multiple speakers talk."
          : "Include speaker labels only if clearly distinct speakers talk.";

      const videoInteraction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "You are an expert video transcriptionist. Watch and listen carefully to the YouTube video and transcribe EVERY spoken word verbatim in chronological order with accurate start timestamps in seconds. Never summarize, skip, or hallucinate dialogue. Format fullScript into clean, punctuated paragraphs separated by blank lines. If the video contains no speech, set fullScript to an empty string and segments to an empty array.",
        input: [
          {
            type: "video",
            uri: canonicalUrl,
            mime_type: "video/mp4",
          },
          {
            type: "text",
            text: [
              `Video Title: ${meta.title}`,
              "Transcribe the complete spoken script of this YouTube video with accurate start timestamps (in seconds).",
              languageInstruction(targetLanguage),
              speakerRule,
            ].join(" "),
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: SCRIPT_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const parsed = safeJsonParse<StructuredScriptResponse>(
        videoInteraction.output_text,
        {
          language: "Detected",
          fullScript: (videoInteraction.output_text || "").trim(),
          segments: [],
        }
      );

      const segments = (parsed.segments || [])
        .map((s) => ({
          start: Math.max(0, Math.round(Number(s.start) || 0)),
          speaker: s.speaker?.trim() || undefined,
          text: String(s.text || "").trim(),
        }))
        .filter((s) => s.text.length > 0);

      const fullScript = (
        parsed.fullScript || segments.map((s) => s.text).join("\n\n")
      ).trim();

      if (fullScript) {
        const estimatedDuration =
          segments.length > 0
            ? Math.max(0, segments[segments.length - 1].start)
            : undefined;

        res.json({
          id: `yt-${videoId}-${Date.now()}`,
          sourceType: "youtube",
          title: meta.title,
          author: meta.author,
          thumbnailUrl: meta.thumbnailUrl,
          youtubeId: videoId,
          youtubeUrl: canonicalUrl,
          durationSeconds: estimatedDuration || undefined,
          language: parsed.language || "Detected",
          targetLanguage,
          fullScript,
          segments:
            segments.length > 0 ? segments : [{ start: 0, text: fullScript }],
          wordCount: countWords(fullScript),
          createdAt: new Date().toISOString(),
        });
        return;
      }

      // If Gemini responded with empty speech, inform honestly
      res.status(422).json({
        error:
          "No spoken dialogue was detected in this YouTube video. Try another video with speech or upload an audio/video file.",
        code: "CAPTIONS_UNAVAILABLE",
        metadata: meta,
      });
      return;
    } catch (geminiErr) {
      const details = getGeminiErrorDetails(geminiErr);
      console.warn(
        "Gemini YouTube video transcription failed, trying caption fallback:",
        details.message
      );
      // Fall through to caption extraction fallback
    }
  }

  // Strategy 2 (Fallback): Direct YouTube caption extraction
  try {
    const rawCaptions = await fetchYouTubeCaptions(videoId, targetLanguage);
    const groupedRaw = groupCaptionSegments(rawCaptions.segments, 16);
    const rawJoined = groupedRaw.map((s) => s.text).join(" ");
    const rawDuration =
      rawCaptions.durationSeconds ||
      (rawCaptions.segments.length > 0
        ? Math.ceil(
            rawCaptions.segments[rawCaptions.segments.length - 1].start +
              rawCaptions.segments[rawCaptions.segments.length - 1].duration
          )
        : 0);

    res.json({
      id: `yt-${videoId}-${Date.now()}`,
      sourceType: "youtube",
      title: meta.title,
      author: meta.author,
      thumbnailUrl: meta.thumbnailUrl,
      youtubeId: videoId,
      youtubeUrl: canonicalUrl,
      durationSeconds: rawDuration || undefined,
      language: rawCaptions.languageCode || "Detected",
      targetLanguage: "original",
      fullScript: rawJoined,
      segments: groupedRaw.map((s) => ({
        start: Math.round(s.start),
        end: Math.round(s.start + s.duration),
        text: s.text,
      })),
      wordCount: countWords(rawJoined),
      createdAt: new Date().toISOString(),
    });
  } catch {
    res.status(422).json({
      error:
        "Could not transcribe this YouTube video. It may be private, age-restricted, too long, or unavailable. You can download the video or audio file and upload it directly.",
      code: "CAPTIONS_UNAVAILABLE",
      metadata: meta,
    });
  }
});

app.post("/api/transcribe-upload", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "Please select a video or audio file to transcribe." });
    return;
  }

  const targetLanguage = String(req.body?.targetLanguage || "original");
  const formatStyle = String(req.body?.formatStyle || "paragraphs");
  const clientDuration = req.body?.durationSeconds
    ? Number(req.body.durationSeconds)
    : undefined;

  const mimeType = inferMimeType(file.originalname, file.mimetype);
  const isAudio = mimeType.startsWith("audio/");

  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured. Please check Settings > Secrets.",
      });
      return;
    }

    const fileBuffer = await fs.promises.readFile(file.path);
    const base64Data = fileBuffer.toString("base64");

    let parsed: StructuredScriptResponse;

    if (isAudio) {
      // Use dedicated gemini-3.5-transcribe model via v1beta audioAi client
      const transcribeResult = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: base64Data,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: "Transcribe all spoken speech in this audio accurately, preserving the original spoken language and natural punctuation.",
          },
        ],
        store: false,
      });

      const rawTranscript = (transcribeResult.output_text || "").trim();
      if (!rawTranscript) {
        res.status(422).json({
          error: "No spoken speech was detected in this audio file.",
        });
        return;
      }

      // Format & optionally translate/segment with gemini-helium
      const formatInteraction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "You are a precise script editor. Format the provided raw audio transcript into clean readable paragraphs and logical timestamped segments. Stay completely faithful to the spoken text without omitting or inventing words.",
        input: [
          `Total approximate duration: ${
            clientDuration ? `${Math.round(clientDuration)} seconds` : "unknown"
          }`,
          `Language Rule: ${languageInstruction(targetLanguage)}`,
          formatStyle === "speakers"
            ? "Identify distinct speakers (Speaker 1, Speaker 2) when dialogue clearly switches."
            : "Leave speaker empty unless clearly identifiable.",
          "Raw Audio Transcript:",
          rawTranscript,
        ].join("\n\n"),
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: SCRIPT_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      parsed = safeJsonParse<StructuredScriptResponse>(
        formatInteraction.output_text,
        {
          language: "Detected",
          fullScript: rawTranscript,
          segments: [{ start: 0, text: rawTranscript }],
        }
      );
    } else {
      // Video file multimodal transcription using gemini-helium
      const videoInteraction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "You are an expert video transcriptionist. Watch and listen carefully to the uploaded video and transcribe EVERY spoken word verbatim in exact chronological order with accurate start timestamps in seconds. Never summarize, skip, or hallucinate dialogue. If the video contains no speech, set fullScript to an empty string and segments to an empty array.",
        input: [
          {
            type: "video",
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: "text",
            text: [
              "Transcribe the complete spoken script of this video with accurate start timestamps (in seconds).",
              languageInstruction(targetLanguage),
              formatStyle === "speakers"
                ? "Include clear speaker labels (e.g. Speaker 1, Speaker 2) when multiple speakers appear."
                : "Include speaker labels only if clearly distinct speakers talk.",
            ].join(" "),
          },
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: SCRIPT_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      parsed = safeJsonParse<StructuredScriptResponse>(
        videoInteraction.output_text,
        {
          language: "Detected",
          fullScript: (videoInteraction.output_text || "").trim(),
          segments: [],
        }
      );
    }

    const fullScript = (parsed.fullScript || "").trim();
    if (!fullScript && (!parsed.segments || parsed.segments.length === 0)) {
      res.status(422).json({
        error:
          "No spoken dialogue could be detected in this file. Make sure the video or audio has clear speech.",
      });
      return;
    }

    const segments = (parsed.segments || [])
      .map((s) => ({
        start: Math.max(0, Math.round(Number(s.start) || 0)),
        speaker: s.speaker?.trim() || undefined,
        text: String(s.text || "").trim(),
      }))
      .filter((s) => s.text.length > 0);

    const finalScript =
      fullScript || segments.map((s) => s.text).join("\n\n").trim();
    const cleanTitle = path.basename(
      file.originalname,
      path.extname(file.originalname)
    );

    res.json({
      id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceType: "upload",
      title: cleanTitle || file.originalname,
      author: isAudio ? "Uploaded Audio" : "Uploaded Video",
      fileName: file.originalname,
      mimeType,
      fileSize: file.size,
      durationSeconds:
        clientDuration && Number.isFinite(clientDuration)
          ? Math.round(clientDuration)
          : undefined,
      language: parsed.language || "Detected",
      targetLanguage,
      fullScript: finalScript,
      segments:
        segments.length > 0 ? segments : [{ start: 0, text: finalScript }],
      wordCount: countWords(finalScript),
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    const details = getGeminiErrorDetails(err);
    console.error("Transcription upload error:", details.message);
    res.status(details.status).json({ error: details.message });
  } finally {
    fs.promises.unlink(file.path).catch(() => {});
  }
});

app.post("/api/format-script", async (req, res) => {
  const action = String(req.body?.action || "");
  const fullScript = String(req.body?.fullScript || "").trim();
  const segments = Array.isArray(req.body?.segments) ? req.body.segments : [];
  const targetLanguage = String(req.body?.targetLanguage || "original");
  const title = String(req.body?.title || "Video Script");

  if (!fullScript) {
    res.status(400).json({ error: "No script text provided." });
    return;
  }

  try {
    if (action === "summarize") {
      const timestampedContext =
        segments.length > 0
          ? segments
              .slice(0, 200)
              .map(
                (s: { start?: number; text?: string }) =>
                  `[${formatSecondsSimple(Number(s.start) || 0)}] ${String(
                    s.text || ""
                  )}`
              )
              .join("\n")
          : fullScript;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "Create a crisp, accurate summary, actionable key takeaways, and logical timestamped chapter outline from the video transcript. Ground every point strictly in the provided transcript.",
        input: `Video Title: ${title}\n\nTranscript:\n${timestampedContext.slice(
          0,
          28000
        )}`,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: SUMMARY_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const summary = safeJsonParse(interaction.output_text, {
        overview: "Summary could not be parsed.",
        keyTakeaways: [],
        chapters: [],
      });

      res.json({ summary });
      return;
    }

    if (action === "translate") {
      const formattedSegments =
        segments.length > 0
          ? segments
              .slice(0, 180)
              .map(
                (s: { start?: number; speaker?: string; text?: string }) =>
                  `[${formatSecondsSimple(Number(s.start) || 0)}]${
                    s.speaker ? ` ${s.speaker}:` : ""
                  } ${String(s.text || "")}`
              )
              .join("\n")
          : fullScript;

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "Translate or transliterate the video script while preserving every detail, meaning, natural tone, and original timestamps in seconds. Never summarize or skip sentences.",
        input: [
          `Title: ${title}`,
          `Language Rule: ${languageInstruction(targetLanguage)}`,
          "Script:",
          formattedSegments.slice(0, 26000),
        ].join("\n\n"),
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: SCRIPT_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const parsed = safeJsonParse<StructuredScriptResponse>(
        interaction.output_text,
        {
          language: targetLanguage,
          fullScript,
          segments,
        }
      );

      res.json({
        language: parsed.language || targetLanguage,
        targetLanguage,
        fullScript: parsed.fullScript || fullScript,
        segments:
          parsed.segments?.length > 0
            ? parsed.segments.map((s) => ({
                start: Math.max(0, Math.round(Number(s.start) || 0)),
                speaker: s.speaker?.trim() || undefined,
                text: String(s.text || "").trim(),
              }))
            : segments,
        wordCount: countWords(parsed.fullScript || fullScript),
      });
      return;
    }

    res.status(400).json({ error: "Unknown script action." });
  } catch (err) {
    const details = getGeminiErrorDetails(err);
    console.error("Format script error:", details.message);
    res.status(details.status).json({ error: details.message });
  }
});

// Express error handler (catches multer file size & filter errors cleanly)
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({
          error: "File is too large. Please upload a video or audio file up to 25 MB.",
        });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    const message =
      err instanceof Error ? err.message : "Internal server error.";
    res.status(400).json({ error: message });
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ScriptCut server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
