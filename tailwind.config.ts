import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)", panel: "var(--panel)", line: "var(--line)", tx: "var(--tx)",
        mut: "var(--mut)", ac: "var(--ac)", acs: "var(--acs)", warn: "var(--warn)", sb: "var(--sb)",
      },
    },
  },
  plugins: [],
};
export default config;
