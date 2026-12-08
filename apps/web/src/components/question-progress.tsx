/** Spec 3.2: "3 / 10" with a thin pill progress bar above the question. */
export function QuestionProgress({
  label,
  current,
  total,
}: {
  label: string;
  current: number;
  total: number;
}) {
  return (
    <div className="q-progress">
      <progress value={current} max={total} aria-hidden="true" />
      <p className="hint" data-testid="q-progress">
        {label}
      </p>
    </div>
  );
}
