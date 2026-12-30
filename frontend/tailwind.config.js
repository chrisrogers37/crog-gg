import { primary, accent, slate, danger, claudfather, benzo, groundskeeper, music } from "./src/styles/palette";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      // Color palette: single source of truth lives in src/styles/palette.ts.
      // primary = blue (brand), accent = purple, slate = neutral, danger = red, and
      // Claudfather's, Benzo's and Groundskeeper's pages' own (claudfather, benzo, groundskeeper).
      colors: {
        primary,
        accent,
        slate,
        danger,
        claudfather,
        benzo,
        groundskeeper,
        music,
      },

      fontFamily: {
        sans: [
          "Inter",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Fira Code",
          "Consolas",
          "Monaco",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};
