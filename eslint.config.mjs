import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    // Hasil build rilis (scripts/build-release.sh).
    "release/**",
    "next-env.d.ts",
    // Dihasilkan oleh `pnpm db:pull`.
    "src/server/db/schema.ts",
  ]),
]);

export default eslintConfig;
