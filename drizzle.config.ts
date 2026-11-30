import { defineConfig } from "drizzle-kit";

// Hanya untuk `pnpm db:pull` (membaca skema dari database yang sudah dimigrasi).
// SQL di db/migrations/ adalah sumber kebenaran. Jangan `drizzle-kit push`.
export default defineConfig({
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL_ADMIN ?? "" },
  schemaFilter: ["public"],
  tablesFilter: ["!schema_migrations"],
  out: "./.drizzle-pull",
});
