import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, Turtle, Mic, Square, Play, CheckCircle2, XCircle, ChevronRight } from 'lucide-react';
import { VocabItem } from '../../types/vocab';
import {
  bigramSimilarity,
  hitsTargetKeyword,
  isJapaneseAnswerCorrect,
  maskSentence,
  shuffle,
} from '../../utils/japanese';
import { pickHardDistractors } from '../../utils/distractors';
import { speakJapanese } from '../../utils/tts';
import { FuriganaText } from '../FuriganaText';

type PracticeMode = 'listen-word' | 'listen-mc' | 'dictation' | 'shadowing';

interface ListenSpeakPracticeProps {
  words: VocabItem[];
  allWords: VocabItem[];
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onPracticeWord?: (id: string) => void;
  onAnswerResult?: (id: string, ok: boolean, source: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const ListenSpeakPractice: React.FC<ListenSpeakPracticeProps> = ({
  words,
  allWords,
  showFurigana,
  onToggleFurigana,
  onPracticeWord,
  onAnswerResult,
}) => {
  const [mode, setMode] = useState<PracticeMode>('listen-word');
  const [deck, setDeck] = useState<VocabItem[]>(() => shuffle(words));
  const [idx, setIdx] = useState(0);

  // Listen Word / Listen Sentence MC state
  const [pickedId, setPickedId] = useState<string | null>(null);

  // Dictation state
  const [typed, setTyped] = useState('');
  const [dictResult, setDictResult] = useState<boolean | null>(null);

  // Shadowing state
  const [rate, setRate] = useState<0.75 | 1 | 1.15>(1);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [shadowError, setShadowError] = useState('');
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordedUrlRef = useRef<string | null>(null);
  const pendingResultRef = useRef<{ id: string; ok: boolean; source: string } | null>(null);
  const onAnswerResultRef = useRef(onAnswerResult);
  onAnswerResultRef.current = onAnswerResult;

  const flushPendingResult = () => {
    const pending = pendingResultRef.current;
    if (!pending) return;
    pendingResultRef.current = null;
    onAnswerResultRef.current?.(pending.id, pending.ok, pending.source);
  };

  // Flush any unrecorded answer when unmounting or switching quiz sub-tab
  useEffect(() => {
    return () => {
      flushPendingResult();
    };
  }, []);

  const wordsSignature = useMemo(
    () => words.map((w) => w.id).sort().join('|'),
    [words]
  );

  useEffect(() => {
    flushPendingResult();
    const filteredByMode =
      mode === 'dictation'
        ? words.filter((w) => w.exampleJp && w.exampleJp.length >= 4 && maskSentence(w.exampleJp, w.kanji, w.hira).found)
        : mode === 'listen-mc'
          ? words.filter((w) => w.exampleJp && w.exampleJp.length >= 4 && w.exampleVi && w.exampleVi.trim().length >= 6)
          : mode === 'shadowing'
            ? words.filter((w) => w.exampleJp && w.exampleJp.length >= 4)
            : words;
    setDeck(shuffle(filteredByMode.length > 0 ? filteredByMode : words));
    setIdx(0);
    setPickedId(null);
    setTyped('');
    setDictResult(null);
    setTranscript('');
    setShadowError('');
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
      setRecordedUrl(null);
    }
    // Only reset deck when the actual word set IDs or practice mode change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordsSignature, mode]);

  recordedUrlRef.current = recordedUrl;

  useEffect(() => {
    return () => {
      if (recordedUrlRef.current) {
        URL.revokeObjectURL(recordedUrlRef.current);
        recordedUrlRef.current = null;
      }
      try {
        recogRef.current?.stop();
      } catch {
        // Ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  const current = deck[idx % Math.max(1, deck.length)];
  const pool = allWords.length >= 4 ? allWords : words;

  const mcOptions = useMemo(() => {
    if (!current) return [];
    const distMode = mode === 'listen-mc' ? 'sentence-meaning' : 'listen-meaning';
    const distractors = pickHardDistractors(current, pool, distMode, 3);
    return shuffle([current, ...distractors]);
  }, [current, pool, mode]);

  const masked = useMemo(() => {
    if (!current) return null;
    return maskSentence(current.exampleJp, current.kanji, current.hira, '（　　）');
  }, [current]);

  const shadowScore = useMemo(() => {
    if (!current || !transcript) return null;
    const sim = bigramSimilarity(transcript, current.exampleJp);
    const hit = hitsTargetKeyword(transcript, current);
    const pct = Math.round(Math.min(100, (sim * 0.75 + (hit ? 0.25 : 0)) * 100));
    return { simPct: Math.round(sim * 100), hit, pct };
  }, [current, transcript]);

  const goNext = () => {
    flushPendingResult();
    const nextIdx = (idx + 1) % Math.max(1, deck.length);
    setIdx(nextIdx);
    setPickedId(null);
    setTyped('');
    setDictResult(null);
    setTranscript('');
    setShadowError('');
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    const nextWord = deck[nextIdx];
    if (mode === 'listen-word' && nextWord) {
      speakJapanese(nextWord.kanji || nextWord.hira, 1);
    } else if (mode === 'listen-mc' && nextWord?.exampleJp) {
      speakJapanese(nextWord.exampleJp, 1);
    }
  };

  const handleDictSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || dictResult !== null || !typed.trim()) return;
    const ok = isJapaneseAnswerCorrect(typed, current, masked?.matched);
    setDictResult(ok);
    onPracticeWord?.(current.id);
    pendingResultRef.current = { id: current.id, ok, source: 'Chép từ thiếu' };
  };

  const stopRecording = () => {
    setIsRecording(false);
    try {
      recogRef.current?.stop();
    } catch {
      // Ignore
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
  };

  const startShadowRecording = async () => {
    setShadowError('');
    setTranscript('');
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }

    const RecogCtor = getSpeechRecognitionCtor();
    let startedAny = false;

    // 1. Optional MediaRecorder for self-playback
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunksRef.current = [];
        const mr = new MediaRecorder(stream);
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
          setRecordedUrl(URL.createObjectURL(blob));
          stream.getTracks().forEach((t) => t.stop());
        };
        mr.start();
        mediaRecorderRef.current = mr;
        startedAny = true;
      } catch {
        setShadowError('Không truy cập được micro để ghi âm. Hãy kiểm tra quyền trình duyệt.');
      }
    }

    // 2. Web Speech Recognition ja-JP for scoring
    if (RecogCtor) {
      try {
        const recog = new RecogCtor();
        recog.lang = 'ja-JP';
        recog.interimResults = false;
        recog.maxAlternatives = 1;
        recog.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript || '';
          setTranscript(text);
        };
        recog.onerror = () => {
          setShadowError('Không nhận diện được giọng nói tiếng Nhật trên trình duyệt này.');
        };
        recog.onend = () => {
          setIsRecording(false);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // Ignore
            }
          }
        };
        recog.start();
        recogRef.current = recog;
        startedAny = true;
      } catch {
        // Handled below if nothing started
      }
    } else if (!startedAny) {
      setShadowError('Trình duyệt không hỗ trợ Speech Recognition (khuyên dùng Chrome/Edge).');
    } else {
      setShadowError('Trình duyệt chưa hỗ trợ chấm điểm giọng nói, nhưng vẫn ghi âm để bạn tự nghe lại.');
    }

