import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { githubService, type Readme } from "../../../services/githubService";
import { EXTERNAL } from "../../../content/links";
import { githubUrl } from "../../../utils/projectLinks";
import { ErrorBoundary } from "../../common/ErrorBoundary";
import { ReadmeLoading } from "./ReadmeLoading";
import "./GitHubReadme.css";

const ReadmeArticle = lazy(() => import("./ReadmeArticle"));

export type ReadmeChange =
  | { kind: "unavailable" }
  | { kind: "pending"; disclosure: HTMLDetailsElement; requestArticle: () => void }
  | { kind: "ready" | "failed"; disclosure: HTMLDetailsElement }
  | { kind: "collapse"; disclosure: HTMLDetailsElement };

export type ReadmeChangeHandler = (change: ReadmeChange) => void;

type GitHubReadmeProps = {
  owner: string;
  repoName: string;
  className?: string;
  onMissing?: () => void;
  onChange?: ReadmeChangeHandler;
};

export function GitHubReadme(props: GitHubReadmeProps) {
  return <ReadmeDisclosure key={`${props.owner}/${props.repoName}`} {...props} />;
}

/** Check availability up front, but only load and render Markdown on demand. */
function ReadmeDisclosure({
  owner,
  repoName,
  className = "",
  onMissing,
  onChange,
}: GitHubReadmeProps) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [readme, setReadme] = useState<Readme | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [articleRequested, setArticleRequested] = useState(false);
  const [articleStatus, setArticleStatus] = useState<"pending" | "ready" | "failed">("pending");
  const requestArticle = useCallback(() => setArticleRequested(true), []);
  const markArticleReady = useCallback(() => setArticleStatus("ready"), []);
  const markArticleFailed = () => setArticleStatus("failed");

  useEffect(() => {
    let ignore = false;

    async function fetchReadme() {
      try {
        setIsLoading(true);
        setError(null);
        const content = await githubService.getReadme(owner, repoName);
        if (!ignore) {
          setReadme(content);
          if (!content || !content.text.trim()) onMissing?.();
        }
      } catch (err) {
        if (!ignore) {
          console.error("Failed to fetch README:", err);
          setError("Unable to load README");
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchReadme();

    return () => {
      ignore = true;
    };
  }, [owner, repoName, onMissing]);

  useEffect(() => {
    if (isLoading) return;
    const element = disclosure.current;
    if (!element) onChange?.({ kind: "unavailable" });
    else if (articleStatus === "pending") onChange?.({ kind: "pending", disclosure: element, requestArticle });
    else onChange?.({ kind: articleStatus, disclosure: element });
  }, [isLoading, onChange, articleStatus, requestArticle]);

  if (isLoading) return <ReadmeLoading className={className} />;

  if (error) {
    return (
      <div className={`card github-readme empty ${className}`}>
        <p className="readme-empty-message">{error}</p>
        <a
          href={githubUrl({ owner, name: repoName })}
          target="_blank"
          rel="noopener noreferrer"
          className="readme-github-link"
        >
          View on GitHub
        </a>
      </div>
    );
  }

  // A repo with no README, or an empty one, has nothing to show: onMissing has
  // told the page to leave its section out.
  if (!readme || !readme.text.trim()) return null;

  return (
    <div className={`card github-readme ${className}`}>
      <details
        ref={disclosure}
        className="readme-disclosure"
        onToggle={(event) => { if (event.currentTarget.open) requestArticle(); }}
      >
        <summary
          onClick={(event) => {
            // Pointer and keyboard activation both click the summary before its native toggle.
            const element = disclosure.current;
            if (!event.defaultPrevented && element?.open) onChange?.({ kind: "collapse", disclosure: element });
          }}
        >
          read full README
        </summary>
        {articleRequested && (
          <ErrorBoundary
            compact
            onError={markArticleFailed}
            fallback={() => <p className="readme-status">Unable to display README. Use the GitHub link below.</p>}
          >
            <Suspense fallback={<p className="readme-status" role="status">Loading README…</p>}>
              <ReadmeArticle readme={readme} onReady={markArticleReady} />
            </Suspense>
          </ErrorBoundary>
        )}
      </details>
      <a className="readme-source" href={readme.htmlUrl} {...EXTERNAL}>read on GitHub</a>
    </div>
  );
}
