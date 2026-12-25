import { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  FileAudio,
  FileVideo,
  Link2,
  Loader2,
  Play,
  Upload,
  X,
} from 'lucide-react';
import type {
  FormatStyle,
  SourceType,
  TargetLanguage,
  YouTubeMeta,
} from '../types';
import {
  extractYouTubeIdClient,
  formatFileSize,
  formatTimestamp,
} from '../utils/formatters';

interface SourcePanelProps {
  sourceType: SourceType;
  onSourceTypeChange: (type: SourceType) => void;
  youtubeUrl: string;
  onYoutubeUrlChange: (url: string) => void;
  youtubeMeta: YouTubeMeta | null;
  onYoutubeMetaChange: (meta: YouTubeMeta | null) => void;
  selectedFile: File | null;
  onFileSelect: (file: File | null) => void;
  fileObjectUrl: string | null;
  fileDuration: number | undefined;
  onFileDurationChange: (seconds: number | undefined) => void;
  mediaRef: React.RefObject<HTMLVideoElement | HTMLAudioElement | null>;
  targetLanguage: TargetLanguage;
  onTargetLanguageChange: (lang: TargetLanguage) => void;
  formatStyle: FormatStyle;
  onFormatStyleChange: (style: FormatStyle) => void;
  isProcessing: boolean;
  onSubmit: () => void;
  fileError: string | null;
  onFileErrorChange: (msg: string | null) => void;
  activeYoutubeEmbed?: { videoId: string; startSeconds: number } | null;
  onCloseYoutubeEmbed?: () => void;
}

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPT_ATTR =
  'video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.mp3,.wav,.m4a,.ogg,.flac,.aac,.opus';

