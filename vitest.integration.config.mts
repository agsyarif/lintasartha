import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Tes integrasi ke database nyata. Dijalankan oleh scripts/db-test.sh (yang menyiapkan env).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
