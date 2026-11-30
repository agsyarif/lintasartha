import { percent } from "./money";
import type { GoalInfo, PocketInfo } from "./types";

export type HomeColumn = "business" | "committed" | "personal";

/** Diperiksa berurutan: grup business = Business; goal committed = Committed; sisanya Personal. */
export function homeColumn(pocket: PocketInfo, goal: GoalInfo): HomeColumn {
  if (pocket.group === "business") return "business";
  if (goal.isCommitted) return "committed";
  return "personal";
}

export interface HomeInput {
  pockets: readonly PocketInfo[];
  goals: readonly GoalInfo[];
  /** pocketId -> estimate (hanya kantong aktif). */
  estimates: ReadonlyMap<string, number>;
}

export interface Slice {
  key: string;
  label: string;
  amount: number;
  percent: number;
}

export interface HomeTotals {
  total: number;
  columns: Record<HomeColumn, number>;
  byGoal: Slice[];
  byAccount: Slice[];
}

function toSlices(sums: Map<string, { label: string; amount: number }>, total: number): Slice[] {
  return [...sums.entries()]
    .map(([key, v]) => ({ key, label: v.label, amount: v.amount, percent: percent(v.amount, total) }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
}

/** Total, tiga kolom, dan dua irisan donut (By goal / By account). Urut dari terbesar. */
export function homeTotals({ pockets, goals, estimates }: HomeInput): HomeTotals {
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const columns: Record<HomeColumn, number> = { personal: 0, committed: 0, business: 0 };
  const goalSums = new Map<string, { label: string; amount: number }>();
  const accountSums = new Map<string, { label: string; amount: number }>();
  let total = 0;

  for (const p of pockets) {
    const est = estimates.get(p.id);
    if (est === undefined || p.archived) continue;
    const goal = goalById.get(p.goalId);
    if (!goal) throw new Error(`Goal ${p.goalId} tidak ditemukan untuk kantong ${p.id}`);
    total += est;
    columns[homeColumn(p, goal)] += est;
    const g = goalSums.get(goal.id) ?? { label: goal.name, amount: 0 };
    g.amount += est;
    goalSums.set(goal.id, g);
    const a = accountSums.get(p.platform) ?? { label: p.platform, amount: 0 };
    a.amount += est;
    accountSums.set(p.platform, a);
  }

  return { total, columns, byGoal: toSlices(goalSums, total), byAccount: toSlices(accountSums, total) };
}
