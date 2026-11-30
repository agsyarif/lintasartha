import { localDate } from "./dates";
import type { FullCheckinTotal } from "./estimate";

export interface TrendPoint {
  month: string; // "YYYY-MM" menurut zona waktu user
  takenAt: Date;
  total: number;
}

/** Tren = total full check-in, satu titik per bulan (yang terakhir), maksimal `max` bulan terbaru. */
export function trend(fulls: readonly FullCheckinTotal[], timeZone: string, max = 6): TrendPoint[] {
  const byMonth = new Map<string, TrendPoint>();
  for (const f of fulls) {
    const month = localDate(f.takenAt, timeZone).slice(0, 7);
    const cur = byMonth.get(month);
    if (!cur || f.takenAt.getTime() > cur.takenAt.getTime()) {
      byMonth.set(month, { month, takenAt: f.takenAt, total: f.total });
    }
  }
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-max);
}
