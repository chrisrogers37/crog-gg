import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useContentStore } from "../store";
import { useContentLoader } from "./useContentLoader";

const INITIAL = useContentStore.getState();
afterEach(() => {
  useContentStore.setState(INITIAL, true);
});

describe("useContentLoader", () => {
  it("starts all home content together on a cold home visit", () => {
    const loadContent = vi.fn();
    const reloadProjects = vi.fn();
    useContentStore.setState({ loadContent, reloadProjects });

    const { rerender } = renderHook(useContentLoader, { initialProps: "/" });
    rerender("/projects/example");
    rerender("/");

    expect(loadContent).toHaveBeenCalledExactlyOnceWith({ includeProjects: true });
    expect(reloadProjects).not.toHaveBeenCalled();
  });

  it("loads the catalogue on detail and home data only on first entry to home", () => {
    const loadContent = vi.fn();
    const reloadProjects = vi.fn();
    useContentStore.setState({ loadContent, reloadProjects });

    const { rerender } = renderHook(useContentLoader, { initialProps: "/projects/example" });
    expect(loadContent).not.toHaveBeenCalled();
    expect(reloadProjects).toHaveBeenCalledOnce();

    rerender("/");
    expect(loadContent).toHaveBeenCalledExactlyOnceWith({ includeProjects: false });

    rerender("/projects");
    rerender("/");
    expect(loadContent).toHaveBeenCalledOnce();
    expect(reloadProjects).toHaveBeenCalledOnce();
  });
});
