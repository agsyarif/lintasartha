import { classifyTransfer, resolveOccurredAt, type TransferKind } from "@/domain";
import { movements, userSettings } from "../db/schema";
import type { Tx } from "../db/with-user";
import { loadBalanceTimes } from "../queries/movements";
import { loadPortfolio } from "../queries/portfolio";
import type { MovementInput, SettingsInput } from "../validation";
import { sql } from "drizzle-orm";
import { ServiceError } from "./errors";

async function dbNow(tx: Tx): Promise<Date> {
  const res = await tx.execute(sql`select now() as now`);
  return new Date((res.rows[0] as { now: Date }).now);
}

export interface RecordedMovement {
  id: string;
  kind: TransferKind;
  occurredAt: Date;
  includedInBalance: boolean;
}

/**
 * Mencatat uang yang berpindah (pemasukan, uang keluar, atau transfer). Jenisnya ditentukan
 * otomatis. Memeriksa: kantong ada dan aktif (aturan 4), aturan jenis (investasi/usaha),
 * "sudah termasuk saldo?" (aturan 1), dan tanggal setelah saldo opening (aturan 2).
 * `nowOverride` hanya untuk uji. Database menjaga aturan yang sama sebagai cadangan.
 */
export async function recordMovement(
  tx: Tx,
  input: MovementInput,
  nowOverride?: Date,
  opts: { allocationItemId?: string } = {},
): Promise<RecordedMovement> {
  // "Sekarang" = jam DATABASE, jam yang sama dengan checkins.taken_at (save_checkin memakai now()).
  // Dengan satu jam, urutan "arus vs saldo" tidak bisa terbalik oleh selisih jam app dan DB (hitung dobel).
  const now = nowOverride ?? (await dbNow(tx));
  const portfolio = await loadPortfolio(tx);
  const byId = new Map(portfolio.pockets.map((p) => [p.id, p]));

  const from = input.from === null ? null : (byId.get(input.from) ?? null);
  const to = input.to === null ? null : (byId.get(input.to) ?? null);
  if ((input.from !== null && !from) || (input.to !== null && !to)) {
    throw new ServiceError("NOT_FOUND", "Pocket not found.");
  }

  const verdict = classifyTransfer(from, to);
  if (!verdict.valid) throw new ServiceError("NOT_ALLOWED", verdict.explain);

  if (from === null && input.incomeSource === undefined) {
    throw new ServiceError("INVALID", "Choose where the income comes from.", "incomeSource");
  }

  const times = await loadBalanceTimes(tx);
  const involved = [from, to]
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map((p) => ({
      id: p.id,
      latestBalanceAt: times.get(p.id)?.latest ?? null,
      openingAt: times.get(p.id)?.first ?? null,
    }));

  const when = resolveOccurredAt({ now, involved, alreadyIncluded: input.alreadyIncluded, requestedAt: input.occurredAt });
  if (!when.ok) {
    throw new ServiceError(
      when.code,
      when.message,
      when.code === "NEEDS_CONFIRMATION" ? "alreadyIncluded" : undefined,
    );
  }

  const [row] = await tx
    .insert(movements)
    .values({
      fromPocketId: from?.id ?? null,
      toPocketId: to?.id ?? null,
      amount: input.amount,
      // sumber hanya untuk pemasukan (aturan DB: income_source terisi <=> from kosong)
      incomeSource: from === null ? input.incomeSource : null,
      occurredAt: when.occurredAt.toISOString(),
      note: input.note ?? null,
      // terisi = item alokasi tercentang (DB: satu item hanya satu centang, dan from/to harus cocok)
      allocationItemId: opts.allocationItemId ?? null,
    })
    .returning({ id: movements.id });

  return { id: row.id, kind: verdict.kind, occurredAt: when.occurredAt, includedInBalance: when.includedInBalance };
}

/**
 * Quick update: saldo SEMUA kantong daily aktif (dan hanya itu), disimpan sebagai check-in `quick`.
 * Arus lama tidak dihitung lagi karena estimate hanya menghitung arus sesudah saldo terbaru.
 */
export async function saveQuickUpdate(tx: Tx, input: Record<string, number>): Promise<string> {
  const portfolio = await loadPortfolio(tx);
  const daily = portfolio.pockets.filter((p) => !p.archived && p.kind === "daily");
  if (daily.length === 0) throw new ServiceError("INVALID", "You have no daily pockets to update.");

  const dailyIds = new Set(daily.map((p) => p.id));
  if (Object.keys(input).some((id) => !dailyIds.has(id))) {
    throw new ServiceError("INVALID", "A pocket in this update is not a daily pocket. Please reload.");
  }
  if (daily.some((p) => !(p.id in input))) {
    throw new ServiceError("INVALID", "Enter a balance for every daily pocket.");
  }
  const res = await tx.execute(sql`select public.save_checkin('quick', ${JSON.stringify(input)}::jsonb) as id`);
  return (res.rows[0] as { id: string }).id;
}

export async function saveSettings(tx: Tx, input: SettingsInput): Promise<void> {
  await tx
    .insert(userSettings)
    .values({ paydayDay: input.paydayDay, timezone: input.timezone })
    .onConflictDoUpdate({ target: userSettings.userId, set: { paydayDay: input.paydayDay, timezone: input.timezone } });
}
