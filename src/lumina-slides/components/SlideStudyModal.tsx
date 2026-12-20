import React, { useMemo, useState } from 'react';
import {
  X,
  GraduationCap,
  RotateCw,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Trophy,
  BookOpen,
} from 'lucide-react';
import type { SlideDeckDocument } from '../slideTypes';

interface SlideStudyModalProps {
  deck: SlideDeckDocument;
  onClose: () => void;
}

interface FlashcardItem {
  id: string;
  slideNum: number;
  front: string;
  back: string;
  hint?: string;
}

interface StudyQuizItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

/**
 * Interactive Flashcards & Practice Quiz Study Mode (#10).
 * Automatically derives study flashcards and multiple-choice questions
 * from any Lumina presentation or lesson deck.
 */
export const SlideStudyModal: React.FC<SlideStudyModalProps> = ({ deck, onClose }) => {
  const [mode, setMode] = useState<'flashcards' | 'quiz'>('flashcards');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(new Set());

  const [quizIdx, setQuizIdx] = useState(0);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);

  const flashcards = useMemo<FlashcardItem[]>(() => {
    const cards: FlashcardItem[] = [];
    deck.slides.forEach((s, idx) => {
      if (s.layout === 'title' && !s.bullets?.length && !s.notes) return;
      if (s.quiz) {
        cards.push({
          id: `fc-${s.id}`,
          slideNum: idx + 1,
          front: s.quiz.question,
          back: `${s.quiz.options[s.quiz.correctIndex] || ''}${s.quiz.explanation ? ` — ${s.quiz.explanation}` : ''}`,
          hint: s.title,
        });
        return;
      }
      if (s.math) {
        cards.push({
          id: `fc-${s.id}`,
          slideNum: idx + 1,
          front: `Formula: ${s.title}`,
          back: `${s.math.expression}${s.math.explanation ? `\n${s.math.explanation}` : ''}`,
          hint: s.kicker,
        });
        return;
      }
      const backParts: string[] = [];
      if (s.bullets?.length) backParts.push(...s.bullets.slice(0, 4));
      else if (s.metrics?.length) backParts.push(...s.metrics.map((m) => `${m.label}: ${m.value}`));
      else if (s.comparison?.rows?.length) backParts.push(...s.comparison.rows.map((r) => `${r.label}: ${r.right}`));
      else if (s.table?.rows?.length) backParts.push(...s.table.rows.slice(0, 3).map((r) => r.join(' · ')));
      else if (s.diagram?.nodes?.length) backParts.push(s.diagram.nodes.map((n) => n.label).join(' → '));
      else if (s.callout) backParts.push(s.callout);
      else if (s.subtitle) backParts.push(s.subtitle);

      if (backParts.length > 0) {
        cards.push({
          id: `fc-${s.id}`,
          slideNum: idx + 1,
          front: s.title,
          back: backParts.join('\n• '),
          hint: s.kicker || `Slide ${idx + 1}`,
        });
      }
    });
    return cards.length > 0
      ? cards
      : [{ id: 'fc-default', slideNum: 1, front: deck.title, back: deck.subtitle || 'Review deck overview.' }];
  }, [deck]);

  const quizItems = useMemo<StudyQuizItem[]>(() => {
    const explicit: StudyQuizItem[] = [];
    deck.slides.forEach((s) => {
      if (s.quiz && s.quiz.options.length >= 2) {
        explicit.push({
          id: `q-${s.id}`,
          question: s.quiz.question,
          options: s.quiz.options,
          correctIndex: s.quiz.correctIndex,
          explanation: s.quiz.explanation,
        });
      }
    });
    if (explicit.length > 0) return explicit;

    // Auto-derive clean concept-matching questions from slides with bullets
    const bulletSlides = deck.slides.filter((s) => (s.bullets?.length ?? 0) > 0);
    return bulletSlides.slice(0, 6).map((s, idx) => {
      const correctAns = s.bullets![0];
      const distractors = bulletSlides
        .filter((other) => other.id !== s.id && other.bullets?.[0])
        .map((other) => other.bullets![0])
        .slice(0, 3);
      while (distractors.length < 3) {
        distractors.push(`General background note #${distractors.length + 1}`);
      }
      const options = [correctAns, ...distractors];
      // Deterministic rotation so correct answer isn't always A
      const shift = idx % options.length;
      const rotated = [...options.slice(shift), ...options.slice(0, shift)];
      const correctIndex = (options.length - shift) % options.length;
      return {
        id: `auto-q-${s.id}`,
        question: `Which key point belongs to "${s.title}"?`,
        options: rotated,
        correctIndex,
        explanation: s.callout || s.subtitle || `Covered in Slide: ${s.title}`,
      };
    });
  }, [deck]);

  const activeCard = flashcards[Math.min(cardIdx, flashcards.length - 1)];
  const activeQuiz = quizItems[Math.min(quizIdx, Math.max(0, quizItems.length - 1))];

  const toggleMastered = (id: string) => {
    setMasteredIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141824] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <GraduationCap className="w-4 h-4 text-blue-500" />
              Study Mode
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 p-0.5 bg-slate-100/70 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setMode('flashcards')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'flashcards'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" /> Flashcards ({flashcards.length})
              </button>
              <button
                type="button"
                onClick={() => setMode('quiz')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  mode === 'quiz'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" /> Practice Quiz ({quizItems.length})
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {mode === 'flashcards' && activeCard && (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Card {cardIdx + 1} of {flashcards.length} · Slide {activeCard.slideNum}
                </span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  {masteredIds.size} / {flashcards.length} Mastered
                </span>
              </div>

              {/* Interactive Flip Card */}
              <div
                onClick={() => setFlipped((f) => !f)}
                className="min-h-[240px] rounded-2xl border-2 border-slate-200 dark:border-white/10 bg-gradient-to-br from-slate-50 to-white dark:from-[#1B2030] dark:to-[#141824] p-8 flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-400 transition-colors select-none"
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 mb-3">
                  {flipped ? 'Key Takeaway / Answer' : activeCard.hint || 'Concept Prompt'}
                </span>
                <div className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed max-w-lg">
                  {flipped ? activeCard.back : activeCard.front}
                </div>
                <div className="mt-6 inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <RotateCw className="w-3 h-3" /> Click card to {flipped ? 'see prompt' : 'reveal answer'}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setCardIdx((i) => (i > 0 ? i - 1 : flashcards.length - 1));
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Previous
                </button>

                <button
                  type="button"
                  onClick={() => toggleMastered(activeCard.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    masteredIds.has(activeCard.id)
                      ? 'bg-emerald-600 text-white'
                      : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {masteredIds.has(activeCard.id) ? 'Mastered' : 'Mark Mastered'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setCardIdx((i) => (i + 1) % flashcards.length);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {mode === 'quiz' && (
            activeQuiz ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Question {quizIdx + 1} of {quizItems.length}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                    <Trophy className="w-3.5 h-3.5" /> Score: {correctCount} / {answeredCount}
                  </span>
                </div>

                <div className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {activeQuiz.question}
                </div>

                <div className="space-y-2">
                  {activeQuiz.options.map((opt, oi) => {
                    const isPicked = pickedOption === oi;
                    const isCorrect = oi === activeQuiz.correctIndex;
                    const revealed = pickedOption !== null;
                    let cls =
                      'border-slate-200 dark:border-white/10 hover:border-blue-400 bg-white dark:bg-white/5 text-slate-800 dark:text-slate-200';
                    if (revealed && isCorrect) {
                      cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-semibold';
                    } else if (revealed && isPicked && !isCorrect) {
                      cls = 'border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-900 dark:text-rose-200';
                    }
                    return (
                      <button
                        key={oi}
                        type="button"
                        disabled={revealed}
                        onClick={() => {
                          setPickedOption(oi);
                          setAnsweredCount((c) => c + 1);
                          if (oi === activeQuiz.correctIndex) setCorrectCount((c) => c + 1);
                        }}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-xs transition-colors flex items-center gap-3 ${cls}`}
                      >
                        <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 flex items-center justify-center font-bold shrink-0">
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {pickedOption !== null && activeQuiz.explanation && (
                  <div className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-xs text-blue-900 dark:text-blue-200">
                    {activeQuiz.explanation}
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPickedOption(null);
                      setQuizIdx((i) => (i + 1) % quizItems.length);
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    Next Question →
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Add slides with bullet points or Quiz slides to practice with interactive questions.
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
