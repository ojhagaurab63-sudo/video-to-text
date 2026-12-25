import type { ViewTab } from '../types';

interface HeaderProps {
  activeView: ViewTab;
  savedCount: number;
  onChangeView: (view: ViewTab) => void;
  onNewScript: () => void;
}

export function Header({
  activeView,
  savedCount,
  onChangeView,
  onNewScript,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-8 px-5 sm:px-8">
        <button
          type="button"
          onClick={() => onChangeView('workspace')}
          className="font-display text-xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          ScriptCut
        </button>

        <nav className="flex h-full items-center gap-6 sm:gap-8" aria-label="Primary">
          <button
            type="button"
            onClick={() => onChangeView('workspace')}
            className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'workspace'
                ? 'text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Workspace
            {activeView === 'workspace' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeView('history')}
            className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'history'
                ? 'text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {savedCount > 0 ? (
              <span className="inline-flex items-baseline gap-1.5">
                Saved Scripts
                <span className="font-mono text-xs tabular-nums text-ink-faint">
                  {savedCount}
                </span>
              </span>
            ) : (
              'Saved Scripts'
            )}
            {activeView === 'history' && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewScript}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Script
          </button>
        </div>
      </div>
    </header>
  );
}
