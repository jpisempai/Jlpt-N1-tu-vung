import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  Lightbulb,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ChevronRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { VocabItem } from '../types/vocab';
import {
  compactTokensForDisplay,
  isJapaneseAnswerCorrect,
  maskSentence,
  normalizeJapanese,
  shuffle,
  splitIntoFourChunks,
  TRAP_PARTICLES,
} from '../utils/japanese';
import { cleanKanjiOption, cleanReadingOption, pickHardDistractors } from '../utils/distractors';
import { speakJapanese } from '../utils/tts';
import { FuriganaText } from './FuriganaText';

type SentenceSubTab = 'order' | 'cloze';
type OrderFormat = 'full' | 'star4';
type Difficulty = 'easy' | 'medium' | 'hard';
type ClozeStyle = 'mc' | 'type';

interface Tile {
  uid: string;
  text: string;
  isTrap?: boolean;
}

interface SentenceViewProps {
  words: VocabItem[];
  allWords: VocabItem[];
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onPracticeWord?: (id: string) => void;
  onAnswerResult?: (id: string, ok: boolean, source: string) => void;
}

export const SentenceView: React.FC<SentenceViewProps> = ({
  words,
  allWords,
  showFurigana,
  onToggleFurigana,
  onPracticeWord,
  onAnswerResult,
}) => {
  const [subTab, setSubTab] = useState<SentenceSubTab>('order');
  const [idx, setIdx] = useState(0);

  // Order mode state
  const [orderFormat, setOrderFormat] = useState<OrderFormat>('full');
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [showVi, setShowVi] = useState(true);
  const [showKeyword, setShowKeyword] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [bank, setBank] = useState<Tile[]>([]);
  const [chosen, setChosen] = useState<Tile[]>([]);
  const [orderChecked, setOrderChecked] = useState<boolean | null>(null);
  const [expectedChunks, setExpectedChunks] = useState<string[]>([]);
  const [starPrefix, setStarPrefix] = useState('');
  const [starSuffix, setStarSuffix] = useState('');

  // Cloze mode state
  const [clozeStyle, setClozeStyle] = useState<ClozeStyle>('mc');
  const [clozeShowHira, setClozeShowHira] = useState(false);
  const [clozeShowViManual, setClozeShowViManual] = useState(false);
  const [clozePicked, setClozePicked] = useState<string | null>(null);
  const [clozeTyped, setClozeTyped] = useState('');
  const [clozeTypedResult, setClozeTypedResult] = useState<boolean | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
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

  const validWords = useMemo(() => {
    const base = words.filter((w) => w.exampleJp && w.exampleJp.length >= 4);
    if (subTab === 'cloze') {
      const maskable = base.filter((w) => maskSentence(w.exampleJp, w.kanji, w.hira).found);
      return maskable.length > 0 ? maskable : base;
    }
    return base;
  }, [words, subTab]);

  const current = validWords[idx % Math.max(1, validWords.length)];
  const pool = allWords.length >= 4 ? allWords : words;

  // Hard difficulty auto-hides Vietnamese meaning
  useEffect(() => {
    if (difficulty === 'hard') {
      setShowVi(false);
    } else {
      setShowVi(true);
    }
  }, [difficulty]);

  // Reset Order board when word, format, or difficulty changes
  useEffect(() => {
    if (!current) return;
    let baseChunks: string[] = [];
    let prefix = '';
    let suffix = '';

    if (orderFormat === 'star4') {
      const sp = splitIntoFourChunks(current.tokens, current.exampleJp);
      baseChunks = sp.chunks;
      prefix = sp.prefix;
      suffix = sp.suffix;
    } else {
      // Compact tokens to <= 9 tiles for clean mobile ergonomics on long N1 sentences
      const compacted = compactTokensForDisplay(current.tokens, current.exampleJp, 9);
      baseChunks = compacted.map((t) => t.text);
    }

    const realTiles: Tile[] = baseChunks.map((text, i) => ({
      uid: `r-${i}-${text}`,
      text,
      isTrap: false,
    }));

    const trapCount = difficulty === 'easy' ? 0 : difficulty === 'medium' ? 2 : 3;
    const trapPool = shuffle(TRAP_PARTICLES.filter((p) => !baseChunks.includes(p))).slice(
      0,
      trapCount
    );
    const trapTiles: Tile[] = trapPool.map((text, i) => ({
      uid: `t-${i}-${text}`,
      text,
      isTrap: true,
    }));

    setExpectedChunks(baseChunks);
    setStarPrefix(prefix);
    setStarSuffix(suffix);
    setBank(shuffle([...realTiles, ...trapTiles]));
    setChosen([]);
    setOrderChecked(null);
    setShowHint(false);
  }, [current, orderFormat, difficulty]);

  // Reset Cloze state when word or subTab changes
  useEffect(() => {
    setClozePicked(null);
    setClozeTyped('');
    setClozeTypedResult(null);
    setHintLevel(0);
    setClozeShowViManual(false);
  }, [current, subTab, clozeStyle]);

  const masked = useMemo(() => {
    if (!current) return null;
    return maskSentence(current.exampleJp, current.kanji, current.hira, '（　　）');
  }, [current]);

  const clozeOptions = useMemo(() => {
    if (!current) return [];
    const distractors = pickHardDistractors(current, pool, 'cloze', 3);
    return shuffle([current, ...distractors]);
  }, [current, pool]);

  if (!current) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
        Không có câu ví dụ phù hợp bộ lọc hiện tại.
      </div>
    );
  }

  const moveToChosen = (tile: Tile) => {
    if (orderChecked === true) return;
    setBank((b) => b.filter((t) => t.uid !== tile.uid));
    setChosen((c) => [...c, tile]);
    setOrderChecked(null);
  };

  const moveToBank = (tile: Tile) => {
    if (orderChecked === true) return;
    setChosen((c) => c.filter((t) => t.uid !== tile.uid));
    setBank((b) => [...b, tile]);
    setOrderChecked(null);
  };

  const checkOrder = () => {
    const built = normalizeJapanese(chosen.map((t) => t.text).join(''));
    const expected = normalizeJapanese(expectedChunks.join(''));
    const ok = built === expected;
    setOrderChecked(ok);
    onPracticeWord?.(current.id);
    pendingResultRef.current = { id: current.id, ok, source: 'Sắp xếp câu' };
    if (ok) {
      speakJapanese(current.exampleJp, 1);
    }
  };

  const resetCurrentOrder = () => {
    setBank((prev) => shuffle([...prev, ...chosen]));
    setChosen([]);
    setOrderChecked(null);
  };

  const goNext = () => {
    flushPendingResult();
    setIdx((i) => (i + 1) % validWords.length);
  };

  const handleClozeTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (clozeTypedResult !== null || !clozeTyped.trim()) return;
    const ok = isJapaneseAnswerCorrect(clozeTyped, current, masked?.matched);
    setClozeTypedResult(ok);
    onPracticeWord?.(current.id);
    pendingResultRef.current = { id: current.id, ok, source: 'Điền chỗ trống' };
  };

  const isClozeAnswered = clozeStyle === 'mc' ? clozePicked !== null : clozeTypedResult !== null;
  const shouldShowClozeVi = isClozeAnswered || clozeShowViManual;

  const getProgressiveHint = () => {
    if (hintLevel <= 0) return '';
    const target = current.hira || current.kanji;
    const revealCount = Math.min(target.length, hintLevel);
    return target.slice(0, revealCount) + '●'.repeat(Math.max(0, target.length - revealCount));
  };

  return (
    <div className="space-y-3">
      {subTab === 'order' ? (
        <div className="space-y-3">
          {/* Playable Card FIRST */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                  Câu <strong className="text-slate-900">{idx + 1}</strong>/{validWords.length}
                </span>
                <button
                  type="button"
                  onClick={() => speakJapanese(current.exampleJp, 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-indigo-50 text-indigo-700 font-medium shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Nghe
                </button>
              </div>
              <button
                type="button"
                onClick={goNext}
                className={`min-h-[34px] px-3 rounded-lg inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  orderChecked !== null
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Tiếp <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {showVi && (
              <div className="p-2.5 rounded-xl bg-slate-50 text-sm text-slate-800 font-medium leading-relaxed">
                {current.exampleVi}
              </div>
            )}

            {showKeyword && (
              <div className="text-xs text-indigo-700">
                Từ khóa: <span className="font-jp font-semibold">{current.kanji}</span> ({current.hira}) — {current.meaning}
              </div>
            )}

            {showHint && expectedChunks.length > 0 && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 font-jp">
                Cụm bắt đầu: <strong>{expectedChunks[0]}</strong>
                {expectedChunks.length >= 2 && (
                  <span className="ml-2">→ {expectedChunks[1]}</span>
                )}
              </div>
            )}

            {/* Answer Zone */}
            <div className="min-h-[72px] p-3 rounded-xl bg-indigo-50/40 border border-dashed border-indigo-300 flex flex-wrap items-center gap-2">
              {orderFormat === 'star4' && starPrefix && (
                <span className="font-jp text-sm font-medium text-slate-600">{starPrefix}</span>
              )}
              {chosen.length === 0 ? (
                <span className="text-xs text-slate-400">
                  Chạm các cụm từ bên dưới theo đúng thứ tự
                </span>
              ) : (
                chosen.map((tile, i) => (
                  <button
                    key={tile.uid}
                    type="button"
                    onClick={() => moveToBank(tile)}
                    className={`font-jp px-3 py-1.5 rounded-xl text-sm font-medium shadow-xs transition-colors ${
                      orderFormat === 'star4' && i === 2
                        ? 'bg-amber-500 text-white'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    {orderFormat === 'star4' && i === 2 ? '★ ' : ''}
                    <FuriganaText
                      text={tile.text}
                      kanji={current.kanji}
                      hira={current.hira}
                      enabled={showFurigana}
                      rtClassName="text-white/85"
                    />
                  </button>
                ))
              )}
              {orderFormat === 'star4' && starSuffix && (
                <span className="font-jp text-sm font-medium text-slate-600">{starSuffix}</span>
              )}
            </div>

            {/* Word Bank */}
            <div className="flex flex-wrap gap-2">
              {bank.map((tile) => (
                <button
                  key={tile.uid}
                  type="button"
                  onClick={() => moveToChosen(tile)}
                  className="font-jp min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/60 transition-colors active:scale-[0.98]"
                >
                  <FuriganaText
                    text={tile.text}
                    kanji={current.kanji}
                    hira={current.hira}
                    enabled={showFurigana}
                  />
                </button>
              ))}
            </div>

            {orderChecked !== null && (
              <div
                className={`p-3 rounded-xl border text-xs sm:text-sm space-y-1 ${
                  orderChecked
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  {orderChecked ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Chính xác!
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" /> Chưa đúng thứ tự hoặc còn dính trợ từ bẫy.
                    </>
                  )}
                </div>
                {!orderChecked && (
                  <p className="font-jp text-slate-800 leading-loose">
                    Đáp án:{' '}
                    <FuriganaText
                      text={current.exampleJp}
                      kanji={current.kanji}
                      hira={current.hira}
                      enabled={showFurigana}
                    />
                  </p>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={checkOrder}
                className="flex-1 min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
              >
                Kiểm tra
              </button>
              <button
                type="button"
                onClick={resetCurrentOrder}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Xếp lại
              </button>
            </div>
          </div>

          {/* All Order options & helper toggles moved BELOW the card */}
          <div className="bg-white/80 rounded-2xl border border-slate-200 p-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowVi((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
                  showVi ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                {showVi ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                Nghĩa Việt
              </button>
              <button
                type="button"
                onClick={() => setShowKeyword((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border font-medium ${
                  showKeyword ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                Từ khóa
              </button>
              <button
                type="button"
                onClick={onToggleFurigana}
                className={`px-2.5 py-1 rounded-lg border font-medium ${
                  showFurigana ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                Furigana
              </button>
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
                  showHint ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                <Lightbulb className="w-3 h-3" />
                Gợi ý
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setOrderFormat('full')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    orderFormat === 'full' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Ghép cả câu
                </button>
                <button
                  type="button"
                  onClick={() => setOrderFormat('star4')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    orderFormat === 'star4' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  4 cụm ★
                </button>
              </div>

              <div className="flex items-center gap-1">
                {([
                  { k: 'easy', l: 'Dễ' },
                  { k: 'medium', l: 'Vừa (+2)' },
                  { k: 'hard', l: 'Khó (+3)' },
                ] as const).map((d) => (
                  <button
                    key={d.k}
                    type="button"
                    onClick={() => setDifficulty(d.k)}
                    className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                      difficulty === d.k
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {d.l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Fill-in-the-blank mode */
        <div className="space-y-3">
          {/* Playable Card FIRST */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                <span>
                  Câu <strong className="text-slate-900">{idx + 1}</strong>/{validWords.length}
                </span>
                <button
                  type="button"
                  onClick={() => speakJapanese(current.exampleJp, 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-medium"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Nghe
                </button>
              </div>
              <button
                type="button"
                onClick={goNext}
                className={`min-h-[34px] px-3 rounded-lg inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isClozeAnswered
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Tiếp <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 text-center space-y-1.5">
              <p className="font-jp text-lg sm:text-xl font-medium text-slate-900 leading-loose">
                {isClozeAnswered ? (
                  <FuriganaText
                    text={current.exampleJp}
                    kanji={current.kanji}
                    hira={current.hira}
                    enabled={showFurigana}
                  />
                ) : (
                  masked?.masked
                )}
              </p>
              {shouldShowClozeVi ? (
                <p className="text-xs sm:text-sm text-slate-600">{current.exampleVi}</p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Nghĩa Việt đang ẩn — sẽ hiện lại sau khi bạn trả lời
                </p>
              )}
            </div>

            {clozeStyle === 'mc' ? (
              <div className="grid sm:grid-cols-2 gap-2">
                {clozeOptions.map((opt) => {
                  const isAns = opt.id === current.id;
                  const isPicked = clozePicked === opt.id;
                  let cls = 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-indigo-50';
                  if (clozePicked !== null) {
                    if (isAns) cls = 'bg-emerald-50 border-emerald-400 text-emerald-900';
                    else if (isPicked) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                    else cls = 'bg-slate-50 border-slate-200 text-slate-400 opacity-70';
                  }
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={clozePicked !== null}
                      onClick={() => {
                        setClozePicked(opt.id);
                        onPracticeWord?.(current.id);
                        pendingResultRef.current = {
                          id: current.id,
                          ok: opt.id === current.id,
                          source: 'Điền chỗ trống',
                        };
                      }}
                      className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${cls}`}
                    >
                      <div>
                        <div className="font-jp text-base font-semibold">
                          {cleanKanjiOption(opt.kanji)}
                        </div>
                        {clozeShowHira && (
                          <div className="font-jp text-xs opacity-75">
                            {cleanReadingOption(opt.hira)}
                          </div>
                        )}
                      </div>
                      {clozePicked !== null && isAns && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      {clozePicked !== null && isPicked && !isAns && (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleClozeTypedSubmit} className="space-y-2.5">
                <input
                  value={clozeTyped}
                  disabled={clozeTypedResult !== null}
                  onChange={(e) => setClozeTyped(e.target.value)}
                  placeholder="Gõ Kanji hoặc Hiragana..."
                  className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 font-jp text-base focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50 disabled:text-slate-500"
                />

                {hintLevel > 0 && !isClozeAnswered && (
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-jp">
                    Gợi ý ({hintLevel} ký tự): <strong>{getProgressiveHint()}</strong>
                  </div>
                )}

                {clozeTypedResult !== null && (
                  <div
                    className={`p-3 rounded-xl border text-xs sm:text-sm ${
                      clozeTypedResult
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {clozeTypedResult ? 'Chính xác!' : 'Chưa đúng.'} Đáp án:{' '}
                    <strong className="font-jp">{current.kanji}</strong> ({current.hira}) — {current.meaning}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={clozeTypedResult !== null}
                    className="flex-1 min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    Kiểm tra
                  </button>
                  <button
                    type="button"
                    disabled={clozeTypedResult !== null}
                    onClick={() => setHintLevel((h) => Math.min((current.hira || current.kanji).length, h + 1))}
                    className="min-h-[42px] px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-sm font-medium inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    Gợi ý
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Cloze options moved BELOW the card */}
          <div className="bg-white/80 rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  flushPendingResult();
                  setClozeStyle('mc');
                }}
                className={`px-3 py-1.5 rounded-md font-medium ${
                  clozeStyle === 'mc' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                4 đáp án
              </button>
              <button
                type="button"
                onClick={() => {
                  flushPendingResult();
                  setClozeStyle('type');
                }}
                className={`px-3 py-1.5 rounded-md font-medium ${
                  clozeStyle === 'type' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tự gõ
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {clozeStyle === 'mc' && (
                <button
                  type="button"
                  onClick={() => setClozeShowHira((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border font-medium ${
                    clozeShowHira
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  Hira
                </button>
              )}
              <button
                type="button"
                onClick={onToggleFurigana}
                className={`px-2.5 py-1.5 rounded-lg border font-medium ${
                  showFurigana
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                Furigana
              </button>
              <button
                type="button"
                onClick={() => setClozeShowViManual((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium ${
                  shouldShowClozeVi
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                {shouldShowClozeVi ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                Nghĩa Việt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tabs moved BELOW play area */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
        <button
          type="button"
          onClick={() => {
            flushPendingResult();
            setSubTab('order');
          }}
          className={`flex-1 min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors ${
            subTab === 'order' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
          }`}
        >
          Sắp xếp câu
        </button>
        <button
          type="button"
          onClick={() => {
            flushPendingResult();
            setSubTab('cloze');
          }}
          className={`flex-1 min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors ${
            subTab === 'cloze' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
          }`}
        >
          Điền chỗ trống
        </button>
      </div>
    </div>
  );
};
