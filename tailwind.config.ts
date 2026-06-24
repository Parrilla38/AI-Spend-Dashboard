import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#10130f",
        moss: "#0f5a38",
        fern: "#198754",
        mint: "#dff4e9",
        paper: "#f3f4f2"
      },
      boxShadow: {
        soft: "0 20px 70px rgba(19, 30, 24, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
