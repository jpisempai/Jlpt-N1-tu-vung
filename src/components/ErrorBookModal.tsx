import React, { useMemo, useState } from 'react';
import { X, Volume2, Layers, ListChecks, Clock, ShieldCheck, AlertCircle } from 'lucide-react';
import { ErrorBookMap, VocabItem } from '../types/vocab';
import {
  ERROR_GRADUATE_REQUIRED_STREAK,
  ERROR_MIN_GAP_HOURS,
  formatErrorWaitStatus,
  isErrorEntryEligible,
} from '../utils/storage';
import { speakJapanese } from '../utils/tts';

interface ErrorBookModalProps {
  open: boolean;
  onClose: () => void;
  allWords: VocabItem[];
  errorBook: ErrorBookMap;
  onPracticeErrors: (mode: 'flashcard' | 'quiz') => void;
}

type ErrorFilter = 'all' | 'ready' | 'waiting';

export const ErrorBookModal: React.FC<ErrorBookModalProps> = ({
  open,
  onClose,
  allWords,
  errorBook,
  onPracticeErrors,
}) => {
  const [filter, setFilter] = useState<ErrorFilter>('all');

  const items = useMemo(() => {
    const wordMap = new Map(allWords.map((w) => [w.id, w]));
    const nowMs = Date.now();
    return Object.values(errorBook)
      .map((entry) => {
        const word = wordMap.get(entry.wordId);
        if (!word) return null;
        return {
          entry,
          word,
          eligible: isErrorEntryEligible(entry, nowMs),
          statusLabel: formatErrorWaitStatus(entry, nowMs),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        return b.entry.wrongCount - a.entry.wrongCount;
      });
  }, [allWords, errorBook]);

  const readyCount = items.filter((x) => x.eligible).length;
  const waitingCount = items.length - readyCount;

  const filteredItems = items.filter((x) => {
    if (filter === 'ready') return x.eligible;
    if (filter === 'waiting') return !x.eligible;
    return true;
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sổ ghi lỗi"
    >
      <div
        className="bg-white w-full sm:max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">Sổ ghi lỗi</h2>
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold tabular-nums">
              {items.length} từ
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center"
            aria-label="Đóng sổ ghi lỗi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto p-4 space-y-4">
          {/* Concise graduation rules box */}
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              Điều kiện tự động xóa khỏi sổ lỗi (không xóa thủ công)
            </div>
            <ul className="text-xs text-slate-700 space-y-1 pl-5 list-disc leading-relaxed">
              <li>
                Trả lời đúng <strong>{ERROR_GRADUATE_REQUIRED_STREAK} lần liên tiếp</strong> qua các chế độ ôn tập (Quiz, Flashcard SRS, Ghép câu, Nghe & Nói).
              </li>
              <li>
                3 lần đúng phải ở <strong>3 thời điểm ôn khác nhau</strong> (mỗi lần cách nhau tối thiểu <strong>{ERROR_MIN_GAP_HOURS} giờ</strong>).
              </li>
              <li>
                Nếu làm <strong>sai lại</strong> hoặc chọn <strong>Quên</strong> trong SRS, tiến độ tự đặt lại về <strong>0/{ERROR_GRADUATE_REQUIRED_STREAK}</strong>.
              </li>
            </ul>
          </div>

          {items.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <AlertCircle className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">Sổ ghi lỗi đang trống!</p>
              <p className="text-xs text-slate-500">
                Các từ bạn làm sai hoặc chọn &ldquo;Quên&rdquo; sẽ tự động được ghi vào đây để ôn lại.
              </p>
            </div>
          ) : (
            <>
              {/* Quick review CTAs */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onPracticeErrors('flashcard')}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  <Layers className="w-4 h-4" />
                  Ôn Flashcard
                </button>
                <button
                  type="button"
                  onClick={() => onPracticeErrors('quiz')}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs sm:text-sm font-semibold transition-colors"
                >
                  <ListChecks className="w-4 h-4" />
                  Luyện Quiz
                </button>
              </div>

              {/* Filter tabs */}
              <div className="flex items-center gap-1.5 text-xs">
                {([
                  { key: 'all', label: `Tất cả (${items.length})` },
                  { key: 'ready', label: `Sẵn sàng (${readyCount})` },
                  { key: 'waiting', label: `Đang chờ (${waitingCount})` },
                ] as const).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setFilter(t.key)}
                    className={`px-3 py-1.5 rounded-lg font-medium border transition-colors tabular-nums ${
                      filter === t.key
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Error entries (intentionally NO manual delete button) */}
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {filteredItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Không có từ nào trong nhóm này.
                  </div>
                ) : (
                  filteredItems.map(({ entry, word, eligible, statusLabel }) => (
                    <div key={word.id} className="p-3.5 flex items-start justify-between gap-3 bg-white">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-jp text-base font-bold text-slate-900">
                            {word.kanji}
                          </span>
                          <span className="font-jp text-xs text-indigo-600 font-medium">
                            {word.hira}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-snug">{word.meaning}</p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                          {/* 3-dot graduation progress */}
                          <div className="inline-flex items-center gap-1" title="Tiến độ xóa khỏi sổ lỗi">
                            {Array.from({ length: ERROR_GRADUATE_REQUIRED_STREAK }).map((_, i) => (
                              <span
                                key={i}
                                className={`w-2.5 h-2.5 rounded-full ${
                                  i < entry.correctStreak ? 'bg-emerald-500' : 'bg-slate-200'
                                }`}
                              />
                            ))}
                            <span className="text-[11px] font-semibold text-slate-600 tabular-nums ml-0.5">
                              {entry.correctStreak}/{ERROR_GRADUATE_REQUIRED_STREAK}
                            </span>
                          </div>

                          <span className="text-[11px] text-rose-600 font-medium tabular-nums">
                            Sai {entry.wrongCount} lần
                          </span>

                          {entry.lastSource && (
                            <span className="text-[11px] text-slate-400">
                              · {entry.lastSource}
                            </span>
                          )}
                        </div>

                        <div
                          className={`inline-flex items-center gap-1 text-[11px] font-medium pt-0.5 ${
                            eligible ? 'text-indigo-700' : 'text-amber-700'
                          }`}
                        >
                          <Clock className="w-3 h-3 shrink-0" />
                          {statusLabel}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => speakJapanese(word.kanji || word.hira, 1)}
                        className="shrink-0 w-9 h-9 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center"
                        aria-label="Nghe từ"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
