import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  type ComponentProps,
} from "react";
import ReactMarkdown, { type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import type { Readme } from "../../../services/githubService";
import { EXTERNAL } from "../../../content/links";
import { readmeDocument } from "./readmeDocument";
import {
  isLocalDevUrl,
  readmeHref,
  readmeImageSrc,
} from "../../../utils/readmeLinks";
// Base syntax theme first; the component adapts its surface and dark colors.
import "highlight.js/styles/github.css";
import "./ReadmeArticle.css";

/** A wide table scrolls in a box a keyboard can focus, like code. */
function ReadmeTable({ node: _node, ...props }: ComponentProps<"table"> & ExtraProps) {
  return (
    <div className="readme-table" tabIndex={0}>
      <table {...props} />
    </div>
  );
}

/**
 * Both plain and highlighted fences scroll their <code> element sideways,
 * so that is what a keyboard must be able to focus.
 */
function ReadmeCodeBlock({ children }: ComponentProps<"pre">) {
  return (
    <pre className="readme-code-block">
      {Children.map(children, (child) =>
        isValidElement<{ tabIndex?: number }>(child)
          ? cloneElement(child, { tabIndex: 0 })
          : child,
      )}
    </pre>
  );
}

/**
 * A task list's checkbox says what it shows to a screen reader. With no raw
 * HTML rendered, a task list is the only place a README has an input.
 */
function TaskCheckbox({ node: _node, ...props }: ComponentProps<"input"> & ExtraProps) {
  return <input {...props} aria-label={props.checked ? "done" : "to do"} />;
}

export default function ReadmeArticle({ readme, onReady }: {
  readme: Readme;
  onReady: () => void;
}) {
  useEffect(onReady, [onReady]);

  return (
    <article className="readme-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight, () => readmeDocument(readme.htmlUrl)]}
        components={{
          // Relative links and images resolve against the README on GitHub,
          // not against this site (utils/readmeLinks.ts).
          a: ({ node: _node, href, children, ...props }) => {
            if (isLocalDevUrl(href)) return <span>{children}</span>;
            const target = readmeHref(href, readme);
            const external = target?.startsWith("http");
            return (
              <a
                href={target}
                {...props}
                {...(external ? EXTERNAL : {})}
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => (
            <img
              src={readmeImageSrc(src, readme)}
              alt={alt || ""}
              loading="lazy"
              className="readme-image"
            />
          ),
          table: ReadmeTable,
          input: TaskCheckbox,
          pre: ReadmeCodeBlock,
        }}
      >
        {readme.text}
      </ReactMarkdown>
    </article>
  );
}
