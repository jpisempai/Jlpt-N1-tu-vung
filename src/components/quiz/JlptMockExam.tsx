import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Star, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { VocabItem } from '../../types/vocab';
import { maskSentence, shuffle, splitIntoFourChunks } from '../../utils/japanese';
import {
  cleanKanjiOption,
  cleanReadingOption,
  isValidKanjiReadingItem,
  pickHardDistractors,
} from '../../utils/distractors';

type MockSection = 'm1' | 'm2' | 'm4' | 'm8';

interface MockQuestion {
  id: string;
  section: MockSection;
  word: VocabItem;
  prompt: string;
  subPrompt?: string;
  options: string[];
  correctIndex: number;
  // For 問題8 ordering display
  starPrefix?: string;
  starSuffix?: string;
  starIndex?: number;
  correctOrderLabel?: string;
}

interface JlptMockExamProps {
  words: VocabItem[];
  allWords: VocabItem[];
  onStarWords: (ids: string[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onAnswerResult?: (id: string, ok: boolean, source: string) => void;
}

const SECTION_META: Record<MockSection, { code: string; label: string; seconds: number }> = {
  m1: { code: '問題1', label: 'Cách đọc Kanji', seconds: 22 },
  m2: { code: '問題2', label: 'Chữ Hán', seconds: 22 },
  m4: { code: '問題4', label: 'Điền chỗ trống', seconds: 28 },
  m8: { code: '問題8', label: 'Sắp xếp câu ★', seconds: 45 },
};

function buildQuestion(word: VocabItem, section: MockSection, pool: VocabItem[], idx: number): MockQuestion {
  if (section === 'm1') {
    const distractors = pickHardDistractors(word, pool, 'reading', 3);
    const cleanTargetK = cleanKanjiOption(word.kanji);
    const cleanTargetH = cleanReadingOption(word.hira);
    const masked = maskSentence(word.exampleJp, word.kanji, word.hira, `【${cleanTargetK}】`);
    const opts = shuffle([cleanTargetH, ...distractors.map((d) => cleanReadingOption(d.hira))]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: `「${cleanTargetK}」の読み方として最もよいものを一つ選びなさい。`,
      subPrompt: masked.found ? masked.masked : undefined,
      options: opts,
      correctIndex: opts.indexOf(cleanTargetH),
    };
  }

  if (section === 'm2') {
    const distractors = pickHardDistractors(word, pool, 'kanji', 3);
    const cleanTargetK = cleanKanjiOption(word.kanji);
    const cleanTargetH = cleanReadingOption(word.hira);
    const masked = maskSentence(word.exampleJp, word.kanji, word.hira, `【${cleanTargetH}】`);
    const opts = shuffle([cleanTargetK, ...distractors.map((d) => cleanKanjiOption(d.kanji))]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: `「${cleanTargetH}」の漢字として最もよいものを一つ選びなさい。`,
      subPrompt: masked.found ? masked.masked : word.meaning,
      options: opts,
      correctIndex: opts.indexOf(cleanTargetK),
    };
  }

  if (section === 'm4') {
    const distractors = pickHardDistractors(word, pool, 'cloze', 3);
    const cleanTargetK = cleanKanjiOption(word.kanji);
    const masked = maskSentence(word.exampleJp, word.kanji, word.hira, '（　　）');
    // Vietnamese meaning is deliberately hidden in 問題4
    const opts = shuffle([cleanTargetK, ...distractors.map((d) => cleanKanjiOption(d.kanji))]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: masked.masked,
      options: opts,
      correctIndex: opts.indexOf(cleanTargetK),
    };
  }

  // 問題8: ★ Sentence ordering (Vietnamese meaning hidden)
  const { prefix, chunks, suffix, starIndex } = splitIntoFourChunks(word.tokens, word.exampleJp);
  const indexedOpts = shuffle(chunks.map((text, origIdx) => ({ text, isStar: origIdx === starIndex })));
  return {
    id: `q-${idx}-${word.id}`,
    section: 'm8',
    word,
    prompt: '次の文の ★ に入る最もよいものを一つ選びなさい。',
    options: indexedOpts.map((o) => o.text),
    correctIndex: indexedOpts.findIndex((o) => o.isStar),
    starPrefix: prefix,
    starSuffix: suffix,
    starIndex,
    correctOrderLabel: `${prefix}${chunks.join('')}${suffix}`,
  };
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const JlptMockExam: React.FC<JlptMockExamProps> = ({
  words,
  allWords,
  onStarWords,
  onNotify,
  onAnswerResult,
}) => {
  const [totalCount, setTotalCount] = useState<12 | 20 | 32>(12);
  const [enabled, setEnabled] = useState<Record<MockSection, boolean>>({
    m1: true,
    m2: true,
    m4: true,
    m8: true,
  });
  const [useTimer, setUseTimer] = useState(true);
  const [phase, setPhase] = useState<'setup' | 'running' | 'result'>('setup');
  const [questions, setQuestions] = useState<MockQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const reportedExamRef = useRef(false);

  const pool = useMemo(() => (allWords.length >= 4 ? allWords : words), [allWords, words]);

  const toggleSection = (sec: MockSection) => {
    setEnabled((prev) => {
      const next = { ...prev, [sec]: !prev[sec] };
      if (!Object.values(next).some(Boolean)) return prev;
      return next;
    });
  };

  const startExam = () => {
    const activeSecs = (Object.keys(enabled) as MockSection[]).filter((s) => enabled[s]);
    if (activeSecs.length === 0 || words.length < 4) return;

    const kanjiPool = shuffle(words.filter(isValidKanjiReadingItem));
    const maskPool = shuffle(
      words.filter((w) => w.exampleJp && maskSentence(w.exampleJp, w.kanji, w.hira).found)
    );
    const shuffledWords = shuffle(words);
    const cursors: Record<MockSection, number> = { m1: 0, m2: 0, m4: 0, m8: 0 };

    const built: MockQuestion[] = [];
    for (let i = 0; i < totalCount; i++) {
      const sec = activeSecs[i % activeSecs.length];
      let secPool = shuffledWords;
      if ((sec === 'm1' || sec === 'm2') && kanjiPool.length > 0) secPool = kanjiPool;
      else if (sec === 'm4' && maskPool.length > 0) secPool = maskPool;
      const word = secPool[cursors[sec] % secPool.length];
      cursors[sec] += 1;
      built.push(buildQuestion(word, sec, pool, i));
    }

    const totalSec = built.reduce((sum, q) => sum + SECTION_META[q.section].seconds, 0);
    reportedExamRef.current = false;
    setQuestions(built);
    setAnswers({});
    setCurrentIdx(0);
    setRemaining(totalSec);
    setPhase('running');
  };

  useEffect(() => {
    if (phase !== 'running' || !useTimer) return;
    const timer = window.setInterval(() => {
      setRemaining((r) => (r <= 1 ? 0 : r - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, useTimer]);

  useEffect(() => {
    if (phase === 'running' && useTimer && remaining === 0 && questions.length > 0) {
      setPhase('result');
      onNotify('Hết giờ làm bài! Đề thi đã được tự động nộp.', 'info');
    }
  }, [phase, useTimer, remaining, questions.length, onNotify]);

  // Report only answered exam questions to the Error Notebook once when finished
  useEffect(() => {
    if (phase !== 'result' || reportedExamRef.current || questions.length === 0) return;
    reportedExamRef.current = true;
    questions.forEach((q, i) => {
      if (answers[i] === undefined) return;
      const ok = answers[i] === q.correctIndex;
      onAnswerResult?.(q.word.id, ok, 'Đề JLPT');
    });
  }, [phase, questions, answers, onAnswerResult]);

  const stats = useMemo(() => {
    if (phase !== 'result') return null;
    const perSection: Record<MockSection, { correct: number; total: number }> = {
      m1: { correct: 0, total: 0 },
      m2: { correct: 0, total: 0 },
      m4: { correct: 0, total: 0 },
      m8: { correct: 0, total: 0 },
    };
    let totalCorrect = 0;
    const wrongWords: VocabItem[] = [];

    questions.forEach((q, i) => {
      const picked = answers[i];
      const ok = picked === q.correctIndex;
      perSection[q.section].total += 1;
      if (ok) {
        totalCorrect += 1;
        perSection[q.section].correct += 1;
      } else {
        if (!wrongWords.some((w) => w.id === q.word.id)) {
          wrongWords.push(q.word);
        }
      }
    });

    return { totalCorrect, perSection, wrongWords };
  }, [phase, questions, answers]);

  if (words.length < 4) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
        Cần ít nhất 4 từ trong danh sách lọc để tạo đề JLPT mô phỏng.
      </div>
    );
  }

  if (phase === 'setup') {
    const activeSecs = (Object.keys(enabled) as MockSection[]).filter((s) => enabled[s]);
    let estSec = 0;
    for (let i = 0; i < totalCount; i++) {
      estSec += SECTION_META[activeSecs[i % activeSecs.length]].seconds;
    }

    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2.5">Số câu đề thi</h3>
          <div className="grid grid-cols-3 gap-2">
            {([12, 20, 32] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setTotalCount(cnt)}
                className={`min-h-[42px] rounded-xl border text-sm font-medium tabular-nums transition-colors ${
                  totalCount === cnt
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50'
                }`}
              >
                {cnt} câu
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-2.5">Bật / tắt các phần thi</h3>
          <div className="grid sm:grid-cols-2 gap-2">
            {(Object.keys(SECTION_META) as MockSection[]).map((sec) => {
              const meta = SECTION_META[sec];
              const on = enabled[sec];
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => toggleSection(sec)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    on
                      ? 'bg-indigo-50/70 border-indigo-300 text-indigo-900'
                      : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="font-jp">{meta.code} · {meta.label}</span>
                    <span className="tabular-nums">{meta.seconds}s/câu</span>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Đáp án nhiễu ưu tiên chọn từ cùng từ loại. 問題4 và 問題8 ẩn nghĩa tiếng Việt để sát đề thật.
          </p>
        </div>

        <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-800">Bật đồng hồ đếm ngược</div>
            <div className="text-xs text-slate-500 tabular-nums">
              Dự kiến {formatClock(estSec)} · Tự nộp bài khi hết giờ
            </div>
          </div>
          <input
            type="checkbox"
            checked={useTimer}
            onChange={(e) => setUseTimer(e.target.checked)}
            className="w-5 h-5 accent-indigo-600"
          />
        </label>

        <button
          type="button"
          onClick={startExam}
          className="w-full min-h-[46px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
        >
          Bắt đầu làm đề
        </button>
      </div>
    );
  }

  if (phase === 'result' && stats) {
    const pct = Math.round((stats.totalCorrect / questions.length) * 100);
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="text-center">
            <div className="text-3xl font-bold text-indigo-700 tabular-nums">
              {stats.totalCorrect} / {questions.length} ({pct}%)
            </div>
            <p className="text-xs text-slate-500 mt-1">Kết quả đề JLPT N1 mô phỏng</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(Object.keys(SECTION_META) as MockSection[]).map((sec) => {
              const s = stats.perSection[sec];
              if (s.total === 0) return null;
              return (
                <div key={sec} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                  <div className="font-jp text-xs font-semibold text-slate-600">
                    {SECTION_META[sec].code}
                  </div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {s.correct}/{s.total}
                  </div>
                  <div className="text-[11px] text-slate-500">{SECTION_META[sec].label}</div>
                </div>
              );
            })}
          </div>

          {stats.wrongWords.length > 0 && (
            <button
              type="button"
              onClick={() => onStarWords(stats.wrongWords.map((w) => w.id))}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-sm font-semibold transition-colors"
            >
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              Lưu {stats.wrongWords.length} từ làm sai vào Từ khó ★
            </button>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={startExam}
              className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
            >
              Thi lại đề mới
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

        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {questions.map((q, i) => {
            const picked = answers[i];
            const ok = picked === q.correctIndex;
            return (
              <div key={q.id} className="p-4 space-y-1.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-slate-500 font-medium">
                    Câu {i + 1} · {SECTION_META[q.section].code} ({SECTION_META[q.section].label})
                  </div>
                  {ok ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Đúng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                      <XCircle className="w-3.5 h-3.5" /> Sai
                    </span>
                  )}
                </div>
                <div className="font-jp text-slate-900">{q.correctOrderLabel || q.prompt}</div>
                <div className="text-xs text-slate-600">
                  Đáp án đúng: <span className="font-jp font-semibold text-emerald-700">{q.options[q.correctIndex]}</span>
                  {picked !== undefined && !ok && (
                    <span className="ml-2">
                      · Bạn chọn: <span className="font-jp text-rose-700">{q.options[picked]}</span>
                    </span>
                  )}
                  <span className="ml-2 text-slate-400">({q.word.kanji} — {q.word.meaning})</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="space-y-3">
      {/* Question Card FIRST */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <span className="font-semibold text-indigo-700 truncate">
              Câu {currentIdx + 1}/{questions.length} · {SECTION_META[q.section].code}
            </span>
            {useTimer && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold tabular-nums shrink-0 ${
                  remaining < 30 ? 'bg-rose-50 text-rose-700' : 'bg-indigo-50 text-indigo-700'
                }`}
              >
                <Clock className="w-3 h-3" />
                {formatClock(remaining)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium disabled:opacity-40"
            >
              ←
            </button>
            {currentIdx + 1 < questions.length ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => i + 1)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                  answers[currentIdx] !== undefined
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tiếp →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPhase('result')}
                className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                Nộp bài
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="font-jp text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
            {q.prompt}
          </p>
          {q.subPrompt && (
            <p className="text-xs sm:text-sm text-slate-500 font-jp">{q.subPrompt}</p>
          )}
          {q.section === 'm8' && (
            <div className="mt-1.5 p-2.5 rounded-xl bg-slate-50 font-jp text-sm sm:text-base text-slate-800 leading-loose flex flex-wrap items-center gap-1.5">
              {q.starPrefix && <span>{q.starPrefix}</span>}
              {[0, 1, 2, 3].map((slot) => (
                <span
                  key={slot}
                  className={`inline-flex items-center justify-center min-w-[44px] px-2 py-0.5 border-b-2 text-center ${
                    slot === q.starIndex
                      ? 'border-indigo-600 text-indigo-700 font-bold'
                      : 'border-slate-400 text-slate-400'
                  }`}
                >
                  {slot === q.starIndex ? '★' : '　'}
                </span>
              ))}
              {q.starSuffix && <span>{q.starSuffix}</span>}
            </div>
          )}
        </div>

        <div className="grid gap-2">
          {q.options.map((opt, optIdx) => {
            const selected = answers[currentIdx] === optIdx;
            return (
              <button
                key={optIdx}
                type="button"
                onClick={() => setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }))}
                className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                  selected
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-indigo-50 hover:border-indigo-300'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center shrink-0 ${
                    selected ? 'bg-indigo-500 text-white' : 'bg-white border border-slate-300 text-slate-600'
                  }`}
                >
                  {optIdx + 1}
                </span>
                <span className="font-jp text-sm sm:text-base">{opt}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Question Jump Palette & Exam Controls BELOW */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-600 tabular-nums">
            Đã làm <strong className="text-slate-900">{answeredCount}/{questions.length}</strong>
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Hủy
            </button>
            <button
              type="button"
              onClick={() => setPhase('result')}
              className="font-semibold text-indigo-600 hover:underline"
            >
              Nộp bài ngay
            </button>
          </div>
        </div>
        <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
          {questions.map((_, i) => {
            const isCur = i === currentIdx;
            const isDone = answers[i] !== undefined;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setCurrentIdx(i)}
                className={`h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                  isCur
                    ? 'bg-indigo-600 text-white'
                    : isDone
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'bg-slate-50 text-slate-500 border border-slate-200'
                }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
