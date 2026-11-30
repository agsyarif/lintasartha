import { asc } from "drizzle-orm";
import {
  allocationItems,
  allocationRules,
  balances,
  checkins,
  goals,
  movements,
  pockets,
  userSettings,
} from "../db/schema";
import type { Tx } from "../db/with-user";

export const EXPORT_VERSION = 1;

// `user_id` dibuang dari setiap baris: seluruh isi ekspor milik satu user yang sama.
// Tabel auth (session, account, token OAuth) TIDAK PERNAH diekspor.
function withoutUser<T extends { userId: string }>(rows: T[]): Omit<T, "userId">[] {
  return rows.map(({ userId: _userId, ...rest }) => {
    void _userId;
    return normalizeTimestamps(rest);
  });
}

const PG_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:?\d{2})?)?$/;

/**
 * pg mengembalikan timestamptz sebagai "2026-11-30 08:32:10.080923+00". Di file ekspor dijadikan
 * ISO 8601 UTC (presisi milidetik) supaya bisa dibaca alat lain. Tanggal murni ("2027-02-10") tidak disentuh.
 */
export function normalizeTimestamps<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "string" && PG_TIMESTAMP.test(v)) {
      let iso = v.replace(" ", "T");
      iso = iso.replace(/([+-]\d{2})$/, "$1:00").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
      if (!/[+-]\d{2}:\d{2}$/.test(iso)) iso += "Z";
      const t = new Date(iso);
      if (Number.isNaN(t.getTime())) throw new Error(`Timestamp tidak dikenal di kolom ${k}: ${v}`);
      out[k] = t.toISOString();
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/**
 * Seluruh data domain milik user yang sedang login, sebagai JSON. Uang = rupiah utuh (number).
 * Dibaca lewat transaksi withUser, jadi RLS membatasi ke user itu.
 */
export async function buildExport(tx: Tx, exportedAt: Date) {
  const [g, p, c, b, s, r, i, m] = await Promise.all([
    tx.select().from(goals).orderBy(asc(goals.sortOrder), asc(goals.createdAt), asc(goals.id)),
    tx.select().from(pockets).orderBy(asc(pockets.sortOrder), asc(pockets.platform), asc(pockets.name)),
    tx.select().from(checkins).orderBy(asc(checkins.takenAt), asc(checkins.createdAt), asc(checkins.id)),
    tx.select().from(balances).orderBy(asc(balances.checkinId), asc(balances.pocketId)),
    tx.select().from(userSettings),
    tx.select().from(allocationRules).orderBy(asc(allocationRules.step), asc(allocationRules.sortOrder), asc(allocationRules.id)),
    tx.select().from(allocationItems).orderBy(asc(allocationItems.period), asc(allocationItems.step), asc(allocationItems.sortOrder), asc(allocationItems.id)),
    tx.select().from(movements).orderBy(asc(movements.occurredAt), asc(movements.createdAt), asc(movements.id)),
  ]);

  return {
    app: "lintas-artha",
    version: EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    currency: "IDR",
    data: {
      goals: withoutUser(g),
      pockets: withoutUser(p),
      checkins: withoutUser(c),
      balances: withoutUser(b),
      userSettings: withoutUser(s),
      allocationRules: withoutUser(r),
      allocationItems: withoutUser(i),
      movements: withoutUser(m),
    },
  };
}
