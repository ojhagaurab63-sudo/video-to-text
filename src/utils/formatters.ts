import type { TranscriptRecord } from '../types';

const STORAGE_KEY = 'scriptcut_saved_scripts_v1';
const MAX_SAVED = 30;

export function extractYouTubeIdClient(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) =>
        ['shorts', 'embed', 'live', 'v'].includes(p)
      );
      if (markerIdx !== -1 && parts[markerIdx + 1]) {
        const candidate = parts[markerIdx + 1];
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    // Fallback regex
  }

  const match = trimmed.match(
    /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSubtitleTime(seconds: number, separator: ',' | '.'): string {
  const msTotal = Math.max(0, Math.round((seconds || 0) * 1000));
  const hrs = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const diffMs = Date.now() - date.getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return '';
  }
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'script'
  );
}

export function buildExportContent(
  record: TranscriptRecord,
  format: 'txt' | 'srt' | 'vtt' | 'md'
): { content: string; mime: string; ext: string } {
  if (format === 'txt') {
    const header = [
      record.title,
      record.author ? `Source: ${record.author}` : '',
      record.youtubeUrl ? `URL: ${record.youtubeUrl}` : '',
      `Language: ${record.language}`,
      '',
      '---',
      '',
    ]
      .filter((line, idx) => line !== '' || idx >= 4)
      .join('\n');

    return {
      content: `${header}${record.fullScript}\n`,
      mime: 'text/plain;charset=utf-8',
      ext: 'txt',
    };
  }

  if (format === 'md') {
    const lines = [
      `# ${record.title}`,
      '',
      `- **Source:** ${record.author || (record.sourceType === 'youtube' ? 'YouTube' : 'Uploaded File')}`,
      record.youtubeUrl ? `- **Link:** ${record.youtubeUrl}` : '',
      `- **Language:** ${record.language}`,
      `- **Words:** ${record.wordCount}`,
      '',
      '## Script',
      '',
      record.fullScript,
    ].filter((l) => l !== '');

    if (record.segments.length > 0) {
      lines.push('', '## Timestamped Segments', '');
      for (const seg of record.segments) {
        const speaker = seg.speaker ? `**${seg.speaker}:** ` : '';
        lines.push(`- \`[${formatTimestamp(seg.start)}]\` ${speaker}${seg.text}`);
      }
    }

    return {
      content: `${lines.join('\n')}\n`,
      mime: 'text/markdown;charset=utf-8',
      ext: 'md',
    };
  }

  const segs =
    record.segments.length > 0
      ? record.segments
      : [{ start: 0, text: record.fullScript }];

  if (format === 'srt') {
    const blocks = segs.map((seg, i) => {
      const nextStart = segs[i + 1]?.start;
      const end =
        seg.end && seg.end > seg.start
          ? seg.end
          : nextStart && nextStart > seg.start
            ? nextStart
            : seg.start + Math.max(3, Math.min(12, Math.ceil(seg.text.length / 18)));
      const text = seg.speaker ? `${seg.speaker}: ${seg.text}` : seg.text;
      return `${i + 1}\n${formatSubtitleTime(seg.start, ',')} --> ${formatSubtitleTime(end, ',')}\n${text}`;
    });
    return {
      content: `${blocks.join('\n\n')}\n`,
      mime: 'text/plain;charset=utf-8',
      ext: 'srt',
    };
  }

  // WebVTT
  const vttBlocks = segs.map((seg, i) => {
    const nextStart = segs[i + 1]?.start;
    const end =
      seg.end && seg.end > seg.start
        ? seg.end
        : nextStart && nextStart > seg.start
          ? nextStart
          : seg.start + Math.max(3, Math.min(12, Math.ceil(seg.text.length / 18)));
    const text = seg.speaker ? `<v ${seg.speaker}>${seg.text}` : seg.text;
    return `${formatSubtitleTime(seg.start, '.')} --> ${formatSubtitleTime(end, '.')}\n${text}`;
  });
  return {
    content: `WEBVTT\n\n${vttBlocks.join('\n\n')}\n`,
    mime: 'text/vtt;charset=utf-8',
    ext: 'vtt',
  };
}

export function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadSavedTranscripts(): TranscriptRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedTranscripts(records: TranscriptRecord[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, MAX_SAVED)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
