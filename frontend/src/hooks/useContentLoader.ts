import { useEffect, useRef } from "react";
import { matchPath } from "react-router";
import { useContentStore } from "../store";

/** Start each route's data once per visit, keeping the results across SPA navigation. */
export function useContentLoader(pathname: string) {
  const loadContent = useContentStore((state) => state.loadContent);
  const reloadProjects = useContentStore((state) => state.reloadProjects);
  const started = useRef({ projects: false, home: false });

  useEffect(() => {
    const isHome = pathname === "/";
    const isProjects = matchPath("/projects/*", pathname) !== null;
    if (isHome && !started.current.home) {
      const includeProjects = !started.current.projects;
      started.current = { home: true, projects: true };
      void loadContent({ includeProjects });
    } else if (isProjects && !started.current.projects) {
      started.current.projects = true;
      void reloadProjects();
    }
  }, [pathname, loadContent, reloadProjects]);
}
