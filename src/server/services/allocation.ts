import { and, eq, sql } from "drizzle-orm";
import {
  allocationPeriod, canEdit, canTick, canUntick, classifyTransfer, freelanceSuggestions, itemsFromTemplate,
  localDate, topUp, type FreelanceSuggestion, type SkipReason,
} from "@/domain";
import { allocationItems, allocationRules } from "../db/schema";
import type { Tx } from "../db/with-user";
import { loadItem, loadItems, loadRules, loadSalaryInPeriod, type ItemRow } from "../queries/allocation";
import { loadPortfolio, loadSettings } from "../queries/portfolio";
import type { AddItemInput, FreelanceInput } from "../validation";
import { pgCode, ServiceError } from "./errors";
import { recordMovement } from "./movements";

export interface PeriodContext {
  period: string; // "YYYY-MM"
  paydayDay: number;
  timezone: string;
  today: string; // "YYYY-MM-DD"
}

/** Periode alokasi sekarang, dihitung dari jam DATABASE (satu jam dengan check-in dan movement). */
export async function getPeriodContext(tx: Tx): Promise<PeriodContext> {
  const settings = await loadSettings(tx);
  const res = await tx.execute(sql`select now() as now`);
  const today = localDate(new Date((res.rows[0] as { now: Date }).now), settings.timezone);
  return { period: allocationPeriod(today, settings.paydayDay), paydayDay: settings.paydayDay, timezone: settings.timezone, today };
}

const duplicate = (err: unknown): never => {
  if (pgCode(err) === "23505") throw new ServiceError("DUPLICATE", "That transfer is already in the plan.");
  throw err;
};

async function nextSortOrder(tx: Tx, table: "rules" | "items", period?: string): Promise<number> {
  const res =
    table === "rules"
      ? await tx.execute(sql`select coalesce(max(sort_order) + 1, 0)::int as n from public.allocation_rules`)
      : await tx.execute(sql`select coalesce(max(sort_order) + 1, 0)::int as n from public.allocation_items where period = ${`${period}-01`}::date`);
  return (res.rows[0] as { n: number }).n;
}

/** 1. Konfirmasi gaji: pemasukan `salary` ke kantong daily pilihan. Satu kali per periode. */
export async function confirmSalary(tx: Tx, input: { amount: number; toId: string; alreadyIncluded?: boolean }) {
  const ctx = await getPeriodContext(tx);
  const existing = await loadSalaryInPeriod(tx, ctx.period, ctx.paydayDay, ctx.timezone);
  if (existing.amount > 0) throw new ServiceError("DUPLICATE", "Salary for this month is already confirmed.");

  const { pockets } = await loadPortfolio(tx);
  const to = pockets.find((p) => p.id === input.toId);
  if (!to) throw new ServiceError("NOT_FOUND", "Pocket not found.");
  if (to.kind !== "daily" || to.group !== "personal") {
    throw new ServiceError("INVALID", "Choose a personal daily pocket for your salary.", "toId");
  }
  return recordMovement(tx, {
    amount: input.amount, from: null, to: input.toId, incomeSource: "salary",
    alreadyIncluded: input.alreadyIncluded, note: undefined, allocationItemId: undefined, occurredAt: undefined,
  });
}

/** 2. "Create from template": hanya bila periode ini belum punya item. Top-up dihitung saat ini. */
export async function createFromTemplate(tx: Tx): Promise<{ created: number; skipped: { ruleId: string; reason: SkipReason }[] }> {
  const ctx = await getPeriodContext(tx);
  if ((await loadItems(tx, ctx.period)).length > 0) {
    throw new ServiceError("INVALID", "This month already has a plan.");
  }
  const rules = await loadRules(tx);
  if (rules.length === 0) {
    throw new ServiceError("INVALID", 'There is no template yet. Add items with "Also template" in Edit plan.');
  }
  const portfolio = await loadPortfolio(tx);
  const { items, skipped } = itemsFromTemplate({ rules, pockets: portfolio.pockets, estimates: portfolio.estimates });
  for (const [index, it] of items.entries()) {
    await tx.insert(allocationItems).values({
      period: `${ctx.period}-01`, ruleId: it.ruleId, step: it.step,
      fromPocketId: it.fromId, toPocketId: it.toId, amount: it.amount, sortOrder: index,
    });
  }
  return { created: items.length, skipped };
}

