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
} from 'lucide-react';
import { DEFAULT_VOCAB } from './data/vocab';
import {
  BackupPayload,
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
  loadPrefs,
  loadProgress,
  loadReflexBest,
  loadStreak,
  recordWordReviewed,
  saveCustomWords,
  savePrefs,
  saveProgress,
  saveReflexBest,
  saveStreak,
  validateBackupPayload,
} from './utils/storage';
import { buildOfflineHtml, triggerFileDownload } from './utils/offlineExport';
import { stopSpeech } from './utils/tts';
import { FlashcardView } from './components/FlashcardView';
import { QuizView } from './components/QuizView';
import { MatchView } from './components/MatchView';
import { SentenceView } from './components/SentenceView';
import { MemoryView } from './components/MemoryView';
import { ListView } from './components/ListView';
import { ImportModal } from './components/ImportModal';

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

  const [activeTab, setActiveTab] = useState<MainTab>('flashcard');
  const [filterOpen, setFilterOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    query: '',
    chapter: 'all',
    lesson: 'all',
    status: 'all',
  });
  const [toast, setToast] = useState<ToastState | null>(null);

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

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
    const map = new Map<string, string>();
    for (const w of source) {
      if (!map.has(w.lesson)) map.set(w.lesson, w.lessonTitle);
    }
    return Array.from(map.entries());
  }, [allWords, filters.chapter]);

  const filteredWords = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return allWords.filter((w) => {
      if (filters.chapter !== 'all' && w.chapter !== filters.chapter) return false;
      if (filters.lesson !== 'all' && w.lesson !== filters.lesson) return false;

      const p = progress[w.id];
      if (filters.status === 'due' && !isWordDueToday(p)) return false;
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
  }, [allWords, filters, progress]);

  const masteredCount = useMemo(
    () => allWords.filter((w) => progress[w.id]?.mastered).length,
    [allWords, progress]
  );

  const dueCount = useMemo(
    () => allWords.filter((w) => isWordDueToday(progress[w.id])).length,
    [allWords, progress]
  );

  const activeFilterCount =
    (filters.query.trim() ? 1 : 0) +
    (filters.chapter !== 'all' ? 1 : 0) +
    (filters.lesson !== 'all' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0);

  const markPracticed = useCallback((id: string) => {
    setStreak((prev) => recordWordReviewed(prev, id));
  }, []);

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

  const handleRateSrs = useCallback((id: string, rating: SrsRating) => {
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
  }, []);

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
    setFilters({ query: '', chapter: 'all', lesson: 'all', status: 'due' });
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
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, chapter: e.target.value, lesson: 'all' }))
                  }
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
                  value={filters.lesson}
                  onChange={(e) => setFilters((f) => ({ ...f, lesson: e.target.value }))}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">Tất cả bài học</option>
                  {lessons.map(([ls, title]) => (
                    <option key={ls} value={ls}>
                      {ls} — {title}
                    </option>
                  ))}
                </select>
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
                      setFilters({ query: '', chapter: 'all', lesson: 'all', status: 'all' })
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

              {/* Backup / Restore / Import / Offline HTML */}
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
            </div>
          </div>
        )}
      </header>

      {/* Streak & Daily Progress Strip */}
      <div className="bg-indigo-50/60 border-b border-indigo-100">
        <div className="max-w-4xl mx-auto px-4 py-2 flex items-center gap-3 text-xs">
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
            onClick={handleJumpDueToday}
            className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap shrink-0"
          >
            Cần ôn ({dueCount})
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-5 space-y-5">
        {activeTab === 'flashcard' && (
          <FlashcardView
            words={filteredWords}
            progress={progress}
            prefs={prefs}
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
            onUpdateReflexBest={setReflexBest}
            onStarWords={handleStarWords}
            onPracticeWord={markPracticed}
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
            onPracticeWord={markPracticed}
          />
        )}
        {activeTab === 'memory' && (
          <MemoryView words={filteredWords} onPracticeWord={markPracticed} />
        )}
        {activeTab === 'list' && (
          <ListView
            words={filteredWords}
            progress={progress}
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

      {/* Import Custom Words Modal */}
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        customWordCount={customWords.length}
        onImportWords={handleImportWords}
        onClearCustomWords={handleClearCustomWords}
        onNotify={notify}
      />
    </div>
  );
}
