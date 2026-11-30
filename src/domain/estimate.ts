import type { BalanceSnapshot, MovementInfo, PocketInfo } from "./types";

/** Saldo terakhir tiap kantong (berdasarkan takenAt) dari semua check-in. */
export function latestBalances(snapshots: readonly BalanceSnapshot[]): Map<string, BalanceSnapshot> {
  const latest = new Map<string, BalanceSnapshot>();
  for (const s of snapshots) {
    const cur = latest.get(s.pocketId);
    if (!cur || s.takenAt.getTime() > cur.takenAt.getTime()) latest.set(s.pocketId, s);
  }
  return latest;
}

/**
 * Estimasi kantong = saldo terakhir + masuk - keluar dengan occurredAt > takenAt saldo itu.
 * Arus yang terjadi sebelum atau saat saldo diketik sudah ada di dalam saldo.
 */
export function estimatePocket(
  snapshot: BalanceSnapshot,
  movements: readonly MovementInfo[],
): number {
  const after = snapshot.takenAt.getTime();
  let est = snapshot.balance;
  for (const m of movements) {
    if (m.occurredAt.getTime() <= after) continue;
    if (m.to === snapshot.pocketId) est += m.amount;
    if (m.from === snapshot.pocketId) est -= m.amount;
  }
  return est;
}

/** Estimasi semua kantong aktif yang punya saldo. Kantong arsip dan tanpa saldo dilewati. */
export function estimateAll(
  pockets: readonly PocketInfo[],
  snapshots: readonly BalanceSnapshot[],
  movements: readonly MovementInfo[],
): Map<string, number> {
  const latest = latestBalances(snapshots);
  const result = new Map<string, number>();
  for (const p of pockets) {
    if (p.archived) continue;
    const snap = latest.get(p.id);
    if (snap) result.set(p.id, estimatePocket(snap, movements));
  }
  return result;
}

/** Total = jumlah estimate semua kantong aktif (bukan jumlah saldo terakhir). */
export function totalOf(estimates: ReadonlyMap<string, number>): number {
  let sum = 0;
  for (const v of estimates.values()) sum += v;
  return sum;
}

export interface FullCheckinTotal {
  takenAt: Date;
  total: number;
}

/**
 * "Verified" = full check-in terakhir. Total ditandai "Estimated" bila sesudahnya ada
 * movement atau quick update.
 */
export function verification(args: {
  lastFullAt: Date | null;
  quickAts: readonly Date[];
  movements: readonly MovementInfo[];
}): { verifiedAt: Date | null; isEstimated: boolean } {
  const { lastFullAt } = args;
  if (!lastFullAt) return { verifiedAt: null, isEstimated: false };
  const t = lastFullAt.getTime();
  const isEstimated =
    args.quickAts.some((d) => d.getTime() > t) || args.movements.some((m) => m.occurredAt.getTime() > t);
  return { verifiedAt: lastFullAt, isEstimated };
}

/**
 * Perubahan total di Home: tanpa aktivitas sesudah full check-in terakhir, bandingkan dengan
 * full check-in sebelumnya; kalau ada aktivitas, bandingkan dengan full check-in terakhir.
 * `fulls` urut menaik menurut takenAt. null bila tidak ada pembanding.
 */
export function totalChange(args: {
  currentTotal: number;
  fulls: readonly FullCheckinTotal[];
  hasActivityAfterLastFull: boolean;
}): { baseline: FullCheckinTotal; delta: number } | null {
  const { fulls } = args;
  const baseline = args.hasActivityAfterLastFull ? fulls[fulls.length - 1] : fulls[fulls.length - 2];
  if (!baseline) return null;
  return { baseline, delta: args.currentTotal - baseline.total };
}
