export interface PocketChange {
  pocketId: string;
  previous: number;
  current: number;
  delta: number;
  /** Kantong baru di periode ini: `previous` = saldo opening-nya. */
  isNew: boolean;
}

export interface CheckinChanges {
  totalPrevious: number;
  totalCurrent: number;
  delta: number;
  /** Jumlah saldo opening kantong yang mulai dilacak di dalam periode (baris "Newly tracked"). */
  newlyTracked: number;
  changes: PocketChange[];
}

/**
 * Perbandingan dua full check-in (fase 1, tanpa arus uang):
 *  - kantong ada di keduanya: delta = sekarang - sebelumnya
 *  - kantong baru: saldo opening-nya jadi saldo awal; delta = sekarang - opening;
 *    opening itu sendiri masuk `newlyTracked`. Tanpa catatan opening, saldo sekarang dipakai (delta 0).
 *  - kantong yang ada sebelumnya tapi tidak lagi (diarsip, saldo 0): saldo sekarang 0.
 * Identitas: delta = jumlah delta kantong + newlyTracked.
 */
export function checkinChanges(args: {
  previous: ReadonlyMap<string, number>;
  current: ReadonlyMap<string, number>;
  openings?: ReadonlyMap<string, number>;
}): CheckinChanges {
  const { previous, current, openings } = args;
  const changes: PocketChange[] = [];
  let newlyTracked = 0;

  for (const [pocketId, cur] of current) {
    const prev = previous.get(pocketId);
    if (prev !== undefined) {
      changes.push({ pocketId, previous: prev, current: cur, delta: cur - prev, isNew: false });
    } else {
      const opening = openings?.get(pocketId) ?? cur;
      newlyTracked += opening;
      changes.push({ pocketId, previous: opening, current: cur, delta: cur - opening, isNew: true });
    }
  }
  for (const [pocketId, prev] of previous) {
    if (!current.has(pocketId)) changes.push({ pocketId, previous: prev, current: 0, delta: 0 - prev, isNew: false }); // 0 - prev: hindari -0
  }

  let totalPrevious = 0;
  for (const v of previous.values()) totalPrevious += v;
  let totalCurrent = 0;
  for (const v of current.values()) totalCurrent += v;
  return { totalPrevious, totalCurrent, delta: totalCurrent - totalPrevious, newlyTracked, changes };
}
