import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // VISROSLOT Refined Design System
        "deep-forest": "#123C30",
        "warm-ivory": "#FAF9F6",
        "muted-gold": "#C6A15B",
        "pure-white": "#FFFFFF",
        "soft-sage": "#E6EBE5",
        "slate-sage": "#4B5751",
        "charcoal-ink": "#161B18",

        // Dark mode surface palette
        "dark-canvas": "#0E1513",
        "dark-surface": "#141F1C",
        "dark-border": "#22322D",
        "dark-ink": "#F2F4F2",
        "dark-muted": "#A6B5AD",

        // Backward compatibility aliases mapped cleanly
        surface: {
          DEFAULT: "#FAF9F6",
          bright: "#FAF9F6",
          dim: "#E6EBE5",
          container: "#F2F1EC",
          "container-low": "#F7F6F1",
          "container-lowest": "#FFFFFF",
          "container-high": "#EAE8E1",
          "container-highest": "#E2E0D8",
        },
        "on-surface": "#161B18",
        "on-surface-variant": "#4B5751",
        "outline": "#6E7B74",
        "outline-variant": "#E6EBE5",
        "surface-tint": "#123C30",
        "primary": "#123C30",
        "on-primary": "#FFFFFF",
        "primary-container": "#123C30",
        "on-primary-container": "#A6B5AD",
        "secondary": "#C6A15B",
        "on-secondary": "#161B18",

        brand: {
          deep: "#123C30",
          forest: "#123C30",
          ivory: "#FAF9F6",
          gold: "#C6A15B",
          border: "#E6EBE5",
          text: "#161B18",
        },

        navy: {
          DEFAULT: "#123C30",
          950: "#0E1513",
          900: "#141F1C",
          800: "#1B2A26",
          700: "#22322D",
          600: "#2D423B",
        },
        gold: {
          DEFAULT: "#C6A15B",
          royal: "#B38E48",
          warm: "#D6B77C",
          50: "#FAF7F0",
          100: "#F3ECE0",
          200: "#E6D9BF",
          300: "#D6B77C",
          400: "#C6A15B",
          500: "#B38E48",
          600: "#8F6F33",
          700: "#6B5224",
        },
        silver: {
          DEFAULT: "#E6EBE5",
          light: "#FAF9F6",
          dark: "#9AA8A1",
        },
        ivory: {
          DEFAULT: "#FAF9F6",
          50: "#FFFFFF",
          100: "#FAF9F6",
          200: "#F3F2EC",
          300: "#E8E6DE",
          border: "#E6EBE5",
        },
        charcoal: "#161B18",
        "muted-grey": "#4B5751",
        ink: {
          DEFAULT: "#161B18",
          900: "#161B18",
          800: "#123C30",
          700: "#161B18",
          light: "#4B5751",
        },
      },
      fontFamily: {
        display: ["var(--font-manrope)", "'Manrope'", "'Inter'", "-apple-system", "sans-serif"],
        heading: ["var(--font-manrope)", "'Manrope'", "'Inter'", "-apple-system", "sans-serif"],
        sans: ["var(--font-inter)", "'Inter'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["var(--font-inter)", "'Inter'", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
      letterSpacing: {
        tighter: "-0.04em",
        tight: "-0.025em",
        wide: "0.05em",
        widest: "0.15em",
      },
      boxShadow: {
        emerald: "0 10px 30px -5px rgba(4, 61, 46, 0.25)",
        "emerald-glow": "0 0 25px rgba(4, 106, 56, 0.35)",
        forest: "0 15px 35px -5px rgba(16, 37, 29, 0.35)",
        "ambient-emerald": "0 4px 20px -4px rgba(4, 61, 46, 0.06), 0 2px 6px -1px rgba(16, 37, 29, 0.04)",
        "modal-emerald": "0 20px 48px -8px rgba(4, 61, 46, 0.12), 0 8px 16px -2px rgba(16, 37, 29, 0.06)",
        editorial: "0 1px 3px rgba(4, 61, 46, 0.05), 0 6px 18px rgba(16, 37, 29, 0.04)",
        "editorial-lg": "0 12px 35px rgba(4, 61, 46, 0.08)",
        gold: "0 10px 30px -5px rgba(4, 106, 56, 0.25)",
        "gold-glow": "0 0 25px rgba(4, 106, 56, 0.35)",
        navy: "0 15px 35px -5px rgba(16, 37, 29, 0.35)",
        orange: "0 10px 25px -5px rgba(4, 106, 56, 0.2)",
      },
      animation: {
        "spin-slow": "spin 25s linear infinite",
        "float": "float 6s ease-in-out infinite",
        "pulse-glow": "pulse-glow 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "0.8" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
