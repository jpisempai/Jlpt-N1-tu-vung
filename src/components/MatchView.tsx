import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Timer, Trophy, Volume2 } from 'lucide-react';
import { VocabItem } from '../types/vocab';
import { shuffle } from '../utils/japanese';
import { speakJapanese } from '../utils/tts';

interface MatchViewProps {
  words: VocabItem[];
  onPracticeWord?: (id: string) => void;
}

interface MatchTile {
  key: string;
  wordId: string;
  side: 'jp' | 'vi';
  label: string;
  sub?: string;
}

export const MatchView: React.FC<MatchViewProps> = ({ words, onPracticeWord }) => {
  const [tiles, setTiles] = useState<MatchTile[]>([]);
  const [pairCount, setPairCount] = useState(0);
  const [selected, setSelected] = useState<MatchTile | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [wrongKeys, setWrongKeys] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const [showHira, setShowHira] = useState(true);

  const isDone = pairCount > 0 && matchedIds.size === pairCount;

  const initGame = useCallback(() => {
    const count = Math.min(6, words.length);
    const chosen = shuffle(words).slice(0, count);
    const jpTiles: MatchTile[] = chosen.map((w) => ({
      key: `${w.id}-jp`,
      wordId: w.id,
      side: 'jp',
      label: w.kanji,
      sub: w.hira !== w.kanji ? w.hira : undefined,
    }));
    const viTiles: MatchTile[] = chosen.map((w) => ({
      key: `${w.id}-vi`,
      wordId: w.id,
      side: 'vi',
      label: w.meaning,
    }));
    setTiles(shuffle([...jpTiles, ...viTiles]));
    setPairCount(count);
    setSelected(null);
    setMatchedIds(new Set());
    setWrongKeys([]);
    setMoves(0);
    setSeconds(0);
    setStarted(false);
  }, [words]);

  useEffect(() => {
    initGame();
  }, [initGame]);

  useEffect(() => {
    if (!started || isDone) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [started, isDone]);

  const handleTap = (tile: MatchTile) => {
    if (matchedIds.has(tile.wordId) || wrongKeys.length > 0) return;
    if (!started) setStarted(true);

    if (tile.side === 'jp') {
      speakJapanese(tile.label, 1);
    }

    if (!selected) {
      setSelected(tile);
      return;
    }

    if (selected.key === tile.key) {
      setSelected(null);
      return;
    }

    setMoves((m) => m + 1);

    if (selected.wordId === tile.wordId && selected.side !== tile.side) {
      setMatchedIds((prev) => {
        const next = new Set(prev);
        next.add(tile.wordId);
        return next;
      });
      onPracticeWord?.(tile.wordId);
      setSelected(null);
    } else {
      const pair = [selected.key, tile.key];
      setWrongKeys(pair);
      setSelected(null);
      window.setTimeout(() => setWrongKeys([]), 520);
    }
  };

  if (words.length < 2) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        Cần ít nhất 2 từ trong danh sách lọc để chơi Nối từ.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isDone && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Trophy className="w-7 h-7 text-emerald-600 shrink-0" />
            <div>
              <div className="text-sm font-bold text-emerald-900">Hoàn thành ghép {pairCount} cặp!</div>
              <div className="text-xs text-emerald-700 tabular-nums">
                Thời gian: {seconds} giây · Số lượt: {moves}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={initGame}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
          >
            Chơi tiếp ván mới
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {tiles.map((tile) => {
          const isMatched = matchedIds.has(tile.wordId);
          const isSelected = selected?.key === tile.key;
          const isWrong = wrongKeys.includes(tile.key);

          let cls = 'bg-white border-slate-200 text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40';
          if (isMatched) {
            cls = 'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-55 cursor-default';
          } else if (isWrong) {
            cls = 'bg-rose-50 border-rose-400 text-rose-800';
          } else if (isSelected) {
            cls = 'bg-indigo-600 border-indigo-600 text-white shadow-sm';
          }

          return (
            <button
              key={tile.key}
              type="button"
              disabled={isMatched}
              onClick={() => handleTap(tile)}
              className={`min-h-[68px] p-2.5 rounded-2xl border text-center flex flex-col items-center justify-center transition-all active:scale-[0.98] ${cls}`}
            >
              {tile.side === 'jp' ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-jp text-base sm:text-lg font-bold">
                    {tile.label}
                    <Volume2 className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-indigo-200' : 'text-slate-400'}`} />
                  </span>
                  {showHira && tile.sub && (
                    <span className={`font-jp text-xs mt-0.5 ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}>
                      {tile.sub}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs sm:text-sm font-medium leading-snug line-clamp-3">
                  {tile.label}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Controls & stats moved BELOW the board */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2.5 text-xs text-slate-600 tabular-nums">
          <span className="inline-flex items-center gap-1 font-medium">
            <Timer className="w-3.5 h-3.5 text-indigo-600" />
            {seconds}s
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>Lượt: <strong className="text-slate-900">{moves}</strong></span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>Cặp: <strong className="text-indigo-700">{matchedIds.size}/{pairCount}</strong></span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHira((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              showHira
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            Hira
          </button>
          <button
            type="button"
            onClick={initGame}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Ván mới
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-400">
        Chạm một từ tiếng Nhật (tự động phát âm) và nghĩa tiếng Việt tương ứng để ghép cặp.
      </p>
    </div>
  );
};
