import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { githubService, type Readme } from "../../../services/githubService";
import { EXTERNAL } from "../../../content/links";
import { githubUrl } from "../../../utils/projectLinks";
import { ErrorBoundary } from "../../common/ErrorBoundary";
import { ReadmeLoading } from "./ReadmeLoading";
import "./GitHubReadme.css";

const ReadmeArticle = lazy(() => import("./ReadmeArticle"));

export type ReadmeSettled = (
  disclosure: HTMLDetailsElement | null,
  requestArticle?: () => void,
) => void;

type GitHubReadmeProps = {
  owner: string;
  repoName: string;
  className?: string;
  onMissing?: () => void;
  // Once the API reply is in the DOM, and again when a requested article settles.
  onSettled?: ReadmeSettled;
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
  onSettled,
}: GitHubReadmeProps) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [readme, setReadme] = useState<Readme | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [articleRequested, setArticleRequested] = useState(false);
  const [articleReady, setArticleReady] = useState(false);
  const requestArticle = useCallback(() => setArticleRequested(true), []);
  const markArticleReady = useCallback(() => setArticleReady(true), []);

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
    if (disclosure.current && !articleReady) onSettled?.(disclosure.current, requestArticle);
    else onSettled?.(disclosure.current);
  }, [isLoading, onSettled, articleReady, requestArticle]);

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
        <summary>read full README</summary>
        {articleRequested && (
          <ErrorBoundary
            compact
            onError={markArticleReady}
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
