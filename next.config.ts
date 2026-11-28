import type { NextConfig } from "next";

// Sengaja tanpa `cacheComponents`: data keuangan tidak boleh masuk cache bersama
// (CLAUDE.md, aturan keamanan 5). Aktifkan hanya dengan kunci cache per user.
const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