    if (startedAny) {
      setIsRecording(true);
    }
  };

  if (!current) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
        Không có từ nào phù hợp bộ lọc hiện tại.
      </div>
    );
  }

  const isCurrentAnswered =
    ((mode === 'listen-word' || mode === 'listen-mc') && pickedId !== null) ||
    (mode === 'dictation' && dictResult !== null);

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums truncate">
            <span>
              Câu <strong className="text-slate-900">{idx + 1}</strong> / {deck.length}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="truncate">{current.pos}</span>
          </div>
          <button
            type="button"
            onClick={goNext}
            className={`min-h-[34px] px-3 rounded-lg inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              isCurrentAnswered
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            Tiếp <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mode 0: Listen Word -> Choose Vietnamese Meaning */}
        {mode === 'listen-word' && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2 py-1">
              <button
                type="button"
                onClick={() => speakJapanese(current.kanji || current.hira, 1)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
              >
                <Volume2 className="w-4 h-4" />
                Nghe từ (1.0x)
              </button>
              <button
                type="button"
                onClick={() => speakJapanese(current.kanji || current.hira, 0.7)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-medium transition-colors"
              >
                <Turtle className="w-4 h-4" />
                Chậm 0.7x
              </button>
            </div>

            {pickedId === null ? (
              <p className="text-center text-xs text-slate-400">
                Chữ Nhật được ẩn cho đến khi bạn chọn đáp án
              </p>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 space-y-1 text-center">
                <div className="font-jp text-xl font-bold text-slate-900">{current.kanji}</div>
                <div className="font-jp text-sm text-indigo-600">{current.hira}</div>
                {current.exampleJp && (
                  <p className="font-jp text-xs sm:text-sm text-slate-700 pt-0.5 leading-loose">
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

            <div className="grid gap-2">
              {mcOptions.map((opt) => {
                const isAns = opt.id === current.id;
                const isPicked = pickedId === opt.id;
                let cls = 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-indigo-50';
                if (pickedId !== null) {
                  if (isAns) cls = 'bg-emerald-50 border-emerald-400 text-emerald-900';
                  else if (isPicked) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                  else cls = 'bg-slate-50 border-slate-200 text-slate-400 opacity-70';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={pickedId !== null}
                    onClick={() => {
                      setPickedId(opt.id);
                      onPracticeWord?.(current.id);
                      pendingResultRef.current = {
                        id: current.id,
                        ok: opt.id === current.id,
                        source: 'Nghe từ chọn nghĩa',
                      };
                    }}
                    className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-2 ${cls}`}
                  >
                    <span>{opt.meaning}</span>
                    {pickedId !== null && isAns && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    {pickedId !== null && isPicked && !isAns && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Mode 1: Listen Sentence -> Choose Vietnamese Meaning */}
        {mode === 'listen-mc' && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2 py-1">
              <button
                type="button"
                onClick={() => speakJapanese(current.exampleJp, 1)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
              >
                <Volume2 className="w-4 h-4" />
                Nghe câu ví dụ
              </button>
              <button
                type="button"
                onClick={() => speakJapanese(current.exampleJp, 0.7)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-medium transition-colors"
              >
                <Turtle className="w-4 h-4" />
                Chậm 0.7x
              </button>
            </div>

            {pickedId === null ? (
              <p className="text-center text-xs text-slate-400">
                Chọn bản dịch đúng của câu bạn vừa nghe
              </p>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 space-y-1 text-center">
                <p className="font-jp text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
                  <FuriganaText
                    text={current.exampleJp}
                    kanji={current.kanji}
                    hira={current.hira}
                    enabled={showFurigana}
                  />
                </p>
                <p className="text-xs text-indigo-700 font-medium">
                  Từ khóa: <span className="font-jp">{current.kanji}</span> ({current.hira}) — {current.meaning}
                </p>
              </div>
            )}

            <div className="grid gap-2">
              {mcOptions.map((opt) => {
                const isAns = opt.id === current.id;
                const isPicked = pickedId === opt.id;
                let cls = 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-indigo-50';
                if (pickedId !== null) {
                  if (isAns) cls = 'bg-emerald-50 border-emerald-400 text-emerald-900';
                  else if (isPicked) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                  else cls = 'bg-slate-50 border-slate-200 text-slate-400 opacity-70';
                }
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={pickedId !== null}
                    onClick={() => {
                      setPickedId(opt.id);
                      onPracticeWord?.(current.id);
                      pendingResultRef.current = {
                        id: current.id,
                        ok: opt.id === current.id,
                        source: 'Nghe câu chọn nghĩa',
                      };
                    }}
                    className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-medium leading-snug flex items-center justify-between gap-2 ${cls}`}
                  >
                    <span>{opt.exampleVi}</span>
                    {pickedId !== null && isAns && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    {pickedId !== null && isPicked && !isAns && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Mode 2: Dictation (missing word in sentence) */}
        {mode === 'dictation' && masked && (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => speakJapanese(current.exampleJp, 1)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
              >
                <Volume2 className="w-4 h-4" />
                Nghe câu
              </button>
              <button
                type="button"
                onClick={() => speakJapanese(current.exampleJp, 0.7)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-medium hover:bg-indigo-100"
              >
                <Turtle className="w-4 h-4" />
                Chậm 0.7x
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 text-center space-y-1">
              <p className="font-jp text-base sm:text-lg text-slate-900 leading-relaxed">
                {masked.masked}
              </p>
              <p className="text-xs text-slate-500">{current.exampleVi}</p>
            </div>

            <form onSubmit={handleDictSubmit} className="space-y-2.5">
              <input
                value={typed}
                disabled={dictResult !== null}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Gõ từ còn thiếu (chấp nhận cả Kanji hoặc Hiragana)..."
                className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 font-jp text-base focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-50 disabled:text-slate-500"
              />

              {dictResult !== null && (
                <div
                  className={`p-3 rounded-xl border text-xs sm:text-sm ${
                    dictResult
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {dictResult ? 'Chính xác!' : 'Chưa khớp.'}{' '}
                  Đáp án: <strong className="font-jp">{current.kanji}</strong> ({current.hira})
                </div>
              )}

              <button
                type="submit"
                disabled={dictResult !== null}
                className="w-full min-h-[42px] rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                Kiểm tra
              </button>
            </form>
          </>
        )}

        {/* Mode 3: Shadowing */}
        {mode === 'shadowing' && (
          <>
            <div className="space-y-1.5 text-center">
              <p className="font-jp text-lg sm:text-xl font-semibold text-slate-900 leading-loose">
                <FuriganaText
                  text={current.exampleJp}
                  kanji={current.kanji}
                  hira={current.hira}
                  enabled={showFurigana}
                />
              </p>
              <p className="text-xs sm:text-sm text-slate-600">{current.exampleVi}</p>
              <p className="text-xs text-indigo-600 font-jp">
                Từ khóa: {current.kanji} ({current.hira})
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => speakJapanese(current.exampleJp, rate)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-sm font-semibold"
              >
                <Volume2 className="w-4 h-4" />
                Nghe mẫu ({rate}x)
              </button>
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startShadowRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                >
                  <Mic className="w-4 h-4" />
                  Đọc & ghi âm
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
                >
                  <Square className="w-4 h-4 fill-white" />
                  Dừng ghi âm
                </button>
              )}

              {recordedUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const a = new Audio(recordedUrl);
                    a.play().catch(() => {});
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-sm font-semibold"
                >
                  <Play className="w-4 h-4" />
                  Nghe lại
                </button>
              )}
            </div>

            {shadowError && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
                {shadowError}
              </p>
            )}

            {transcript && shadowScore && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-center">
                <div className="text-2xl font-bold text-indigo-700 tabular-nums">
                  {shadowScore.pct}% độ khớp
                </div>
                <div className="text-xs text-slate-600">
                  Độ giống câu: {shadowScore.simPct}% ·{' '}
                  {shadowScore.hit ? (
                    <span className="text-emerald-700 font-semibold">Trúng từ khóa ✓</span>
                  ) : (
                    <span className="text-rose-700 font-semibold">Chưa trúng từ khóa</span>
                  )}
                </div>
                <div className="text-xs text-slate-500 pt-0.5">
                  Nhận diện: <span className="font-jp text-slate-800">{transcript}</span>
                </div>
              </div>
            )}

            {/* Shadowing speed & Furigana options tucked at bottom of card */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onToggleFurigana}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  showFurigana
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Furigana
              </button>
              {([0.75, 1, 1.15] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRate(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border tabular-nums ${
                    rate === r
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Mode selector moved BELOW the play card */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {([
          { k: 'listen-word', l: 'Nghe từ chọn nghĩa' },
          { k: 'listen-mc', l: 'Nghe câu chọn nghĩa' },
          { k: 'dictation', l: 'Chép từ thiếu' },
          { k: 'shadowing', l: 'Luyện nói' },
        ] as const).map((m) => (
          <button
            key={m.k}
            type="button"
            onClick={() => setMode(m.k)}
            className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              mode === m.k
                ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {m.l}
          </button>
        ))}
      </div>
    </div>
  );
};
