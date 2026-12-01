import { allocationPeriod, buildCheckinSummary, localDate, type CheckinSummary, type GoalInfo, type PocketInfo } from "@/domain";
import type { Tx } from "../db/with-user";
import { loadItems, loadSalaryInPeriod } from "./allocation";
import type { CheckinDetail } from "./checkins";
import { loadMovementsBetween } from "./movements";
import type { UserSettingsRow } from "./portfolio";

/**
 * Ringkasan lengkap satu full check-in terhadap pendahulunya: asal perubahan, peringatan, dan
 * actual vs plan. Rencana dan gaji diambil dari periode alokasi yang memuat tanggal check-in.
 */
export async function loadCheckinSummary(
  tx: Tx,
  args: {
    current: CheckinDetail;
    previous: CheckinDetail;
    openings: ReadonlyMap<string, number>;
    pockets: readonly PocketInfo[];
    goals: readonly GoalInfo[];
    settings: UserSettingsRow;
    gainThreshold?: number;
  },
): Promise<CheckinSummary & { allocationPeriod: string }> {
  const { current, previous, settings } = args;
  const period = allocationPeriod(localDate(current.takenAt, settings.timezone), settings.paydayDay);
  const [movements, items, salary] = await Promise.all([
    loadMovementsBetween(tx, previous.takenAt, current.takenAt),
    loadItems(tx, period),
    loadSalaryInPeriod(tx, period, settings.paydayDay, settings.timezone),
  ]);
  const summary = buildCheckinSummary({
    pockets: args.pockets,
    goals: args.goals,
    previous: { takenAt: previous.takenAt, balances: previous.balances },
    current: { takenAt: current.takenAt, balances: current.balances },
    openings: args.openings,
    movements,
    items,
    salary: salary.amount > 0 ? salary.amount : null,
    gainThreshold: args.gainThreshold,
  });
  return { ...summary, allocationPeriod: period };
}
