import {
  BackupPayload,
  ProgressMap,
  SrsRating,
  SrsState,
  StreakData,
  UiPrefs,
  VocabItem,
} from '../types/vocab';

export const STORAGE_KEYS = {
  PROGRESS: 'jlpt-n1-progress',
  STREAK: 'jlpt-n1-streak',
  REFLEX_BEST: 'jlpt-n1-reflex-best',
  CUSTOM_WORDS: 'jlpt-n1-custom-words',
  PREFS: 'jlpt-n1-prefs',
} as const;

export function getTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function diffDaysFromToday(dateStr: string): number {
  const today = getTodayStr();
  const [ty, tm, td] = today.split('-').map(Number);
  const [y, m, d] = dateStr.split('-').map(Number);
  const tMs = new Date(ty, tm - 1, td).getTime();
  const dMs = new Date(y, m - 1, d).getTime();
  return Math.round((dMs - tMs) / 86400000);
}

/**
 * Simplified SM-2 algorithm returning the next SRS state.
 * rating: 1 = Quên (Again), 2 = Khó (Hard), 3 = Nhớ (Good), 4 = Dễ (Easy)
 */
export function calculateNextSrs(current: SrsState | undefined, rating: SrsRating): SrsState {
  const today = getTodayStr();
  const prevInterval = current?.interval ?? 0;
  const prevEase = current?.ease ?? 2.5;
  const prevReps = current?.reps ?? 0;
  const prevLapses = current?.lapses ?? 0;

  let interval = 1;
  let ease = prevEase;
  let reps = prevReps;
  let lapses = prevLapses;

  if (rating === 1) {
    interval = 1;
    reps = 0;
    lapses = prevLapses + 1;
    ease = Math.max(1.3, +(prevEase - 0.2).toFixed(2));
  } else if (rating === 2) {
    if (prevReps === 0) {
      interval = 1;
    } else {
      interval = Math.max(2, Math.round(prevInterval * 1.2));
    }
    reps = prevReps + 1;
    ease = Math.max(1.3, +(prevEase - 0.15).toFixed(2));
  } else if (rating === 3) {
    if (prevReps === 0) {
      interval = 1;
    } else if (prevReps === 1) {
      interval = 4;
    } else {
      interval = Math.max(2, Math.round(prevInterval * prevEase));
    }
    reps = prevReps + 1;
  } else {
    if (prevReps === 0) {
      interval = 4;
    } else if (prevReps === 1) {
      interval = 7;
    } else {
      interval = Math.max(4, Math.round(prevInterval * prevEase * 1.3));
    }
    reps = prevReps + 1;
    ease = Math.min(3.2, +(prevEase + 0.15).toFixed(2));
  }

  return {
    interval,
    ease,
    reps,
    lapses,
    dueDate: addDays(today, interval),
    lastReviewed: today,
  };
}

export function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays <= 0) return 'Hôm nay';
  if (intervalDays === 1) return '1 ngày';
  if (intervalDays < 30) return `${intervalDays} ngày`;
  const months = Math.round((intervalDays / 30) * 10) / 10;
  return `${months} tháng`;
}

export function formatDueStatus(srs?: SrsState): string {
  if (!srs) return 'Chưa ôn';
  const diff = diffDaysFromToday(srs.dueDate);
  if (diff < 0) return `Quá hạn ${Math.abs(diff)}n`;
  if (diff === 0) return 'Cần ôn hôm nay';
  if (diff === 1) return 'Ôn ngày mai';
  return `Ôn sau ${diff}n`;
}

