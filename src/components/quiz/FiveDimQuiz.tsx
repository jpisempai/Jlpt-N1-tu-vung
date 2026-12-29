import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, RotateCcw, Star, CheckCircle2, XCircle, Turtle } from 'lucide-react';
import { VocabItem } from '../../types/vocab';
import { shuffle } from '../../utils/japanese';
import {
  cleanKanjiOption,
  cleanReadingOption,
  DistractorMode,
  isValidKanjiReadingItem,
  pickHardDistractors,
} from '../../utils/distractors';
import { speakJapanese } from '../../utils/tts';

type QuizDir = 'jp-vi' | 'listen-vi' | 'vi-jp' | 'kanji-hira' | 'hira-kanji';

interface FiveDimQuizProps {
  words: VocabItem[];
  allWords: VocabItem[];
  onStarWords: (ids: string[]) => void;
  onPracticeWord?: (id: string) => void;
  onAnswerResult?: (id: string, ok: boolean, source: string) => void;
}

const DIRECTIONS: Array<{ key: QuizDir; label: string }> = [
  { key: 'jp-vi', label: 'Nhật→Việt' },
  { key: 'listen-vi', label: 'Nghe→Việt' },
  { key: 'vi-jp', label: 'Việt→Nhật' },
  { key: 'kanji-hira', label: 'Kanji→Hira' },
  { key: 'hira-kanji', label: 'Hira→Kanji' },
];

interface QuizQuestion {
  target: VocabItem;
  options: VocabItem[];
}

function buildOptions(target: VocabItem, pool: VocabItem[], dir: QuizDir): VocabItem[] {
  const modeMap: Record<QuizDir, DistractorMode> = {
    'jp-vi': 'meaning',
    'listen-vi': 'listen-meaning',
    'vi-jp': 'vi-jp',
    'kanji-hira': 'reading',
    'hira-kanji': 'kanji',
  };
  const distractors = pickHardDistractors(target, pool, modeMap[dir], 3);
  return shuffle([target, ...distractors]);
}

