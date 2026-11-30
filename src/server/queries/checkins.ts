import { sql } from "drizzle-orm";
import { toRupiah } from "@/domain";
import type { Tx } from "../db/with-user";

export interface CheckinSummaryRow {
  id: string;
  takenAt: Date;
  total: number;
}

export interface CheckinDetail {
  id: string;
  kind: "opening" | "full" | "quick";
  takenAt: Date;
  balances: Map<string, number>;
}

type Row = { pocket_id: string; balance: string };
const toMap = (rows: Row[]) => new Map(rows.map((r) => [r.pocket_id, toRupiah(r.balance)]));

/** Full check-in terbaru dulu, dengan totalnya (jumlah saldo di check-in itu). */
export async function loadFullCheckins(tx: Tx, limit = 12): Promise<CheckinSummaryRow[]> {
  const res = await tx.execute(sql`
    select c.id::text as id, c.taken_at as taken_at, coalesce(sum(b.balance), 0)::text as total
    from public.checkins c
    left join public.balances b on b.checkin_id = c.id and b.user_id = c.user_id
    where c.kind = 'full'
    group by c.id, c.taken_at
    order by c.taken_at desc, c.created_at desc
    limit ${limit}`);
  return (res.rows as { id: string; taken_at: Date; total: string }[]).map((r) => ({
    id: r.id,
    takenAt: new Date(r.taken_at),
    total: toRupiah(r.total),
  }));
}

export async function loadCheckin(tx: Tx, id: string): Promise<CheckinDetail | null> {
  const head = await tx.execute(sql`select id::text as id, kind, taken_at from public.checkins where id = ${id}::uuid`);
  const row = head.rows[0] as { id: string; kind: CheckinDetail["kind"]; taken_at: Date } | undefined;
  if (!row) return null;
  const bal = await tx.execute(
    sql`select pocket_id::text as pocket_id, balance::text as balance from public.balances where checkin_id = ${id}::uuid`,
  );
  return { id: row.id, kind: row.kind, takenAt: new Date(row.taken_at), balances: toMap(bal.rows as Row[]) };
}

/** Full check-in tepat sebelum waktu ini (pembanding ringkasan). */
export async function loadPreviousFull(tx: Tx, takenAt: Date, excludeId: string): Promise<CheckinDetail | null> {
  const res = await tx.execute(sql`
    select id::text as id from public.checkins
    where kind = 'full' and id <> ${excludeId}::uuid and taken_at <= ${takenAt.toISOString()}::timestamptz
    order by taken_at desc, created_at desc limit 1`);
  const id = (res.rows[0] as { id: string } | undefined)?.id;
  return id ? loadCheckin(tx, id) : null;
}

/** Saldo opening kantong yang mulai dilacak di periode (after, upTo]. */
export async function loadOpenings(tx: Tx, after: Date, upTo: Date): Promise<Map<string, number>> {
  const res = await tx.execute(sql`
    select b.pocket_id::text as pocket_id, b.balance::text as balance
    from public.checkins c
    join public.balances b on b.checkin_id = c.id and b.user_id = c.user_id
    where c.kind = 'opening'
      and c.taken_at > ${after.toISOString()}::timestamptz and c.taken_at <= ${upTo.toISOString()}::timestamptz`);
  return toMap(res.rows as Row[]);
}
