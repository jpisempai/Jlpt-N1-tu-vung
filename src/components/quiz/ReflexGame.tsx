import React, { useEffect, useState } from 'react';
import { Timer, Trophy, Check, X, RotateCcw } from 'lucide-react';
import { VocabItem } from '../../types/vocab';
import { shuffle } from '../../utils/japanese';

interface ReflexGameProps {
  words: VocabItem[];
  allWords: VocabItem[];
  bestScore: number;
  onUpdateBest: (score: number) => void;
}

interface ReflexRound {
  word: VocabItem;
  shownMeaning: string;
  isMatch: boolean;
}

function makeRound(words: VocabItem[], pool: VocabItem[]): ReflexRound {
  const word = words[Math.floor(Math.random() * words.length)];
  const isMatch = Math.random() < 0.5 || pool.length < 2;
  if (isMatch) {
    return { word, shownMeaning: word.meaning, isMatch: true };
  }
  const others = shuffle(pool.filter((w) => w.id !== word.id));
  return { word, shownMeaning: others[0].meaning, isMatch: false };
}

export const ReflexGame: React.FC<ReflexGameProps> = ({
  words,
  allWords,
  bestScore,
  onUpdateBest,
}) => {
  const [phase, setPhase] = useState<'idle' | 'playing' | 'done'>('idle');
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [round, setRound] = useState<ReflexRound | null>(null);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);

  const pool = allWords.length >= 2 ? allWords : words;

  const startGame = () => {
    setScore(0);
    setCombo(0);
    setTimeLeft(60);
    setFlash(null);
    setRound(makeRound(words, pool));
    setPhase('playing');
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    const t = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(t);
          setPhase('done');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase === 'done' && score > bestScore) {
      onUpdateBest(score);
    }
  }, [phase, score, bestScore, onUpdateBest]);

  const answer = (userSaysTrue: boolean) => {
    if (!round || phase !== 'playing') return;
    const ok = userSaysTrue === round.isMatch;
    if (ok) {
      setScore((s) => s + 1);
      setCombo((c) => c + 1);
      setFlash('ok');
    } else {
      setCombo(0);
      setFlash('bad');
    }
    setRound(makeRound(words, pool));
    window.setTimeout(() => setFlash(null), 180);
  };

  if (words.length < 2) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
        Cần ít nhất 2 từ trong danh sách lọc để chơi Phản xạ 60s.
      </div>
    );
  }

  if (phase === 'idle') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-4">
        <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
          <Trophy className="w-4 h-4 text-amber-500" />
          Kỷ lục hiện tại: <span className="tabular-nums">{bestScore}</span> câu đúng
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Phản xạ Đúng / Sai trong 60 giây</h3>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Nhìn cặp từ Nhật và nghĩa tiếng Việt, bấm Đúng hoặc Sai thật nhanh.
          </p>
        </div>
        <button
          type="button"
          onClick={startGame}
          className="min-h-[46px] px-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
        >
          Bắt đầu 60 giây
        </button>
      </div>
    );
  }

  if (phase === 'done') {
    const isNewRecord = score > 0 && score >= bestScore;
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-4">
        <div className="text-4xl font-bold text-indigo-700 tabular-nums">{score}</div>
        <p className="text-sm text-slate-600">
          {isNewRecord ? 'Kỷ lục mới! ' : ''}Kỷ lục cao nhất: <strong className="tabular-nums">{Math.max(score, bestScore)}</strong>
        </p>
        <button
          type="button"
          onClick={startGame}
          className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          Chơi lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${timeLeft <= 10 ? 'bg-rose-50 text-rose-700' : 'bg-indigo-50 text-indigo-700'}`}>
          <Timer className="w-3.5 h-3.5" />
          {timeLeft}s
        </span>
        <span className="text-slate-700">
          Điểm: <strong className="text-indigo-700">{score}</strong>
          <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
          Combo: <strong className="text-amber-600">{combo}</strong>
        </span>
      </div>

      <div
        className={`bg-white rounded-2xl border p-6 sm:p-8 text-center transition-colors ${
          flash === 'ok'
            ? 'border-emerald-400 bg-emerald-50/40'
            : flash === 'bad'
              ? 'border-rose-400 bg-rose-50/40'
              : 'border-slate-200'
        }`}
      >
        <div className="font-jp text-4xl font-bold text-slate-900">{round?.word.kanji}</div>
        <div className="font-jp text-sm text-indigo-600 mt-1">{round?.word.hira}</div>
        <div className="my-5 border-t border-slate-100" />
        <div className="text-lg sm:text-xl font-semibold text-slate-800">
          {round?.shownMeaning}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => answer(false)}
          className="min-h-[58px] inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-base font-bold active:scale-[0.98] transition-all"
        >
          <X className="w-5 h-5" />
          SAI
        </button>
        <button
          type="button"
          onClick={() => answer(true)}
          className="min-h-[58px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-base font-bold active:scale-[0.98] transition-all"
        >
          <Check className="w-5 h-5" />
          ĐÚNG
        </button>
      </div>
    </div>
  );
};