export const FiveDimQuiz: React.FC<FiveDimQuizProps> = ({
  words,
  allWords,
  onStarWords,
  onPracticeWord,
  onAnswerResult,
}) => {
  const [dir, setDir] = useState<QuizDir>('jp-vi');
  const [countChoice, setCountChoice] = useState<10 | 20 | 30 | 'all'>(10);
  const [phase, setPhase] = useState<'setup' | 'running' | 'result'>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabItem[]>([]);
  const pendingResultRef = useRef<{ id: string; ok: boolean; source: string } | null>(null);
  const onAnswerResultRef = useRef(onAnswerResult);
  onAnswerResultRef.current = onAnswerResult;

  const flushPendingResult = () => {
    const pending = pendingResultRef.current;
    if (!pending) return;
    pendingResultRef.current = null;
    onAnswerResultRef.current?.(pending.id, pending.ok, pending.source);
  };

  useEffect(() => {
    return () => {
      flushPendingResult();
    };
  }, []);

  const distractorPool = useMemo(() => (allWords.length >= 4 ? allWords : words), [allWords, words]);

  const startSession = (sourceWords: VocabItem[], limitAll = false) => {
    const validSource =
      dir === 'kanji-hira' || dir === 'hira-kanji'
        ? sourceWords.filter(isValidKanjiReadingItem)
        : sourceWords;
    const pool = validSource.length >= 4 ? validSource : validSource.length > 0 ? validSource : sourceWords;
    const targetCount = limitAll || countChoice === 'all' ? pool.length : Math.min(countChoice, pool.length);
    const chosen = shuffle(pool).slice(0, targetCount);
    const built = chosen.map((target) => ({
      target,
      options: buildOptions(target, distractorPool, dir),
    }));

    setQuestions(built);
    setIdx(0);
    setPickedId(null);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setWrongWords([]);
    setPhase('running');

    if (dir === 'listen-vi' && built[0]) {
      speakJapanese(built[0].target.kanji || built[0].target.hira, 1);
    }
  };

  const current = questions[idx];

  const handlePick = (optId: string) => {
    if (!current || pickedId !== null) return;
    setPickedId(optId);
    const ok = optId === current.target.id;
    onPracticeWord?.(current.target.id);
    pendingResultRef.current = { id: current.target.id, ok, source: 'Quiz 5 chiều' };
    if (ok) {
      setScore((s) => s + 1);
      setStreak((st) => {
        const next = st + 1;
        setBestStreak((b) => Math.max(b, next));
        return next;
      });
    } else {
      setStreak(0);
      setWrongWords((prev) =>
        prev.some((w) => w.id === current.target.id) ? prev : [...prev, current.target]
      );
    }
  };

  const handleNext = () => {
    flushPendingResult();
    if (idx + 1 >= questions.length) {
      setPhase('result');
      return;
    }
    const nextIdx = idx + 1;
    setIdx(nextIdx);
    setPickedId(null);
    if (dir === 'listen-vi' && questions[nextIdx]) {
      speakJapanese(questions[nextIdx].target.kanji || questions[nextIdx].target.hira, 1);
    }
  };

  if (words.length < 4) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
        Cần ít nhất 4 từ trong danh sách lọc để tạo trắc nghiệm 4 đáp án.
      </div>
    );
  }

  if (phase === 'setup') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2.5">Chọn chiều luyện tập</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {DIRECTIONS.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => setDir(d.key)}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                  dir === d.key
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2.5">Số câu hỏi</h3>
          <div className="grid grid-cols-4 gap-2">
            {([10, 20, 30, 'all'] as const).map((cnt) => (
              <button
                key={String(cnt)}
                type="button"
                onClick={() => setCountChoice(cnt)}
                className={`min-h-[42px] px-2 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors tabular-nums ${
                  countChoice === cnt
                    ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cnt === 'all' ? `Tất cả (${words.length})` : `${cnt} câu`}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => startSession(words)}
          className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
        >
          Bắt đầu trắc nghiệm
        </button>
      </div>
    );
  }

  if (phase === 'result') {
    const accuracy = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="text-center">
          <div className="text-3xl font-bold text-indigo-700 tabular-nums">
            {score} / {questions.length}
          </div>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            Độ chính xác {accuracy}% · Chuỗi đúng dài nhất: {bestStreak}
          </p>
        </div>

        {wrongWords.length > 0 && (
          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Các từ trả lời sai ({wrongWords.length})
              </span>
              <button
                type="button"
                onClick={() => onStarWords(wrongWords.map((w) => w.id))}
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline"
              >
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                Lưu tất cả vào Từ khó
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto rounded-xl border border-slate-100">
              {wrongWords.map((w) => (
                <div key={w.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-jp font-bold text-slate-900">{w.kanji}</span>
                    <span className="font-jp text-indigo-600 ml-1.5">{w.hira}</span>
                    <div className="text-slate-600 mt-0.5">{w.meaning}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakJapanese(w.kanji || w.hira, 1)}
                    className="p-2 rounded-lg bg-slate-50 text-slate-600 hover:text-indigo-700"
                    aria-label="Nghe"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {wrongWords.length > 0 && (
            <button
              type="button"
              onClick={() => startSession(wrongWords, true)}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition-colors"
            >
              Ôn lại {wrongWords.length} câu sai
            </button>
          )}
          <button
            type="button"
            onClick={() => startSession(words)}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
          >
            Làm lượt mới
          </button>
          <button
            type="button"
            onClick={() => setPhase('setup')}
            className="min-h-[44px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200 transition-colors"
          >
            Cấu hình
          </button>
        </div>
      </div>
    );
  }

  const target = current.target;
  const renderOptionText = (opt: VocabItem) => {
    if (dir === 'jp-vi' || dir === 'listen-vi') return { main: opt.meaning, isJp: false };
    if (dir === 'vi-jp') {
      return {
        main: cleanKanjiOption(opt.kanji),
        sub: pickedId !== null && opt.hira !== opt.kanji ? cleanReadingOption(opt.hira) : undefined,
        isJp: true,
      };
    }
    if (dir === 'kanji-hira') return { main: cleanReadingOption(opt.hira), isJp: true };
    return { main: cleanKanjiOption(opt.kanji), isJp: true };
  };

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-slate-600 tabular-nums truncate">
            Câu <strong className="text-slate-900">{idx + 1}/{questions.length}</strong>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            Điểm: <strong className="text-indigo-700">{score}</strong>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <strong className="text-amber-600">{streak}🔥</strong>
          </div>
          <button
            type="button"
            onClick={handleNext}
            className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              pickedId !== null
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            {idx + 1 >= questions.length ? 'Xem KQ →' : 'Tiếp →'}
          </button>
        </div>

        <div className="text-center py-2">
          {dir === 'listen-vi' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => speakJapanese(target.kanji || target.hira, 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                >
                  <Volume2 className="w-4 h-4" />
                  Nghe từ (1.0x)
                </button>
                <button
                  type="button"
                  onClick={() => speakJapanese(target.kanji || target.hira, 0.7)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-medium transition-colors"
                >
                  <Turtle className="w-4 h-4" />
                  Chậm 0.7x
                </button>
              </div>
              {pickedId === null ? (
                <p className="text-xs text-slate-400">Chữ Nhật được ẩn cho đến khi bạn chọn đáp án</p>
              ) : (
                <div className="pt-1">
                  <div className="font-jp text-2xl font-bold text-slate-900">{target.kanji}</div>
                  <div className="font-jp text-sm text-indigo-600 mt-0.5">{target.hira}</div>
                </div>
              )}
            </div>
          ) : dir === 'jp-vi' ? (
            <>
              <div className="font-jp text-3xl sm:text-4xl font-bold text-slate-900">{target.kanji}</div>
              {pickedId !== null && target.hira !== target.kanji && (
                <div className="font-jp text-base text-indigo-600 mt-1">{target.hira}</div>
              )}
              <button
                type="button"
                onClick={() => speakJapanese(target.kanji || target.hira, 1)}
                className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-xs font-medium text-slate-600 hover:text-indigo-700 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Nghe phát âm
              </button>
            </>
          ) : dir === 'vi-jp' ? (
            <div className="text-lg sm:text-2xl font-bold text-slate-900 leading-snug">
              {target.meaning}
            </div>
          ) : dir === 'kanji-hira' ? (
            <>
              <div className="text-xs text-slate-400 mb-1">Chọn cách đọc Hiragana đúng</div>
              <div className="font-jp text-3xl sm:text-4xl font-bold text-slate-900">
                {cleanKanjiOption(target.kanji)}
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-400 mb-1">Chọn chữ Hán tương ứng</div>
              <div className="font-jp text-3xl sm:text-4xl font-bold text-slate-900">
                {cleanReadingOption(target.hira)}
              </div>
            </>
          )}
        </div>

        {pickedId !== null && (
          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-600 text-center">
            <span className="font-jp font-semibold text-slate-900">{target.kanji}</span>
            <span className="font-jp text-indigo-600 ml-1">({target.hira})</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span>{target.meaning}</span>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-2">
          {current.options.map((opt) => {
            const label = renderOptionText(opt);
            const isCorrect = opt.id === target.id;
            const isPicked = opt.id === pickedId;

            let cls =
              'bg-slate-50 border-slate-200 text-slate-800 hover:bg-indigo-50/70 hover:border-indigo-300';
            if (pickedId !== null) {
              if (isCorrect) {
                cls = 'bg-emerald-50 border-emerald-400 text-emerald-900';
              } else if (isPicked) {
                cls = 'bg-rose-50 border-rose-400 text-rose-900';
              } else {
                cls = 'bg-slate-50 border-slate-200 text-slate-400 opacity-70';
              }
            }

            return (
              <button
                key={opt.id}
                type="button"
                disabled={pickedId !== null}
                onClick={() => handlePick(opt.id)}
                className={`min-h-[50px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${cls}`}
              >
                <div className="min-w-0">
                  <div className={`text-sm font-medium leading-snug ${label.isJp ? 'font-jp text-base' : ''}`}>
                    {label.main}
                  </div>
                  {label.sub && (
                    <div className="font-jp text-xs opacity-75 mt-0.5">{label.sub}</div>
                  )}
                </div>
                {pickedId !== null && isCorrect && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                {pickedId !== null && isPicked && !isCorrect && (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode controls moved below play content */}
      <div className="flex items-center justify-between gap-2 px-1 text-xs">
        <span className="text-slate-500">
          Chế độ: <strong className="text-slate-700">{DIRECTIONS.find((d) => d.key === dir)?.label}</strong>
        </span>
        <button
          type="button"
          onClick={() => {
            flushPendingResult();
            setPhase('setup');
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Đổi chế độ
        </button>
      </div>
    </div>
  );
};
