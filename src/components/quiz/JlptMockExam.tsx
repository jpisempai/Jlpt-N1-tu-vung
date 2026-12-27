import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Star, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { VocabItem } from '../../types/vocab';
import { maskSentence, shuffle, splitIntoFourChunks } from '../../utils/japanese';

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
}

const SECTION_META: Record<MockSection, { code: string; label: string; seconds: number }> = {
  m1: { code: '問題1', label: 'Cách đọc Kanji', seconds: 22 },
  m2: { code: '問題2', label: 'Chữ Hán', seconds: 22 },
  m4: { code: '問題4', label: 'Điền chỗ trống', seconds: 28 },
  m8: { code: '問題8', label: 'Sắp xếp câu ★', seconds: 45 },
};

function pickSamePosDistractors(target: VocabItem, pool: VocabItem[], count = 3): VocabItem[] {
  const samePos = shuffle(pool.filter((w) => w.id !== target.id && w.pos === target.pos));
  const others = shuffle(pool.filter((w) => w.id !== target.id && w.pos !== target.pos));
  return [...samePos, ...others].slice(0, count);
}

function buildQuestion(word: VocabItem, section: MockSection, pool: VocabItem[], idx: number): MockQuestion {
  const distractors = pickSamePosDistractors(word, pool, 3);

  if (section === 'm1') {
    const opts = shuffle([word.hira, ...distractors.map((d) => d.hira)]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: `「${word.kanji}」の読み方として最もよいものを一つ選びなさい。`,
      subPrompt: word.exampleJp.includes(word.kanji) ? word.exampleJp : undefined,
      options: opts,
      correctIndex: opts.indexOf(word.hira),
    };
  }

  if (section === 'm2') {
    const opts = shuffle([word.kanji, ...distractors.map((d) => d.kanji)]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: `「${word.hira}」の漢字として最もよいものを一つ選びなさい。`,
      subPrompt: word.meaning,
      options: opts,
      correctIndex: opts.indexOf(word.kanji),
    };
  }

  if (section === 'm4') {
    const masked = maskSentence(word.exampleJp, word.kanji, word.hira, '（　　）');
    // Vietnamese meaning is deliberately hidden in 問題4
    const opts = shuffle([word.kanji, ...distractors.map((d) => d.kanji)]);
    return {
      id: `q-${idx}-${word.id}`,
      section,
      word,
      prompt: masked.masked,
      options: opts,
      correctIndex: opts.indexOf(word.kanji),
    };
  }

  // 問題8: ★ Sentence ordering (Vietnamese meaning hidden)
  const { prefix, chunks, suffix, starIndex } = splitIntoFourChunks(word.tokens, word.exampleJp);
  const starChunk = chunks[starIndex] || chunks[chunks.length - 1];
  const opts = shuffle([...chunks]);
  return {
    id: `q-${idx}-${word.id}`,
    section: 'm8',
    word,
    prompt: '次の文の ★ に入る最もよいものを一つ選びなさい。',
    options: opts,
    correctIndex: opts.indexOf(starChunk),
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

    const shuffledWords = shuffle(words);
    const built: MockQuestion[] = [];
    for (let i = 0; i < totalCount; i++) {
      const sec = activeSecs[i % activeSecs.length];
      const word = shuffledWords[i % shuffledWords.length];
      built.push(buildQuestion(word, sec, pool, i));
    }

    const totalSec = built.reduce((sum, q) => sum + SECTION_META[q.section].seconds, 0);
    setQuestions(built);
    setAnswers({});
    setCurrentIdx(0);
    setRemaining(totalSec);
    setPhase('running');
  };

  useEffect(() => {
    if (phase !== 'running' || !useTimer) return;
    const timer = window.setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          window.clearInterval(timer);
          setPhase('result');
          onNotify('Hết giờ làm bài! Đề thi đã được tự động nộp.', 'info');
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, useTimer, onNotify]);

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
            Đáp án nhiễu ưu tiên chọn từ cùng từ loại (pos). 問題4 và 問題8 ẩn nghĩa tiếng Việt để sát đề thật.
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
    <div className="space-y-4">
      {/* Top status bar */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="font-medium text-slate-600 tabular-nums">
          Đã làm <strong className="text-slate-900">{answeredCount}/{questions.length}</strong>
        </div>
        <div className="flex items-center gap-2">
          {useTimer && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold tabular-nums ${
                remaining < 30 ? 'bg-rose-50 text-rose-700' : 'bg-indigo-50 text-indigo-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formatClock(remaining)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setPhase('setup')}
            className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Hủy
          </button>
        </div>
      </div>

      {/* Question Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="text-xs font-medium text-indigo-700">
          Câu {currentIdx + 1} · {SECTION_META[q.section].code} — {SECTION_META[q.section].label}
        </div>

        <div className="space-y-2">
          <p className="font-jp text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
            {q.prompt}
          </p>
          {q.subPrompt && (
            <p className="text-xs sm:text-sm text-slate-500 font-jp">{q.subPrompt}</p>
          )}
          {q.section === 'm8' && (
            <div className="mt-2 p-3 rounded-xl bg-slate-50 font-jp text-sm sm:text-base text-slate-800 leading-loose flex flex-wrap items-center gap-1.5">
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
                className={`min-h-[50px] px-4 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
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

        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="min-h-[42px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-medium disabled:opacity-40"
          >
            ← Trước
          </button>
          {currentIdx + 1 < questions.length ? (
            <button
              type="button"
              onClick={() => setCurrentIdx((i) => i + 1)}
              className="min-h-[42px] px-5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
            >
              Câu tiếp →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPhase('result')}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              Nộp bài
            </button>
          )}
        </div>
      </div>

      {/* Question Jump Palette */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">Bảng nhảy câu</span>
          <button
            type="button"
            onClick={() => setPhase('result')}
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            Nộp bài ngay
          </button>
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
                className={`h-9 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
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
