import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useUIStore } from "./uiStore";

describe("uiStore", () => {
  beforeEach(() => {
    // Reset store to initial state before each test
    useUIStore.setState({
      theme: "light",
      isMobileMenuOpen: false,
    });
  });

  afterEach(() => {
    // Whether or not a test passed: the next one gets no spy and a light page.
    vi.restoreAllMocks();
    document.documentElement.classList.remove("dark");
  });

  describe("Theme", () => {
    it("setTheme updates the theme", () => {
      const { setTheme } = useUIStore.getState();

      setTheme("dark");

      expect(useUIStore.getState().theme).toBe("dark");
    });

    it("applies the theme even when storing it throws", () => {
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      });
      try {
        useUIStore.getState().setTheme("dark");
      } catch {
        // The failed write may surface here; the page must be dark regardless.
      }
      expect(document.documentElement).toHaveClass("dark");
    });

    it("setTheme can set to system preference", () => {
      const { setTheme } = useUIStore.getState();

      setTheme("system");

      expect(useUIStore.getState().theme).toBe("system");
    });
  });

  describe("Mobile Menu", () => {
    it("toggleMobileMenu opens the menu when closed", () => {
      const { toggleMobileMenu } = useUIStore.getState();

      toggleMobileMenu();

      expect(useUIStore.getState().isMobileMenuOpen).toBe(true);
    });

    it("toggleMobileMenu closes the menu when open", () => {
      useUIStore.setState({ isMobileMenuOpen: true });
      const { toggleMobileMenu } = useUIStore.getState();

      toggleMobileMenu();

      expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    });

    it("closeMobileMenu closes the menu", () => {
      useUIStore.setState({ isMobileMenuOpen: true });
      const { closeMobileMenu } = useUIStore.getState();

      closeMobileMenu();

      expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    });
  });
});
