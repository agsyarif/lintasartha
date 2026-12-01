import { sql } from "drizzle-orm";
import { toRupiah, type MovementInfo } from "@/domain";
import type { Tx } from "../db/with-user";

export interface BalanceTimes {
  /** Saldo terakhir kantong ini diketik. */
  latest: Date;
  /** Saldo pertama (opening) kantong ini. */
  first: Date;
}

/** pocketId -> waktu saldo terakhir dan pertama (dasar aturan 1 dan 2). */
export async function loadBalanceTimes(tx: Tx): Promise<Map<string, BalanceTimes>> {
  const res = await tx.execute(sql`
    select b.pocket_id::text as pocket_id, max(c.taken_at) as latest, min(c.taken_at) as first
    from public.balances b
    join public.checkins c on c.id = b.checkin_id and c.user_id = b.user_id
    group by b.pocket_id`);
  return new Map(
    (res.rows as { pocket_id: string; latest: Date; first: Date }[]).map((r) => [
      r.pocket_id,
      { latest: new Date(r.latest), first: new Date(r.first) },
    ]),
  );
}

export interface MovementRow {
  id: string;
  fromId: string | null;
  toId: string | null;
  amount: number;
  incomeSource: string | null;
  occurredAt: Date;
  note: string | null;
}

export async function loadRecentMovements(tx: Tx, limit = 10): Promise<MovementRow[]> {
  const res = await tx.execute(sql`
    select id::text as id, from_pocket_id::text as from_id, to_pocket_id::text as to_id,
           amount::text as amount, income_source, occurred_at, note
    from public.movements
    order by occurred_at desc, created_at desc
    limit ${limit}`);
  return (
    res.rows as {
      id: string; from_id: string | null; to_id: string | null; amount: string;
      income_source: string | null; occurred_at: Date; note: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    fromId: r.from_id,
    toId: r.to_id,
    amount: toRupiah(r.amount),
    incomeSource: r.income_source,
    occurredAt: new Date(r.occurred_at),
    note: r.note,
  }));
}

/**
 * Alokasi periode ini yang belum dicentang, dari kantong daily ke non-daily
 * ("belum dipindah"): dikurangkan dari saldo daily untuk daily budget.
 * `period` = "YYYY-MM". Item dianggap tercentang bila ada movement yang menunjuknya.
 */
export async function loadPendingDailyAllocation(tx: Tx, period: string): Promise<number> {
  const res = await tx.execute(sql`
    select coalesce(sum(i.amount), 0)::text as total
    from public.allocation_items i
    join public.pockets f on f.id = i.from_pocket_id and f.user_id = i.user_id
    join public.pockets t on t.id = i.to_pocket_id and t.user_id = i.user_id
    where i.period = ${`${period}-01`}::date
      and f.kind = 'daily' and t.kind <> 'daily'
      and not exists (select 1 from public.movements m where m.allocation_item_id = i.id)`);
  return toRupiah((res.rows[0] as { total: string }).total);
}

/** Jam database (jam yang sama dengan checkins.taken_at dan movements.occurred_at). */
export async function dbNow(tx: Tx): Promise<Date> {
  const res = await tx.execute(sql`select now() as now`);
  return new Date((res.rows[0] as { now: Date }).now);
}

/** Movement dengan occurred_at di (after, upTo]: dasar ringkasan periode dan "arus uang" di check-in. */
export async function loadMovementsBetween(tx: Tx, after: Date, upTo: Date): Promise<MovementInfo[]> {
  const res = await tx.execute(sql`
    select from_pocket_id::text as from_id, to_pocket_id::text as to_id, amount::text as amount, occurred_at
    from public.movements
    where occurred_at > ${after.toISOString()}::timestamptz and occurred_at <= ${upTo.toISOString()}::timestamptz
    order by occurred_at, created_at`);
  return (res.rows as { from_id: string | null; to_id: string | null; amount: string; occurred_at: Date }[]).map((r) => ({
    from: r.from_id,
    to: r.to_id,
    amount: toRupiah(r.amount),
    occurredAt: new Date(r.occurred_at),
  }));
}
