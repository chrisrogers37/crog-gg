/** Placeholder matching the height of the closed disclosure and source link. */
export function ReadmeLoading({ className = "" }: { className?: string }) {
  return (
    <div className={`card github-readme loading readme-skeleton ${className}`} aria-hidden="true">
      <div className="readme-placeholder-summary"><span className="w-32" /></div>
      <div className="readme-source"><span className="w-24" /></div>
    </div>
  );
}
