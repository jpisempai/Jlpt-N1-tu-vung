let currentAudio: HTMLAudioElement | null = null;
let playSeq = 0;

/**
 * Stop any ongoing TTS playback (both MP3 audio and Web Speech API).
 */
export function stopSpeech(): void {
  playSeq += 1;
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.src = '';
      currentAudio.load();
    } catch {
      // Ignore cleanup errors
    }
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

function tryPlayMp3(url: string, rate: number, seq: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (seq !== playSeq) {
      resolve(false);
      return;
    }

    const audio = new Audio();
    // Apply no-referrer policy via HTML attribute & property for Google Translate TTS
    (audio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = 'no-referrer';
    audio.setAttribute('referrerpolicy', 'no-referrer');
    audio.preload = 'auto';
    audio.src = url;
    audio.playbackRate = rate;

    currentAudio = audio;
    let settled = false;

    const cleanup = (ok: boolean) => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      audio.onabort = null;
      if (currentAudio === audio) {
        currentAudio = null;
      }
      resolve(ok);
    };

    const timeoutId = window.setTimeout(() => {
      if (!settled && audio.readyState < 2) {
        try {
          audio.pause();
        } catch {
          // Ignore
        }
        cleanup(false);
      }
    }, 4500);

    audio.onended = () => {
      window.clearTimeout(timeoutId);
      cleanup(true);
    };
    audio.onerror = () => {
      window.clearTimeout(timeoutId);
      cleanup(false);
    };
    audio.onabort = () => {
      window.clearTimeout(timeoutId);
      cleanup(false);
    };

    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audio.playbackRate = rate;
      }).catch(() => {
        window.clearTimeout(timeoutId);
        cleanup(false);
      });
    }
  });
}

function speakWebSpeech(text: string, rate: number, seq: number): Promise<void> {
  return new Promise((resolve) => {
    if (seq !== playSeq || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      utter.rate = Math.max(0.5, Math.min(1.5, rate));

      const voices = window.speechSynthesis.getVoices();
      const jaVoice =
        voices.find((v) => v.lang === 'ja-JP' && /google|kyoko|otoya|haruka|ayumi/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('ja'));
      if (jaVoice) utter.voice = jaVoice;

      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

/**
 * Play Japanese text via Google Translate TTS MP3 (tw-ob -> gtx),
 * falling back automatically to Web Speech API (ja-JP).
 * Cancels any previous playback immediately so rapid clicks never overlap.
 */
export async function speakJapanese(text: string, rate = 1): Promise<void> {
  const cleaned = text.replace(/[（()）\[\]【】「」『』〜～~]/g, '').trim();
  if (!cleaned) return;

  stopSpeech();
  const seq = playSeq;
  const encoded = encodeURIComponent(cleaned.slice(0, 180));

  const urls = [
    `https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=${encoded}`,
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=ja&client=gtx&q=${encoded}`,
  ];

  for (const url of urls) {
    if (seq !== playSeq) return;
    const ok = await tryPlayMp3(url, rate, seq);
    if (ok) return;
  }

  if (seq !== playSeq) return;
  await speakWebSpeech(cleaned, rate, seq);
}
