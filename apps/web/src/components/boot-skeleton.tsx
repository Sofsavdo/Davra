/**
 * Shown only while the session is being restored (`html[data-session="loading"]`, see theme.css):
 * a calm placeholder in the page's shape instead of a first render that later jumps.
 */
export function BootSkeleton() {
  return (
    <div className="boot-skeleton" aria-hidden="true">
      <span className="sk sk-title" />
      <span className="sk sk-hero" />
      <span className="sk-row">
        <span className="sk sk-tile" />
        <span className="sk sk-tile" />
        <span className="sk sk-tile" />
      </span>
      <span className="sk sk-line" />
      <span className="sk sk-line short" />
    </div>
  );
}
