/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#08090B",
          900: "#0C0E11",
          850: "#111419",
          800: "#15191F",
          700: "#1D222A",
          600: "#2A303A",
        },
        accent: "rgb(var(--accent) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--font-ui)", "Segoe UI Variable Text", "Segoe UI", "sans-serif"],
        display: ["var(--font-display)", "Segoe UI Variable Display", "Segoe UI", "sans-serif"],
        mono: ["Cascadia Mono", "Consolas", "monospace"],
      },
      borderRadius: {
        "4xl": "2rem",
      },
      boxShadow: {
        glass: "0 24px 60px -20px rgba(0,0,0,0.65)",
        float: "0 16px 40px -16px rgba(0,0,0,0.6)",
      },
      keyframes: {
        "pulse-soft": {
          "0%, 100%": { opacity: "0.55" },
          "50%": { opacity: "0.9" },
        },
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        "pulse-soft": "pulse-soft 4s ease-in-out infinite",
        shimmer: "shimmer 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
