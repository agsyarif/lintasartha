import { freelanceSplit, topUp } from "./allocation";
import { percent } from "./money";
import type { PocketInfo } from "./types";

export type Step = 1 | 2;

/** Baris template (allocation_rules). amount null = top-up sampai monthly_limit tujuan. */
export interface RuleInfo {
  id: string;
  step: Step;
  fromId: string;
  toId: string;
  amount: number | null;
  isTopup: boolean;
  sortOrder: number;
}

/** Rencana satu periode (allocation_items). `ticked` = ada movement yang menunjuk item ini. */
export interface ItemInfo {
  id: string;
  ruleId: string | null;
  step: Step;
  fromId: string;
  toId: string;
  amount: number;
  sortOrder: number;
  ticked: boolean;
}

export interface NewItem {
  ruleId: string;
  step: Step;
  fromId: string;
  toId: string;
  amount: number;
  sortOrder: number;
}

export type SkipReason = "INACTIVE_POCKET" | "NO_LIMIT" | "FULL";

/**
 * "Create from template": item satu periode dari template. Item top-up dihitung SAAT ITU:
 * max(0, monthly_limit - estimate kantong tujuan); bila 0 item tidak dibuat ("FULL").
 * Template yang kantongnya sudah diarsipkan atau top-up tanpa monthly_limit dilewati dengan alasan.
 */
export function itemsFromTemplate(args: {
  rules: readonly RuleInfo[];
  pockets: readonly PocketInfo[];
  estimates: ReadonlyMap<string, number>;
}): { items: NewItem[]; skipped: { ruleId: string; reason: SkipReason }[] } {
  const byId = new Map(args.pockets.map((p) => [p.id, p]));
  const items: NewItem[] = [];
  const skipped: { ruleId: string; reason: SkipReason }[] = [];
  const ordered = [...args.rules].sort((a, b) => a.step - b.step || a.sortOrder - b.sortOrder);

  for (const r of ordered) {
    const from = byId.get(r.fromId);
    const to = byId.get(r.toId);
    if (!from || !to || from.archived || to.archived) {
      skipped.push({ ruleId: r.id, reason: "INACTIVE_POCKET" });
      continue;
    }
    let amount: number;
    if (r.isTopup) {
      if (to.monthlyLimit === null) {
        skipped.push({ ruleId: r.id, reason: "NO_LIMIT" });
        continue;
      }
      amount = topUp(to.monthlyLimit, args.estimates.get(to.id) ?? 0);
      if (amount === 0) {
        skipped.push({ ruleId: r.id, reason: "FULL" });
        continue;
      }
    } else {
      amount = r.amount ?? 0;
      if (amount <= 0) continue;
    }
    items.push({ ruleId: r.id, step: r.step, fromId: r.fromId, toId: r.toId, amount, sortOrder: r.sortOrder });
  }
  return { items, skipped };
}

export type Verdict = { ok: true } | { ok: false; reason: string };
const no = (reason: string): Verdict => ({ ok: false, reason });

/** Aturan 6: step 2 terkunci sampai SEMUA item step 1 tercentang. */
export function isStep2Locked(items: readonly ItemInfo[]): boolean {
  return items.some((i) => i.step === 1 && !i.ticked);
}

export function canTick(item: ItemInfo, items: readonly ItemInfo[]): Verdict {
  if (item.ticked) return no("This item is already ticked.");
  if (item.step === 2 && isStep2Locked(items)) return no("Tick step 1 first.");
  return { ok: true };
}

/** Aturan 6: step 1 tidak bisa dibatalkan selama ada item step 2 yang tercentang. */
export function canUntick(item: ItemInfo, items: readonly ItemInfo[]): Verdict {
  if (!item.ticked) return no("This item is not ticked.");
  if (item.step === 1 && items.some((i) => i.step === 2 && i.ticked)) {
    return no("Untick the items in step 2 first.");
  }
  return { ok: true };
}

/** Aturan 5: item yang tercentang tidak bisa diubah nominalnya (maupun dihapus). */
export function canEdit(item: ItemInfo): Verdict {
  return item.ticked ? no("Already ticked. Untick it first to edit.") : { ok: true };
}

