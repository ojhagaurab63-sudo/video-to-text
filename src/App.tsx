import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { ScriptViewer } from './components/ScriptViewer';
import { SourcePanel } from './components/SourcePanel';
import type {
  FormatStyle,
  OutputTab,
  ScriptSummary,
  SourceType,
  TargetLanguage,
  TranscriptRecord,
  ViewTab,
  YouTubeMeta,
} from './types';
import {
  extractYouTubeIdClient,
  loadSavedTranscripts,
  persistSavedTranscripts,
} from './utils/formatters';

export default function App() {
  const [activeView, setActiveView] = useState<ViewTab>('workspace');
  const [sourceType, setSourceType] = useState<SourceType>('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeMeta, setYoutubeMeta] = useState<YouTubeMeta | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileObjectUrl, setFileObjectUrl] = useState<string | null>(null);
  const [fileDuration, setFileDuration] = useState<number | undefined>(undefined);
  const [fileError, setFileError] = useState<string | null>(null);

  const [targetLanguage, setTargetLanguage] =
    useState<TargetLanguage>('original');
  const [formatStyle, setFormatStyle] = useState<FormatStyle>('paragraphs');

  const [currentRecord, setCurrentRecord] = useState<TranscriptRecord | null>(
    null
  );
  const [outputTab, setOutputTab] = useState<OutputTab>('script');
  const [savedRecords, setSavedRecords] = useState<TranscriptRecord[]>(() =>
    loadSavedTranscripts()
  );

  const [isLoading, setIsLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [error, setError] = useState<{ message: string; code?: string } | null>(
    null
  );
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [activeYoutubeEmbed, setActiveYoutubeEmbed] = useState<{
    videoId: string;
    startSeconds: number;
  } | null>(null);

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  useEffect(() => {
    persistSavedTranscripts(savedRecords);
  }, [savedRecords]);

  useEffect(() => {
    return () => {
      if (fileObjectUrl) URL.revokeObjectURL(fileObjectUrl);
    };
  }, [fileObjectUrl]);

  const handleFileSelect = useCallback(
    (file: File | null) => {
      if (fileObjectUrl) URL.revokeObjectURL(fileObjectUrl);
      setFileDuration(undefined);
      setFileError(null);
      setSelectedFile(file);
      if (file) {
        setFileObjectUrl(URL.createObjectURL(file));
      } else {
        setFileObjectUrl(null);
      }
    },
    [fileObjectUrl]
  );

  const saveOrUpdateRecord = useCallback((record: TranscriptRecord) => {
    setCurrentRecord(record);
    setSavedRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === record.id);
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = record;
        return copy;
      }
      return [record, ...prev];
    });
  }, []);

  const handleSubmit = async () => {
    setError(null);
    setActiveYoutubeEmbed(null);

    if (sourceType === 'youtube') {
      const videoId = extractYouTubeIdClient(youtubeUrl);
      if (!videoId) {
        setError({ message: 'Please enter a valid YouTube video URL.' });
        return;
      }

      setIsLoading(true);
      setLoadingStage('Transcribing YouTube video and formatting script...');

      try {
        const res = await fetch('/api/transcribe-youtube', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: youtubeUrl,
            targetLanguage,
            formatStyle,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          if (data.metadata) setYoutubeMeta(data.metadata);
          setError({
            message:
              data.error || 'Failed to extract script from this YouTube link.',
            code: data.code,
          });
          return;
        }

        const rec = data as TranscriptRecord;
        saveOrUpdateRecord(rec);
        setOutputTab(formatStyle === 'timestamps' ? 'timestamps' : 'script');
      } catch {
        setError({
          message:
            'Network error while reaching the server. Please check your connection and try again.',
        });
      } finally {
        setIsLoading(false);
        setLoadingStage('');
      }
      return;
    }

    // Upload file mode
    if (!selectedFile) {
      setFileError('Please select a video or audio file first.');
      return;
    }

    setIsLoading(true);
    setLoadingStage(
      selectedFile.type.startsWith('audio/')
        ? 'Transcribing audio track into text...'
        : 'Listening to video and transcribing spoken script...'
    );

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('targetLanguage', targetLanguage);
      formData.append('formatStyle', formatStyle);
      if (fileDuration && Number.isFinite(fileDuration)) {
        formData.append('durationSeconds', String(Math.round(fileDuration)));
      }

      const res = await fetch('/api/transcribe-upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError({
          message: data.error || 'Failed to transcribe the uploaded file.',
        });
        return;
      }

      const rec = data as TranscriptRecord;
      saveOrUpdateRecord(rec);
      setOutputTab(formatStyle === 'timestamps' ? 'timestamps' : 'script');
    } catch {
      setError({
        message:
          'Upload failed due to a network error. Please verify your file is under 25 MB and try again.',
      });
    } finally {
      setIsLoading(false);
      setLoadingStage('');
    }
  };

  const handleGenerateSummary = async () => {
    if (!currentRecord) return;
    setIsSummarizing(true);
    try {
      const res = await fetch('/api/format-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'summarize',
          title: currentRecord.title,
          fullScript: currentRecord.fullScript,
          segments: currentRecord.segments,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.summary) return;
      saveOrUpdateRecord({
        ...currentRecord,
        summary: data.summary as ScriptSummary,
      });
    } catch {
      // Leave tab in retry state cleanly
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleTranslateRecord = async (lang: TargetLanguage) => {
    if (!currentRecord) return;
    setIsTranslating(true);
    try {
      const res = await fetch('/api/format-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'translate',
          title: currentRecord.title,
          fullScript: currentRecord.fullScript,
          segments: currentRecord.segments,
          targetLanguage: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError({ message: data.error || 'Language conversion failed.' });
        return;
      }
      saveOrUpdateRecord({
        ...currentRecord,
        language: data.language || lang,
        targetLanguage: lang,
        fullScript: data.fullScript || currentRecord.fullScript,
        segments: data.segments || currentRecord.segments,
        wordCount: data.wordCount || currentRecord.wordCount,
      });
    } catch {
      setError({ message: 'Could not convert script language right now.' });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSeekTimestamp = (seconds: number) => {
    if (!currentRecord) return;
    if (
      currentRecord.sourceType === 'youtube' &&
      currentRecord.youtubeId
    ) {
      setSourceType('youtube');
      setYoutubeUrl(
        currentRecord.youtubeUrl ||
          `https://www.youtube.com/watch?v=${currentRecord.youtubeId}`
      );
      setActiveYoutubeEmbed({
        videoId: currentRecord.youtubeId,
        startSeconds: Math.max(0, Math.floor(seconds)),
      });
      return;
    }
    if (mediaRef.current) {
      mediaRef.current.currentTime = Math.max(0, seconds);
      mediaRef.current.play().catch(() => {});
    }
  };

  const handleNewScript = () => {
    setActiveView('workspace');
    setCurrentRecord(null);
    setError(null);
    setFileError(null);
    setYoutubeUrl('');
    setYoutubeMeta(null);
    setActiveYoutubeEmbed(null);
    handleFileSelect(null);
    setOutputTab('script');
  };

  const handleOpenSaved = (rec: TranscriptRecord) => {
    setCurrentRecord(rec);
    setError(null);
    setOutputTab('script');
    setActiveView('workspace');
    if (rec.sourceType === 'youtube' && rec.youtubeId) {
      setSourceType('youtube');
      setYoutubeUrl(
        rec.youtubeUrl || `https://www.youtube.com/watch?v=${rec.youtubeId}`
      );
      setActiveYoutubeEmbed(null);
    } else {
      setSourceType('upload');
    }
  };

  const handleDeleteSaved = (id: string) => {
    setSavedRecords((prev) => prev.filter((r) => r.id !== id));
    if (currentRecord?.id === id) {
      setCurrentRecord(null);
    }
  };

  const canSeekUploadedMedia = Boolean(
    currentRecord?.sourceType === 'upload' &&
      fileObjectUrl &&
      selectedFile &&
      currentRecord.fileName === selectedFile.name
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header
        activeView={activeView}
        savedCount={savedRecords.length}
        onChangeView={setActiveView}
        onNewScript={handleNewScript}
      />

      {activeView === 'history' ? (
        <HistoryView
          records={savedRecords}
          onOpenRecord={handleOpenSaved}
          onDeleteRecord={handleDeleteSaved}
          onStartNew={handleNewScript}
        />
      ) : (
        <main className="mx-auto max-w-[1360px] px-5 py-7 sm:px-8 sm:py-9">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
            <SourcePanel
              sourceType={sourceType}
              onSourceTypeChange={(t) => {
                setSourceType(t);
                setError(null);
              }}
              youtubeUrl={youtubeUrl}
              onYoutubeUrlChange={setYoutubeUrl}
              youtubeMeta={youtubeMeta}
              onYoutubeMetaChange={setYoutubeMeta}
              selectedFile={selectedFile}
              onFileSelect={handleFileSelect}
              fileObjectUrl={fileObjectUrl}
              fileDuration={fileDuration}
              onFileDurationChange={setFileDuration}
              mediaRef={mediaRef}
              targetLanguage={targetLanguage}
              onTargetLanguageChange={setTargetLanguage}
              formatStyle={formatStyle}
              onFormatStyleChange={setFormatStyle}
              isProcessing={isLoading}
              onSubmit={() => void handleSubmit()}
              fileError={fileError}
              onFileErrorChange={setFileError}
              activeYoutubeEmbed={activeYoutubeEmbed}
              onCloseYoutubeEmbed={() => setActiveYoutubeEmbed(null)}
            />

            <ScriptViewer
              record={currentRecord}
              outputTab={outputTab}
              onOutputTabChange={setOutputTab}
              isLoading={isLoading}
              loadingStage={loadingStage}
              error={error}
              onSwitchToUpload={() => {
                setSourceType('upload');
                setError(null);
              }}
              onSeekTimestamp={handleSeekTimestamp}
              onUpdateRecord={saveOrUpdateRecord}
              onGenerateSummary={handleGenerateSummary}
              isSummarizing={isSummarizing}
              onTranslateRecord={handleTranslateRecord}
              isTranslating={isTranslating}
              canSeekUploadedMedia={canSeekUploadedMedia}
            />
          </div>
        </main>
      )}
    </div>
  );
}
