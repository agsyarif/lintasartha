import { sql } from "drizzle-orm";
import type { HomeViewInput } from "@/domain";
import type { Tx } from "../db/with-user";
import { loadFullCheckins } from "./checkins";
import { loadPortfolio, loadTimezone } from "./portfolio";

/** Semua masukan Home dalam satu transaksi withUser. */
export async function loadHomeInput(tx: Tx): Promise<HomeViewInput> {
  const portfolio = await loadPortfolio(tx);
  const timeZone = await loadTimezone(tx);
  const desc = await loadFullCheckins(tx, 60);
  const fulls = desc.map((c) => ({ takenAt: c.takenAt, total: c.total })).reverse();

  let hasActivityAfterLastFull = false;
  const last = fulls[fulls.length - 1];
  if (last) {
    const at = last.takenAt.toISOString();
    const res = await tx.execute(sql`
      select (
        exists (select 1 from public.checkins where kind = 'quick' and taken_at > ${at}::timestamptz)
        or exists (select 1 from public.movements where occurred_at > ${at}::timestamptz)
      ) as active`);
    hasActivityAfterLastFull = (res.rows[0] as { active: boolean }).active === true;
  }

  return {
    pockets: portfolio.pockets,
    goals: portfolio.goals,
    estimates: portfolio.estimates,
    fulls,
    hasActivityAfterLastFull,
    timeZone,
  };
}