export interface AllocationSummary {
  step1Total: number;
  step2Total: number;
  /** Jumlah step 2 yang sudah tercentang, dan seluruh step 2: "Moved X of Y". */
  moved: number;
  planned: number;
  percentMoved: number;
  /** Sisa di kantong transit setelah dibagi: total step 1 - total step 2 (negatif = terlalu besar). */
  leftInTransit: number;
  /** Gaji - total step 2: sisa untuk kebutuhan. null bila gaji belum dikonfirmasi. */
  leftForNeeds: number | null;
}

export function allocationSummary(items: readonly ItemInfo[], salary: number | null): AllocationSummary {
  const sum = (xs: readonly ItemInfo[]) => xs.reduce((s, i) => s + i.amount, 0);
  const step1 = items.filter((i) => i.step === 1);
  const step2 = items.filter((i) => i.step === 2);
  const planned = sum(step2);
  const moved = sum(step2.filter((i) => i.ticked));
  return {
    step1Total: sum(step1),
    step2Total: planned,
    moved,
    planned,
    percentMoved: percent(moved, planned),
    leftInTransit: sum(step1) - planned,
    leftForNeeds: salary === null ? null : salary - planned,
  };
}

export type Warning =
  | { kind: "OVER_TRANSIT"; step1Total: number; step2Total: number }
  | { kind: "OVER_LIMIT"; pocketId: string; amount: number; limit: number };

/** Peringatan (tidak memblokir): total step 2 > step 1, atau item ke kantong melebihi monthly_limit-nya. */
export function allocationWarnings(items: readonly ItemInfo[], pockets: readonly PocketInfo[]): Warning[] {
  const out: Warning[] = [];
  const s = allocationSummary(items, null);
  if (s.step1Total > 0 && s.step2Total > s.step1Total) {
    out.push({ kind: "OVER_TRANSIT", step1Total: s.step1Total, step2Total: s.step2Total });
  }
  const byId = new Map(pockets.map((p) => [p.id, p]));
  for (const i of items) {
    const limit = byId.get(i.toId)?.monthlyLimit;
    if (limit && i.amount > limit) out.push({ kind: "OVER_LIMIT", pocketId: i.toId, amount: i.amount, limit });
  }
  return out;
}

export interface FreelanceSuggestion {
  key: "reserve" | "self" | "emergency";
  fromId: string;
  toId: string;
  amount: number;
}

/**
 * Pemasukan freelance, saran sampai tiga transfer (masing-masing dicentang sendiri, tidak disimpan
 * sebagai item alokasi):
 *  a. Freelance -> cadangan (SaaS): min(pemasukan, max(0, target_months x limit - saldo cadangan))
 *  b. Freelance -> Main (bayar diri sendiri): sisanya
 *  c. Main -> dana darurat (opsional): `emergencyAmount`, tidak boleh lebih dari bagian b
 * Usaha langsung ke investasi DITOLAK database, jadi dana darurat selalu lewat Main (c).
 */
export function freelanceSuggestions(args: {
  income: number;
  freelanceId: string;
  reserve: { id: string; balance: number; monthlyLimit: number; targetMonths: number };
  selfId: string;
  emergency?: { id: string; amount: number };
}): { suggestions: FreelanceSuggestion[]; emergencyTooLarge: boolean } {
  const split = freelanceSplit({
    income: args.income,
    targetMonths: args.reserve.targetMonths,
    monthlyLimit: args.reserve.monthlyLimit,
    saasBalance: args.reserve.balance,
  });
  const suggestions: FreelanceSuggestion[] = [];
  if (split.toSaas > 0) suggestions.push({ key: "reserve", fromId: args.freelanceId, toId: args.reserve.id, amount: split.toSaas });
  if (split.toSelf > 0) suggestions.push({ key: "self", fromId: args.freelanceId, toId: args.selfId, amount: split.toSelf });
  const e = args.emergency;
  const emergencyTooLarge = !!e && e.amount > split.toSelf;
  if (e && e.amount > 0 && !emergencyTooLarge) {
    suggestions.push({ key: "emergency", fromId: args.selfId, toId: e.id, amount: e.amount });
  }
  return { suggestions, emergencyTooLarge };
}
