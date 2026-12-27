import { ExtraExample, SentenceToken, VocabItem } from '../types/vocab';
import rawData from './vocabData.json';

interface CompactVocabRow {
  id: string;
  ch: string;
  ct: string;
  ls: string;
  ln: number;
  lt: string;
  k: string;
  h: string;
  m: string;
  p: string;
  ej: string;
  ev: string;
  n?: string;
  ex?: Array<{ jp: string; vi: string }>;
}

// Ordered longest-first so compound particles match before single-character ones
const PARTICLE_PATTERN =
  /(にとっては|については|に対して|によって|における|にとって|について|という|として|ながら|までは|からは|では|には|への|とは|にも|でも|まで|から|より|など|は|が|を|に|で|へ|と|の|も|や)/;

const PARTICLE_SET = new Set([
  'にとっては',
  'については',
  'に対して',
  'によって',
  'における',
  'にとって',
  'について',
  'という',
  'として',
  'ながら',
  'までは',
  'からは',
  'では',
  'には',
  'への',
  'とは',
  'にも',
  'でも',
  'まで',
  'から',
  'より',
  'など',
  'は',
  'が',
  'を',
  'に',
  'で',
  'へ',
  'と',
  'の',
  'も',
  'や',
]);

/**
 * Lightweight client-side tokenizer that splits Japanese sentences at common
 * particles and punctuation so SentenceView can build rearrangement tiles
 * without inflating vocabData.json.
 */
function tokenizeJapaneseSentence(sentence: string): SentenceToken[] {
  const clean = (sentence || '').trim();
  if (!clean) return [];

  // First split at Japanese commas/sentence breaks while keeping punctuation attached
  const clauses = clean
    .split(/([、。！？])/)
    .reduce<string[]>((acc, part) => {
      if (!part) return acc;
      if (/^[、。！？]$/.test(part) && acc.length > 0) {
        acc[acc.length - 1] += part;
      } else {
        acc.push(part);
      }
      return acc;
    }, []);

  const tokens: SentenceToken[] = [];
  for (const clause of clauses) {
    const pieces = clause.split(PARTICLE_PATTERN).filter(Boolean);
    for (const piece of pieces) {
      if (!piece.trim()) continue;
      const isParticle = PARTICLE_SET.has(piece);
      // Avoid splitting a lone trailing punctuation mark or leaving a 1-char particle glued wrongly
      if (/^[、。！？）」』]+$/.test(piece) && tokens.length > 0) {
        tokens[tokens.length - 1].text += piece;
        continue;
      }
      // Keep verb/hiragana stems intact if particle "の" or "と" was inside a very short 1-char prefix
      if (
        !isParticle &&
        piece.length === 1 &&
        /^[\u3040-\u309f]$/.test(piece) &&
        tokens.length > 0 &&
        tokens[tokens.length - 1].isParticle
      ) {
        tokens[tokens.length - 1].text += piece;
        tokens[tokens.length - 1].isParticle = false;
        continue;
      }
      tokens.push({ text: piece, isParticle });
    }
  }

  return tokens.length > 0 ? tokens : [{ text: clean, isParticle: false }];
}

function hydrateRow(row: CompactVocabRow): VocabItem {
  const extraExamples: ExtraExample[] = (row.ex ?? []).map((ex) => ({
    jp: ex.jp,
    vi: ex.vi,
    tokens: tokenizeJapaneseSentence(ex.jp),
  }));

  return {
    id: row.id,
    chapter: row.ch,
    chapterTitle: row.ct,
    lesson: row.ls,
    lessonNum: row.ln,
    lessonTitle: row.lt,
    kanji: row.k,
    hira: row.h,
    hanViet: '',
    meaning: row.m,
    pos: row.p,
    note: row.n ?? '',
    exampleJp: row.ej,
    exampleVi: row.ev,
    tokens: tokenizeJapaneseSentence(row.ej),
    extraExamples,
  };
}

/**
 * Full JLPT N1 vocabulary dataset (2,932 words across Chapters 1–22 and 22b).
 * Users can still extend it with custom entries via "Nhập thêm từ".
 */
export const DEFAULT_VOCAB: VocabItem[] = (rawData as CompactVocabRow[]).map(hydrateRow);
