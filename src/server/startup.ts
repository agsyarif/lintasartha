import { getDb } from "./db/client";
import { assertSafeRole } from "./db/role-guard";

// Dipanggil dari instrumentation.ts. Gagal = proses berhenti (exit 1), bukan menggantung
// tanpa melayani, supaya service manager di VPS melihatnya sebagai gagal start.
export async function startupChecks(): Promise<void> {
  try {
    await assertSafeRole(getDb());
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
