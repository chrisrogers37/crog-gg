import "./ReadmeLoading.css";

/** One placeholder for both the lazy module and the README request. */
export function ReadmeLoading({ className = "" }: { className?: string }) {
  return (
    <div className={`card github-readme loading ${className}`} aria-hidden="true">
      <div className="readme-skeleton">
        <div className="w-3/4" />
        <div className="w-full" />
        <div className="w-5/6" />
        <div className="w-2/3" />
      </div>
    </div>
  );
}
