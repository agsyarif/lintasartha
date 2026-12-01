import { sql } from "drizzle-orm";
import { allocationPeriod, localDate, type HomeViewInput } from "@/domain";
import type { Tx } from "../db/with-user";
import { loadFullCheckins } from "./checkins";
import { dbNow, loadPendingDailyAllocation } from "./movements";
import { loadPortfolio, loadSettings } from "./portfolio";

/** Semua masukan Home dalam satu transaksi withUser. */
export async function loadHomeInput(tx: Tx): Promise<HomeViewInput> {
  const portfolio = await loadPortfolio(tx);
  const settings = await loadSettings(tx);
  const timeZone = settings.timezone;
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

  // Daily budget: hari ini menurut jam DB dan zona waktu user; alokasi daily -> non-daily yang belum dicentang.
  const today = localDate(await dbNow(tx), timeZone);
  const pendingAllocation = await loadPendingDailyAllocation(tx, allocationPeriod(today, settings.paydayDay));

  return {
    pockets: portfolio.pockets,
    goals: portfolio.goals,
    estimates: portfolio.estimates,
    fulls,
    hasActivityAfterLastFull,
    timeZone,
    budget: { today, paydayDay: settings.paydayDay, pendingAllocation },
  };
}
