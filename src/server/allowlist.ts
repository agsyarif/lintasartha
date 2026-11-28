// Allowlist email (ALLOWED_EMAILS). Kosong = tidak ada yang boleh masuk (fail closed).
export function parseAllowedEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0);
}

export function isEmailAllowed(email: string | null | undefined, allowed: readonly string[]): boolean {
  if (!email) return false;
  return allowed.includes(email.trim().toLowerCase());
}
