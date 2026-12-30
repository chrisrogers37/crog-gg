import type { SectionId } from "../../config/schema";

type TextLink = { label: string } & ({ section: SectionId } | { url: string });

/** Link the first literal occurrence of each phrase. No markup in authored or generated text. */
export function LinkedText({ text, links = [] }: { text: string; links?: TextLink[] }) {
  const matches = links
    .map((link) => ({ link, start: text.indexOf(link.label) }))
    .filter(({ start }) => start !== -1)
    .sort((a, b) => a.start - b.start);
  let cursor = 0;
  const parts = [];
  for (const { link, start } of matches) {
    if (start < cursor) continue;
    parts.push(text.slice(cursor, start));
    parts.push("section" in link
      ? <a key={start} href={`#${link.section}`}>{link.label}</a>
      : <a key={start} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a>);
    cursor = start + link.label.length;
  }
  return <>{parts}{text.slice(cursor)}</>;
}
