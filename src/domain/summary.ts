import type { MovementInfo, PocketInfo } from "./types";

export interface PeriodInput {
  pockets: readonly PocketInfo[];
  /** Full check-in sebelumnya (awal periode, tidak termasuk). */
  start: { takenAt: Date; balances: ReadonlyMap<string, number> };
  /** Full check-in ini (akhir periode, termasuk). */
  end: { takenAt: Date; balances: ReadonlyMap<string, number> };
  /** Kantong yang mulai dilacak di dalam periode: saldo opening-nya jadi saldo awal. */
  newlyTracked: readonly { pocketId: string; balance: number; takenAt: Date }[];
  movements: readonly MovementInfo[];
}

export interface PeriodSummary {
  /** Jumlah saldo awal kantong investasi (termasuk yang mulai dilacak di periode): dasar peringatan untung janggal. */
  investmentOpening: number;
  totalOpening: number;
  totalClosing: number;
  newlyTracked: number;
  income: number;
  incomePersonal: number;
  incomeBusiness: number;
  investmentDeposit: number;
  investmentWithdrawal: number;
  usedPersonal: number;
  usedBusiness: number;
  investmentGain: number;
  /** total awal + newly tracked + pemasukan - terpakai pribadi - terpakai usaha + untung/rugi - total akhir. Harus 0. */
  identityGap: number;
}

export interface PeriodFlows {
  incomePersonal: number;
  incomeBusiness: number;
  /** Uang keluar ke luar (to = null), per grup asal. Sudah terkandung di "terpakai". */
  spendingPersonal: number;
  spendingBusiness: number;
  fromBusiness: number;
  toBusiness: number;
  deposit: number;
  withdrawal: number;
  count: number;
}

/** Mengelompokkan movement (opsional dibatasi (lo, hi]) menurut jenisnya. Murni. */
export function periodFlows(
  movements: readonly MovementInfo[],
  pockets: readonly PocketInfo[],
  range?: { after?: Date; upTo?: Date },
): PeriodFlows {
  const byId = new Map(pockets.map((p) => [p.id, p]));
  const pocket = (id: string) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Kantong ${id} tidak dikenal`);
    return p;
  };
  const f: PeriodFlows = {
    incomePersonal: 0, incomeBusiness: 0, spendingPersonal: 0, spendingBusiness: 0,
    fromBusiness: 0, toBusiness: 0, deposit: 0, withdrawal: 0, count: 0,
  };
  for (const m of movements) {
    const t = m.occurredAt.getTime();
    if (range?.after && t <= range.after.getTime()) continue;
    if (range?.upTo && t > range.upTo.getTime()) continue;
    f.count += 1;
    const from = m.from ? pocket(m.from) : null;
    const to = m.to ? pocket(m.to) : null;
    if (!from && to) {
      if (to.group === "business") f.incomeBusiness += m.amount;
      else f.incomePersonal += m.amount;
    } else if (from && !to) {
      if (from.group === "business") f.spendingBusiness += m.amount;
      else f.spendingPersonal += m.amount;
    } else if (from && to) {
      const personalCash = (p: PocketInfo) => p.group === "personal" && p.kind !== "investment";
      if (from.group === "business" && to.group === "personal") f.fromBusiness += m.amount;
      if (from.group === "personal" && to.group === "business") f.toBusiness += m.amount;
      if (personalCash(from) && to.kind === "investment") f.deposit += m.amount;
      if (from.kind === "investment" && personalCash(to)) f.withdrawal += m.amount;
    }
  }
  return f;
}

const sum = (xs: Iterable<number>) => {
  let s = 0;
  for (const x of xs) s += x;
  return s;
};

/**
 * Ringkasan satu periode = (start.takenAt, end.takenAt]. `cash` = kind daily dan cash.
 *  - Terpakai pribadi = cash awal + pemasukan pribadi + dari usaha - ke usaha - setoran + penarikan - cash akhir
 *  - Terpakai usaha   = awal + pemasukan usaha + dari pribadi - ke pribadi - akhir
 *  - Untung/rugi      = akhir - awal - setoran + penarikan
 */
export function summarizePeriod(input: PeriodInput): PeriodSummary {
  const byId = new Map(input.pockets.map((p) => [p.id, p]));
  const flows = periodFlows(input.movements, input.pockets, { after: input.start.takenAt, upTo: input.end.takenAt });
  const { incomePersonal, incomeBusiness, fromBusiness, toBusiness, deposit, withdrawal } = flows;

  const opening = new Map<string, number>(); // saldo awal termasuk kantong baru
  for (const [id, b] of input.start.balances) opening.set(id, b);
  for (const n of input.newlyTracked) opening.set(n.pocketId, n.balance);
  const closing = input.end.balances;

  const pocket = (id: string) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Kantong ${id} tidak dikenal`);
    return p;
  };
  const sumWhere = (balances: ReadonlyMap<string, number>, pred: (p: PocketInfo) => boolean) =>
    sum([...balances].filter(([id]) => pred(pocket(id))).map(([, b]) => b));

  const isCash = (p: PocketInfo) => p.kind !== "investment";
  const personalCash = (p: PocketInfo) => p.group === "personal" && isCash(p);
  const business = (p: PocketInfo) => p.group === "business";
  const investment = (p: PocketInfo) => p.kind === "investment";

  const usedPersonal =
    sumWhere(opening, personalCash) + incomePersonal + fromBusiness - toBusiness - deposit + withdrawal -
    sumWhere(closing, personalCash);
  const usedBusiness =
    sumWhere(opening, business) + incomeBusiness + toBusiness - fromBusiness - sumWhere(closing, business);
  const investmentGain =
    sumWhere(closing, investment) - sumWhere(opening, investment) - deposit + withdrawal;

  const newlyTracked = sum(input.newlyTracked.map((n) => n.balance));
  const totalOpening = sum([...input.start.balances.values()]);
  const totalClosing = sum(closing.values());
  const income = incomePersonal + incomeBusiness;

  return {
    investmentOpening: sumWhere(opening, investment),
    totalOpening,
    totalClosing,
    newlyTracked,
    income,
    incomePersonal,
    incomeBusiness,
    investmentDeposit: deposit,
    investmentWithdrawal: withdrawal,
    usedPersonal,
    usedBusiness,
    investmentGain,
    identityGap: totalOpening + newlyTracked + income - usedPersonal - usedBusiness + investmentGain - totalClosing,
  };
}
