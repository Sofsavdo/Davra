'use client';

import { type PublicQuestion } from '@/lib/biz';

/** One question with 4 emoji options (TZ 4.1). Never knows which option is "correct". */
export function QuestionCard({
  question,
  heading,
  selected,
  disabled,
  onPick,
}: {
  question: PublicQuestion;
  heading?: string;
  selected?: number | null;
  disabled?: boolean;
  onPick(choice: number): void;
}) {
  return (
    <section className="card stack" aria-live="polite">
      {heading && <p className="hint">{heading}</p>}
      <h2 data-testid="question-text">{question.text}</h2>
      <div className="options">
        {question.options.map((option, index) => (
          <button
            key={index}
            type="button"
            className={`option${selected === index ? ' selected' : ''}`}
            aria-pressed={selected === index}
            disabled={disabled}
            onClick={() => onPick(index)}
          >
            <span className="emoji" aria-hidden="true">
              {option.emoji}
            </span>
            <span>{option.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
