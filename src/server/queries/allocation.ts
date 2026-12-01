import { sql } from "drizzle-orm";
import { periodWindow, toRupiah, type ItemInfo, type RuleInfo } from "@/domain";
import type { Tx } from "../db/with-user";

export interface ItemRow extends ItemInfo {
  period: string; // "YYYY-MM"
  movementId: string | null;
}

export async function loadRules(tx: Tx): Promise<RuleInfo[]> {
  const res = await tx.execute(sql`
    select id::text as id, step, from_pocket_id::text as from_id, to_pocket_id::text as to_id,
           amount::text as amount, is_topup, sort_order
    from public.allocation_rules order by step, sort_order, id`);
  return (res.rows as { id: string; step: 1 | 2; from_id: string; to_id: string; amount: string | null; is_topup: boolean; sort_order: number }[]).map(
    (r) => ({
      id: r.id, step: r.step, fromId: r.from_id, toId: r.to_id,
      amount: r.amount === null ? null : toRupiah(r.amount), isTopup: r.is_topup, sortOrder: r.sort_order,
    }),
  );
}

type RawItem = {
  id: string; rule_id: string | null; step: 1 | 2; from_id: string; to_id: string;
  amount: string; sort_order: number; period: string; movement_id: string | null;
};
const mapItem = (r: RawItem): ItemRow => ({
  id: r.id, ruleId: r.rule_id, step: r.step, fromId: r.from_id, toId: r.to_id, amount: toRupiah(r.amount),
  sortOrder: r.sort_order, ticked: r.movement_id !== null, period: r.period.slice(0, 7), movementId: r.movement_id,
});

const ITEM_SELECT = sql`
  select i.id::text as id, i.rule_id::text as rule_id, i.step, i.from_pocket_id::text as from_id,
         i.to_pocket_id::text as to_id, i.amount::text as amount, i.sort_order,
         to_char(i.period, 'YYYY-MM-DD') as period, m.id::text as movement_id
  from public.allocation_items i
  left join public.movements m on m.allocation_item_id = i.id and m.user_id = i.user_id`;

/** Item satu periode ("YYYY-MM"): step 1 dulu, lalu urutan rencana. */
export async function loadItems(tx: Tx, period: string): Promise<ItemRow[]> {
  const res = await tx.execute(sql`${ITEM_SELECT} where i.period = ${`${period}-01`}::date order by i.step, i.sort_order, i.id`);
  return (res.rows as RawItem[]).map(mapItem);
}

export async function loadItem(tx: Tx, id: string): Promise<ItemRow | null> {
  const res = await tx.execute(sql`${ITEM_SELECT} where i.id = ${id}::uuid`);
  const row = res.rows[0] as RawItem | undefined;
  return row ? mapItem(row) : null;
}

/** Gaji yang sudah masuk pada jendela periode (menurut zona waktu user). Bisa dari /transfer atau konfirmasi gaji. */
export async function loadSalaryInPeriod(
  tx: Tx,
  period: string,
  paydayDay: number,
  timezone: string,
): Promise<{ amount: number; toId: string | null }> {
  const { start, end } = periodWindow(period, paydayDay);
  const res = await tx.execute(sql`
    select coalesce(sum(amount), 0)::text as total,
           (array_agg(to_pocket_id::text order by occurred_at))[1] as to_id
    from public.movements
    where income_source = 'salary'
      and occurred_at >= (${start}::date)::timestamp at time zone ${timezone}
      and occurred_at <  (${end}::date)::timestamp at time zone ${timezone}`);
  const row = res.rows[0] as { total: string; to_id: string | null };
  return { amount: toRupiah(row.total), toId: row.to_id };
}