export function SourcePanel({
  sourceType,
  onSourceTypeChange,
  youtubeUrl,
  onYoutubeUrlChange,
  youtubeMeta,
  onYoutubeMetaChange,
  selectedFile,
  onFileSelect,
  fileObjectUrl,
  fileDuration,
  onFileDurationChange,
  mediaRef,
  targetLanguage,
  onTargetLanguageChange,
  formatStyle,
  onFormatStyleChange,
  isProcessing,
  onSubmit,
  fileError,
  onFileErrorChange,
  activeYoutubeEmbed,
  onCloseYoutubeEmbed,
}: SourcePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [isFetchingMeta, setIsFetchingMeta] = useState(false);

  const detectedVideoId = extractYouTubeIdClient(youtubeUrl);

  useEffect(() => {
    setThumbFailed(false);
    if (!detectedVideoId) {
      onYoutubeMetaChange(null);
      return;
    }

    let cancelled = false;
    setIsFetchingMeta(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/youtube-info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: youtubeUrl }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as YouTubeMeta;
        if (!cancelled) {
          onYoutubeMetaChange(data);
        }
      } catch {
        // Silent metadata fallback uses client-side thumbnail
      } finally {
        if (!cancelled) setIsFetchingMeta(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [detectedVideoId, youtubeUrl, onYoutubeMetaChange]);

  const validateAndPickFile = (file: File | undefined | null) => {
    onFileErrorChange(null);
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      onFileErrorChange(
        `File is ${formatFileSize(file.size)}. Maximum supported upload size is 25 MB.`
      );
      return;
    }

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    const allowedExts = [
      '.mp4',
      '.mov',
      '.webm',
      '.mkv',
      '.avi',
      '.m4v',
      '.mp3',
      '.wav',
      '.m4a',
      '.ogg',
      '.flac',
      '.aac',
      '.opus',
    ];
    const isMedia =
      file.type.startsWith('video/') ||
      file.type.startsWith('audio/') ||
      allowedExts.includes(ext);

    if (!isMedia) {
      onFileErrorChange(
        'Please choose a supported video (MP4, MOV, WebM, MKV) or audio (MP3, WAV, M4A, OGG) file.'
      );
      return;
    }

    onFileSelect(file);
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) onYoutubeUrlChange(text.trim());
    } catch {
      // Clipboard API may be blocked in some contexts
    }
  };

  const isAudioFile =
    selectedFile?.type.startsWith('audio/') ||
    /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i.test(selectedFile?.name || '');

  const canSubmit =
    !isProcessing &&
    (sourceType === 'youtube' ? Boolean(detectedVideoId) : Boolean(selectedFile));

  return (
    <aside className="w-full lg:w-[400px] lg:shrink-0">
      <div className="rounded-xl border border-line bg-surface p-5 sm:p-6 lg:sticky lg:top-[88px]">
        <div className="mb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Video to Script
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            Paste a YouTube link or upload any video or audio file to extract clean,
            timestamped text.
          </p>
        </div>

        {/* Functional Segmented Control */}
        <div
          role="tablist"
          aria-label="Input source"
          className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-subtle p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sourceType === 'youtube'}
            onClick={() => onSourceTypeChange('youtube')}
            className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sourceType === 'youtube'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Link2 className="h-4 w-4 shrink-0" />
            YouTube Link
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceType === 'upload'}
            onClick={() => onSourceTypeChange('upload')}
            className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sourceType === 'upload'
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Upload className="h-4 w-4 shrink-0" />
            Upload File
          </button>
        </div>

        {sourceType === 'youtube' ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="youtube-url-input"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                YouTube video URL
              </label>
              <div className="relative flex items-center">
                <input
                  id="youtube-url-input"
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => onYoutubeUrlChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canSubmit) onSubmit();
                  }}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full rounded-lg border border-line bg-canvas py-2.5 pl-3.5 pr-16 text-sm text-ink placeholder:text-ink-faint transition-colors focus:border-line-strong focus:bg-surface focus:outline-none"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  {youtubeUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        onYoutubeUrlChange('');
                        onYoutubeMetaChange(null);
                      }}
                      title="Clear link"
                      aria-label="Clear link"
                      className="rounded p-1.5 text-ink-faint hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePasteClipboard}
                      title="Paste from clipboard"
                      aria-label="Paste from clipboard"
                      className="rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-1.5 text-xs text-ink-faint">
                Supports watch links, youtu.be, Shorts, and live videos
              </p>
            </div>

            {detectedVideoId && (
              <div className="overflow-hidden rounded-lg border border-line bg-canvas">
                {activeYoutubeEmbed &&
                activeYoutubeEmbed.videoId === detectedVideoId ? (
                  <div className="relative aspect-video w-full bg-black">
                    <iframe
                      key={`${activeYoutubeEmbed.videoId}-${activeYoutubeEmbed.startSeconds}`}
                      src={`https://www.youtube-nocookie.com/embed/${activeYoutubeEmbed.videoId}?start=${activeYoutubeEmbed.startSeconds}&autoplay=1&rel=0`}
                      title={youtubeMeta?.title || 'YouTube preview'}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                    {onCloseYoutubeEmbed && (
                      <button
                        type="button"
                        onClick={onCloseYoutubeEmbed}
                        aria-label="Close embedded player"
                        className="absolute right-2 top-2 rounded-md bg-black/70 p-1 text-white hover:bg-black cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="relative aspect-video w-full overflow-hidden bg-subtle">
                    {!thumbFailed ? (
                      <img
                        src={
                          youtubeMeta?.thumbnailUrl ||
                          `https://i.ytimg.com/vi/${detectedVideoId}/hqdefault.jpg`
                        }
                        alt={youtubeMeta?.title || 'YouTube video thumbnail'}
                        referrerPolicy="no-referrer"
                        onError={() => setThumbFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-subtle text-ink-faint">
                        <Play className="h-6 w-6" />
                        <span className="font-mono text-xs">{detectedVideoId}</span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                    <span className="absolute bottom-2 left-2.5 font-mono text-[11px] font-medium text-white/95">
                      ID: {detectedVideoId}
                    </span>
                  </div>
                )}

                <div className="px-3.5 py-2.5">
                  <p className="line-clamp-2 text-sm font-medium leading-snug text-ink">
                    {youtubeMeta?.title ||
                      (isFetchingMeta ? 'Loading video details...' : `Video ${detectedVideoId}`)}
                  </p>
                  {youtubeMeta?.author && (
                    <p className="mt-0.5 truncate text-xs text-ink-muted">
                      {youtubeMeta.author}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => {
                validateAndPickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  validateAndPickFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex min-h-[168px] flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-accent bg-accent-soft'
                    : 'border-line-strong bg-canvas hover:border-ink-muted hover:bg-subtle/60'
                }`}
              >
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink-muted">
                  <Upload className="h-4 w-4" />
                </div>
                <p className="text-sm font-medium text-ink">
                  Drop video or audio file here
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  or click to browse from your device
                </p>
                <p className="mt-3 text-xs text-ink-faint">
                  MP4, MOV, WebM, MKV, MP3, WAV, M4A · Max 25 MB
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-line bg-canvas">
                {fileObjectUrl &&
                  (isAudioFile ? (
                    <div className="flex flex-col gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-surface text-accent">
                          <FileAudio className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-ink">
                            {selectedFile.name}
                          </p>
                          <p className="font-mono text-xs tabular-nums text-ink-faint">
                            {formatFileSize(selectedFile.size)}
                            {fileDuration ? ` · ${formatTimestamp(fileDuration)}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onFileSelect(null)}
                          aria-label="Remove file"
                          className="rounded p-1.5 text-ink-faint hover:bg-subtle hover:text-ink cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <audio
                        ref={mediaRef as React.RefObject<HTMLAudioElement>}
                        src={fileObjectUrl}
                        controls
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (Number.isFinite(dur) && dur > 0) {
                            onFileDurationChange(dur);
                          }
                        }}
                        className="w-full"
                      />
                    </div>
                  ) : (
                    <div>
                      <div className="relative bg-black">
                        <video
                          ref={mediaRef as React.RefObject<HTMLVideoElement>}
                          src={fileObjectUrl}
                          controls
                          preload="metadata"
                          onLoadedMetadata={(e) => {
                            const dur = e.currentTarget.duration;
                            if (Number.isFinite(dur) && dur > 0) {
                              onFileDurationChange(dur);
                            }
                          }}
                          className="max-h-[210px] w-full object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileVideo className="h-4 w-4 shrink-0 text-ink-muted" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {selectedFile.name}
                            </p>
                            <p className="font-mono text-xs tabular-nums text-ink-faint">
                              {formatFileSize(selectedFile.size)}
                              {fileDuration ? ` · ${formatTimestamp(fileDuration)}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onFileSelect(null)}
                          className="rounded px-2 py-1 text-xs font-medium text-ink-muted hover:bg-subtle hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Change
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {fileError && (
              <p className="text-xs font-medium text-accent" role="alert">
                {fileError}
              </p>
            )}
          </div>
        )}

        {/* Clean Divider + Output Settings */}
        <div className="my-5 border-t border-line pt-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="script-language-select"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Script language
              </label>
              <select
                id="script-language-select"
                value={targetLanguage}
                onChange={(e) =>
                  onTargetLanguageChange(e.target.value as TargetLanguage)
                }
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-line-strong focus:bg-surface focus:outline-none"
              >
                <option value="original">Original</option>
                <option value="hinglish">Hinglish</option>
                <option value="hindi">Hindi</option>
                <option value="english">English</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="format-style-select"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                Output style
              </label>
              <select
                id="format-style-select"
                value={formatStyle}
                onChange={(e) =>
                  onFormatStyleChange(e.target.value as FormatStyle)
                }
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-line-strong focus:bg-surface focus:outline-none"
              >
                <option value="paragraphs">Paragraphs</option>
                <option value="timestamps">Timestamps</option>
                <option value="speakers">Speakers</option>
              </select>
            </div>
          </div>
        </div>

        {/* Single High-Intent Action Button */}
        <button
          type="button"
          disabled={!canSubmit}
          onClick={onSubmit}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-ink-faint cursor-pointer"
        >
          {isProcessing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>
                {sourceType === 'youtube' ? 'Extracting script...' : 'Transcribing media...'}
              </span>
            </>
          ) : (
            <span>
              {sourceType === 'youtube' ? 'Extract Script' : 'Transcribe Media'}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
