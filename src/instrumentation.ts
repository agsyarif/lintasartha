// Berjalan sekali sebelum server menerima request. Kalau role database tidak aman
// (superuser, BYPASSRLS, atau pemilik tabel), proses berhenti.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startupChecks } = await import("./server/startup");
  await startupChecks();
}
