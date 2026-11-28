import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getEnv } from "./env";
import { getPool } from "./db/client";
import { isEmailAllowed } from "./allowlist";

function createAuth() {
  const env = getEnv();
  return betterAuth({
    appName: "Lintas Artha",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: getPool(),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: "select_account",
      },
    },
    // Error OAuth (termasuk email ditolak) kembali ke /login?error=...
    onAPIError: { errorURL: "/login" },
    databaseHooks: {
      user: {
        create: {
          // Pendaftaran hanya untuk email di ALLOWED_EMAILS dan sudah terverifikasi Google.
          before: async (user) => {
            if (!user.emailVerified || !isEmailAllowed(user.email, env.allowedEmails)) {
              throw new APIError("FORBIDDEN", { message: "email_not_allowed" });
            }
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
const g = globalThis as { __lintasAuth?: Auth };

export function getAuth(): Auth {
  g.__lintasAuth ??= createAuth();
  return g.__lintasAuth;
}
