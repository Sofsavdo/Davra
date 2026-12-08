/**
 * The shape of a screen while its data loads: a hero block and a few cards. Screens render whole
 * once their data is known, so content replaces this in one frame instead of popping in piece by piece.
 */
export function PageSkeleton({ tiles = 2, row = false }: { tiles?: number; row?: boolean }) {
  return (
    <div className="page-skeleton" aria-busy="true" data-testid="page-skeleton">
      <span className="sk sk-hero" />
      <span className="sk sk-line" />
      {row && (
        <div className="sk-row">
          <span className="sk sk-tile" />
          <span className="sk sk-tile" />
          <span className="sk sk-tile" />
        </div>
      )}
      {Array.from({ length: tiles }, (_, i) => (
        <span key={i} className="sk sk-tile" />
      ))}
    </div>
  );
}
