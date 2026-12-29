import React from 'react';

interface FuriganaTextProps {
  text: string;
  kanji: string;
  hira: string;
  enabled: boolean;
  className?: string;
  rtClassName?: string;
}

const HAS_KANJI = /[\u4e00-\u9fff]/;

function cleanWord(s: string): string {
  return (s || '')
    .normalize('NFKC')
    .replace(/（[^）]*）|\([^)]*\)|\[[^\]]*\]|【[^】]*】/g, '')
    .replace(/[〜～~・\s\u3000]/g, '')
    .trim();
}

/**
 * Derive accurate (surface, reading) ruby pairs by matching trailing okurigana
 * so conjugated verbs/adjectives like 構えている still render <ruby>構<rt>かま</rt></ruby>えている.
 */
function buildRubyPair(rawKanji: string, rawHira: string): Array<{ surface: string; reading: string }> {
  const k = cleanWord(rawKanji);
  const h = cleanWord(rawHira);
  if (!k || !h || k === h || !HAS_KANJI.test(k)) return [];

  const pairs: Array<{ surface: string; reading: string }> = [];
  const pushPair = (surface: string, reading: string) => {
    if (!surface || !reading || surface === reading || !HAS_KANJI.test(surface)) return;
    if (!pairs.some((p) => p.surface === surface)) {
      pairs.push({ surface, reading });
    }
  };

  // Exact match
  pushPair(k, h);

  // Strip common matching suffixes (e.g. する, な, に, の, と)
  for (const suffix of ['する', 'じる', 'ずる', 'な', 'に', 'の', 'と']) {
    if (k.endsWith(suffix) && h.endsWith(suffix) && k.length > suffix.length && h.length > suffix.length) {
      pushPair(k.slice(0, -suffix.length), h.slice(0, -suffix.length));
    }
  }

  // Strip shared trailing okurigana (kanji stem -> reading stem)
  let ki = k.length;
  let hi = h.length;
  while (ki > 0 && hi > 0 && k[ki - 1] === h[hi - 1] && !HAS_KANJI.test(k[ki - 1])) {
    ki--;
    hi--;
  }
  if (ki < k.length && ki > 0 && hi > 0) {
    const kStem = k.slice(0, ki);
    const hStem = h.slice(0, hi);
    if (HAS_KANJI.test(kStem)) {
      // Also strip shared leading kana prefix (e.g. お袋 -> お + 袋 / ふくろ)
      let pk = 0;
      let ph = 0;
      while (pk < kStem.length && ph < hStem.length && kStem[pk] === hStem[ph] && !HAS_KANJI.test(kStem[pk])) {
        pk++;
        ph++;
      }
      if (pk > 0 && pk < kStem.length && ph < hStem.length) {
        pushPair(kStem.slice(pk), hStem.slice(ph));
      }
      pushPair(kStem, hStem);
    }
  } else {
    // Shared leading kana prefix even without trailing okurigana
    let pk = 0;
    let ph = 0;
    while (pk < k.length && ph < h.length && k[pk] === h[ph] && !HAS_KANJI.test(k[pk])) {
      pk++;
      ph++;
    }
    if (pk > 0 && pk < k.length && ph < h.length) {
      pushPair(k.slice(pk), h.slice(ph));
    }
  }

  // Sort longest surface first so full compound matches take priority over stems
  return pairs.sort((a, b) => b.surface.length - a.surface.length);
}

/**
 * Render Japanese text with lightweight, accurate <ruby> furigana on occurrences
 * of the target vocabulary word (including conjugated stems).
 */
export const FuriganaText: React.FC<FuriganaTextProps> = ({
  text,
  kanji,
  hira,
  enabled,
  className,
  rtClassName = 'text-indigo-600',
}) => {
  if (!enabled || !text) {
    return <span className={className}>{text}</span>;
  }

  const pairs = buildRubyPair(kanji, hira);
  if (pairs.length === 0) {
    return <span className={className}>{text}</span>;
  }

  // Find the first matching pair inside text
  let bestPair: { surface: string; reading: string } | null = null;
  for (const pair of pairs) {
    if (text.includes(pair.surface)) {
      bestPair = pair;
      break;
    }
  }

  if (!bestPair) {
    return <span className={className}>{text}</span>;
  }

  const segments = text.split(bestPair.surface);
  return (
    <span className={className}>
      {segments.map((seg, idx) => (
        <React.Fragment key={idx}>
          {seg}
          {idx < segments.length - 1 && (
            <ruby className="ruby-align-center mx-[0.5px]">
              {bestPair.surface}
              <rp>(</rp>
              <rt className={`text-[0.58em] font-medium select-none leading-none ${rtClassName}`}>
                {bestPair.reading}
              </rt>
              <rp>)</rp>
            </ruby>
          )}
        </React.Fragment>
      ))}
    </span>
  );
};
