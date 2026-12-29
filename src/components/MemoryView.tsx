import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import { VocabItem } from '../types/vocab';
import { shuffle } from '../utils/japanese';
import { speakJapanese } from '../utils/tts';

type MemMode = 'jp-vi' | 'kanji-kana';

interface MemCard {
  uid: string;
  wordId: string;
  side: 'a' | 'b';
  label: string;
  isJp: boolean;
  speakText?: string;
}

interface MemoryViewProps {
  words: VocabItem[];
  onPracticeWord?: (id: string) => void;
}

export const MemoryView: React.FC<MemoryViewProps> = ({ words, onPracticeWord }) => {
  const [pairTarget, setPairTarget] = useState<6 | 8>(6);
  const [mode, setMode] = useState<MemMode>('jp-vi');
  const [cards, setCards] = useState<MemCard[]>([]);
  const [openIdx, setOpenIdx] = useState<number[]>([]);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [moves, setMoves] = useState(0);
  const [actualPairs, setActualPairs] = useState(0);
  const [locked, setLocked] = useState(false);

  const initGame = useCallback(() => {
    const source =
      mode === 'kanji-kana'
        ? words.filter((w) => w.kanji && w.hira && w.kanji !== w.hira)
        : words;
    const pool = source.length >= 2 ? source : words;
    const count = Math.min(pairTarget, pool.length);
    const chosen = shuffle(pool).slice(0, count);

    const deck: MemCard[] = chosen.flatMap<MemCard>((w) => {
      if (mode === 'jp-vi') {
        return [
          { uid: `${w.id}-a`, wordId: w.id, side: 'a', label: w.kanji, isJp: true, speakText: w.kanji || w.hira },
          { uid: `${w.id}-b`, wordId: w.id, side: 'b', label: w.meaning, isJp: false },
        ];
      }
      return [
        { uid: `${w.id}-a`, wordId: w.id, side: 'a', label: w.kanji, isJp: true, speakText: w.kanji || w.hira },
        { uid: `${w.id}-b`, wordId: w.id, side: 'b', label: w.hira, isJp: true, speakText: w.hira },
      ];
    });

    setCards(shuffle(deck));
    setActualPairs(count);
    setOpenIdx([]);
    setMatchedIds(new Set());
    setMoves(0);
    setLocked(false);
  }, [words, pairTarget, mode]);

  useEffect(() => {
    initGame();
  }, [initGame]);

  const handleFlip = (i: number) => {
    if (locked) return;
    const card = cards[i];
    if (!card || matchedIds.has(card.wordId) || openIdx.includes(i)) return;

    if (card.speakText) {
      speakJapanese(card.speakText, 1);
    }

    const nextOpen = [...openIdx, i];
    setOpenIdx(nextOpen);

    if (nextOpen.length === 2) {
      setMoves((m) => m + 1);
      const first = cards[nextOpen[0]];
      const second = cards[nextOpen[1]];
      if (first.wordId === second.wordId && first.side !== second.side) {
        setMatchedIds((prev) => {
          const next = new Set(prev);
          next.add(first.wordId);
          return next;
        });
        onPracticeWord?.(first.wordId);
        setOpenIdx([]);
      } else {
        setLocked(true);
        window.setTimeout(() => {
          setOpenIdx([]);
          setLocked(false);
        }, 700);
      }
    }
  };

  if (words.length < 2) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        Cần ít nhất 2 từ trong danh sách lọc để chơi Lật hình tìm cặp.
      </div>
    );
  }

  const isDone = actualPairs > 0 && matchedIds.size === actualPairs;

  return (
    <div className="space-y-3">
      {isDone && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-emerald-600 shrink-0" />
            <div className="text-sm font-semibold text-emerald-900">
              Hoàn thành sau {moves} lượt lật!
            </div>
          </div>
          <button
            type="button"
            onClick={initGame}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Chơi lại
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {cards.map((card, i) => {
          const isMatched = matchedIds.has(card.wordId);
          const isRevealed = isMatched || openIdx.includes(i);

          return (
            <button
              key={card.uid}
              type="button"
              onClick={() => handleFlip(i)}
              className={`min-h-[76px] sm:min-h-[88px] p-2 rounded-2xl border flex items-center justify-center text-center transition-all active:scale-[0.97] ${
                isMatched
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : isRevealed
                    ? 'bg-white border-indigo-400 text-slate-900 shadow-sm'
                    : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {isRevealed ? (
                <span
                  className={
                    card.isJp
                      ? 'font-jp text-base sm:text-lg font-bold leading-snug'
                      : 'text-[11px] sm:text-xs font-medium leading-snug line-clamp-3'
                  }
                >
                  {card.label}
                </span>
              ) : (
                <span className="font-jp text-xl font-bold text-indigo-200">N1</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Options & stats moved BELOW the card grid */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
        <div className="flex items-center gap-1.5">
          <div className="flex p-0.5 bg-slate-100 rounded-lg">
            {([6, 8] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setPairTarget(cnt)}
                className={`px-2.5 py-1.5 rounded-md font-medium tabular-nums ${
                  pairTarget === cnt ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                {cnt} cặp
              </button>
            ))}
          </div>

          <div className="flex p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('jp-vi')}
              className={`px-2.5 py-1.5 rounded-md font-medium ${
                mode === 'jp-vi' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Nhật↔Việt
            </button>
            <button
              type="button"
              onClick={() => setMode('kanji-kana')}
              className={`px-2.5 py-1.5 rounded-md font-medium ${
                mode === 'kanji-kana' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Kanji↔Kana
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5 tabular-nums text-slate-600">
          <span>Lượt: <strong className="text-slate-900">{moves}</strong></span>
          <span>Cặp: <strong className="text-indigo-700">{matchedIds.size}/{actualPairs}</strong></span>
          <button
            type="button"
            onClick={initGame}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mới
          </button>
        </div>
      </div>
    </div>
  );
};
