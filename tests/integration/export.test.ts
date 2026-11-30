import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { buildExport, EXPORT_VERSION } from "@/server/services/export";

const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;
const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

const BIG = 5_000_000_000; // di atas int32
const NOW = new Date("2026-11-30T10:00:00Z");

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin); // user A + satu goal + satu kantong
  const pk = (await admin.query(`select id, goal_id from public.pockets where user_id = $1`, [A])).rows[0];
  const p2 = (
    await admin.query(
      `insert into public.pockets (user_id, goal_id, platform, name, pocket_group, kind) values ($1,$2,'BCA','Second','personal','cash') returning id`,
      [A, pk.goal_id],
    )
  ).rows[0].id as string;
  const ck = (await admin.query(`insert into public.checkins (user_id, kind, taken_at) values ($1,'full','2026-11-26 09:00+07') returning id`, [A])).rows[0].id as string;
  await admin.query(`insert into public.balances (checkin_id, pocket_id, user_id, balance) values ($1,$2,$3,$4), ($1,$5,$3,0)`, [ck, pk.id, A, BIG, p2]);
  await admin.query(`insert into public.user_settings (user_id, payday_day) values ($1, 25)`, [A]);
  await admin.query(
    `insert into public.movements (user_id, from_pocket_id, to_pocket_id, amount, income_source, occurred_at) values ($1, null, $2, $3, 'salary', '2026-11-25 07:00+07')`,
    [A, pk.id, BIG],
  );
  await admin.query(`insert into public.allocation_rules (user_id, step, from_pocket_id, to_pocket_id, amount) values ($1,1,$2,$3,400000)`, [A, pk.id, p2]);
  await admin.query(
    `insert into public.allocation_items (user_id, period, step, from_pocket_id, to_pocket_id, amount) values ($1,'2026-11-01',1,$2,$3,400000)`,
    [A, pk.id, p2],
  );
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

describe("buildExport", () => {
  it("memuat semua tabel domain milik user, dengan versi dan metadata", async () => {
    const out = await asA((tx) => buildExport(tx, NOW));
    expect(out).toMatchObject({ app: "lintas-artha", version: EXPORT_VERSION, exportedAt: "2026-11-30T10:00:00.000Z", currency: "IDR" });
    expect(Object.fromEntries(Object.entries(out.data).map(([k, v]) => [k, v.length]))).toEqual({
      goals: 1,
      pockets: 2,
      checkins: 1,
      balances: 2,
      userSettings: 1,
      allocationRules: 1,
      allocationItems: 1,
      movements: 1,
    });
  });

  it("uang berupa number rupiah utuh, termasuk di atas int32", async () => {
    const out = await asA((tx) => buildExport(tx, NOW));
    expect(out.data.balances.map((b) => b.balance).sort()).toEqual([0, BIG]);
    expect(out.data.movements[0].amount).toBe(BIG);
    expect(typeof out.data.allocationRules[0].amount).toBe("number");
  });

  it("tanpa user_id dan tanpa data autentikasi", async () => {
    const json = JSON.stringify(await asA((tx) => buildExport(tx, NOW)));
    expect(json).not.toMatch(/userId|user_id/);
    expect(json).not.toMatch(/accessToken|refreshToken|idToken|password|"token"/i);
    expect(json).not.toContain("a@example.test"); // email tidak ikut
  });

  it("timestamp berupa ISO 8601 UTC dan tanggal murni utuh", async () => {
    const out = await asA((tx) => buildExport(tx, NOW));
    expect(out.data.checkins[0].takenAt).toBe("2026-11-26T02:00:00.000Z");
    expect(out.data.movements[0].occurredAt).toBe("2026-11-25T00:00:00.000Z"); // 25 Nov 07:00 WIB = 00:00 UTC
    expect(out.data.allocationItems[0].period).toBe("2026-11-01");
    for (const g of out.data.goals) expect(g.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  });

  it("user B tidak mendapat satu baris pun milik user A", async () => {
    const out = await asB((tx) => buildExport(tx, NOW));
    expect(Object.values(out.data).every((rows) => rows.length === 0)).toBe(true);
    expect(JSON.stringify(out)).not.toContain("Emergency fund");
  });
});
