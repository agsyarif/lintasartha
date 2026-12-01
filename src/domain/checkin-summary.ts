import { allocationSummary, type ItemInfo } from "./allocation-plan";
import { checkinChanges, type CheckinChanges } from "./checkin";
import { homeColumn, type HomeColumn } from "./home";
import { percent } from "./money";
import { summarizePeriod, type PeriodSummary } from "./summary";
import type { GoalInfo, MovementInfo, PocketInfo } from "./types";

/** Nilai awal peringatan "untung investasi janggal" (SPEC aturan 7): 10% dari nilai awal investasi. Boleh disetel. */
export const DEFAULT_GAIN_THRESHOLD = 0.1;

export type SummaryWarning =
  | { kind: "INCOME_NOT_RECORDED"; scope: "personal" | "business"; amount: number }
  | { kind: "DEPOSIT_NOT_RECORDED"; gain: number; opening: number; threshold: number }
  | { kind: "IDENTITY_BROKEN"; gap: number };

/**
 * Peringatan (tidak memblokir) untuk ringkasan periode:
 *  - terpakai < 0: pemasukan kemungkinan belum dicatat ("income not recorded?")
 *  - untung investasi > threshold x nilai awal investasi: setoran kemungkinan belum dicatat ("deposit not recorded?")
 *  - identitas ringkasan tidak 0: seharusnya mustahil; tampilkan sebagai kesalahan hitung.
 */
export function summaryWarnings(summary: PeriodSummary, opts: { gainThreshold?: number } = {}): SummaryWarning[] {
  const threshold = opts.gainThreshold ?? DEFAULT_GAIN_THRESHOLD;
  const out: SummaryWarning[] = [];
  if (summary.usedPersonal < 0) out.push({ kind: "INCOME_NOT_RECORDED", scope: "personal", amount: summary.usedPersonal });
  if (summary.usedBusiness < 0) out.push({ kind: "INCOME_NOT_RECORDED", scope: "business", amount: summary.usedBusiness });
  if (summary.investmentOpening > 0 && summary.investmentGain > threshold * summary.investmentOpening) {
    out.push({ kind: "DEPOSIT_NOT_RECORDED", gain: summary.investmentGain, opening: summary.investmentOpening, threshold });
  }
  if (summary.identityGap !== 0) out.push({ kind: "IDENTITY_BROKEN", gap: summary.identityGap });
  return out;
}

export interface PlanRow {
  key: string;
  label: string;
  actual: number;
  plan: number;
  percent: number;
  column: HomeColumn;
}

export interface ActualVsPlan {
  rows: PlanRow[];
  /** plan - actual untuk Daily needs; positif = di bawah rencana. null bila tidak bisa dihitung. */
  dailyUnderPlan: number | null;
}

/**
 * "Actual compared with plan":
 *  - Daily needs: terpakai pribadi (aktual) vs gaji - total step 2 (rencana kebutuhan). Hanya bila gaji
 *    terkonfirmasi dan ada rencana.
 *  - Tiap goal: jumlah item step 2 yang tercentang (aktual) vs jumlah rencananya, menurut goal kantong tujuan.
 * Urutan baris mengikuti urutan item rencana. Tanpa rencana: tidak ada baris.
 */
export function actualVsPlan(args: {
  items: readonly ItemInfo[];
  pockets: readonly PocketInfo[];
  goals: readonly GoalInfo[];
  salary: number | null;
  usedPersonal: number;
}): ActualVsPlan {
  const pocket = new Map(args.pockets.map((p) => [p.id, p]));
  const goal = new Map(args.goals.map((g) => [g.id, g]));
  const summary = allocationSummary(args.items, args.salary);
  const rows: PlanRow[] = [];

  let dailyUnderPlan: number | null = null;
  if (summary.leftForNeeds !== null && summary.leftForNeeds > 0 && summary.planned > 0) {
    const actual = Math.max(0, args.usedPersonal);
    rows.push({ key: "daily", label: "Daily needs", actual, plan: summary.leftForNeeds, percent: percent(actual, summary.leftForNeeds), column: "personal" });
    dailyUnderPlan = summary.leftForNeeds - actual;
  }

  const byGoal = new Map<string, PlanRow>();
  for (const item of args.items) {
    if (item.step !== 2) continue;
    const to = pocket.get(item.toId);
    const g = to ? goal.get(to.goalId) : undefined;
    if (!to || !g) continue;
    const row = byGoal.get(g.id) ?? {
      key: g.id, label: g.name, actual: 0, plan: 0, percent: 0, column: homeColumn(to, g),
    };
    row.plan += item.amount;
    if (item.ticked) row.actual += item.amount;
    byGoal.set(g.id, row);
  }
  for (const r of byGoal.values()) rows.push({ ...r, percent: percent(r.actual, r.plan) });

  return { rows, dailyUnderPlan };
}

export interface CheckinSummary {
  changes: CheckinChanges;
  /** Asal perubahan (identitas bagian 3). null bila belum ada pembanding. */
  period: PeriodSummary;
  warnings: SummaryWarning[];
  plan: ActualVsPlan;
}

/**
 * Seluruh isi ringkasan check-in dari data mentah: perubahan per kantong (fase 1), asal perubahan,
 * peringatan, dan actual vs plan. Murni: tidak membaca DB maupun jam sistem.
 */
export function buildCheckinSummary(input: {
  pockets: readonly PocketInfo[]; // semua, termasuk yang diarsipkan
  goals: readonly GoalInfo[];
  previous: { takenAt: Date; balances: ReadonlyMap<string, number> };
  current: { takenAt: Date; balances: ReadonlyMap<string, number> };
  /** Saldo opening kantong yang mulai dilacak di periode. */
  openings: ReadonlyMap<string, number>;
  movements: readonly MovementInfo[];
  items: readonly ItemInfo[];
  salary: number | null;
  gainThreshold?: number;
}): CheckinSummary {
  const changes = checkinChanges({ previous: input.previous.balances, current: input.current.balances, openings: input.openings });
  // Kantong baru tanpa catatan opening: saldo sekarang dipakai (sama seperti checkinChanges), supaya identitas tetap 0.
  const newlyTracked = changes.changes
    .filter((c) => c.isNew)
    .map((c) => ({ pocketId: c.pocketId, balance: c.previous, takenAt: input.current.takenAt }));
  const newIds = new Set(newlyTracked.map((n) => n.pocketId));
  const startBalances = new Map([...input.previous.balances].filter(([id]) => !newIds.has(id)));

  const period = summarizePeriod({
    pockets: input.pockets,
    start: { takenAt: input.previous.takenAt, balances: startBalances },
    end: input.current,
    newlyTracked,
    movements: input.movements,
  });
  return {
    changes,
    period,
    warnings: summaryWarnings(period, { gainThreshold: input.gainThreshold }),
    plan: actualVsPlan({ items: input.items, pockets: input.pockets, goals: input.goals, salary: input.salary, usedPersonal: period.usedPersonal }),
  };
}
