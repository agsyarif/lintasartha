import { and, eq, isNull, sql } from "drizzle-orm";
import { goals, pockets } from "../db/schema";
import type { Tx } from "../db/with-user";
import { loadPortfolio } from "../queries/portfolio";
import type { CreatePocketInput, GoalInput, UpdatePocketInput } from "../validation";
import { ServiceError } from "./errors";

// user_id tidak pernah ditulis di sini: default kolom (app_user_id()) mengisinya dari konteks transaksi.

export async function createGoal(tx: Tx, input: GoalInput): Promise<string> {
  // Urutan tampil = urutan pembuatan: goal baru mendapat sort_order berikutnya.
  const next = await tx.execute(sql`select coalesce(max(sort_order) + 1, 0)::int as next from public.goals`);
  const sortOrder = (next.rows[0] as { next: number }).next;
  const [row] = await tx
    .insert(goals)
    .values({
      name: input.name,
      color: input.color,
      targetAmount: input.targetAmount,
      targetMonths: input.targetMonths,
      dueDate: input.dueDate,
      isCommitted: input.isCommitted,
      sortOrder,
    })
    .returning({ id: goals.id });
  return row.id;
}

export async function updateGoal(tx: Tx, id: string, input: GoalInput): Promise<void> {
  const rows = await tx
    .update(goals)
    .set({
      name: input.name,
      color: input.color,
      targetAmount: input.targetAmount,
      targetMonths: input.targetMonths,
      dueDate: input.dueDate,
      isCommitted: input.isCommitted,
    })
    .where(eq(goals.id, id))
    .returning({ id: goals.id });
  if (rows.length === 0) throw new ServiceError("NOT_FOUND", "Goal not found.");
}

/**
 * Kantong baru + (goal baru bila diminta) + check-in `opening` dalam satu transaksi.
 * Gagal di mana pun = tidak ada yang tersimpan.
 */
export async function createPocket(tx: Tx, input: CreatePocketInput): Promise<{ pocketId: string; goalId: string }> {
  let goalId: string;
  if (input.goalId === "new") {
    goalId = await createGoal(tx, {
      name: input.newGoalName!,
      color: "#0A5FC2",
      targetAmount: null,
      targetMonths: null,
      dueDate: null,
      isCommitted: false,
    });
  } else {
    const found = await tx.select({ id: goals.id }).from(goals).where(eq(goals.id, input.goalId));
    if (found.length === 0) throw new ServiceError("NOT_FOUND", "Goal not found.");
    goalId = input.goalId;
  }

  const [pocket] = await tx
    .insert(pockets)
    .values({
      goalId,
      platform: input.platform,
      name: input.name,
      pocketGroup: input.group,
      kind: input.kind,
      monthlyLimit: input.monthlyLimit ?? null,
    })
    .returning({ id: pockets.id });

  await tx.execute(
    sql`select public.save_checkin('opening', ${JSON.stringify({ [pocket.id]: input.openingBalance })}::jsonb)`,
  );
  return { pocketId: pocket.id, goalId };
}

export async function updatePocket(tx: Tx, input: UpdatePocketInput): Promise<void> {
  const rows = await tx
    .update(pockets)
    .set({
      platform: input.platform,
      name: input.name,
      goalId: input.goalId,
      monthlyLimit: input.monthlyLimit ?? null,
    })
    .where(and(eq(pockets.id, input.id), isNull(pockets.archivedAt)))
    .returning({ id: pockets.id });
  if (rows.length === 0) throw new ServiceError("NOT_FOUND", "Pocket not found or already archived.");
}

/** Arsip hanya jika estimate 0. Kantong arsip tidak bisa diubah atau menerima arus. */
export async function archivePocket(tx: Tx, id: string): Promise<void> {
  const portfolio = await loadPortfolio(tx);
  const pocket = portfolio.pockets.find((p) => p.id === id);
  if (!pocket) throw new ServiceError("NOT_FOUND", "Pocket not found.");
  if (pocket.archived) throw new ServiceError("ALREADY_ARCHIVED", "This pocket is already archived.");
  const estimate = portfolio.estimates.get(id) ?? 0;
  if (estimate !== 0) {
    throw new ServiceError("NON_ZERO_BALANCE", "Move the money out first. A pocket can only be archived when its balance is Rp0.");
  }
  const rows = await tx
    .update(pockets)
    .set({ archivedAt: sql`now()` })
    .where(and(eq(pockets.id, id), isNull(pockets.archivedAt)))
    .returning({ id: pockets.id });
  if (rows.length === 0) throw new ServiceError("ALREADY_ARCHIVED", "This pocket is already archived.");
}
