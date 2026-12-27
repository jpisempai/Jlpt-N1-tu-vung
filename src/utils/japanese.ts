import { SentenceToken, VocabItem } from '../types/vocab';

const PUNCTUATION_REGEX = /[。、．，！？!?・「」『』【】（）()［］[\]《》〈〉…―—\-ー〜～~・：:;；,."'""''\s　]/g;

/**
 * Convert Katakana characters (U+30A1–U+30F6) to Hiragana (U+3041–U+3096).
 */
export function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

/**
 * Normalize Japanese text for flexible comparison (accepts Kanji or Hiragana).
 * - Removes parenthetical annotations like （...）, (...)
 * - Strips wave dashes 〜 / ～ / ~
 * - Converts Katakana to Hiragana
 * - Strips punctuation & whitespace
 */
export function normalizeJapanese(input: string): string {
  if (!input) return '';
  let s = input.normalize('NFKC');
  s = s.replace(/（[^）]*）|\([^)]*\)|【[^】]*】|\[[^\]]*\]/g, '');
  s = s.replace(/[〜～~]/g, '');
  s = katakanaToHiragana(s);
  s = s.replace(PUNCTUATION_REGEX, '');
  return s.trim().toLowerCase();
}

/**
 * Remove decorative characters from a dictionary headword to build match candidates.
 */
function stripHeadword(word: string): string {
  return word
    .normalize('NFKC')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .replace(/[〜～~]/g, '')
    .replace(/[・\s　]/g, '')
    .trim();
}

/**
 * Generate surface match candidates for locating a target word in a Japanese sentence.
 * Handles trailing する, particles な/に/の/と, and conjugated verb/adjective stems.
 */
function buildMatchCandidates(raw: string): string[] {
  const cleaned = stripHeadword(raw);
  if (!cleaned) return [];

  const variants = new Set<string>();
  const parts = cleaned.split(/[/／、,]/).map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    variants.add(part);

    // Strip trailing する / します / した / な / に / の / と
    const strippedSuru = part.replace(/(する|じる|ずる|な|に|の|と)$/, '');
    if (strippedSuru.length >= 1 && strippedSuru !== part) {
      variants.add(strippedSuru);
    }

    // Handle ～て / ～で / ～ている / ～た / ～だ / ～く / ～い verb & i-adj stems
    const lastChar = part.slice(-1);
    const stem = part.slice(0, -1);
    if (stem.length >= 1) {
      if ('うくぐすつぬぶむる'.includes(lastChar)) {
        variants.add(stem);
      }
      if (lastChar === 'い' && part.length >= 2) {
        variants.add(stem);
      }
      // Special ichidan/suru/kuru inflections
      if (lastChar === 'る') {
        for (const end of ['て', 'た', 'ない', 'ず', 'ます', 'た', 'れば', 'よう', 'られ', 'させ']) {
          variants.add(stem + end);
        }
      }
      // Godan te/ta/stem mapping
      const godanMap: Record<string, string[]> = {
        う: ['わ', 'い', 'え', 'お', 'っ'],
        つ: ['た', 'ち', 'て', 'と', 'っ'],
        る: ['ら', 'り', 'れ', 'ろ', 'っ'],
        く: ['か', 'き', 'け', 'こ', 'い'],
        ぐ: ['が', 'ぎ', 'げ', 'ご', 'い'],
        す: ['さ', 'し', 'せ', 'そ'],
        ぬ: ['な', 'に', 'ね', 'の', 'ん'],
        ぶ: ['ば', 'び', 'べ', 'ぼ', 'ん'],
        む: ['ま', 'み', 'め', 'も', 'ん'],
      };
      if (godanMap[lastChar]) {
        for (const ch of godanMap[lastChar]) {
          variants.add(stem + ch);
        }
      }
      if (lastChar === 'い') {
        for (const end of ['く', 'かっ', 'けれ', 'さ', 'そう']) {
          variants.add(stem + end);
        }
      }
    }
  }

  // Sort longest first so fuller forms match before stems
  return Array.from(variants).sort((a, b) => b.length - a.length);
}

export interface MaskedSentenceResult {
  masked: string;
  before: string;
  after: string;
  matched: string;
  found: boolean;
}

/**
 * Locate the target word inside an example sentence and replace it with a blank.
 * Supports Kanji, Hiragana, stripped する/な/に/の/と, and conjugated stems.
 */
