import { z } from "zod";
import { parseAllowedEmails } from "./allowlist";

// Dibaca saat dipakai (bukan saat import) supaya `next build` tidak butuh secret.
// DATABASE_URL_ADMIN sengaja tidak dibaca di sini: hanya untuk migrasi dan backup.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET minimal 32 karakter"),
  BETTER_AUTH_URL: z.url(),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  ALLOWED_EMAILS: z.string().optional(),
});

export type AppEnv = Omit<z.infer<typeof schema>, "ALLOWED_EMAILS"> & { allowedEmails: string[] };

let cached: AppEnv | undefined;

export function getEnv(): AppEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))].join(", ");
    throw new Error(`Konfigurasi env tidak valid: ${names}. Lihat .env.example.`);
  }
  const { ALLOWED_EMAILS, ...rest } = parsed.data;
  cached = { ...rest, allowedEmails: parseAllowedEmails(ALLOWED_EMAILS) };
  return cached;
}
