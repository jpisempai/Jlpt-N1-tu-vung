import { VocabItem } from '../types/vocab';
import { katakanaToHiragana, shuffle } from './japanese';

export type DistractorMode =
  | 'meaning'
  | 'listen-meaning'
  | 'sentence-meaning'
  | 'vi-jp'
  | 'reading'
  | 'kanji'
  | 'cloze';

const KANJI_RE = /[\u4E00-\u9FAF\u3005]/;

const DEVOICE_MAP: Record<string, string> = {
  が: 'か', ぎ: 'き', ぐ: 'く', げ: 'け', ご: 'こ',
  ざ: 'さ', じ: 'し', ず: 'す', ぜ: 'せ', ぞ: 'そ',
  だ: 'た', ぢ: 'ち', づ: 'つ', で: 'て', ど: 'と',
  ば: 'は', び: 'ひ', ぶ: 'ふ', べ: 'へ', ぼ: 'ほ',
  ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ',
  ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お',
  ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', っ: 'つ', ゎ: 'わ',
  ゔ: 'う',
};

const VI_STOPWORDS = new Set([
  'là', 'và', 'của', 'cho', 'với', 'trong', 'một', 'những', 'các', 'khi',
  'hay', 'hoặc', 'bởi', 'từ', 'đến', 'về', 'bị', 'được', 'làm', 'có', 'không',
  'rất', 'nhiều', 'người', 'việc', 'cái', 'sự', 'tính', 'ở', 'trên', 'dưới',
  'theo', 'như', 'mà', 'để', 'ra', 'vào', 'lên', 'xuống', 'đi', 'lại',
]);

/** Clean trailing grammatical tags like (な), （な）, ［と］ for fair quiz option display. */
export function cleanOptionText(raw: string): string {
  return (raw || '')
    .normalize('NFKC')
    .replace(/\s*[（(](?:な|に|の|と|だ|する)[)）]\s*$/g, '')
    .replace(/[［\]\[]/g, '')
    .replace(/^[〜～~]+/g, '')
    .trim();
}

export function cleanReadingOption(hira: string): string {
  return cleanOptionText(hira).replace(/\s+/g, '');
}

export function cleanKanjiOption(kanji: string): string {
  return cleanOptionText(kanji);
}

/** True when headword contains at least one Kanji character. */
export function hasKanjiChar(item: Pick<VocabItem, 'kanji'>): boolean {
  return KANJI_RE.test(item.kanji || '');
}

/** True when the item is valid for Kanji ↔ Hiragana questions (contains Kanji, reading is pure kana). */
export function isValidKanjiReadingItem(item: Pick<VocabItem, 'kanji' | 'hira'>): boolean {
  const k = cleanKanjiOption(item.kanji);
  const h = cleanReadingOption(item.hira);
  if (!k || !h) return false;
  if (!KANJI_RE.test(k)) return false;
  if (KANJI_RE.test(h)) return false;
  if (k === h) return false;
  // Skip hybrid slash readings like い/ゆきづまる or English acronyms like IoT/SDGs
  if (/[/／a-zA-Z]/.test(k) || /[/／a-zA-Z]/.test(h)) return false;
  return true;
}

