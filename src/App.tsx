import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  Search,
  Download,
  Upload,
  Plus,
  FileDown,
  Layers,
  ListChecks,
  Link2,
  AlignLeft,
  LayoutGrid,
  BookOpen,
  X,
  ArrowRight,
  AlertTriangle,
  Shuffle,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import { DEFAULT_VOCAB } from './data/vocab';
import {
  BackupPayload,
  ErrorBookMap,
  FilterState,
  MainTab,
  ProgressMap,
  SrsRating,
  StatusFilter,
  StreakData,
  UiPrefs,
  VocabItem,
} from './types/vocab';
import {
  calculateNextSrs,
  isWordDueToday,
  loadCustomWords,
  loadErrorBook,
  loadPrefs,
  loadProgress,
  loadReflexBest,
  loadStreak,
  recordErrorCorrect,
  recordErrorWrong,
  recordWordReviewed,
  saveCustomWords,
  saveErrorBook,
  savePrefs,
  saveProgress,
  saveReflexBest,
  saveStreak,
  validateBackupPayload,
} from './utils/storage';
import { buildOfflineHtml, triggerFileDownload } from './utils/offlineExport';
import { shuffle } from './utils/japanese';
import { stopSpeech } from './utils/tts';
import { FlashcardView } from './components/FlashcardView';
import { QuizView } from './components/QuizView';
import { MatchView } from './components/MatchView';
import { SentenceView } from './components/SentenceView';
import { MemoryView } from './components/MemoryView';
import { ListView } from './components/ListView';
import { ImportModal } from './components/ImportModal';
import { ErrorBookModal } from './components/ErrorBookModal';

/** Hidden for learners until login & Admin/Student role separation is introduced. */
const SHOW_ADMIN_TOOLS = false;

const NAV_TABS: Array<{ key: MainTab; label: string; icon: typeof Layers }> = [
  { key: 'flashcard', label: 'Flashcard', icon: Layers },
  { key: 'quiz', label: 'Quiz', icon: ListChecks },
  { key: 'match', label: 'Nối từ', icon: Link2 },
  { key: 'sentence', label: 'Ghép câu', icon: AlignLeft },
  { key: 'memory', label: 'Lật hình', icon: LayoutGrid },
  { key: 'list', label: 'Danh sách', icon: BookOpen },
];

const STATUS_OPTIONS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'due', label: 'Cần ôn' },
  { key: 'errors', label: 'Sổ lỗi' },
  { key: 'unmastered', label: 'Chưa thuộc' },
  { key: 'starred', label: 'Từ khó ★' },
  { key: 'mastered', label: 'Đã thuộc ✓' },
];

const GOAL_OPTIONS = [10, 20, 30, 50] as const;

interface ToastState {
  msg: string;
  type: 'success' | 'error' | 'info';
}