export function maskSentence(
  sentence: string,
  targetKanji: string,
  targetHira: string,
  blank = '（　　）'
): MaskedSentenceResult {
  if (!sentence) {
    return { masked: '', before: '', after: '', matched: targetKanji || targetHira, found: false };
  }

  const kanjiCandidates = buildMatchCandidates(targetKanji);
  const hiraCandidates = buildMatchCandidates(targetHira);
  const allCandidates = [...kanjiCandidates, ...hiraCandidates];

  // Pass 1: exact longest candidate match (skipping 1-char hira false positives when longer kanji exists)
  for (const cand of allCandidates) {
    if (cand.length === 1 && /[\u3040-\u309F]/.test(cand) && kanjiCandidates.some((k) => k.length >= 2)) {
      continue;
    }
    const idx = sentence.indexOf(cand);
    if (idx !== -1) {
      let endIdx = idx + cand.length;

      // If we matched a conjugated stem (shorter than base word without する), greedily consume
      // trailing inflection characters belonging to that same word if they appear right after.
      const baseKanji = stripHeadword(targetKanji).replace(/(する|な|に|の|と)$/, '');
      const baseHira = stripHeadword(targetHira).replace(/(する|な|に|の|と)$/, '');
      if (cand.length < baseKanji.length || (baseKanji === '' && cand.length < baseHira.length)) {
        const rest = sentence.slice(endIdx);
        const inflMatch = rest.match(/^(?:てい|てお|てし|て|で|た|だ|ない|なかった|ず|ずに|ます|ました|ません|れる|られる|せる|させる|される|された|し|した|して|する|され|せ|ば|よう|う|く|かった|ければ|さ|そうに|そうだ|そう|な|に|の|と)/);
        if (inflMatch) {
          endIdx += inflMatch[0].length;
        }
      }

      const matched = sentence.slice(idx, endIdx);
      const before = sentence.slice(0, idx);
      const after = sentence.slice(endIdx);
      return {
        masked: `${before}${blank}${after}`,
        before,
        after,
        matched,
        found: true,
      };
    }
  }

  // Pass 2: Kanji prefix fallback (e.g., 2+ char kanji compound inside a conjugated form)
  const kanjiOnly = (targetKanji || '').match(/[\u4E00-\u9FFF]+/g) || [];
  for (const chunk of kanjiOnly.sort((a, b) => b.length - a.length)) {
    const idx = sentence.indexOf(chunk);
    if (idx !== -1) {
      let endIdx = idx + chunk.length;
      const rest = sentence.slice(endIdx);
      // Consume up to 4 trailing okurigana characters if base word ends in kana
      if (/[\u3040-\u309F]$/.test(stripHeadword(targetKanji))) {
        const okuriMatch = rest.match(/^[\u3040-\u309F]{1,3}/);
        if (okuriMatch) {
          endIdx += okuriMatch[0].length;
        }
      }
      const matched = sentence.slice(idx, endIdx);
      const before = sentence.slice(0, idx);
      const after = sentence.slice(endIdx);
      return {
        masked: `${before}${blank}${after}`,
        before,
        after,
        matched,
        found: true,
      };
    }
  }

  return {
    masked: `${sentence} ${blank}`,
    before: sentence,
    after: '',
    matched: targetKanji || targetHira,
    found: false,
  };
}

/**
 * Check if a user's typed Japanese answer matches the target word or masked surface form.
 */
export function isJapaneseAnswerCorrect(
  userInput: string,
  item: Pick<VocabItem, 'kanji' | 'hira'>,
  matchedSurface?: string
): boolean {
  const normUser = normalizeJapanese(userInput);
  if (!normUser) return false;

  const accepted = new Set<string>();
  const add = (val?: string) => {
    if (!val) return;
    const norm = normalizeJapanese(val);
    if (norm) accepted.add(norm);
    // Also accept stripped する / な / に / の / と forms
    const stripped = normalizeJapanese(val.replace(/(する|な|に|の|と)$/, ''));
    if (stripped) accepted.add(stripped);
  };

  add(item.kanji);
  add(item.hira);
  add(matchedSurface);

  // Accept slash-separated alternatives
  item.kanji.split(/[/／、]/).forEach(add);
  item.hira.split(/[/／、]/).forEach(add);

  return accepted.has(normUser);
}

/**
 * Compute Sørensen–Dice coefficient on character bigrams for Shadowing evaluation.
 */
export function bigramSimilarity(a: string, b: string): number {
  const s1 = normalizeJapanese(a);
  const s2 = normalizeJapanese(b);
  if (!s1 && !s2) return 1;
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length === 1 || s2.length === 1) {
    return s2.includes(s1) || s1.includes(s2) ? 0.6 : 0;
  }

  const getBigrams = (s: string) => {
    const map = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      map.set(bg, (map.get(bg) || 0) + 1);
    }
    return map;
  };

  const b1 = getBigrams(s1);
  const b2 = getBigrams(s2);
  let overlap = 0;

  for (const [bg, count] of b1.entries()) {
    if (b2.has(bg)) {
      overlap += Math.min(count, b2.get(bg)!);
    }
  }

  return (2 * overlap) / (s1.length - 1 + s2.length - 1);
}

