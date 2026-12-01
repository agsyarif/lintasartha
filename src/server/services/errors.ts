// Kesalahan aturan bisnis dengan pesan yang aman ditampilkan ke user (bahasa Inggris sederhana).
export class ServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "NON_ZERO_BALANCE"
      | "ALREADY_ARCHIVED"
      | "DUPLICATE"
      | "INVALID"
      | "NOT_ALLOWED"
      | "NEEDS_CONFIRMATION"
      | "BEFORE_OPENING"
      | "LOCKED",
    message: string,
    /** Nama field form yang bermasalah (pesan ditampilkan di bawah field itu). */
    public readonly field?: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export function pgCode(err: unknown): string | undefined {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur; i++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Pesan untuk user dari error database yang bisa diduga; selain itu null (jangan bocorkan detail). */
export function friendlyDbMessage(err: unknown): string | null {
  switch (pgCode(err)) {
    case "23505":
      return "That name is already used. Try a different one.";
    case "23514":
      return "Some values are not allowed. Please check the form.";
    case "23503":
      return "Something it refers to no longer exists. Please reload.";
    default:
      return null;
  }
}
