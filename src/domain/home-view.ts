import { dailyBudget } from "./allocation";
import { amountProgress, runwayMonths, runwayProgress, type TargetProgress } from "./goals";
import { totalChange, totalOf, type FullCheckinTotal } from "./estimate";
import { homeColumn, homeTotals, type HomeColumn, type Slice } from "./home";
import { trend, type TrendPoint } from "./trend";
import type { GoalInfo, PocketInfo } from "./types";

export interface TargetItem extends TargetProgress {
  name: string;
  column: HomeColumn;
  /** Runway tanpa monthly_limit usaha: belum bisa dihitung. */
  needsLimit: boolean;
}

export interface HomeView {
  /** Belum ada kantong aktif: tampilkan ajakan membuat kantong pertama. */
  isEmpty: boolean;
  total: number;
  verifiedAt: Date | null;
  /** Ada movement atau quick update sesudah full check-in terakhir. */
  isEstimated: boolean;
  change: { delta: number; baselineAt: Date } | null;
  columns: Record<HomeColumn, number>;
  byGoal: Slice[];
  byAccount: Slice[];
  targets: TargetItem[];
  reachedCount: number;
  trend: TrendPoint[];
  /** Daily budget (fase 2); null bila masukan `budget` tidak diberikan atau belum ada kantong daily. */
  budget: { perDay: number; days: number; dailyEstimate: number; pendingAllocation: number } | null;
}

export interface HomeViewInput {
  pockets: readonly PocketInfo[];
  goals: readonly GoalInfo[];
  /** pocketId -> estimate (kantong aktif saja). */
  estimates: ReadonlyMap<string, number>;
  /** Full check-in urut menaik menurut takenAt. */
  fulls: readonly FullCheckinTotal[];
  hasActivityAfterLastFull: boolean;
  timeZone: string;
  /** Untuk Daily budget: hari ini (menurut zona waktu user), tanggal gajian, alokasi daily -> non-daily yang belum dicentang. */
  budget?: { today: string; paydayDay: number; pendingAllocation: number };
}

/** Semua angka layar Home dari data mentah. Murni: tidak membaca DB maupun jam sistem. */
export function buildHomeView(input: HomeViewInput): HomeView {
  const { pockets, goals, estimates, fulls } = input;
  const active = pockets.filter((p) => !p.archived);
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const home = homeTotals({ pockets, goals, estimates });
  const total = totalOf(estimates);
  const lastFull = fulls[fulls.length - 1] ?? null;
  const isEstimated = lastFull !== null && input.hasActivityAfterLastFull;

  const change = totalChange({
    currentTotal: total,
    fulls,
    hasActivityAfterLastFull: input.hasActivityAfterLastFull,
  });

  const goalBalance = (goalId: string) =>
    active.filter((p) => p.goalId === goalId).reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0);

  // Runway: saldo grup usaha / jumlah monthly_limit kantong usaha.
  const business = active.filter((p) => p.group === "business");
  const businessBalance = business.reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0);
  const businessLimits = business.reduce((s, p) => s + (p.monthlyLimit ?? 0), 0);
  const runway = runwayMonths(businessBalance, businessLimits);

  const targets: TargetItem[] = [];
  for (const g of goals) {
    // Warna/kolom item target mengikuti kolom Home dari kantong pertama goal itu.
    const first = active.find((p) => p.goalId === g.id);
    const column: HomeColumn = first ? homeColumn(first, goalById.get(g.id)!) : g.isCommitted ? "committed" : "personal";
    if (g.targetAmount !== null) {
      targets.push({ ...amountProgress(g.id, goalBalance(g.id), g.targetAmount), name: g.name, column, needsLimit: false });
    } else if (g.targetMonths !== null) {
      targets.push({
        ...runwayProgress(g.id, runway, g.targetMonths),
        name: g.name,
        column: "business",
        needsLimit: runway === null,
      });
    }
  }

  const daily = active.filter((p) => p.kind === "daily");
  let budget: HomeView["budget"] = null;
  if (input.budget && daily.length > 0) {
    const dailyEstimate = daily.reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0);
    const b = dailyBudget({ dailyEstimate, pendingAllocation: input.budget.pendingAllocation, today: input.budget.today, paydayDay: input.budget.paydayDay });
    budget = { perDay: b.perDay, days: b.days, dailyEstimate, pendingAllocation: input.budget.pendingAllocation };
  }

  return {
    isEmpty: active.length === 0,
    total,
    verifiedAt: lastFull?.takenAt ?? null,
    isEstimated,
    change: change ? { delta: change.delta, baselineAt: change.baseline.takenAt } : null,
    columns: home.columns,
    byGoal: home.byGoal,
    byAccount: home.byAccount,
    targets,
    reachedCount: targets.filter((t) => t.reached).length,
    trend: trend(fulls, input.timeZone, 6),
    budget,
  };
}
