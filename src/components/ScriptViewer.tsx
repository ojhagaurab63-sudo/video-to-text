import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Languages,
  Loader2,
  Pencil,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  OutputTab,
  TargetLanguage,
  TranscriptRecord,
} from '../types';
import {
  buildExportContent,
  countWords,
  downloadTextFile,
  formatTimestamp,
  sanitizeFilename,
} from '../utils/formatters';

interface ScriptViewerProps {
  record: TranscriptRecord | null;
  outputTab: OutputTab;
  onOutputTabChange: (tab: OutputTab) => void;
  isLoading: boolean;
  loadingStage: string;
  error: { message: string; code?: string } | null;
  onSwitchToUpload: () => void;
  onSeekTimestamp: (seconds: number) => void;
  onUpdateRecord: (updated: TranscriptRecord) => void;
  onGenerateSummary: () => Promise<void>;
  isSummarizing: boolean;
  onTranslateRecord: (lang: TargetLanguage) => Promise<void>;
  isTranslating: boolean;
  canSeekUploadedMedia: boolean;
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const lowerQ = q.toLowerCase();
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQ ? (
      <mark
        key={idx}
        className="rounded-xs bg-amber-200/80 px-0.5 text-ink"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function ScriptViewer({
  record,
  outputTab,
  onOutputTabChange,
  isLoading,
  loadingStage,
  error,
  onSwitchToUpload,
  onSeekTimestamp,
  onUpdateRecord,
  onGenerateSummary,
  isSummarizing,
  onTranslateRecord,
  isTranslating,
  canSeekUploadedMedia,
}: ScriptViewerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftScript, setDraftScript] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const translateRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsEditing(false);
    setDraftScript(record?.fullScript || '');
    setSearchQuery('');
  }, [record?.id]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (
        translateRef.current &&
        !translateRef.current.contains(e.target as Node)
      ) {
        setTranslateOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleCopy = async () => {
    if (!record) return;
    let textToCopy = record.fullScript;

    if (outputTab === 'timestamps' && record.segments.length > 0) {
      textToCopy = record.segments
        .map((s) => {
          const spk = s.speaker ? `${s.speaker}: ` : '';
          return `[${formatTimestamp(s.start)}] ${spk}${s.text}`;
        })
        .join('\n');
    } else if (outputTab === 'summary' && record.summary) {
      textToCopy = [
        record.title,
        '',
        'Overview:',
        record.summary.overview,
        '',
        'Key Takeaways:',
        ...record.summary.keyTakeaways.map((t) => `- ${t}`),
        '',
        'Chapters:',
        ...record.summary.chapters.map((c) => `${c.time} - ${c.title}`),
      ].join('\n');
    }

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
  };

  const handleExport = (format: 'txt' | 'srt' | 'vtt' | 'md') => {
    if (!record) return;
    const { content, mime, ext } = buildExportContent(record, format);
    const filename = `${sanitizeFilename(record.title)}.${ext}`;
    downloadTextFile(filename, content, mime);
    setExportOpen(false);
  };

  const handleSaveEdit = () => {
    if (!record) return;
    const trimmed = draftScript.trim();
    onUpdateRecord({
      ...record,
      fullScript: trimmed,
      wordCount: countWords(trimmed),
    });
    setIsEditing(false);
  };

  // 1. Loading State
  if (isLoading) {
    return (
      <section className="flex-1 min-w-0">
        <div className="rounded-xl border border-line bg-surface p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            <p className="text-sm font-medium text-ink">{loadingStage}</p>
          </div>

          <div className="space-y-6">
            <div className="space-y-2.5 border-b border-line pb-5">
              <div className="h-6 w-2/3 animate-pulse rounded bg-subtle" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-subtle" />
            </div>

            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-2">
                  <div
                    className="h-4 animate-pulse rounded bg-subtle"
                    style={{ width: `${92 - (i % 3) * 8}%` }}
                  />
                  <div
                    className="h-4 animate-pulse rounded bg-subtle"
                    style={{ width: `${78 + (i % 2) * 14}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 2. Error State
  if (error) {
    return (
      <section className="flex-1 min-w-0">
        <div className="flex min-h-[420px] flex-col items-start justify-center rounded-xl border border-line bg-surface p-8 sm:p-12">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-ink">
            Could not extract script
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-muted">
            {error.message}
          </p>
          {error.code === 'CAPTIONS_UNAVAILABLE' && (
            <button
              type="button"
              onClick={onSwitchToUpload}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-ink/90 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              Upload video or audio instead
            </button>
          )}
        </div>
      </section>
    );
  }

  // 3. Empty Starter State
  if (!record) {
    return (
      <section className="flex-1 min-w-0">
        <div className="flex min-h-[480px] flex-col justify-between rounded-xl border border-line bg-surface p-8 sm:p-12">
          <div className="max-w-xl pt-4 sm:pt-8">
            <p className="text-xs font-medium tracking-wide text-ink-faint">
              Transcript Workspace
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-[34px]">
              Turn any video into clean, editable script text.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">
              Drop a YouTube URL to pull captions instantly, or upload a video or
              audio recording for accurate speech-to-text transcription. Review
              paragraphs, jump by timestamp, edit inline, or export subtitles.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 border-t border-line pt-7 sm:grid-cols-3">
            <div>
              <p className="text-sm font-medium text-ink">Languages</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Original · Hinglish · Hindi · English
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-ink">Export Formats</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Plain text (TXT) · SRT · WebVTT · Markdown
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-ink">Saved Locally</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Extracted scripts stay in your Saved Scripts library
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 4. Populated Script State
  const paragraphs = record.fullScript
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const filteredSegments = searchQuery.trim()
    ? record.segments.filter((s) =>
        `${s.speaker || ''} ${s.text}`
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase())
      )
    : record.segments;

  return (
    <section className="flex-1 min-w-0">
      <div className="flex flex-col rounded-xl border border-line bg-surface">
        {/* Document Header */}
        <div className="border-b border-line px-6 py-5 sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-semibold leading-snug text-ink sm:text-2xl">
                {record.title}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                <span>
                  {record.author ||
                    (record.sourceType === 'youtube'
                      ? 'YouTube'
                      : 'Uploaded Media')}
                </span>
                {record.durationSeconds ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatTimestamp(record.durationSeconds)}
                    </span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <span>{record.language}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {record.wordCount.toLocaleString()} words
                </span>
              </div>
            </div>

            {record.youtubeUrl && (
              <a
                href={record.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
              >
                Open on YouTube
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {record.note && (
            <p className="mt-3 text-xs text-ink-muted">{record.note}</p>
          )}
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/50 px-6 py-3 sm:px-8">
          <div
            role="tablist"
            aria-label="Transcript view"
            className="flex items-center gap-1 rounded-lg bg-subtle p-1"
          >
            {(
              [
                { id: 'script', label: 'Script' },
                { id: 'timestamps', label: 'Timestamps' },
                { id: 'summary', label: 'Summary' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={outputTab === tab.id}
                onClick={() => {
                  onOutputTabChange(tab.id);
                  if (tab.id === 'summary' && !record.summary && !isSummarizing) {
                    void onGenerateSummary();
                  }
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  outputTab === tab.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {outputTab !== 'summary' && !isEditing && (
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-faint" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find in script"
                  aria-label="Find in script"
                  className="w-36 rounded-lg border border-line bg-surface py-1.5 pl-8 pr-6 text-xs text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none sm:w-44"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 text-ink-faint hover:text-ink cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {/* Convert Language Menu */}
            <div ref={translateRef} className="relative">
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => setTranslateOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isTranslating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Languages className="h-3.5 w-3.5 text-ink-muted" />
                )}
                <span>{isTranslating ? 'Converting...' : 'Language'}</span>
                <ChevronDown className="h-3 w-3 text-ink-faint" />
              </button>

              {translateOpen && (
                <div className="absolute right-0 z-20 mt-1.5 w-40 rounded-lg border border-line bg-surface py-1 shadow-md">
                  {(
                    [
                      { id: 'hinglish', label: 'Hinglish' },
                      { id: 'hindi', label: 'Hindi (Devanagari)' },
                      { id: 'english', label: 'English' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTranslateOpen(false);
                        void onTranslateRecord(opt.id);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ink hover:bg-subtle cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      {record.targetLanguage === opt.id && (
                        <Check className="h-3.5 w-3.5 text-accent" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {outputTab === 'script' && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setDraftScript(record.fullScript);
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5 text-ink-muted" />
                Edit
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-ink-muted" />
                  Copy
                </>
              )}
            </button>

            <div ref={exportRef} className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download
                <ChevronDown className="h-3 w-3 opacity-80" />
              </button>

              {exportOpen && (
                <div className="absolute right-0 z-20 mt-1.5 w-44 rounded-lg border border-line bg-surface py-1 shadow-md">
                  <button
                    type="button"
                    onClick={() => handleExport('txt')}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ink hover:bg-subtle cursor-pointer"
                  >
                    <span>Plain text</span>
                    <span className="font-mono text-[11px] text-ink-faint">.txt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('srt')}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ink hover:bg-subtle cursor-pointer"
                  >
                    <span>SubRip subtitles</span>
                    <span className="font-mono text-[11px] text-ink-faint">.srt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('vtt')}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ink hover:bg-subtle cursor-pointer"
                  >
                    <span>WebVTT captions</span>
                    <span className="font-mono text-[11px] text-ink-faint">.vtt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('md')}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ink hover:bg-subtle cursor-pointer"
                  >
                    <span>Markdown document</span>
                    <span className="font-mono text-[11px] text-ink-faint">.md</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Reading Canvas */}
        <div className="script-scroll max-h-[68vh] overflow-y-auto px-6 py-7 sm:px-8 sm:py-8">
          {outputTab === 'script' &&
            (isEditing ? (
              <div className="space-y-4">
                <textarea
                  value={draftScript}
                  onChange={(e) => setDraftScript(e.target.value)}
                  rows={18}
                  aria-label="Edit script text"
                  className="w-full rounded-lg border border-line bg-canvas p-4 text-[15px] leading-relaxed text-ink focus:border-line-strong focus:bg-surface focus:outline-none"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs tabular-nums text-ink-faint">
                    {countWords(draftScript).toLocaleString()} words
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftScript(record.fullScript);
                        setIsEditing(false);
                      }}
                      className="rounded-lg border border-line px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-white hover:bg-accent-hover cursor-pointer"
                    >
                      Save changes
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="max-w-[70ch] space-y-5 text-[15.5px] leading-[1.72] text-ink">
                {paragraphs.map((para, idx) => (
                  <p key={idx} className="whitespace-pre-line">
                    {renderHighlightedText(para, searchQuery)}
                  </p>
                ))}
              </div>
            ))}

          {outputTab === 'timestamps' && (
            <div className="space-y-1">
              {(record.youtubeId || canSeekUploadedMedia) && (
                <p className="mb-4 text-xs text-ink-faint">
                  {record.youtubeId
                    ? 'Click any timestamp to jump the video preview.'
                    : 'Click any timestamp to seek the uploaded media player.'}
                </p>
              )}

              {filteredSegments.length === 0 ? (
                <p className="py-8 text-sm text-ink-muted">
                  No timestamped lines match “{searchQuery}”.
                </p>
              ) : (
                <div className="divide-y divide-line">
                  {filteredSegments.map((seg, idx) => (
                    <div
                      key={`${seg.start}-${idx}`}
                      className="group grid grid-cols-[64px_1fr] items-baseline gap-4 py-3 sm:grid-cols-[76px_1fr]"
                    >
                      <button
                        type="button"
                        onClick={() => onSeekTimestamp(seg.start)}
                        disabled={!record.youtubeId && !canSeekUploadedMedia}
                        className="text-left font-mono text-xs font-medium tabular-nums text-accent transition-opacity hover:underline disabled:cursor-default disabled:text-ink-faint disabled:no-underline cursor-pointer"
                        title={
                          record.youtubeId || canSeekUploadedMedia
                            ? `Jump to ${formatTimestamp(seg.start)}`
                            : undefined
                        }
                      >
                        {formatTimestamp(seg.start)}
                      </button>
                      <p className="text-[15px] leading-relaxed text-ink">
                        {seg.speaker && (
                          <span className="mr-2 font-medium text-ink">
                            {seg.speaker}:
                          </span>
                        )}
                        {renderHighlightedText(seg.text, searchQuery)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {outputTab === 'summary' && (
            <div className="max-w-[70ch]">
              {isSummarizing ? (
                <div className="flex items-center gap-3 py-8 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  Generating summary and chapters from transcript...
                </div>
              ) : record.summary ? (
                <div className="space-y-8">
                  <div>
                    <h3 className="font-display text-base font-semibold text-ink">
                      Overview
                    </h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
                      {record.summary.overview}
                    </p>
                  </div>

                  {record.summary.keyTakeaways.length > 0 && (
                    <div className="border-t border-line pt-6">
                      <h3 className="font-display text-base font-semibold text-ink">
                        Key Takeaways
                      </h3>
                      <ul className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-ink">
                        {record.summary.keyTakeaways.map((item, idx) => (
                          <li key={idx} className="flex items-baseline gap-3">
                            <span className="font-mono text-xs tabular-nums text-ink-faint">
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {record.summary.chapters.length > 0 && (
                    <div className="border-t border-line pt-6">
                      <h3 className="font-display text-base font-semibold text-ink">
                        Chapters
                      </h3>
                      <div className="mt-3 divide-y divide-line">
                        {record.summary.chapters.map((ch, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-[64px_1fr] items-baseline gap-4 py-2.5 sm:grid-cols-[76px_1fr]"
                          >
                            <button
                              type="button"
                              onClick={() => onSeekTimestamp(ch.startSeconds)}
                              disabled={!record.youtubeId && !canSeekUploadedMedia}
                              className="text-left font-mono text-xs font-medium tabular-nums text-accent hover:underline disabled:cursor-default disabled:text-ink-faint disabled:no-underline cursor-pointer"
                            >
                              {ch.time}
                            </button>
                            <span className="text-[15px] text-ink">{ch.title}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-8">
                  <p className="text-sm text-ink-muted">
                    Create a concise overview, bullet takeaways, and timestamped
                    chapters from this script.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onGenerateSummary()}
                    className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover cursor-pointer"
                  >
                    Generate Summary
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
