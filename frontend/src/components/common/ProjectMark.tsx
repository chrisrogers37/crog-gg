import { claudfather } from "../../content/claudfather";
import type { ProjectBrand } from "../../content/projectPresentation";
import { benzo, groundskeeper } from "../../styles/palette";
import { photoSrc, photoSrcSet } from "../../utils/photos";
import "./ProjectMark.css";

/** The same capsule on the Benzo page and both project lists. */
export function PillMark({ className = "project-symbol" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 170" aria-hidden="true" focusable="false">
      <g transform="rotate(-28 120 85)">
        <rect x="25" y="38" width="190" height="94" rx="47" fill={benzo.pillLight} stroke={benzo.rose} strokeWidth="1.5" />
        <path d="M120 38h48a47 47 0 0 1 0 94h-48Z" fill={benzo.pink} />
        <path d="M120 39v92" stroke={benzo.rose} strokeWidth="1.5" />
        <path d="M48 75a27 27 0 0 1 27-18h22" fill="none" stroke={benzo.paper} strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** The same sprout on the Groundskeeper page, its share card and both project lists. */
export function SproutMark({ className = "project-symbol" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" stroke={groundskeeper.moss} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M22 80h56M50 80V46" />
      <path d="M50 58c-14 0-24-9-24-23 14 0 24 9 24 23Z" />
      <path d="M50 46c0-14 10-24 24-24 0 14-10 24-24 24Z" />
    </svg>
  );
}

export function ClaudfatherMark({ alt, className = "cl-mark" }: { alt: string; className?: string }) {
  const { photo } = claudfather.mark;
  return <img className={className} alt={alt} width={220} height={220} sizes="(max-width: 640px) 64px, 220px" srcSet={photoSrcSet(photo)} src={photoSrc(photo)} />;
}

/** Marks are decorative: the adjacent project title supplies their name. */
export function ProjectMark({ brand, icon, title }: { brand?: ProjectBrand; icon?: string; title: string }) {
  let mark;
  switch (brand) {
    case "claudfather": mark = <ClaudfatherMark alt="" className="project-symbol" />; break;
    case "benzo": mark = <PillMark />; break;
    case "groundskeeper": mark = <SproutMark />; break;
    case "storydump": mark = (
      <svg className="project-symbol" viewBox="0 0 100 100" focusable="false">
        <circle cx="50" cy="50" r="32" fill="none" stroke="var(--project-accent)" strokeWidth="10" />
        <circle cx="50" cy="50" r="10" fill="var(--project-ink)" />
      </svg>
    ); break;
    case "raccoon": mark = (
      <svg className="project-symbol" viewBox="0 0 64 64" fill="var(--project-ink)" focusable="false">
        <path d="M8.5 27C7 19 8 11 11.5 7.5C16.5 9 21.5 12.5 25 16.5ZM55.5 27C57 19 56 11 52.5 7.5C47.5 9 42.5 12.5 39 16.5Z" />
        <path d="M12 22C11.5 17 12 13.5 13.5 11.5C16.5 12.8 19 14.8 21 17ZM52 22C52.5 17 52 13.5 50.5 11.5C47.5 12.8 45 14.8 43 17Z" fill="var(--project-surface)" />
        <path d="M32 14C41 14 49 17.5 53 24C56 29 58.5 33.5 61 37C57.5 38.5 55 40 53 42.5C48 50 40.5 55.5 32 57C23.5 55.5 16 50 11 42.5C9 40 6.5 38.5 3 37C5.5 33.5 8 29 11 24C15 17.5 23 14 32 14Z" />
        <path d="M32 30.5C35 27.5 40 26 45 26.2C50.5 26.5 54.5 29 57 32.5C54.5 37.5 49.5 40.5 44 40.2C39.5 40 36 38 34 36L32 34.2L30 36C28 38 24.5 40 20 40.2C14.5 40.5 9.5 37.5 7 32.5C9.5 29 13.5 26.5 19 26.2C24 26 29 27.5 32 30.5Z" fill="var(--project-surface)" />
        <circle cx="20.5" cy="33" r="3.8" fill="var(--project-accent)" /><circle cx="43.5" cy="33" r="3.8" fill="var(--project-accent)" />
        <path d="M28.6 47.2C30.5 46.4 33.5 46.4 35.4 47.2C35.2 49.6 33.6 51.3 32 51.6C30.4 51.3 28.8 49.6 28.6 47.2Z" fill="var(--project-surface)" />
      </svg>
    ); break;
    case "dead-redux": mark = (
      <svg className="project-symbol" viewBox="0 0 100 100" fill="none" stroke="var(--project-accent)" focusable="false">
        <circle cx="50" cy="50" r="36" strokeWidth="2" /><circle cx="50" cy="50" r="28" opacity=".65" /><circle cx="50" cy="50" r="20" opacity=".65" />
        <circle cx="50" cy="50" r="11" fill="var(--project-accent)" /><circle cx="50" cy="50" r="3" fill="var(--project-surface)" stroke="none" />
      </svg>
    ); break;
    case "really-personal-finance": mark = (
      <svg className="project-symbol" viewBox="0 0 100 100" fill="none" stroke="var(--project-ink)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <path d="M82 51v9a10 10 0 0 1-10 10H46l-16 14 4-14h-6a10 10 0 0 1-10-10V36a10 10 0 0 1 10-10h36" />
        <path d="M31 57l10-9 8 6 13-13" />
        <path d="M87 20.5C85.5 18 83 17 80 17c-4 0-7.5 2.5-7.5 5.8 0 3.7 3.5 4.5 7.5 5.2 4 .7 7.5 1.5 7.5 5.2 0 3.3-3.5 5.8-7.5 5.8-3 0-5.5-1-7-3.5M80 12.5V17M80 39v4.5" stroke="var(--project-accent)" strokeWidth="4" />
      </svg>
    ); break;
    default: mark = <span className="project-initial">{icon ?? title.slice(0, 1)}</span>;
  }
  return <span className="project-mark" aria-hidden="true">{mark}</span>;
}
