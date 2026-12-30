/**
 * Palette: the canonical color source of truth for the site.
 *
 * These raw ramps are the ONE place a brand color value lives.
 * `tailwind.config.js` imports from here, so every utility class and every
 * `theme()` in the CSS resolves to these values, the theme's custom
 * properties in `src/App.css` included: a color is defined once.
 *
 * Scales follow Tailwind's 50..950 convention:
 *   primary = blue (brand)   accent = purple   slate = neutral   danger = red
 * claudfather is named colours, not a scale, for Claudfather alone.
 */

export const primary = {
  50: "#eff6ff",
  100: "#dbeafe",
  200: "#bfdbfe",
  300: "#93c5fd",
  400: "#60a5fa",
  500: "#3b82f6",
  600: "#2563eb",
  700: "#1d4ed8",
  800: "#1e40af",
  900: "#1e3a8a",
  950: "#172554",
} as const;

export const accent = {
  50: "#faf5ff",
  100: "#f3e8ff",
  200: "#e9d5ff",
  300: "#d8b4fe",
  400: "#c084fc",
  500: "#a855f7",
  600: "#9333ea",
  700: "#7c3aed",
  800: "#6b21a8",
  900: "#581c87",
} as const;

export const slate = {
  50: "#f8fafc",
  100: "#f1f5f9",
  200: "#e2e8f0",
  300: "#cbd5e1",
  400: "#94a3b8",
  500: "#64748b",
  600: "#475569",
  700: "#334155",
  800: "#1e293b",
  900: "#0f172a",
  950: "#020617",
} as const;

export const danger = {
  50: "#fef2f2",
  100: "#fee2e2",
  200: "#fecaca",
  300: "#fca5a5",
  400: "#f87171",
  500: "#ef4444",
  600: "#dc2626",
  700: "#b91c1c",
  800: "#991b1b",
  900: "#7f1d1d",
  950: "#450a0a",
} as const;

/**
 * Claudfather's colours, read off its avatar (the GitHub org Claudlobby lives
 * in): the medallion's orange, the night behind it, the robot's cream face.
 * Only its page (Claudfather.css), its share card and its project cards
 * (content/projectPresentation.ts) wear them.
 */
export const claudfather = {
  orange: "#e5711f", // 4.8:1 on charcoal, 5.7:1 under ink text
  orangeDeep: "#ad5214", // orange text on light ground: 5.3:1 on white
  charcoal: "#262627", // the avatar's background
  ink: "#171717", // the suit
  cream: "#faedd4", // the face: 13:1 on charcoal
} as const;

/** Benzo's public site colors, from its core design module at eed0a96. */
export const benzo = {
  paper: "#f8f6f2",
  ink: "#262923",
  muted: "#5e6259",
  line: "#dedfd6",
  pink: "#d4749c",
  rose: "#9b3e65",
  roseHover: "#803052",
  softPink: "#f0d5e0",
  pillLight: "#f3c4d7",
  controlBorder: "#a9ac9c",
} as const;

/**
 * Groundskeeper's colours. Its repo ships no brand, so these are the
 * portfolio's own, as Dead Redux's record mark is: sage paper, moss and leaf.
 * Its page (Groundskeeper.css), its share card and its project cards wear them.
 */
export const groundskeeper = {
  paper: "#eef2e7",
  ink: "#1b2a20", // 13:1 on paper
  muted: "#4a5a4e", // 6.5:1 on paper
  line: "#d2dbc8",
  moss: "#3b7448", // the mark; paper text on it 4.9:1
  mossDeep: "#2f5f3a", // links on light ground, 7.1:1; the filled button's hover
  leaf: "#8fcf9f", // links on the dark theme, 9.9:1
  softMoss: "#dde8d6", // the ghost button's hover
  controlBorder: "#7d8f78", // 3:1 on paper
} as const;

/** Product references checked 2026-10-27; see CONTENT.md for source commits. */
export const storydump = { paper: "#f4f1ea", ink: "#15130f", orange: "#ff5a1f", orangeDeep: "#9b3308" } as const;
export const raccoon = { base: "#111417", ink: "#f4f6ef", lime: "#c9ed75", greenDeep: "#3c5a13" } as const;
export const deadRedux = { page: "#0b0b0d", ink: "#eceae4", amber: "#e8b04b", amberDeep: "#815a12" } as const;

/**
 * Really Personal Finance's app tokens, checked 2026-12-01 (see CONTENT.md): its paper, its ink in
 * both themes, which the links take as its own buttons do, and the one orange it keeps for
 * something that needs you, here only the mark's dollar sign.
 */
export const reallyPersonalFinance = { paper: "#ecebe6", ink: "#171715", inkDark: "#eeede7", signal: "#f25c1f" } as const;

export const music = { vinyl: "#902534" } as const;
