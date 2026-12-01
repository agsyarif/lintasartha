import { daysBetween, nextPayday } from "./dates";

/** Top-up = max(0, limit - estimate kantong tujuan). 0 berarti item tidak dibuat. */
export function topUp(monthlyLimit: number, estimate: number): number {
  return Math.max(0, monthlyLimit - estimate);
}

/**
 * Pemasukan freelance: ke SaaS = min(pemasukan, max(0, targetMonths x limit - saldo SaaS));
 * sisanya bayar diri sendiri.
 */
export function freelanceSplit(args: {
  income: number;
  targetMonths: number;
  monthlyLimit: number;
  saasBalance: number;
}): { toSaas: number; toSelf: number } {
  const room = Math.max(0, args.targetMonths * args.monthlyLimit - args.saasBalance);
  const toSaas = Math.min(args.income, room);
  return { toSaas, toSelf: args.income - toSaas };
}

/**
 * Daily budget = floor(max(0, estimate daily - alokasi belum dicentang dari daily ke non-daily)
 * / hari sampai gajian berikutnya). Hari selalu >= 1 karena gajian berikutnya > today.
 */
export function dailyBudget(args: {
  dailyEstimate: number;
  pendingAllocation: number;
  today: string;
  paydayDay: number;
}): { days: number; perDay: number } {
  const days = daysBetween(args.today, nextPayday(args.today, args.paydayDay));
  const free = Math.max(0, args.dailyEstimate - args.pendingAllocation);
  return { days, perDay: Math.floor(free / days) };
}

/**
 * Quick update: "bisa dipakai per hari" dari saldo semua kantong daily.
 * `available` bisa negatif (alokasi yang belum dipindah lebih besar dari saldo): `short` = true.
 */
export function quickUpdateBudget(args: {
  dailyTotal: number;
  pendingAllocation: number;
  today: string;
  paydayDay: number;
}): { days: number; perDay: number; available: number; short: boolean } {
  const days = daysBetween(args.today, nextPayday(args.today, args.paydayDay));
  const available = args.dailyTotal - args.pendingAllocation;
  return { days, perDay: Math.floor(Math.max(0, available) / days), available, short: available < 0 };
}
