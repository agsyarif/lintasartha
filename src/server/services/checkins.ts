import { and, eq, sql } from "drizzle-orm";
import { balances as balancesTable } from "../db/schema";
import type { Tx } from "../db/with-user";
import { loadCheckin } from "../queries/checkins";
import { loadPortfolio } from "../queries/portfolio";
import { ServiceError } from "./errors";

/**
 * Full check-in: harus memuat saldo SEMUA kantong aktif (dan hanya itu). Disimpan lewat
 * fungsi SQL save_checkin (atomik). DB juga menolak full check-in tidak lengkap sebagai cadangan.
 */
export async function saveFullCheckin(tx: Tx, input: Record<string, number>): Promise<string> {
  const portfolio = await loadPortfolio(tx);
  const active = portfolio.pockets.filter((p) => !p.archived);
  if (active.length === 0) throw new ServiceError("INVALID", "Add a pocket first.");

  const activeIds = new Set(active.map((p) => p.id));
  if (Object.keys(input).some((id) => !activeIds.has(id))) {
    throw new ServiceError("INVALID", "A pocket in this check-in no longer exists. Please reload.");
  }
  if (active.some((p) => !(p.id in input))) {
    throw new ServiceError("INVALID", "Enter a balance for every pocket.");
  }

  const res = await tx.execute(sql`select public.save_checkin('full', ${JSON.stringify(input)}::jsonb) as id`);
  return (res.rows[0] as { id: string }).id;
}

/** Edit check-in lama hanya mengubah saldo, untuk kantong yang sudah ada di check-in itu. */
export async function updateCheckinBalances(tx: Tx, checkinId: string, input: Record<string, number>): Promise<void> {
  const checkin = await loadCheckin(tx, checkinId);
  if (!checkin || checkin.kind !== "full") throw new ServiceError("NOT_FOUND", "Check-in not found.");

  const existing = [...checkin.balances.keys()];
  const sameSet = existing.length === Object.keys(input).length && existing.every((id) => id in input);
  if (!sameSet) throw new ServiceError("INVALID", "The pockets in this check-in changed. Please reload.");

  for (const [pocketId, balance] of Object.entries(input)) {
    const rows = await tx
      .update(balancesTable)
      .set({ balance })
      .where(and(eq(balancesTable.checkinId, checkinId), eq(balancesTable.pocketId, pocketId)))
      .returning({ pocketId: balancesTable.pocketId });
    if (rows.length !== 1) throw new ServiceError("NOT_FOUND", "Check-in not found.");
  }
}
