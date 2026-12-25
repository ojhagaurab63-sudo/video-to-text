import { useMemo, useState } from 'react';
import { FileAudio, FileVideo, Search, Trash2, Youtube } from 'lucide-react';
import type { TranscriptRecord } from '../types';
import { formatRelativeDate, formatTimestamp } from '../utils/formatters';

interface HistoryViewProps {
  records: TranscriptRecord[];
  onOpenRecord: (record: TranscriptRecord) => void;
  onDeleteRecord: (id: string) => void;
  onStartNew: () => void;
}

export function HistoryView({
  records,
  onOpenRecord,
  onDeleteRecord,
  onStartNew,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'youtube' | 'upload'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (filter !== 'all' && rec.sourceType !== filter) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        (rec.author || '').toLowerCase().includes(q) ||
        rec.fullScript.toLowerCase().includes(q)
      );
    });
  }, [records, query, filter]);

  return (
    <main className="mx-auto max-w-[1360px] px-5 py-8 sm:px-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Saved Scripts
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Your extracted transcripts stored locally in this browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Filter source"
            className="flex items-center gap-1 rounded-lg bg-subtle p-1"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'youtube', label: 'YouTube' },
                { id: 'upload', label: 'Uploaded' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={filter === opt.id}
                onClick={() => setFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === opt.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-ink-faint" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles or text"
              className="w-56 rounded-lg border border-line bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {records.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <h2 className="font-display text-lg font-semibold text-ink">
              No saved scripts yet
            </h2>
            <p className="mt-1.5 max-w-sm text-sm text-ink-muted">
              Extract a script from a YouTube link or uploaded video and it will
              appear here automatically.
            </p>
            <button
              type="button"
              onClick={onStartNew}
              className="mt-6 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover cursor-pointer"
            >
              Extract First Script
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-ink-muted">
            No saved scripts match your filter.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((rec) => {
              const isAudio = rec.mimeType?.startsWith('audio/');
              return (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-canvas/70 sm:px-6"
                >
                  <button
                    type="button"
                    onClick={() => onOpenRecord(rec)}
                    className="flex min-w-0 flex-1 items-center gap-4 text-left cursor-pointer"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-subtle text-ink-muted">
                      {rec.sourceType === 'youtube' ? (
                        <Youtube className="h-4 w-4 text-accent" />
                      ) : isAudio ? (
                        <FileAudio className="h-4 w-4" />
                      ) : (
                        <FileVideo className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {rec.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                        <span>
                          {rec.author ||
                            (rec.sourceType === 'youtube'
                              ? 'YouTube'
                              : 'Uploaded File')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.language}</span>
                        {rec.durationSeconds ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatTimestamp(rec.durationSeconds)}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {rec.wordCount.toLocaleString()} words
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="hidden text-xs tabular-nums text-ink-faint sm:inline">
                      {formatRelativeDate(rec.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label={`Delete ${rec.title}`}
                      className="rounded-md p-2 text-ink-faint transition-colors hover:bg-subtle hover:text-accent cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
