import { GoogleGenAI } from "@google/genai";

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client required for gemini-3.5-transcribe
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export function getGeminiErrorDetails(error: unknown): {
  status: number;
  message: string;
} {
  const errObj = error as {
    status?: number;
    statusCode?: number;
    message?: string;
  };
  const status = errObj?.status || errObj?.statusCode || 500;
  const rawMessage =
    typeof errObj?.message === "string"
      ? errObj.message
      : "An unexpected error occurred while processing the request.";

  if (status === 403 || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message:
        "API key permission denied. Please check your API key in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("API_KEY_INVALID") || rawMessage.includes("API key not valid")) {
    return {
      status: 400,
      message:
        "Invalid or missing API key. Please check your API key in Settings > Secrets.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Rate limit or quota reached. Please wait a moment and try again, or upgrade your API key in Settings > Secrets.",
    };
  }
  if (status === 404 || rawMessage.includes("NOT_FOUND")) {
    return {
      status: 404,
      message:
        "The requested transcription model was not found. Please try again later.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

export function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fencedMatch && fencedMatch[1]) {
      try {
        return JSON.parse(fencedMatch[1].trim()) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}
