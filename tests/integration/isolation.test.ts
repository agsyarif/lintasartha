import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { A, B, EMAIL_A, EMAIL_B, adminPool, requireEnv, seedUsersAndData } from "./helpers";

// Session dipalsukan; semua yang lain (pool app_user, RLS, role guard, withUser) nyata.
const session = vi.hoisted(() => ({ current: null as null | { userId: string; email: string; name: string } }));
vi.mock("@/server/session", () => ({ getAppSession: async () => session.current }));

const admin = adminPool();
let withUser: typeof import("@/server/db/with-user").withUser;
let getPool: typeof import("@/server/db/client").getPool;

const as = (userId: string, email: string) => {
  session.current = { userId, email, name: "x" };
};

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  ({ withUser } = await import("@/server/db/with-user"));
  ({ getPool } = await import("@/server/db/client"));
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

describe("withUser", () => {
  it("menolak tanpa session", async () => {
    session.current = null;
    await expect(withUser(async (tx) => tx.execute(sql`select 1`))).rejects.toThrow("Unauthorized");
  });

  it("user A melihat datanya sendiri", async () => {
    as(A, EMAIL_A);
    const n = await withUser(async (tx) => (await tx.execute(sql`select count(*)::int as n from pockets`)).rows[0].n);
    expect(n).toBe(1);
  });

  it("user B tidak bisa membaca data user A", async () => {
    as(B, EMAIL_B);
    const rows = await withUser(async (tx) => ({
      goals: (await tx.execute(sql`select count(*)::int as n from goals`)).rows[0].n,
      pockets: (await tx.execute(sql`select count(*)::int as n from pockets`)).rows[0].n,
    }));
    expect(rows).toEqual({ goals: 0, pockets: 0 });
  });

  it("user B tidak bisa mengubah atau menghapus data user A", async () => {
    as(B, EMAIL_B);
    const res = await withUser(async (tx) => ({
      upd: (await tx.execute(sql`update goals set name = 'diretas'`)).rowCount,
      del: (await tx.execute(sql`delete from goals`)).rowCount,
    }));
    expect(res).toEqual({ upd: 0, del: 0 });
    const left = await admin.query(`select name from public.goals where user_id = $1`, [A]);
    expect(left.rows).toEqual([{ name: "Emergency fund" }]);
  });

  it("user B tidak bisa menulis ke kantong atau tujuan user A", async () => {
    const goalA = (await admin.query(`select id from public.goals where user_id = $1`, [A])).rows[0].id as string;
    as(B, EMAIL_B);
    await expect(
      withUser(async (tx) =>
        tx.execute(sql`insert into pockets (goal_id, platform, name, pocket_group, kind)
                       values (${goalA}, 'X', 'Y', 'personal', 'daily')`),
      ),
    ).rejects.toThrow();
  });

  it("user_id tidak bisa dipalsukan dari insert", async () => {
    as(B, EMAIL_B);
    await expect(
      withUser(async (tx) => tx.execute(sql`insert into goals (user_id, name) values (${A}, 'palsu')`)),
    ).rejects.toThrow();
  });

  it("menolak user_id yang bukan uuid (tidak ada jalur lain selain session)", async () => {
    session.current = { userId: "bukan-uuid", email: EMAIL_A, name: "x" };
    await expect(withUser(async (tx) => tx.execute(sql`select 1`))).rejects.toThrow();
  });

  it("konteks user tidak bocor ke koneksi yang dipakai ulang", async () => {
    as(A, EMAIL_A);
    await withUser(async (tx) => tx.execute(sql`select 1`));
    const res = await getPool().query(`select count(*)::int as n from pockets`);
    expect(res.rows[0].n).toBe(0);
    const ctx = await getPool().query(`select current_setting('app.user_id', true) as v`);
    expect(ctx.rows[0].v ?? "").toBe("");
  });
});