export default function App() {
  const [customWords, setCustomWords] = useState<VocabItem[]>(() => loadCustomWords());
  const [progress, setProgress] = useState<ProgressMap>(() => loadProgress());
  const [streak, setStreak] = useState<StreakData>(() => loadStreak());
  const [reflexBest, setReflexBest] = useState<number>(() => loadReflexBest());
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadPrefs());
  const [errorBook, setErrorBook] = useState<ErrorBookMap>(() => loadErrorBook());
  const [showFurigana, setShowFurigana] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('jlpt-n1-furigana') === '1';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<MainTab>('flashcard');
  const [filterOpen, setFilterOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    try {
      const saved = window.localStorage.getItem('jlpt-n1-theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'system';
  });
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (ev: MediaQueryListEvent) => setSystemDark(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0B1220' : '#4F46E5');
    try {
      window.localStorage.setItem('jlpt-n1-theme', themeMode);
    } catch {
      // Ignore storage errors
    }
  }, [themeMode, isDark]);

  const toggleQuickTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };
  const [mixPickerOpen, setMixPickerOpen] = useState(false);
  const [mixSeed, setMixSeed] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [errorBookOpen, setErrorBookOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    query: '',
    chapter: 'all',
    lesson: 'all',
    selectedLessons: [],
    mixShuffle: false,
    status: 'all',
  });
  const [toast, setToast] = useState<ToastState | null>(null);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastSingleLessonRef = useRef<{ chapter: string; lesson: string } | null>(null);

  const notify = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    saveStreak(streak);
  }, [streak]);

  useEffect(() => {
    saveReflexBest(reflexBest);
  }, [reflexBest]);

  useEffect(() => {
    saveCustomWords(customWords);
  }, [customWords]);

  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    saveErrorBook(errorBook);
  }, [errorBook]);

  useEffect(() => {
    try {
      window.localStorage.setItem('jlpt-n1-furigana', showFurigana ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [showFurigana]);

  const toggleFurigana = useCallback(() => {
    setShowFurigana((v) => !v);
  }, []);

  // Stop audio cleanly when switching tabs
  useEffect(() => {
    stopSpeech();
  }, [activeTab]);

  // Merge default starter N1 vocab with user-imported custom words (dedup by id)
  const allWords = useMemo(() => {
    const map = new Map<string, VocabItem>();
    for (const w of DEFAULT_VOCAB) map.set(w.id, w);
    for (const w of customWords) map.set(w.id, w);
    return Array.from(map.values());
  }, [customWords]);

  const chapters = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of allWords) {
      if (!map.has(w.chapter)) map.set(w.chapter, w.chapterTitle);
    }
    return Array.from(map.entries());
  }, [allWords]);

  const lessons = useMemo(() => {
    const source =
      filters.chapter === 'all'
        ? allWords
        : allWords.filter((w) => w.chapter === filters.chapter);
    const map = new Map<string, { key: string; chapter: string; lesson: string; title: string; count: number }>();
    for (const w of source) {
      const key = `${w.chapter}::${w.lesson}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          chapter: w.chapter,
          lesson: w.lesson,
          title: w.lessonTitle,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [allWords, filters.chapter]);

  const allLessonKeys = useMemo(() => {
    const set = new Set<string>();
    for (const w of allWords) set.add(`${w.chapter}::${w.lesson}`);
    return Array.from(set);
  }, [allWords]);

  const statusNeedsProgress =
    filters.status === 'due' ||
    filters.status === 'unmastered' ||
    filters.status === 'starred' ||
    filters.status === 'mastered';
  const activeProgressDep = statusNeedsProgress ? progress : null;
  const activeErrorIdsKey = useMemo(() => {
    if (filters.status !== 'errors') return '';
    return Object.keys(errorBook).sort().join('|');
  }, [filters.status, errorBook]);

  // Freeze error-list order while the user stays in status='errors' so answering
  // a word (graduating or recording wrong) doesn't reset the active quiz card mid-review.
  const errorSnapshotRef = useRef<Set<string>>(new Set());
  const prevStatusRef = useRef<StatusFilter>(filters.status);
  if (filters.status === 'errors' && prevStatusRef.current !== 'errors') {
    errorSnapshotRef.current = new Set(Object.keys(errorBook));
  }
  prevStatusRef.current = filters.status;
  // If user clears/opens errors from another place while already on 'errors' and snapshot was empty, hydrate it
  if (filters.status === 'errors' && errorSnapshotRef.current.size === 0 && Object.keys(errorBook).length > 0) {
    errorSnapshotRef.current = new Set(Object.keys(errorBook));
  }

  const baseFilteredWords = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const hasMixSelection = filters.selectedLessons.length > 0;
    const selectedSet = hasMixSelection ? new Set(filters.selectedLessons) : null;
    const errSet = filters.status === 'errors' ? errorSnapshotRef.current : null;
    void activeErrorIdsKey;

    return allWords.filter((w) => {
      if (selectedSet) {
        if (!selectedSet.has(`${w.chapter}::${w.lesson}`)) return false;
      } else {
        if (filters.chapter !== 'all' && w.chapter !== filters.chapter) return false;
        if (filters.lesson !== 'all' && w.lesson !== filters.lesson) return false;
      }

      const p = activeProgressDep?.[w.id];
      if (filters.status === 'due' && !isWordDueToday(p)) return false;
      if (errSet && !errSet.has(w.id)) return false;
      if (filters.status === 'unmastered' && p?.mastered) return false;
      if (filters.status === 'starred' && !p?.starred) return false;
      if (filters.status === 'mastered' && !p?.mastered) return false;

      if (!q) return true;
      const haystack = [
        w.kanji,
        w.hira,
        w.hanViet,
        w.meaning,
        w.note,
        w.exampleJp,
        w.exampleVi,
        ...(w.extraExamples || []).flatMap((ex) => [ex.jp, ex.vi]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allWords, filters, activeProgressDep, activeErrorIdsKey]);

  const baseFilteredIdsKey = useMemo(
    () => baseFilteredWords.map((w) => w.id).join('|'),
    [baseFilteredWords]
  );

  const filteredWords = useMemo(() => {
    if (!filters.mixShuffle) return baseFilteredWords;
    // Reference mixSeed & baseFilteredIdsKey so shuffle only re-runs when filter scope or "Trộn lại" changes
    void mixSeed;
    void baseFilteredIdsKey;
    return shuffle(baseFilteredWords);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseFilteredIdsKey, filters.mixShuffle, mixSeed]);

  const masteredCount = useMemo(
    () => allWords.filter((w) => progress[w.id]?.mastered).length,
    [allWords, progress]
  );

  const dueCount = useMemo(
    () => allWords.filter((w) => isWordDueToday(progress[w.id])).length,
    [allWords, progress]
  );

  const errorCount = useMemo(
    () => allWords.filter((w) => Boolean(errorBook[w.id])).length,
    [allWords, errorBook]
  );

  const activeFilterCount =
    (filters.query.trim() ? 1 : 0) +
    (filters.selectedLessons.length > 0
      ? 1
      : (filters.chapter !== 'all' ? 1 : 0) + (filters.lesson !== 'all' ? 1 : 0)) +
    (filters.mixShuffle ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0);

  const resolveSingleLessonTarget = useCallback(
    (selectedLessons: string[], preferredChapter: string) => {
      if (lastSingleLessonRef.current) {
        return lastSingleLessonRef.current;
      }
      if (selectedLessons.length > 0) {
        const firstKey = selectedLessons[0];
        const sepIdx = firstKey.indexOf('::');
        if (sepIdx > 0) {
          return {
            chapter: firstKey.slice(0, sepIdx),
            lesson: firstKey.slice(sepIdx + 2),
          };
        }
      }
      const fallback = lessons[0];
      if (fallback) {
        return { chapter: fallback.chapter, lesson: fallback.lesson };
      }
      return { chapter: preferredChapter, lesson: 'all' };
    },
    [lessons]
  );

  const handleExitMixToSingleLesson = useCallback(() => {
    const target = resolveSingleLessonTarget(filters.selectedLessons, filters.chapter);
    setFilters((f) => ({
      ...f,
      chapter: target.chapter,
      lesson: target.lesson,
      selectedLessons: [],
      mixShuffle: false,
    }));
    setMixPickerOpen(false);
    if (target.lesson !== 'all') {
      const label =
        target.chapter !== 'all' ? `${target.chapter} · ${target.lesson}` : target.lesson;
      notify(`Đã tắt ôn hỗn hợp — chuyển về luyện ${label}.`, 'info');
    } else {
      notify('Đã tắt ôn hỗn hợp.', 'info');
    }
  }, [filters.selectedLessons, filters.chapter, resolveSingleLessonTarget, notify]);

  const handleToggleMixButton = () => {
    if (filters.selectedLessons.length > 0) {
      handleExitMixToSingleLesson();
      return;
    }
    setMixPickerOpen((v) => !v);
  };

  const toggleSelectedLesson = (lessonKey: string) => {
    setFilters((f) => {
      if (f.selectedLessons.length === 0 && f.lesson !== 'all') {
        lastSingleLessonRef.current = { chapter: f.chapter, lesson: f.lesson };
      }
      const exists = f.selectedLessons.includes(lessonKey);
      const next = exists
        ? f.selectedLessons.filter((k) => k !== lessonKey)
        : [...f.selectedLessons, lessonKey];
      return { ...f, lesson: 'all', selectedLessons: next };
    });
  };

  const handleRandomMixLessons = () => {
    if (filters.selectedLessons.length === 0 && filters.lesson !== 'all') {
      lastSingleLessonRef.current = { chapter: filters.chapter, lesson: filters.lesson };
    }
    const sourceKeys = filters.chapter === 'all' ? allLessonKeys : lessons.map((l) => l.key);
    const picked = shuffle(sourceKeys).slice(0, Math.min(3, sourceKeys.length));
    setFilters((f) => ({
      ...f,
      lesson: 'all',
      selectedLessons: picked,
      mixShuffle: true,
    }));
    setMixSeed((s) => s + 1);
    setMixPickerOpen(true);
    notify(`Đã chọn ngẫu nhiên ${picked.length} bài để ôn hỗn hợp.`, 'info');
  };

  const markPracticed = useCallback((id: string) => {
    setStreak((prev) => recordWordReviewed(prev, id));
  }, []);

  const handleAnswerResult = useCallback(
    (id: string, ok: boolean, source: string) => {
      if (!ok) {
        setErrorBook((prev) => recordErrorWrong(prev, id, source));
        return;
      }
      setErrorBook((prev) => {
        const res = recordErrorCorrect(prev, id);
        if (res.graduated) {
          const w = allWords.find((item) => item.id === id);
          window.setTimeout(() => {
            notify(
              `Đã hoàn thành 3 lần đúng cách quãng — "${w?.kanji || 'từ này'}" được xóa khỏi Sổ ghi lỗi!`,
              'success'
            );
          }, 0);
        }
        return res.next;
      });
    },
    [allWords, notify]
  );

  const handleToggleStar = useCallback((id: string) => {
    setProgress((prev) => {
      const cur = prev[id] ?? { starred: false, mastered: false };
      return { ...prev, [id]: { ...cur, starred: !cur.starred } };
    });
  }, []);

  const handleToggleMastered = useCallback((id: string) => {
    setProgress((prev) => {
      const cur = prev[id] ?? { starred: false, mastered: false };
      const nextMastered = !cur.mastered;
      return { ...prev, [id]: { ...cur, mastered: nextMastered } };
    });
    setStreak((prev) => recordWordReviewed(prev, id));
  }, []);

  const handleRateSrs = useCallback(
    (id: string, rating: SrsRating) => {
      setProgress((prev) => {
        const cur = prev[id] ?? { starred: false, mastered: false };
        const nextSrs = calculateNextSrs(cur.srs, rating);
        return {
          ...prev,
          [id]: {
            ...cur,
            mastered: rating >= 3 ? true : cur.mastered,
            srs: nextSrs,
          },
        };
      });
      setStreak((prev) => recordWordReviewed(prev, id));
      if (rating === 1) {
        handleAnswerResult(id, false, 'Flashcard SRS');
      } else if (rating >= 3) {
        handleAnswerResult(id, true, 'Flashcard SRS');
      }
    },
    [handleAnswerResult]
  );

  const handleStarWords = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setProgress((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          const cur = next[id] ?? { starred: false, mastered: false };
          next[id] = { ...cur, starred: true };
        }
        return next;
      });
      notify(`Đã lưu ${ids.length} từ vào danh sách Từ khó ★.`, 'success');
    },
    [notify]
  );

  const handleBackup = () => {
    const payload: BackupPayload = {
      app: 'jlpt-n1-vocab',
      version: 1,
      exportedAt: new Date().toISOString(),
      progress,
      streak,
      reflexBest,
      customWords,
      prefs,
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `jlpt-n1-backup-${dateStamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    notify('Đã tải tệp sao lưu tiến độ (.json).', 'success');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ''));
        const res = validateBackupPayload(parsed);
        if (!res.valid || !res.payload) {
          notify(res.error || 'Tệp sao lưu không hợp lệ.', 'error');
          return;
        }
        setProgress(res.payload.progress);
        setStreak(res.payload.streak);
        setReflexBest(res.payload.reflexBest);
        setCustomWords(res.payload.customWords);
        if (res.payload.prefs) setPrefs(res.payload.prefs);
        notify('Đã khôi phục tiến độ thành công!', 'success');
      } catch {
        notify('Không đọc được tệp JSON. Vui lòng kiểm tra lại định dạng.', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDownloadOfflineHtml = () => {
    const html = buildOfflineHtml(allWords, progress, streak, reflexBest);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `jlpt-n1-offline-${dateStamp}.html`,
      html,
      'text/html;charset=utf-8'
    );
    notify('Đã xuất 1 file HTML offline độc lập.', 'success');
  };

  const handleImportWords = (words: VocabItem[], mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setCustomWords(words);
      notify(`Đã thay thế bằng ${words.length} từ tự nhập.`, 'success');
    } else {
      setCustomWords((prev) => {
        const map = new Map(prev.map((w) => [w.id, w]));
        for (const w of words) map.set(w.id, w);
        return Array.from(map.values());
      });
      notify(`Đã nạp thêm ${words.length} từ mới vào danh sách.`, 'success');
    }
  };

  const handleClearCustomWords = () => {
    setCustomWords([]);
    notify('Đã xóa các từ tự nhập.', 'info');
  };

  const handleJumpDueToday = () => {
    setFilters({
      query: '',
      chapter: 'all',
      lesson: 'all',
      selectedLessons: [],
      mixShuffle: false,
      status: 'due',
    });
    setActiveTab('flashcard');
    setFilterOpen(false);
  };

  const reviewedToday = streak.reviewedTodayIds.length;
  const goalPercent = Math.min(100, Math.round((reviewedToday / streak.dailyGoal) * 100));

  return (
    <div className="min-h-screen bg-[#F6FAFB] text-slate-900 pb-20">
      {/* Compact 1-row Mobile-First Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 h-12 flex items-center justify-between gap-2">
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-indigo-700 whitespace-nowrap shrink-0">
            JLPT N1 Từ Vựng
          </h1>

          <div className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
            <span className="font-bold text-slate-900">{masteredCount}</span>
            <span className="mx-1 text-slate-400">/</span>
            <span>{allWords.length}</span>
            <span className="hidden sm:inline ml-1 text-slate-500">đã thuộc</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleQuickTheme}
              title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className="w-[34px] h-[34px] rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 flex items-center justify-center transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setFilterOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filterOpen || activeFilterCount > 0
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {filterOpen ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <SlidersHorizontal className="w-3.5 h-3.5" />
              )}
              Lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>

        {/* Collapsible Filter Drawer */}
        {filterOpen && (
          <div className="border-t border-slate-100 bg-white shadow-sm">
            <div className="max-w-4xl mx-auto px-4 py-4 space-y-3.5">
              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={filters.query}
                  onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
                  placeholder="Tìm Kanji, Hira, Hán Việt, nghĩa, ví dụ..."
                  className="w-full min-h-[40px] pl-9 pr-9 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                />
                {filters.query && (
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, query: '' }))}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    aria-label="Xóa tìm kiếm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Chapter & Lesson dropdowns */}
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={filters.chapter}
                  onChange={(e) => {
                    const nextChapter = e.target.value;
                    if (filters.selectedLessons.length === 0) {
                      lastSingleLessonRef.current = null;
                    }
                    setFilters((f) => ({ ...f, chapter: nextChapter, lesson: 'all' }));
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">Tất cả chương</option>
                  {chapters.map(([ch, title]) => (
                    <option key={ch} value={ch}>
                      {ch} — {title}
                    </option>
                  ))}
                </select>

                <select
                  value={
                    filters.selectedLessons.length > 0 || filters.lesson === 'all'
                      ? 'all'
                      : filters.chapter !== 'all'
                        ? `${filters.chapter}::${filters.lesson}`
                        : lessons.find((item) => item.lesson === filters.lesson)?.key || 'all'
                  }
                  disabled={filters.selectedLessons.length > 0}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'all') {
                      lastSingleLessonRef.current = null;
                      setFilters((f) => ({ ...f, lesson: 'all' }));
                      return;
                    }
                    const sepIdx = val.indexOf('::');
                    const ch = sepIdx > 0 ? val.slice(0, sepIdx) : filters.chapter;
                    const ls = sepIdx > 0 ? val.slice(sepIdx + 2) : val;
                    lastSingleLessonRef.current = { chapter: ch, lesson: ls };
                    setFilters((f) => ({ ...f, chapter: ch, lesson: ls }));
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="all">
                    {filters.selectedLessons.length > 0
                      ? `Đang trộn ${filters.selectedLessons.length} bài`
                      : 'Tất cả bài học'}
                  </option>
                  {lessons.map((item) => (
                    <option key={item.key} value={item.key}>
                      {filters.chapter === 'all' ? `${item.chapter} · ` : ''}
                      {item.lesson} — {item.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mixed-Lesson Review Controls */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMixButton}
                    aria-pressed={filters.selectedLessons.length > 0}
                    title={
                      filters.selectedLessons.length > 0
                        ? 'Tắt ôn hỗn hợp và tự động chuyển về luyện 1 bài'
                        : 'Chọn nhiều bài để ôn hỗn hợp'
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      filters.selectedLessons.length > 0
                        ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                        : mixPickerOpen
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50'
                    }`}
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    {filters.selectedLessons.length > 0
                      ? `Ôn hỗn hợp (${filters.selectedLessons.length})`
                      : 'Ôn hỗn hợp nhiều bài'}
                    {filters.selectedLessons.length > 0 && <X className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                  {filters.selectedLessons.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMixPickerOpen((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    >
                      {mixPickerOpen ? 'Ẩn chọn bài' : 'Chọn bài'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRandomMixLessons}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    Ngẫu nhiên 3 bài
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFilters((f) => ({ ...f, mixShuffle: !f.mixShuffle }));
                      setMixSeed((s) => s + 1);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      filters.mixShuffle
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {filters.mixShuffle ? 'Đang xáo trộn' : 'Xáo trộn thứ tự'}
                  </button>
                  {filters.mixShuffle && (
                    <button
                      type="button"
                      onClick={() => setMixSeed((s) => s + 1)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-700 hover:underline"
                    >
                      Trộn lại
                    </button>
                  )}
                </div>

                {mixPickerOpen && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span>
                        Chọn nhiều bài để ôn trộn ({filteredWords.length.toLocaleString('vi-VN')} từ khớp)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setFilters((f) => {
                              if (f.selectedLessons.length === 0 && f.lesson !== 'all') {
                                lastSingleLessonRef.current = {
                                  chapter: f.chapter,
                                  lesson: f.lesson,
                                };
                              }
                              return {
                                ...f,
                                lesson: 'all',
                                selectedLessons: Array.from(
                                  new Set([...f.selectedLessons, ...lessons.map((l) => l.key)])
                                ),
                                mixShuffle: true,
                              };
                            })
                          }
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          Chọn tất cả đang lọc
                        </button>
                        {filters.selectedLessons.length > 0 && (
                          <button
                            type="button"
                            onClick={handleExitMixToSingleLesson}
                            className="font-medium text-rose-600 hover:underline"
                          >
                            Tắt & về 1 bài
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-44 overflow-y-auto grid sm:grid-cols-2 gap-1 pr-1">
                      {lessons.map((item) => {
                        const checked = filters.selectedLessons.includes(item.key);
                        return (
                          <label
                            key={item.key}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectedLesson(item.key)}
                              className="w-3.5 h-3.5 accent-indigo-600 shrink-0"
                            />
                            <span className="truncate flex-1">
                              <strong>{item.chapter} · {item.lesson}</strong> — {item.title}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                              {item.count}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Status filters */}
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, status: opt.key }))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      filters.status === opt.key
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-indigo-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setFilters({
                        query: '',
                        chapter: 'all',
                        lesson: 'all',
                        selectedLessons: [],
                        mixShuffle: false,
                        status: 'all',
                      })
                    }
                    className="px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:underline"
                  >
                    Đặt lại
                  </button>
                )}
              </div>

              {/* Daily Goal */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-600">Mục tiêu ngày:</span>
                <div className="flex items-center gap-1.5">
                  {GOAL_OPTIONS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setStreak((prev) => ({ ...prev, dailyGoal: g }))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums border transition-colors ${
                        streak.dailyGoal === g
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {g} từ
                    </button>
                  ))}
                </div>
              </div>

              {/* Theme mode */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-600">Giao diện:</span>
                <div className="flex items-center gap-1.5">
                  {([
                    { key: 'light', label: 'Sáng', Icon: Sun },
                    { key: 'dark', label: 'Tối', Icon: Moon },
                    { key: 'system', label: 'Hệ thống', Icon: Monitor },
                  ] as const).map(({ key, label, Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setThemeMode(key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        themeMode === key
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Admin tools hidden until login & Admin/Student role separation */}
              {SHOW_ADMIN_TOOLS && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleBackup}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    Sao lưu (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => restoreInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    Khôi phục (.json)
                  </button>
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFilterOpen(false);
                      setImportOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    Nhập thêm từ
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadOfflineHtml}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 shrink-0" />
                    Tải HTML offline
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Streak & Daily Progress Strip */}
      <div className="bg-indigo-50/60 border-b border-indigo-100">
        <div className="max-w-4xl mx-auto px-4 py-2 flex items-center gap-2.5 sm:gap-3 text-xs">
          <span className="font-semibold text-amber-700 whitespace-nowrap tabular-nums">
            🔥 {streak.streak} ngày
          </span>

          <div className="flex-1 flex items-center gap-2 min-w-0">
            <div className="flex-1 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${goalPercent}%` }}
              />
            </div>
            <span className="text-slate-600 tabular-nums whitespace-nowrap">
              {reviewedToday}/{streak.dailyGoal}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setErrorBookOpen(true)}
            className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 tabular-nums ${
              errorCount > 0 ? 'text-rose-600 hover:text-rose-800' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Sổ lỗi ({errorCount})
          </button>

          <button
            type="button"
            onClick={handleJumpDueToday}
            className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap shrink-0 tabular-nums"
          >
            Cần ôn ({dueCount})
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-3 space-y-4">
        {activeTab === 'flashcard' && (
          <FlashcardView
            words={filteredWords}
            progress={progress}
            prefs={prefs}
            showFurigana={showFurigana}
            onToggleFurigana={toggleFurigana}
            onUpdatePrefs={setPrefs}
            onToggleStar={handleToggleStar}
            onToggleMastered={handleToggleMastered}
            onRateSrs={handleRateSrs}
          />
        )}
        {activeTab === 'quiz' && (
          <QuizView
            words={filteredWords}
            allWords={allWords}
            reflexBest={reflexBest}
            showFurigana={showFurigana}
            onToggleFurigana={toggleFurigana}
            onUpdateReflexBest={setReflexBest}
            onStarWords={handleStarWords}
            onPracticeWord={markPracticed}
            onAnswerResult={handleAnswerResult}
            onNotify={notify}
          />
        )}
        {activeTab === 'match' && (
          <MatchView words={filteredWords} onPracticeWord={markPracticed} />
        )}
        {activeTab === 'sentence' && (
          <SentenceView
            words={filteredWords}
            allWords={allWords}
            showFurigana={showFurigana}
            onToggleFurigana={toggleFurigana}
            onPracticeWord={markPracticed}
            onAnswerResult={handleAnswerResult}
          />
        )}
        {activeTab === 'memory' && (
          <MemoryView words={filteredWords} onPracticeWord={markPracticed} />
        )}
        {activeTab === 'list' && (
          <ListView
            words={filteredWords}
            progress={progress}
            showFurigana={showFurigana}
            onToggleFurigana={toggleFurigana}
            onToggleStar={handleToggleStar}
            onToggleMastered={handleToggleMastered}
          />
        )}

        {/* Quiet dataset note */}
        <p className="text-center text-[11px] text-slate-400 pt-2">
          Đã nạp {DEFAULT_VOCAB.length.toLocaleString('vi-VN')} từ JLPT N1
          {customWords.length > 0 ? ` · ${customWords.length} từ tự nhập` : ''}.
        </p>
      </main>

      {/* Fixed Bottom Navigation Bar (exact 6 tabs) */}
      <nav
        aria-label="Chế độ học"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="max-w-4xl mx-auto grid grid-cols-6 h-[58px]">
          {NAV_TABS.map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-indigo-600 bg-indigo-50/60'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" strokeWidth={active ? 2.2 : 1.8} />
                <span className="truncate max-w-full px-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification (replaces window.alert) */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-medium max-w-[90vw] text-center transition-opacity ${
            toast.type === 'success'
              ? 'bg-emerald-700 text-white'
              : toast.type === 'error'
                ? 'bg-rose-700 text-white'
                : 'bg-slate-900 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Error Notebook Modal (no manual delete) */}
      <ErrorBookModal
        open={errorBookOpen}
        onClose={() => setErrorBookOpen(false)}
        allWords={allWords}
        errorBook={errorBook}
        onPracticeErrors={(mode) => {
          errorSnapshotRef.current = new Set(Object.keys(errorBook));
          setFilters({
            query: '',
            chapter: 'all',
            lesson: 'all',
            selectedLessons: [],
            mixShuffle: false,
            status: 'errors',
          });
          setActiveTab(mode);
          setErrorBookOpen(false);
          setFilterOpen(false);
        }}
      />

      {/* Import Custom Words Modal (admin only) */}
      {SHOW_ADMIN_TOOLS && (
        <ImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          customWordCount={customWords.length}
          onImportWords={handleImportWords}
          onClearCustomWords={handleClearCustomWords}
          onNotify={notify}
        />
      )}
    </div>
  );
}
