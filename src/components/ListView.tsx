import React, { useEffect, useRef, useState } from 'react';
import { Play, Square, Star, Check, Volume2, ChevronDown, ChevronUp } from 'lucide-react';
import { ProgressMap, VocabItem } from '../types/vocab';
import { formatDueStatus } from '../utils/storage';
import { speakJapanese, stopSpeech } from '../utils/tts';
import { FuriganaText } from './FuriganaText';

interface ListViewProps {
  words: VocabItem[];
  progress: ProgressMap;
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onToggleStar: (id: string) => void;
  onToggleMastered: (id: string) => void;
}

const PAGE_SIZE = 60;
const READ_MODE_KEY = 'jlpt-n1-list-readmode';

type ListReadMode = 'word' | 'word-example';

function loadReadMode(): ListReadMode {
  try {
    const v = window.localStorage.getItem(READ_MODE_KEY);
    return v === 'word-example' ? 'word-example' : 'word';
  } catch {
    return 'word';
  }
}

export const ListView: React.FC<ListViewProps> = ({
  words,
  progress,
  showFurigana,
  onToggleFurigana,
  onToggleStar,
  onToggleMastered,
}) => {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [activeReadId, setActiveReadId] = useState<string | null>(null);
  const [activeReadStage, setActiveReadStage] = useState<'word' | 'example' | null>(null);
  const [readMode, setReadMode] = useState<ListReadMode>(() => loadReadMode());
  const readModeRef = useRef<ListReadMode>(readMode);
  const stopFlagRef = useRef(false);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    readModeRef.current = readMode;
    try {
      window.localStorage.setItem(READ_MODE_KEY, readMode);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [readMode]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [words.length]);

  // Auto-expand list when scrolling to bottom
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= words.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((c) => Math.min(words.length, c + PAGE_SIZE));
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, words.length]);

  useEffect(() => {
    return () => {
      stopFlagRef.current = true;
      stopSpeech();
    };
  }, []);

  const stopReadingAll = () => {
    stopFlagRef.current = true;
    setPlayingAll(false);
    setActiveReadId(null);
    setActiveReadStage(null);
    stopSpeech();
  };

  const startReadingAll = async () => {
    if (playingAll) {
      stopReadingAll();
      return;
    }
    if (words.length === 0) return;

    stopFlagRef.current = false;
    setPlayingAll(true);

    for (let i = 0; i < words.length; i++) {
      if (stopFlagRef.current) break;
      const w = words[i];
      if (i >= visibleCount) {
        setVisibleCount((c) => Math.max(c, i + PAGE_SIZE));
      }
      setActiveReadId(w.id);
      setActiveReadStage('word');

      window.setTimeout(() => {
        rowRefs.current[w.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);

      await speakJapanese(w.kanji || w.hira, 1);
      if (stopFlagRef.current) break;

      if (readModeRef.current === 'word-example' && w.exampleJp) {
        await new Promise((r) => window.setTimeout(r, 320));
        if (stopFlagRef.current) break;
        setActiveReadStage('example');
        await speakJapanese(w.exampleJp, 1);
        if (stopFlagRef.current) break;
        await new Promise((r) => window.setTimeout(r, 550));
      } else {
        await new Promise((r) => window.setTimeout(r, 450));
      }
    }

    if (!stopFlagRef.current) {
      setPlayingAll(false);
      setActiveReadId(null);
      setActiveReadStage(null);
    }
  };

  const shown = words.slice(0, visibleCount);

  if (words.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        Không có từ nào khớp bộ lọc hiện tại.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500 tabular-nums">
          Hiển thị <strong className="text-slate-800">{shown.length}</strong> / {words.length} từ
          {words.length > PAGE_SIZE && (
            <span className="ml-1.5 hidden sm:inline">· Tự mở rộng khi cuộn cuối trang</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleFurigana}
            className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              showFurigana
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Furigana
          </button>

          <div
            role="group"
            aria-label="Chế độ phát cả danh sách"
            className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200"
          >
            <button
              type="button"
              onClick={() => setReadMode('word')}
              className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                readMode === 'word'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chỉ từ
            </button>
            <button
              type="button"
              onClick={() => setReadMode('word-example')}
              className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                readMode === 'word-example'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Từ + Ví dụ
            </button>
          </div>

          <button
            type="button"
            onClick={startReadingAll}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              playingAll
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
            }`}
          >
            {playingAll ? (
              <>
                <Square className="w-3.5 h-3.5 fill-white" />
                Dừng đọc
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-white" />
                Đọc cả danh sách
              </>
            )}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        {shown.map((w) => {
          const p = progress[w.id];
          const isExpanded = expandedId === w.id;
          const isReading = activeReadId === w.id;

          return (
            <div
              key={w.id}
              ref={(el) => {
                rowRefs.current[w.id] = el;
              }}
              className={`transition-colors ${
                isReading ? 'bg-indigo-50/90' : 'hover:bg-slate-50/70'
              }`}
            >
              <div className="p-3.5 sm:p-4 flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : w.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-jp text-lg font-bold text-slate-900">{w.kanji}</span>
                    <span className="font-jp text-xs sm:text-sm text-indigo-600 font-medium">
                      {w.hira}
                    </span>
                    {w.hanViet && (
                      <span className="text-[11px] tracking-wide text-slate-400">
                        {w.hanViet}
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-slate-700 mt-0.5 leading-snug">{w.meaning}</div>
                  <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
                    <span>{w.pos}</span>
                    <span aria-hidden="true">·</span>
                    <span>{w.lesson}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDueStatus(p?.srs)}</span>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => speakJapanese(w.kanji || w.hira, 1)}
                    className="w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center"
                    aria-label="Nghe từ"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleStar(w.id)}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      p?.starred ? 'bg-amber-50 text-amber-500' : 'bg-slate-100 text-slate-400'
                    }`}
                    aria-label="Đánh dấu từ khó"
                  >
                    <Star className={`w-4 h-4 ${p?.starred ? 'fill-amber-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleMastered(w.id)}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      p?.mastered ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'
                    }`}
                    aria-label="Đánh dấu đã thuộc"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : w.id)}
                    className="w-8 h-9 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                    aria-label="Mở chi tiết"
                  >
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isReading && activeReadStage === 'example' && !isExpanded && w.exampleJp && (
                <div className="px-4 pb-3 pt-0.5 text-xs text-indigo-900/90 border-t border-indigo-100/80 bg-indigo-50/70">
                  <p className="font-jp text-sm text-slate-900 pt-1.5 leading-loose">
                    <FuriganaText
                      text={w.exampleJp}
                      kanji={w.kanji}
                      hira={w.hira}
                      enabled={showFurigana}
                    />
                  </p>
                  {w.exampleVi && <p className="text-slate-600 mt-0.5">{w.exampleVi}</p>}
                </div>
              )}

              {isExpanded && (
                <div className="px-4 pb-4 pt-1 space-y-2.5 border-t border-slate-100 bg-slate-50/60">
                  {w.note && (
                    <p className="text-xs text-slate-600 leading-relaxed pt-2">{w.note}</p>
                  )}
                  <div className="flex items-start justify-between gap-2 pt-1">
                    <div>
                      <p className="font-jp text-sm text-slate-900 leading-loose">
                        <FuriganaText
                          text={w.exampleJp}
                          kanji={w.kanji}
                          hira={w.hira}
                          enabled={showFurigana}
                        />
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{w.exampleVi}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => speakJapanese(w.exampleJp, 1)}
                      className="shrink-0 w-8 h-8 rounded-lg bg-white border border-slate-200 text-indigo-600 flex items-center justify-center"
                      aria-label="Nghe ví dụ"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {w.extraExamples.map((ex, i) => (
                    <div key={i} className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-200/60">
                      <div>
                        <p className="font-jp text-sm text-slate-800 leading-loose">
                          <FuriganaText
                            text={ex.jp}
                            kanji={w.kanji}
                            hira={w.hira}
                            enabled={showFurigana}
                          />
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{ex.vi}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakJapanese(ex.jp, 1)}
                        className="shrink-0 w-8 h-8 rounded-lg bg-white border border-slate-200 text-indigo-600 flex items-center justify-center"
                        aria-label="Nghe ví dụ phụ"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {visibleCount < words.length && (
        <div ref={sentinelRef} className="py-3 text-center">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => Math.min(words.length, c + PAGE_SIZE))}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
          >
            Xem thêm ({words.length - visibleCount} từ còn lại)
          </button>
        </div>
      )}
    </div>
  );
};
