import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "./client";
import { ensureSafeRole } from "./role-guard";
import { getAppSession } from "../session";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const uuid = z.uuid();

// Inti: transaksi dengan konteks user (RLS membaca app.user_id). `true` = berlaku
// hanya sampai transaksi selesai, jadi aman untuk koneksi yang dipakai ulang.
export async function runAsUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  uuid.parse(userId);
  await ensureSafeRole(db);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

// Satu-satunya pintu akses data domain. user_id selalu dari session server, bukan dari client.
export async function withUser<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const session = await getAppSession();
  if (!session) throw new Error("Unauthorized");
  return runAsUser(getDb(), session.userId, fn);
}
