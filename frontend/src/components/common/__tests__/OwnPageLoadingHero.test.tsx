import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OwnPageLoadingHero } from "../OwnPageLoadingHero";

describe("OwnPageLoadingHero", () => {
  it("frames the lines in the page's hero beside its mark, hidden from assistive technology", () => {
    const { container } = render(
      <OwnPageLoadingHero pageClass="sample-page" heroClass="sample-hero" mark={<svg className="sample-mark" />}>
        <span className="sample-line" />
      </OwnPageLoadingHero>,
    );
    const page = container.firstElementChild!;
    expect(page).toHaveClass("sample-page");
    const hero = page.firstElementChild!;
    expect(hero).toHaveClass("page-hero", "sample-hero");
    expect(hero).toHaveAttribute("aria-hidden", "true");
    const [lines, mark] = Array.from(hero.children);
    expect(lines.querySelector(".sample-line")).not.toBeNull();
    expect(lines).not.toHaveAttribute("class");
    expect(mark).toHaveClass("sample-mark");
  });

  it("gives the lines' box a class when the hero's layout needs one", () => {
    const { container } = render(
      <OwnPageLoadingHero pageClass="sample-page" heroClass="sample-hero" bodyClass="sample-body" mark={null}>
        <span />
      </OwnPageLoadingHero>,
    );
    expect(container.querySelector(".page-hero > div")).toHaveClass("sample-body");
  });
});
