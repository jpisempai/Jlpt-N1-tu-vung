export interface SentenceToken {
  text: string;
  isParticle: boolean;
}

export interface ExtraExample {
  jp: string;
  vi: string;
  tokens: SentenceToken[];
}

export interface VocabItem {
  id: string;
  chapter: string;
  chapterTitle: string;
  lesson: string;
  lessonNum: number;
  lessonTitle: string;
  kanji: string;
  hira: string;
  hanViet: string;
  meaning: string;
  pos: string;
  note: string;
  exampleJp: string;
  exampleVi: string;
  tokens: SentenceToken[];
  extraExamples: ExtraExample[];
  isCustom?: boolean;
}

export interface SrsState {
  interval: number; // days
  ease: number;
  reps: number;
  lapses: number;
  dueDate: string; // YYYY-MM-DD
  lastReviewed?: string; // YYYY-MM-DD
}

export interface WordProgress {
  starred: boolean;
  mastered: boolean;
  srs?: SrsState;
}

export type ProgressMap = Record<string, WordProgress>;

export type SrsRating = 1 | 2 | 3 | 4; // 1: Quên, 2: Khó, 3: Nhớ, 4: Dễ

export interface StreakData {
  streak: number;
  lastStudyDate: string; // YYYY-MM-DD
  todayDate: string; // YYYY-MM-DD
  reviewedTodayIds: string[];
  dailyGoal: number;
}

export interface ErrorEntry {
  wordId: string;
  wrongCount: number;
  correctStreak: number;
  lastWrongAt: string; // ISO timestamp
  lastCorrectAt?: string; // ISO timestamp of last eligible counted correct review
  lastSource?: string;
}

export type ErrorBookMap = Record<string, ErrorEntry>;

export type StatusFilter = 'all' | 'due' | 'errors' | 'unmastered' | 'starred' | 'mastered';

export type MainTab = 'flashcard' | 'quiz' | 'match' | 'sentence' | 'memory' | 'list';

export interface FilterState {
  query: string;
  chapter: string;
  lesson: string;
  selectedLessons: string[]; // `${chapter}::${lesson}` keys when multi-lesson mix mode is active
  mixShuffle: boolean;
  status: StatusFilter;
}

export interface UiPrefs {
  showHira: boolean;
  showHanViet: boolean;
  showNote: boolean;
}

export interface BackupPayload {
  app: 'jlpt-n1-vocab';
  version: number;
  exportedAt: string;
  progress: ProgressMap;
  streak: StreakData;
  reflexBest: number;
  customWords: VocabItem[];
  prefs?: UiPrefs;
  errorBook?: ErrorBookMap;
}