function normalizeMeaningKey(meaning: string): string {
  return (meaning || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[.,;:!?()"'“”‘’\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function foldKana(raw: string): string {
  const h = katakanaToHiragana(cleanReadingOption(raw)).replace(/[^\u3040-\u309Fー]/g, '');
  let out = '';
  for (const ch of h) out += DEVOICE_MAP[ch] || ch;
  return out;
}

function extractKanjiChars(raw: string): Set<string> {
  const set = new Set<string>();
  for (const ch of raw || '') {
    if (KANJI_RE.test(ch) && ch !== '々') set.add(ch);
  }
  return set;
}

function countSharedChars(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const ch of a) if (b.has(ch)) n++;
  return n;
}

function bigramOverlapCount(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  const set = new Set<string>();
  for (let i = 0; i < a.length - 1; i++) set.add(a.slice(i, i + 2));
  let hits = 0;
  for (let i = 0; i < b.length - 1; i++) {
    if (set.has(b.slice(i, i + 2))) hits++;
  }
  return hits;
}

function phoneticScore(targetFold: string, candFold: string): number {
  if (!targetFold || !candFold) return 0;
  let score = 0;

  // Identical devoiced skeleton = huge rendaku / sokuon / chōon confusion trap!
  if (targetFold === candFold) score += 45;

  const lenDiff = Math.abs(targetFold.length - candFold.length);
  if (lenDiff === 0) score += 16;
  else if (lenDiff === 1) score += 9;
  else if (lenDiff >= 3) score -= 8;

  // Shared opening sound (critical for listening & reading traps)
  if (targetFold.slice(0, 2) === candFold.slice(0, 2) && targetFold.length >= 2) score += 20;
  else if (targetFold[0] === candFold[0]) score += 10;

  // Shared ending sound (catches identical suffixes/okurigana like 〜てい, 〜しょう, 〜かう)
  if (targetFold.slice(-2) === candFold.slice(-2) && targetFold.length >= 2) score += 16;
  else if (targetFold.slice(-1) === candFold.slice(-1)) score += 7;

  // Internal bigram overlap
  score += Math.min(20, bigramOverlapCount(targetFold, candFold) * 6);

  return score;
}

function extractMeaningTokens(meaning: string): string[] {
  return normalizeMeaningKey(meaning)
    .split(' ')
    .filter((w) => w.length >= 2 && !VI_STOPWORDS.has(w));
}

function meaningSimilarityScore(
  target: VocabItem,
  cand: VocabItem,
  targetTokens: Set<string>,
  targetFirstWord: string
): number {
  let score = 0;

  // Length parity so learners can't cheese by picking longest/shortest meaning
  const lenDiff = Math.abs(target.meaning.length - cand.meaning.length);
  if (lenDiff <= 5) score += 14;
  else if (lenDiff <= 12) score += 8;
  else if (lenDiff >= 24) score -= 8;

  // Same starting Vietnamese phrasing (e.g., "công nhận" vs "công kích", "bất ngờ" vs "bất lực")
  const candNorm = normalizeMeaningKey(cand.meaning);
  const candFirst = candNorm.split(' ')[0] || '';
  if (targetFirstWord && candFirst === targetFirstWord && !VI_STOPWORDS.has(targetFirstWord)) {
    score += 10;
  }

  // Shared Vietnamese keywords
  let sharedTokens = 0;
  for (const tok of extractMeaningTokens(cand.meaning)) {
    if (targetTokens.has(tok)) sharedTokens++;
  }
  score += Math.min(24, sharedTokens * 12);

  // Thematic proximity (same chapter/lesson = similar domain vocabulary!)
  if (cand.chapter === target.chapter) score += 12;
  if (cand.chapter === target.chapter && cand.lesson === target.lesson) score += 8;

  return score;
}

function sentenceSimilarityScore(
  target: VocabItem,
  cand: VocabItem,
  targetSentTokens: Set<string>,
  targetSentStart: string
): number {
  const tVi = target.exampleVi || '';
  const cVi = cand.exampleVi || '';
  if (!tVi || !cVi) return -100;

  let score = 0;

  // Close sentence length so learners cannot guess by shortest/longest choice
  const lenDiff = Math.abs(tVi.length - cVi.length);
  if (lenDiff <= 10) score += 18;
  else if (lenDiff <= 22) score += 10;
  else if (lenDiff >= 45) score -= 12;

  // Same opening subject / clause pattern (e.g. "anh ấy", "tôi", "chính phủ", "nếu", "khi")
  const cNorm = normalizeMeaningKey(cVi);
  const cStart = cNorm.split(' ').slice(0, 2).join(' ');
  const cFirst = cNorm.split(' ')[0] || '';
  if (targetSentStart && cStart === targetSentStart) score += 16;
  else if (targetSentStart && cFirst && targetSentStart.startsWith(cFirst + ' ')) score += 8;

  // Shared Vietnamese topic/content words inside the sentence
  let shared = 0;
  const candTokSet = new Set(extractMeaningTokens(cVi));
  for (const tok of candTokSet) {
    if (targetSentTokens.has(tok)) shared++;
  }
  score += Math.min(36, shared * 10);

  // Match question/statement tone
  if (tVi.trim().endsWith('?') === cVi.trim().endsWith('?')) score += 6;

  // Same chapter & lesson = closely related real-life contexts!
  if (cand.chapter === target.chapter) score += 18;
  if (cand.chapter === target.chapter && cand.lesson === target.lesson) score += 12;

  return score;
}

function scoreCandidate(
  target: VocabItem,
  cand: VocabItem,
  mode: DistractorMode,
  ctx: {
    targetFold: string;
    targetKanjiChars: Set<string>;
    targetKanjiClean: string;
    targetHiraClean: string;
    targetMeaningTokens: Set<string>;
    targetFirstWord: string;
    targetSentTokens: Set<string>;
    targetSentStart: string;
    targetHasKanji: boolean;
  }
): number {
  const candFold = foldKana(cand.hira);
  const candKanjiChars = extractKanjiChars(cand.kanji);
  const candKanjiClean = cleanKanjiOption(cand.kanji);
  const candHasKanji = KANJI_RE.test(candKanjiClean);

  let score = 0;

  // Strongly prefer same part of speech across ALL quiz modes
  if (cand.pos === target.pos) score += 26;
  else score -= 10;

  // Match script type (Kanji compound vs pure kana) so length/script doesn't give it away
  if (ctx.targetHasKanji === candHasKanji) score += 8;

  const sharedKanji = countSharedChars(ctx.targetKanjiChars, candKanjiChars);
  const kLenDiff = Math.abs(ctx.targetKanjiClean.length - candKanjiClean.length);

  if (mode === 'reading') {
    score += phoneticScore(ctx.targetFold, candFold) * 1.3;
    if (sharedKanji >= 1) score += 22;
    if (kLenDiff === 0) score += 8;
    // Prefer same okurigana trailing kana for verb/adj reading traps
    const tTail = ctx.targetKanjiClean.slice(-1);
    const cTail = candKanjiClean.slice(-1);
    if (/[\u3040-\u309F]/.test(tTail) && tTail === cTail) score += 14;
  } else if (mode === 'kanji' || mode === 'cloze') {
    // Visual & orthographic traps: share Kanji characters, same length, same okurigana ending!
    if (sharedKanji >= 2) score += 42;
    else if (sharedKanji === 1) score += 28;
    if (kLenDiff === 0) score += 14;
    else if (kLenDiff === 1) score += 6;
    else if (kLenDiff >= 2) score -= 6;
    const tTail = ctx.targetKanjiClean.slice(-1);
    const cTail = candKanjiClean.slice(-1);
    if (/[\u3040-\u309F]/.test(tTail) && tTail === cTail) score += 12;
    score += phoneticScore(ctx.targetFold, candFold) * 0.6;
    if (cand.chapter === target.chapter) score += 10;
  } else if (mode === 'sentence-meaning') {
    // Full sentence listening: match topic, sentence length, opening phrase, and shared context keywords
    score = sentenceSimilarityScore(target, cand, ctx.targetSentTokens, ctx.targetSentStart);
    if (cand.pos === target.pos) score += 6;
    if (sharedKanji >= 1) score += 10;
    score += phoneticScore(ctx.targetFold, candFold) * 0.25;
  } else if (mode === 'listen-meaning') {
    // Audio trap: VERY similar pronunciation + same pos + similar meaning length + same topic!
    score += phoneticScore(ctx.targetFold, candFold) * 1.45;
    if (sharedKanji >= 1) score += 18;
    score += meaningSimilarityScore(target, cand, ctx.targetMeaningTokens, ctx.targetFirstWord) * 0.7;
  } else if (mode === 'vi-jp') {
    // Reverse translation trap: shared Kanji + similar reading + same chapter/meaning length
    if (sharedKanji >= 2) score += 38;
    else if (sharedKanji === 1) score += 24;
    if (kLenDiff === 0) score += 12;
    else if (kLenDiff === 1) score += 5;
    score += phoneticScore(ctx.targetFold, candFold) * 0.85;
    score += meaningSimilarityScore(target, cand, ctx.targetMeaningTokens, ctx.targetFirstWord) * 0.4;
  } else {
    // 'meaning' (jp-vi, ReflexGame): semantic/domain/length + subtle Kanji/phonetic lookalikes
    score += meaningSimilarityScore(target, cand, ctx.targetMeaningTokens, ctx.targetFirstWord);
    if (sharedKanji >= 1) score += 16;
    score += phoneticScore(ctx.targetFold, candFold) * 0.35;
  }

  // Tiny jitter for natural tie-breaking
  score += Math.random() * 4;
  return score;
}

/**
 * Pick `count` genuinely challenging, unique, non-ambiguous distractors for `target` from `pool`.
 */
export function pickHardDistractors(
  target: VocabItem,
  pool: VocabItem[],
  mode: DistractorMode,
  count = 3
): VocabItem[] {
  const targetKanjiClean = cleanKanjiOption(target.kanji);
  const targetHiraClean = cleanReadingOption(target.hira);
  const targetMeaningKey = normalizeMeaningKey(target.meaning);
  const targetFold = foldKana(target.hira);
  const targetKanjiChars = extractKanjiChars(target.kanji);
  const targetMeaningTokens = new Set(extractMeaningTokens(target.meaning));
  const targetFirstWord = targetMeaningKey.split(' ')[0] || '';
  const targetSentNorm = normalizeMeaningKey(target.exampleVi || '');
  const targetSentTokens = new Set(extractMeaningTokens(target.exampleVi || ''));
  const targetSentStart = targetSentNorm.split(' ').slice(0, 2).join(' ');
  const targetHasKanji = KANJI_RE.test(targetKanjiClean);

  const ctx = {
    targetFold,
    targetKanjiChars,
    targetKanjiClean,
    targetHiraClean,
    targetMeaningTokens,
    targetFirstWord,
    targetSentTokens,
    targetSentStart,
    targetHasKanji,
  };

  // Enforce strict anti-ambiguity exclusions per mode
  const getDisplayKey = (w: VocabItem): string => {
    if (mode === 'reading') return cleanReadingOption(w.hira);
    if (mode === 'kanji' || mode === 'cloze' || mode === 'vi-jp') return cleanKanjiOption(w.kanji);
    if (mode === 'sentence-meaning') return normalizeMeaningKey(w.exampleVi || '');
    return normalizeMeaningKey(w.meaning);
  };

  const targetDisplayKey = getDisplayKey(target);
  const usedDisplayKeys = new Set<string>([targetDisplayKey]);

  const scored: Array<{ item: VocabItem; score: number }> = [];

  for (const cand of pool) {
    if (cand.id === target.id) continue;

    const cKanji = cleanKanjiOption(cand.kanji);
    const cHira = cleanReadingOption(cand.hira);
    const cMeaning = normalizeMeaningKey(cand.meaning);

    // Exclude any candidate whose displayed option matches the target answer
    if (getDisplayKey(cand) === targetDisplayKey) continue;

    // Exclude unfair dual-correct homophones / synonyms / identical headwords / empty sentences
    if (mode === 'sentence-meaning' && (!cand.exampleVi || cand.exampleVi.trim().length < 6)) continue;
    if (mode === 'reading' && cKanji === targetKanjiClean) continue;
    if (mode === 'kanji' && (cHira === targetHiraClean || !isValidKanjiReadingItem(cand))) continue;
    if (mode === 'meaning' && cKanji === targetKanjiClean) continue;
    if (mode === 'listen-meaning' && (cKanji === targetKanjiClean || cHira === targetHiraClean)) continue;
    if ((mode === 'vi-jp' || mode === 'cloze') && cMeaning === targetMeaningKey) continue;

    // Keep reading options clean (no Kanji inside hira distractors!)
    if (mode === 'reading' && KANJI_RE.test(cHira)) continue;

    scored.push({ item: cand, score: scoreCandidate(target, cand, mode, ctx) });
  }

  // Fallback: if strict kanji filter left too few candidates for 'kanji' mode, relax it slightly
  if (scored.length < count && mode === 'kanji') {
    for (const cand of pool) {
      if (cand.id === target.id) continue;
      const key = getDisplayKey(cand);
      if (key === targetDisplayKey) continue;
      if (scored.some((s) => s.item.id === cand.id)) continue;
      scored.push({ item: cand, score: scoreCandidate(target, cand, mode, ctx) - 50 });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  // Sample randomly from top-K high-difficulty candidates so quizzes stay both hard and fresh
  const topWindow = Math.min(scored.length, Math.max(count * 4, 12));
  const shortlist = shuffle(scored.slice(0, topWindow));
  const rest = scored.slice(topWindow);

  const picked: VocabItem[] = [];
  for (const entry of [...shortlist, ...rest]) {
    const key = getDisplayKey(entry.item);
    if (!key || usedDisplayKeys.has(key)) continue;
    usedDisplayKeys.add(key);
    picked.push(entry.item);
    if (picked.length >= count) break;
  }

  return picked;
}
