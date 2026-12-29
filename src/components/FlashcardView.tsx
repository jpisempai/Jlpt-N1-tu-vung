import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCcw,
  Star,
  Check,
  Volume2,
  Shuffle,
} from 'lucide-react';
import { ProgressMap, SrsRating, UiPrefs, VocabItem } from '../types/vocab';
import {
  calculateNextSrs,
  formatDueStatus,
  formatIntervalLabel,
} from '../utils/storage';
import { speakJapanese } from '../utils/tts';
import { shuffle } from '../utils/japanese';
import { FuriganaText } from './FuriganaText';

interface FlashcardViewProps {
  words: VocabItem[];
  progress: ProgressMap;
  prefs: UiPrefs;
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onUpdatePrefs: (next: UiPrefs) => void;
  onToggleStar: (id: string) => void;
  onToggleMastered: (id: string) => void;
  onRateSrs: (id: string, rating: SrsRating) => void;
}

const SRS_BUTTONS: Array<{
  rating: SrsRating;
  label: string;
  classes: string;
}> = [
  { rating: 1, label: 'Quên', classes: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200' },
  { rating: 2, label: 'Khó', classes: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200' },
  { rating: 3, label: 'Nhớ', classes: 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600' },
  { rating: 4, label: 'Dễ', classes: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200' },
];

export const FlashcardView: React.FC<FlashcardViewProps> = ({
  words,
  progress,
  prefs,
  showFurigana,
  onToggleFurigana,
  onUpdatePrefs,
  onToggleStar,
  onToggleMastered,
  onRateSrs,
}) => {
  const [orderedIds, setOrderedIds] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const deck = useMemo(() => {
    if (!orderedIds) return words;
    const map = new Map(words.map((w) => [w.id, w]));
    const mapped = orderedIds.map((id) => map.get(id)).filter((w): w is VocabItem => Boolean(w));
    return mapped.length === words.length ? mapped : words;
  }, [words, orderedIds]);

  useEffect(() => {
    if (index >= deck.length) {
      setIndex(0);
      setFlipped(false);
    }
  }, [deck.length, index]);

  const current = deck[index];
  const wordProg = current ? progress[current.id] : undefined;

  const srsPreviews = useMemo(() => {
    if (!current) return {} as Record<SrsRating, string>;
    return {
      1: formatIntervalLabel(calculateNextSrs(wordProg?.srs, 1).interval),
      2: formatIntervalLabel(calculateNextSrs(wordProg?.srs, 2).interval),
      3: formatIntervalLabel(calculateNextSrs(wordProg?.srs, 3).interval),
      4: formatIntervalLabel(calculateNextSrs(wordProg?.srs, 4).interval),
    };
  }, [current, wordProg?.srs]);

  const goPrev = () => {
    if (!deck.length) return;
    setFlipped(false);
    setIndex((i) => (i - 1 + deck.length) % deck.length);
  };

  const goNext = () => {
    if (!deck.length) return;
    setFlipped(false);
    setIndex((i) => (i + 1) % deck.length);
  };

  const handleShuffle = () => {
    setOrderedIds(shuffle(words).map((w) => w.id));
    setIndex(0);
    setFlipped(false);
  };

  const handleRate = (rating: SrsRating) => {
    if (!current) return;
    onRateSrs(current.id, rating);
    setFlipped(false);
    if (deck.length > 1) {
      setIndex((i) => (i + 1) % deck.length);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!current) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        speakJapanese(current.kanji || current.hira, 1);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        onToggleStar(current.id);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        onToggleMastered(current.id);
      } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as SrsRating);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!current) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-sm font-medium text-slate-700">Không có từ nào khớp với bộ lọc hiện tại.</p>
        <p className="text-xs text-slate-500 mt-1">Thử đổi trạng thái lọc hoặc xóa từ khóa tìm kiếm.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Slim top counter + quick Prev/Next */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-slate-500 tabular-nums truncate">
          <span className="font-semibold text-slate-800">{index + 1} / {deck.length}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{current.chapter}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{current.lesson}</span>
          <span className="mx-1.5 hidden sm:inline" aria-hidden="true">·</span>
          <span className="text-indigo-600 hidden sm:inline">{formatDueStatus(wordProg?.srs)}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={goPrev}
            className="min-w-[34px] min-h-[34px] rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center justify-center transition-colors"
            aria-label="Thẻ trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            className="min-h-[34px] px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-0.5 transition-colors"
            aria-label="Thẻ tiếp"
          >
            Tiếp
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 3D Flip Card */}
      <div
        className="perspective-1200 cursor-pointer select-none"
        onClick={() => setFlipped((f) => !f)}
      >
        <div
          className={`relative w-full min-h-[320px] sm:min-h-[360px] transition-transform duration-300 ease-out transform-style-3d ${
            flipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* FRONT */}
          <div className="absolute inset-0 backface-hidden bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {current.pos}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{current.lessonTitle}</span>
              </span>
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => speakJapanese(current.kanji || current.hira, 1)}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center justify-center transition-colors"
                  title="Phát âm (A)"
                  aria-label="Phát âm từ"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStar(current.id)}
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors ${
                    wordProg?.starred
                      ? 'bg-amber-50 text-amber-500'
                      : 'bg-slate-100 text-slate-400 hover:text-amber-500'
                  }`}
                  title="Đánh dấu từ khó (S)"
                  aria-label="Đánh dấu từ khó"
                >
                  <Star className={`w-4 h-4 ${wordProg?.starred ? 'fill-amber-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMastered(current.id)}
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors ${
                    wordProg?.mastered
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-slate-100 text-slate-400 hover:text-emerald-600'
                  }`}
                  title="Đánh dấu đã thuộc (M)"
                  aria-label="Đánh dấu đã thuộc"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-center my-auto py-8">
              <div className="font-jp text-5xl sm:text-6xl font-bold tracking-tight text-slate-900">
                {current.kanji}
              </div>
              {prefs.showHira && (
                <div className="font-jp text-xl sm:text-2xl text-indigo-600 font-medium mt-3">
                  {current.hira}
                </div>
              )}
              {prefs.showHanViet && current.hanViet && (
                <div className="text-xs sm:text-sm font-medium tracking-widest text-slate-500 mt-2">
                  {current.hanViet}
                </div>
              )}
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Chạm thẻ hoặc nhấn Space để xem nghĩa & ví dụ</span>
            </div>
          </div>

          {/* BACK */}
          <div className="absolute inset-0 backface-hidden rotate-y-180 bg-white rounded-2xl border border-indigo-200 shadow-sm p-5 sm:p-7 flex flex-col overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                  {current.meaning}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-sm">
                  <span className="font-jp font-semibold text-indigo-600">{current.kanji}</span>
                  {prefs.showHira && (
                    <span className="font-jp text-slate-500">({current.hira})</span>
                  )}
                  {prefs.showHanViet && current.hanViet && (
                    <>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-xs font-medium tracking-wide text-slate-500">
                        {current.hanViet}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => speakJapanese(current.kanji || current.hira, 1)}
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center"
                  aria-label="Nghe từ"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStar(current.id)}
                  className={`min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center ${
                    wordProg?.starred ? 'bg-amber-50 text-amber-500' : 'bg-slate-100 text-slate-400'
                  }`}
                  aria-label="Từ khó"
                >
                  <Star className={`w-4 h-4 ${wordProg?.starred ? 'fill-amber-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMastered(current.id)}
                  className={`min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center ${
                    wordProg?.mastered ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'
                  }`}
                  aria-label="Đã thuộc"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>

            {prefs.showNote && current.note && (
              <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-indigo-50/60 text-xs sm:text-sm text-slate-700 leading-relaxed">
                {current.note}
              </div>
            )}

            {/* Main Example */}
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1">Ví dụ chính</div>
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="font-jp text-sm sm:text-base text-slate-900 leading-loose">
                      <FuriganaText
                        text={current.exampleJp}
                        kanji={current.kanji}
                        hira={current.hira}
                        enabled={showFurigana}
                      />
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600">{current.exampleVi}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakJapanese(current.exampleJp, 1)}
                    className="shrink-0 min-w-[36px] min-h-[36px] rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 flex items-center justify-center transition-colors"
                    aria-label="Nghe ví dụ chính"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Extra Examples */}
              {current.extraExamples && current.extraExamples.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-medium text-slate-400">Ví dụ bổ sung</div>
                  {current.extraExamples.map((ex, i) => (
                    <div key={i} className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="font-jp text-sm text-slate-800 leading-loose">
                          <FuriganaText
                            text={ex.jp}
                            kanji={current.kanji}
                            hira={current.hira}
                            enabled={showFurigana}
                          />
                        </p>
                        <p className="text-xs text-slate-500">{ex.vi}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakJapanese(ex.jp, 1)}
                        className="shrink-0 min-w-[34px] min-h-[34px] rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 flex items-center justify-center transition-colors"
                        aria-label={`Nghe ví dụ phụ ${i + 1}`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* SRS 4-Level Bar (shown when flipped) */}
      {flipped && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3">
          <div className="text-[11px] text-slate-500 text-center mb-2">
            Đánh giá mức nhớ để lên lịch ôn lại (SRS SM-2)
          </div>
          <div className="grid grid-cols-4 gap-2">
            {SRS_BUTTONS.map((btn) => (
              <button
                key={btn.rating}
                type="button"
                onClick={() => handleRate(btn.rating)}
                className={`py-2.5 px-2 rounded-xl border text-center transition-colors ${btn.classes}`}
              >
                <div className="text-xs sm:text-sm font-semibold">{btn.label}</div>
                <div className="text-[11px] opacity-80 tabular-nums mt-0.5">
                  {srsPreviews[btn.rating]}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Navigation controls */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={goPrev}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Thẻ trước
        </button>
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="min-h-[44px] px-4 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-semibold hover:bg-indigo-100 transition-colors"
        >
          {flipped ? 'Mặt trước' : 'Lật thẻ'}
        </button>
        <button
          type="button"
          onClick={goNext}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
        >
          Thẻ tiếp
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Display toggles moved BELOW card */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, showHira: !prefs.showHira })}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            prefs.showHira
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          {prefs.showHira ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          Hira
        </button>
        <button
          type="button"
          onClick={onToggleFurigana}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            showFurigana
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          Furigana
        </button>
        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, showHanViet: !prefs.showHanViet })}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            prefs.showHanViet
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          Hán Việt
        </button>
        <button
          type="button"
          onClick={() => onUpdatePrefs({ ...prefs, showNote: !prefs.showNote })}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            prefs.showNote
              ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          Ghi chú
        </button>
        <button
          type="button"
          onClick={handleShuffle}
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
          title="Xáo trộn thứ tự thẻ"
          aria-label="Xáo trộn thẻ"
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Desktop keyboard hint */}
      <p className="hidden sm:block text-center text-[11px] text-slate-400">
        Phím tắt: Space lật thẻ · ← / → chuyển · A đọc · S từ khó · M đã thuộc · 1–4 đánh giá SRS
      </p>
    </div>
  );
};