/** 4. Tambah item: "This month only" atau "Also template". */
export async function addItem(tx: Tx, input: AddItemInput): Promise<string> {
  const ctx = await getPeriodContext(tx);
  const portfolio = await loadPortfolio(tx);
  const from = portfolio.pockets.find((p) => p.id === input.fromId) ?? null;
  const to = portfolio.pockets.find((p) => p.id === input.toId) ?? null;
  if (!from || !to) throw new ServiceError("NOT_FOUND", "Pocket not found.");
  const verdict = classifyTransfer(from, to);
  if (!verdict.valid) throw new ServiceError("NOT_ALLOWED", verdict.explain);

  let amount: number;
  if (input.topup) {
    if (to.monthlyLimit === null) throw new ServiceError("INVALID", "Set a monthly limit on that pocket first.", "to");
    amount = topUp(to.monthlyLimit, portfolio.estimates.get(to.id) ?? 0);
    if (amount === 0) throw new ServiceError("INVALID", "That pocket is already at its monthly limit.", "to");
  } else {
    amount = input.amount!;
  }

  try {
    let ruleId: string | null = null;
    if (input.scope === "template") {
      const [rule] = await tx
        .insert(allocationRules)
        .values({
          step: input.step, fromPocketId: input.fromId, toPocketId: input.toId,
          amount: input.topup ? null : amount, isTopup: input.topup, sortOrder: await nextSortOrder(tx, "rules"),
        })
        .returning({ id: allocationRules.id });
      ruleId = rule.id;
    }
    const [item] = await tx
      .insert(allocationItems)
      .values({
        period: `${ctx.period}-01`, ruleId, step: input.step, fromPocketId: input.fromId, toPocketId: input.toId,
        amount, sortOrder: await nextSortOrder(tx, "items", ctx.period),
      })
      .returning({ id: allocationItems.id });
    return item.id;
  } catch (err) {
    return duplicate(err);
  }
}

/** 4. Ubah nominal. Aturan 5: item tercentang tidak bisa diubah. */
export async function updateItem(tx: Tx, id: string, input: { amount: number; scope: "month" | "template" }): Promise<void> {
  const item = await requireItem(tx, id);
  const can = canEdit(item);
  if (!can.ok) throw new ServiceError("LOCKED", can.reason);

  if (input.scope === "template") {
    const rule = item.ruleId ? (await loadRules(tx)).find((r) => r.id === item.ruleId) : undefined;
    if (rule?.isTopup) {
      throw new ServiceError("INVALID", "A top-up item follows the monthly limit. Change it for this month only, or remove it from the template.");
    }
    if (rule) {
      await tx.update(allocationRules).set({ amount: input.amount }).where(eq(allocationRules.id, rule.id));
    } else {
      try {
        await tx.insert(allocationRules).values({
          step: item.step, fromPocketId: item.fromId, toPocketId: item.toId,
          amount: input.amount, isTopup: false, sortOrder: await nextSortOrder(tx, "rules"),
        });
      } catch (err) {
        duplicate(err);
      }
    }
  }
  await tx.update(allocationItems).set({ amount: input.amount }).where(eq(allocationItems.id, id));
}

/** 4. Hapus item (belum tercentang). "Also template" menghapus barisnya dari template juga. */
export async function deleteItem(tx: Tx, id: string, scope: "month" | "template"): Promise<void> {
  const item = await requireItem(tx, id);
  const can = canEdit(item);
  if (!can.ok) throw new ServiceError("LOCKED", can.reason);

  await tx.delete(allocationItems).where(eq(allocationItems.id, id));
  if (scope === "template") {
    // aturan template mana pun untuk pasangan kantong yang sama (item bulan ini mungkin tidak terhubung)
    await tx
      .delete(allocationRules)
      .where(and(eq(allocationRules.fromPocketId, item.fromId), eq(allocationRules.toPocketId, item.toId)));
  }
}

/**
 * 3. Centang = membuat movement. Aturan 6: step 2 terkunci sampai semua step 1 tercentang.
 * `amount` (dari /transfer "Yes, tick the item") mengubah nominal item sebelum dicentang (aturan 5 mengizinkan
 * karena item belum tercentang).
 */