export function isWordDueToday(progress: ProgressMap[string] | undefined): boolean {
  if (!progress?.srs) return true;
  return diffDaysFromToday(progress.srs.dueDate) <= 0;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadProgress(): ProgressMap {
  return safeRead<ProgressMap>(STORAGE_KEYS.PROGRESS, {});
}

export function saveProgress(progress: ProgressMap): void {
  safeWrite(STORAGE_KEYS.PROGRESS, progress);
}

export function loadStreak(): StreakData {
  const today = getTodayStr();
  const fallback: StreakData = {
    streak: 0,
    lastStudyDate: '',
    todayDate: today,
    reviewedTodayIds: [],
    dailyGoal: 20,
  };
  const data = safeRead<StreakData>(STORAGE_KEYS.STREAK, fallback);
  if (data.todayDate !== today) {
    // Reset today counter; keep streak if studied yesterday
    const yesterday = addDays(today, -1);
    const keepStreak = data.lastStudyDate === yesterday || data.lastStudyDate === today;
    return {
      ...data,
      streak: keepStreak ? data.streak : 0,
      todayDate: today,
      reviewedTodayIds: [],
      dailyGoal: [10, 20, 30, 50].includes(data.dailyGoal) ? data.dailyGoal : 20,
    };
  }
  return {
    ...data,
    reviewedTodayIds: Array.isArray(data.reviewedTodayIds) ? data.reviewedTodayIds : [],
    dailyGoal: [10, 20, 30, 50].includes(data.dailyGoal) ? data.dailyGoal : 20,
  };
}

export function saveStreak(streak: StreakData): void {
  safeWrite(STORAGE_KEYS.STREAK, streak);
}

export function recordWordReviewed(prev: StreakData, wordId: string): StreakData {
  const today = getTodayStr();
  const yesterday = addDays(today, -1);
  const baseIds = prev.todayDate === today ? prev.reviewedTodayIds : [];
  const reviewedTodayIds = baseIds.includes(wordId) ? baseIds : [...baseIds, wordId];

  let nextStreak = prev.streak;
  if (prev.lastStudyDate !== today) {
    nextStreak = prev.lastStudyDate === yesterday ? prev.streak + 1 : 1;
  }

  return {
    ...prev,
    todayDate: today,
    lastStudyDate: today,
    streak: Math.max(1, nextStreak),
    reviewedTodayIds,
  };
}

export function loadReflexBest(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.REFLEX_BEST);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveReflexBest(score: number): void {
  try {
    localStorage.setItem(STORAGE_KEYS.REFLEX_BEST, String(score));
  } catch {
    // Ignore
  }
}

export function loadCustomWords(): VocabItem[] {
  const arr = safeRead<VocabItem[]>(STORAGE_KEYS.CUSTOM_WORDS, []);
  return Array.isArray(arr) ? arr : [];
}

export function saveCustomWords(words: VocabItem[]): void {
  safeWrite(STORAGE_KEYS.CUSTOM_WORDS, words);
}

export function loadPrefs(): UiPrefs {
  return safeRead<UiPrefs>(STORAGE_KEYS.PREFS, {
    showHira: true,
    showHanViet: true,
    showNote: true,
  });
}

export function savePrefs(prefs: UiPrefs): void {
  safeWrite(STORAGE_KEYS.PREFS, prefs);
}

/**
 * Validate an imported JSON backup payload strictly before loading.
 */
export function validateBackupPayload(input: unknown): {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
} {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, error: 'Tệp sao lưu không phải đối tượng JSON hợp lệ.' };
  }
  const obj = input as Record<string, unknown>;
  if (obj.app !== 'jlpt-n1-vocab') {
    return { valid: false, error: 'Tệp sao lưu không đúng định dạng ứng dụng JLPT N1 Từ Vựng.' };
  }
  if (!obj.progress || typeof obj.progress !== 'object' || Array.isArray(obj.progress)) {
    return { valid: false, error: 'Thiếu dữ liệu tiến độ (progress) hợp lệ.' };
  }
  if (!obj.streak || typeof obj.streak !== 'object' || Array.isArray(obj.streak)) {
    return { valid: false, error: 'Thiếu dữ liệu chuỗi ngày học (streak) hợp lệ.' };
  }
  const streakObj = obj.streak as Record<string, unknown>;
  if (typeof streakObj.streak !== 'number' || typeof streakObj.dailyGoal !== 'number') {
    return { valid: false, error: 'Cấu trúc dữ liệu chuỗi ngày học không hợp lệ.' };
  }
  if (obj.customWords !== undefined && !Array.isArray(obj.customWords)) {
    return { valid: false, error: 'Danh sách từ nhập thêm (customWords) phải là một mảng.' };
  }
  const reflexBest = typeof obj.reflexBest === 'number' && obj.reflexBest >= 0 ? obj.reflexBest : 0;
  return {
    valid: true,
    payload: {
      app: 'jlpt-n1-vocab',
      version: typeof obj.version === 'number' ? obj.version : 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      progress: obj.progress as ProgressMap,
      streak: {
        streak: streakObj.streak,
        lastStudyDate: typeof streakObj.lastStudyDate === 'string' ? streakObj.lastStudyDate : '',
        todayDate: typeof streakObj.todayDate === 'string' ? streakObj.todayDate : getTodayStr(),
        reviewedTodayIds: Array.isArray(streakObj.reviewedTodayIds)
          ? streakObj.reviewedTodayIds.filter((x): x is string => typeof x === 'string')
          : [],
        dailyGoal: [10, 20, 30, 50].includes(streakObj.dailyGoal) ? streakObj.dailyGoal : 20,
      },
      reflexBest,
      customWords: Array.isArray(obj.customWords) ? (obj.customWords as VocabItem[]) : [],
      prefs:
        obj.prefs && typeof obj.prefs === 'object'
          ? {
              showHira: Boolean((obj.prefs as UiPrefs).showHira),
              showHanViet: Boolean((obj.prefs as UiPrefs).showHanViet),
              showNote: Boolean((obj.prefs as UiPrefs).showNote),
            }
          : undefined,
    },
  };
}
