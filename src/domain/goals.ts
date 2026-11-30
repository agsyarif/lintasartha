import { percent } from "./money";

/** Sisihan per bulan = ceil(max(0, target - saldo) / sisa bulan), sisa bulan minimal 1. */
export function monthlySetAside(target: number, balance: number, monthsLeft: number): number {
  return Math.ceil(Math.max(0, target - balance) / Math.max(1, monthsLeft));
}

/** Runway (bulan) = saldo grup usaha / jumlah monthly_limit kantong usaha. null jika limit total 0. */
export function runwayMonths(businessBalance: number, totalMonthlyLimit: number): number | null {
  if (totalMonthlyLimit <= 0) return null;
  return businessBalance / totalMonthlyLimit;
}

export interface TargetProgress {
  kind: "amount" | "runway";
  goalId: string;
  current: number; // rupiah (amount) atau bulan (runway)
  target: number;
  percent: number;
  reached: boolean;
}

/** Target nominal = jumlah estimate kantong pada goal / target_amount. */
export function amountProgress(goalId: string, balance: number, targetAmount: number): TargetProgress {
  return {
    kind: "amount",
    goalId,
    current: balance,
    target: targetAmount,
    percent: percent(balance, targetAmount),
    reached: balance >= targetAmount,
  };
}

/** Capaian runway = runway / target_months. Tanpa limit usaha: 0% (belum bisa dihitung). */
export function runwayProgress(goalId: string, runway: number | null, targetMonths: number): TargetProgress {
  const current = runway ?? 0;
  return {
    kind: "runway",
    goalId,
    current,
    target: targetMonths,
    percent: percent(current, targetMonths),
    reached: current >= targetMonths,
  };
}
