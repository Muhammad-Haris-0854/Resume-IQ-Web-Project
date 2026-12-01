import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          50: "#ecfdf5",
          100: "#d1fae5",
          700: "#12211b",
          800: "#0c1612",
          900: "#080f0c",
          950: "#040706",
        },
        brand: {
          50: "#082419",
          100: "#0b3525",
          200: "#114d36",
          300: "#6ee7b7",
          400: "#34d399",
          500: "#10b981",
          600: "#059669",
          700: "#047857",
          800: "#065f46",
          900: "#064e3b",
        },
        electric: {
          400: "#34d399",
          500: "#10b981",
          600: "#059669",
        },
        canvas: "#060908",
        surface: "#101513",
        elevated: "#151c19",
        ink: "#f4f7f5",
        muted: "#8b9b93",
        line: "#1e2924",
      },
      fontFamily: {
        display: ["'Plus Jakarta Sans'", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(255, 255, 255, 0.04) inset, 0 18px 40px -22px rgba(0, 0, 0, 0.85)",
        lift: "0 24px 60px -20px rgba(0, 0, 0, 0.92), 0 0 36px -16px rgba(16, 185, 129, 0.25)",
        glow: "0 0 42px -12px rgba(16, 185, 129, 0.45)",
      },
      borderRadius: { xl: "0.85rem", "2xl": "1.15rem" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: {
        "fade-up": "fade-up 0.4s ease-out both",
        shimmer: "shimmer 1.6s infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
