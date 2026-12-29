import React, { useState } from 'react';
import { VocabItem } from '../types/vocab';
import { FiveDimQuiz } from './quiz/FiveDimQuiz';
import { JlptMockExam } from './quiz/JlptMockExam';
import { ListenSpeakPractice } from './quiz/ListenSpeakPractice';
import { ReflexGame } from './quiz/ReflexGame';

type QuizSubTab = '5d' | 'mock' | 'listen' | 'reflex';

interface QuizViewProps {
  words: VocabItem[];
  allWords: VocabItem[];
  reflexBest: number;
  showFurigana: boolean;
  onToggleFurigana: () => void;
  onUpdateReflexBest: (score: number) => void;
  onStarWords: (ids: string[]) => void;
  onPracticeWord?: (id: string) => void;
  onAnswerResult?: (id: string, ok: boolean, source: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SUB_TABS: Array<{ key: QuizSubTab; label: string }> = [
  { key: '5d', label: '5 chiều' },
  { key: 'mock', label: 'Đề JLPT' },
  { key: 'listen', label: 'Nghe & Nói' },
  { key: 'reflex', label: 'Phản xạ 60s' },
];

export const QuizView: React.FC<QuizViewProps> = ({
  words,
  allWords,
  reflexBest,
  showFurigana,
  onToggleFurigana,
  onUpdateReflexBest,
  onStarWords,
  onPracticeWord,
  onAnswerResult,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<QuizSubTab>('5d');

  return (
    <div className="space-y-3">
      {subTab === '5d' && (
        <FiveDimQuiz
          words={words}
          allWords={allWords}
          onStarWords={onStarWords}
          onPracticeWord={onPracticeWord}
          onAnswerResult={onAnswerResult}
        />
      )}
      {subTab === 'mock' && (
        <JlptMockExam
          words={words}
          allWords={allWords}
          onStarWords={onStarWords}
          onNotify={onNotify}
          onAnswerResult={onAnswerResult}
        />
      )}
      {subTab === 'listen' && (
        <ListenSpeakPractice
          words={words}
          allWords={allWords}
          showFurigana={showFurigana}
          onToggleFurigana={onToggleFurigana}
          onPracticeWord={onPracticeWord}
          onAnswerResult={onAnswerResult}
        />
      )}
      {subTab === 'reflex' && (
        <ReflexGame
          words={words}
          allWords={allWords}
          bestScore={reflexBest}
          onUpdateBest={onUpdateReflexBest}
          onAnswerResult={onAnswerResult}
        />
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
        {SUB_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSubTab(t.key)}
            className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              subTab === t.key
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
};
