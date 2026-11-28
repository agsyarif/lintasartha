import { headers } from "next/headers";
import { getAuth } from "./auth";
import { getEnv } from "./env";
import { isEmailAllowed } from "./allowlist";

export type AppSession = { userId: string; email: string; name: string };

// Sumber tunggal "siapa yang login". Email yang sudah dicabut dari ALLOWED_EMAILS
// kehilangan akses walau session-nya masih hidup.
export async function getAppSession(): Promise<AppSession | null> {
  // headers() lebih dulu: menandai render sebagai dinamis sebelum env/auth disentuh.
  const reqHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: reqHeaders });
  if (!session) return null;
  if (!isEmailAllowed(session.user.email, getEnv().allowedEmails)) return null;
  return { userId: session.user.id, email: session.user.email, name: session.user.name };
}