/**
 * Check if spoken transcript hits the target vocabulary keyword (Kanji or Hiragana or stem).
 */
export function hitsTargetKeyword(transcript: string, item: Pick<VocabItem, 'kanji' | 'hira'>): boolean {
  const normT = normalizeJapanese(transcript);
  if (!normT) return false;
  const k = normalizeJapanese(item.kanji.replace(/(する|な|に|の|と)$/, ''));
  const h = normalizeJapanese(item.hira.replace(/(する|な|に|の|と)$/, ''));
  if (k && normT.includes(k)) return true;
  if (h && normT.includes(h)) return true;
  if (k.length >= 2 && normT.includes(k.slice(0, -1))) return true;
  if (h.length >= 3 && normT.includes(h.slice(0, -1))) return true;
  return false;
}

/**
 * Compact tokens for long N1 sentences so mobile users see ~8-10 neat chunks max.
 */
export function compactTokensForDisplay(
  tokens: SentenceToken[],
  fallbackSentence: string,
  maxTiles = 9
): SentenceToken[] {
  let base: SentenceToken[] =
    tokens && tokens.length > 0
      ? tokens.filter((t) => t.text.trim().length > 0)
      : fallbackSentence
          .split(/(?<=[。、，])/g)
          .flatMap((seg) => seg.match(/.{1,4}/g) || [])
          .filter(Boolean)
          .map((t) => ({ text: t, isParticle: false }));

  if (base.length <= maxTiles) return base;

  // Merge adjacent non-particle + particle pairs first until within maxTiles
  const merged: SentenceToken[] = base.map((t) => ({ ...t }));
  while (merged.length > maxTiles) {
    // Prefer merging a particle onto its preceding chunk
    let idx = merged.findIndex((t, i) => i > 0 && t.isParticle);
    if (idx === -1) {
      // Otherwise merge the shortest adjacent pair
      let minLen = Infinity;
      idx = 1;
      for (let i = 1; i < merged.length; i++) {
        const len = merged[i - 1].text.length + merged[i].text.length;
        if (len < minLen) {
          minLen = len;
          idx = i;
        }
      }
    }
    merged[idx - 1] = {
      text: merged[idx - 1].text + merged[idx].text,
      isParticle: merged[idx - 1].isParticle && merged[idx].isParticle,
    };
    merged.splice(idx, 1);
  }
  return merged;
}

/**
 * Group a sentence's tokens into exactly 4 ordered segments for JLPT 問題8 (★ sentence ordering).
 */
export function splitIntoFourChunks(
  tokens: SentenceToken[],
  fallbackSentence: string
): { prefix: string; chunks: string[]; suffix: string; starIndex: number } {
  const cleanTokens =
    tokens && tokens.length >= 4
      ? tokens.filter((t) => t.text.trim().length > 0 && !/^[。！？!?]+$/.test(t.text.trim()))
      : (fallbackSentence.replace(/[。！？!?]+$/, '').match(/.{1,4}/g) || []).map((text) => ({
          text,
          isParticle: false,
        }));

  // Extract trailing sentence punctuation
  const punctMatch = fallbackSentence.match(/([。！？!?]+)$/);
  const suffix = punctMatch ? punctMatch[1] : '。';

  if (cleanTokens.length < 4) {
    const raw = fallbackSentence.replace(/[。！？!?]+$/, '');
    const step = Math.max(1, Math.floor(raw.length / 4));
    const chunks = [
      raw.slice(0, step),
      raw.slice(step, step * 2),
      raw.slice(step * 2, step * 3),
      raw.slice(step * 3),
    ];
    return { prefix: '', chunks, suffix, starIndex: 2 };
  }

  // Group into 4-5 segments if long so we can optionally leave a natural prefix
  const targetGroups = cleanTokens.length >= 6 ? 5 : 4;
  const groups: string[] = Array.from({ length: targetGroups }, () => '');
  cleanTokens.forEach((tok, idx) => {
    const g = Math.min(targetGroups - 1, Math.floor((idx * targetGroups) / cleanTokens.length));
    groups[g] += tok.text;
  });

  if (targetGroups === 5) {
    const prefix = groups[0];
    const chunks = groups.slice(1, 5);
    return { prefix, chunks, suffix, starIndex: 2 };
  }

  return { prefix: '', chunks: groups, suffix, starIndex: 2 };
}

/**
 * Shuffle an array using Fisher-Yates without mutating input.
 */
export function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Common trap particles for Sentence Builder Medium (+2) & Hard (+3) modes.
 */
export const TRAP_PARTICLES = ['は', 'が', 'を', 'に', 'で', 'へ', 'と', 'から', 'まで', 'より', 'ので', 'のに', 'だけ', 'しか', 'さえ', 'も', 'の'];