export async function tickItem(tx: Tx, id: string, opts: { amount?: number; alreadyIncluded?: boolean } = {}) {
  const item = await requireItem(tx, id);
  const siblings = await loadItems(tx, item.period);
  const can = canTick(item, siblings);
  if (!can.ok) throw new ServiceError(item.ticked ? "DUPLICATE" : "LOCKED", can.reason);

  let amount = item.amount;
  if (opts.amount !== undefined && opts.amount !== item.amount) {
    await tx.update(allocationItems).set({ amount: opts.amount }).where(eq(allocationItems.id, id));
    amount = opts.amount;
  }
  return recordMovement(
    tx,
    { amount, from: item.fromId, to: item.toId, incomeSource: undefined, alreadyIncluded: opts.alreadyIncluded, note: undefined, allocationItemId: undefined, occurredAt: undefined },
    undefined,
    { allocationItemId: id },
  );
}

/** 5. Batal centang menghapus movement-nya (uang asli tidak berpindah). Aturan 6: step 1 terakhir. */
export async function untickItem(tx: Tx, id: string): Promise<void> {
  const item = await requireItem(tx, id);
  const siblings = await loadItems(tx, item.period);
  const can = canUntick(item, siblings);
  if (!can.ok) throw new ServiceError(item.ticked ? "LOCKED" : "INVALID", can.reason);
  const res = await tx.execute(sql`delete from public.movements where allocation_item_id = ${id}::uuid returning id`);
  if (res.rows.length !== 1) throw new ServiceError("NOT_FOUND", "Nothing to untick.");
}

async function requireItem(tx: Tx, id: string): Promise<ItemRow> {
  const item = await loadItem(tx, id);
  if (!item) throw new ServiceError("NOT_FOUND", "Plan item not found.");
  return item;
}

export interface FreelanceResult {
  suggestions: FreelanceSuggestion[];
  emergencyTooLarge: boolean;
  reserveTargetMonths: number;
}

/**
 * Freelance: catat pemasukan ke kantong freelance (usaha), lalu hitung saran transfer.
 * Saran TIDAK disimpan sebagai item alokasi; tiap transfer dicentang (dicatat) sendiri.
 */
export async function recordFreelance(tx: Tx, input: FreelanceInput): Promise<FreelanceResult> {
  const portfolio = await loadPortfolio(tx);
  const get = (id: string) => portfolio.pockets.find((p) => p.id === id && !p.archived);
  const freelance = get(input.freelanceId);
  const reserve = get(input.reserveId);
  const self = get(input.selfId);
  const emergency = input.emergencyId ? get(input.emergencyId) : undefined;
  if (!freelance || !reserve || !self || (input.emergencyId && !emergency)) {
    throw new ServiceError("NOT_FOUND", "Pocket not found.");
  }
  if (freelance.group !== "business" || freelance.kind === "investment") {
    throw new ServiceError("INVALID", "Freelance income goes to a business pocket.", "freelanceId");
  }
  if (reserve.group !== "business" || reserve.monthlyLimit === null) {
    throw new ServiceError("INVALID", "The reserve is a business pocket with a monthly limit.", "reserveId");
  }
  if (self.group !== "personal" || self.kind !== "daily") {
    throw new ServiceError("INVALID", "Pay yourself into a personal daily pocket.", "selfId");
  }
  if (emergency && emergency.group !== "personal") {
    throw new ServiceError("INVALID", "The emergency fund pocket must be personal.", "emergencyId");
  }

  await recordMovement(tx, {
    amount: input.amount, from: null, to: freelance.id, incomeSource: "freelance",
    alreadyIncluded: input.alreadyIncluded, note: undefined, allocationItemId: undefined, occurredAt: undefined,
  });

  const goal = portfolio.goals.find((g) => g.id === reserve.goalId);
  const targetMonths = goal?.targetMonths ?? 0;
  const result = freelanceSuggestions({
    income: input.amount,
    freelanceId: freelance.id,
    reserve: { id: reserve.id, balance: portfolio.estimates.get(reserve.id) ?? 0, monthlyLimit: reserve.monthlyLimit, targetMonths },
    selfId: self.id,
    emergency: emergency && input.emergencyAmount ? { id: emergency.id, amount: input.emergencyAmount } : undefined,
  });
  return { ...result, reserveTargetMonths: targetMonths };
}
