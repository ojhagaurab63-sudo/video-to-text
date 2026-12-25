export type SourceType = 'youtube' | 'upload';

export type TargetLanguage = 'original' | 'english' | 'hindi' | 'hinglish';

export type FormatStyle = 'paragraphs' | 'timestamps' | 'speakers';

export type ViewTab = 'workspace' | 'history';

export type OutputTab = 'script' | 'timestamps' | 'summary';

export interface ScriptSegment {
  start: number; // seconds
  end?: number; // seconds
  speaker?: string;
  text: string;
}

export interface ScriptSummary {
  overview: string;
  keyTakeaways: string[];
  chapters: Array<{
    time: string;
    startSeconds: number;
    title: string;
  }>;
}

export interface TranscriptRecord {
  id: string;
  sourceType: SourceType;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  youtubeId?: string;
  youtubeUrl?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  durationSeconds?: number;
  language: string;
  targetLanguage: TargetLanguage;
  fullScript: string;
  segments: ScriptSegment[];
  summary?: ScriptSummary;
  wordCount: number;
  createdAt: string;
  note?: string;
}

export interface YouTubeMeta {
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
}
