import { sql } from "drizzle-orm";
import { estimateAll, toRupiah, type BalanceSnapshot, type GoalInfo, type MovementInfo, type PocketInfo } from "@/domain";
import { goals, pockets } from "../db/schema";
import type { Tx } from "../db/with-user";

export interface GoalRow extends GoalInfo {
  color: string;
  dueDate: string | null;
  sortOrder: number;
}
export interface PocketRow extends PocketInfo {
  archivedAt: string | null;
}

export interface Portfolio {
  goals: GoalRow[];
  pockets: PocketRow[]; // termasuk yang diarsipkan
  /** pocketId -> estimate (hanya kantong aktif yang punya saldo). */
  estimates: Map<string, number>;
  /** pocketId -> saat saldo terakhir diketik. */
  lastBalanceAt: Map<string, Date>;
}

// Semua pembacaan lewat transaksi withUser: RLS membatasi ke user yang login.
export async function loadPortfolio(tx: Tx): Promise<Portfolio> {
  const goalRows = await tx.select().from(goals).orderBy(goals.sortOrder, goals.createdAt, goals.name);
  const pocketRows = await tx.select().from(pockets).orderBy(pockets.sortOrder, pockets.platform, pockets.name);

  const goalList: GoalRow[] = goalRows.map((g) => ({
    id: g.id,
    name: g.name,
    isCommitted: g.isCommitted,
    targetAmount: g.targetAmount === null ? null : toRupiah(g.targetAmount),
    targetMonths: g.targetMonths,
    color: g.color,
    dueDate: g.dueDate,
    sortOrder: g.sortOrder,
  }));

  const pocketList: PocketRow[] = pocketRows.map((p) => ({
    id: p.id,
    platform: p.platform,
    name: p.name,
    goalId: p.goalId,
    group: p.pocketGroup as PocketRow["group"],
    kind: p.kind as PocketRow["kind"],
    monthlyLimit: p.monthlyLimit === null ? null : toRupiah(p.monthlyLimit),
    archived: p.archivedAt !== null,
    archivedAt: p.archivedAt,
  }));

  // Saldo terakhir tiap kantong. balance diambil sebagai teks lalu dikonversi eksplisit.
  const latest = await tx.execute(sql`
    select distinct on (b.pocket_id)
           b.pocket_id::text as pocket_id, b.balance::text as balance, c.taken_at as taken_at
    from public.balances b
    join public.checkins c on c.id = b.checkin_id and c.user_id = b.user_id
    order by b.pocket_id, c.taken_at desc`);
  const snapshots: BalanceSnapshot[] = (latest.rows as { pocket_id: string; balance: string; taken_at: Date }[]).map(
    (r) => ({ pocketId: r.pocket_id, balance: toRupiah(r.balance), takenAt: new Date(r.taken_at) }),
  );

  let movements: MovementInfo[] = [];
  if (snapshots.length > 0) {
    const earliest = new Date(Math.min(...snapshots.map((s) => s.takenAt.getTime())));
    const res = await tx.execute(sql`
      select from_pocket_id::text as from_id, to_pocket_id::text as to_id, amount::text as amount, occurred_at
      from public.movements where occurred_at > ${earliest.toISOString()}::timestamptz`);
    movements = (res.rows as { from_id: string | null; to_id: string | null; amount: string; occurred_at: Date }[]).map(
      (r) => ({ from: r.from_id, to: r.to_id, amount: toRupiah(r.amount), occurredAt: new Date(r.occurred_at) }),
    );
  }

  return {
    goals: goalList,
    pockets: pocketList,
    estimates: estimateAll(pocketList, snapshots, movements),
    lastBalanceAt: new Map(snapshots.map((s) => [s.pocketId, s.takenAt])),
  };
}

export interface UserSettingsRow {
  paydayDay: number;
  timezone: string;
}

/** Pengaturan user; default (gajian tanggal 25, Asia/Jakarta) bila baris user_settings belum ada. */
export async function loadSettings(tx: Tx): Promise<UserSettingsRow> {
  const res = await tx.execute(sql`select payday_day, timezone from public.user_settings limit 1`);
  const row = res.rows[0] as { payday_day: number; timezone: string } | undefined;
  return { paydayDay: row?.payday_day ?? 25, timezone: row?.timezone ?? "Asia/Jakarta" };
}

/** Zona waktu user (default Asia/Jakarta). */
export async function loadTimezone(tx: Tx): Promise<string> {
  return (await loadSettings(tx)).timezone;
}
