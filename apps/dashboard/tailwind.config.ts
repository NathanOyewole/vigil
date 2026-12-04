import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#050505",
        panel: "#0D0D0D",
        line: "#232320",
        paper: {
          DEFAULT: "#F5F4F0",
          dim: "#8A877F",
          faint: "#55534E",
        },
        signal: {
          DEFAULT: "#FF4438",
          dim: "#5A1815",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        mono: ["var(--font-mono-data)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
