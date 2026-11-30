import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { checkinChanges } from "@/domain";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { loadCheckin, loadFullCheckins, loadOpenings, loadPreviousFull } from "@/server/queries/checkins";
import { loadPortfolio } from "@/server/queries/portfolio";
import { saveFullCheckin, updateCheckinBalances } from "@/server/services/checkins";
import { archivePocket, createPocket } from "@/server/services/pockets";

const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;
const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

const sqlJson = (kind: string, balances: Record<string, number>) =>
  sql`select public.save_checkin(${kind}, ${JSON.stringify(balances)}::jsonb)`;

const mk = (name: string, balance: number, over: Record<string, unknown> = {}) =>
  asA((tx) =>
    createPocket(tx, {
      platform: "Bank",
      name,
      goalId: "new",
      newGoalName: `Goal ${name}`,
      group: "personal",
      kind: "cash",
      monthlyLimit: undefined,
      openingBalance: balance,
      ...over,
    }),
  );

let p1: string;
let p2: string;
let p3: string;

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  await admin.query(`delete from public.pockets where user_id = $1`, [A]);
  await admin.query(`delete from public.goals where user_id = $1`, [A]);
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));
  p1 = (await mk("One", 1_000_000)).pocketId;
  p2 = (await mk("Two", 500_000)).pocketId;
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

const countCheckins = async () =>
  Number((await admin.query(`select count(*)::int as n from public.checkins where user_id = $1`, [A])).rows[0].n);

describe("saveFullCheckin", () => {
  it("menolak full check-in yang tidak memuat semua kantong aktif, dan tidak menyimpan apa pun", async () => {
    const before = await countCheckins();
    await expect(asA((tx) => saveFullCheckin(tx, { [p1]: 1 }))).rejects.toMatchObject({ code: "INVALID" });
    expect(await countCheckins()).toBe(before);
  });

  it("DB juga menolak (cadangan) bila service dilewati", async () => {
    await expect(
      asA((tx) => tx.execute(sqlJson("full", { [p1]: 1 }))),
    ).rejects.toThrow();
  });

  it("menolak kantong milik user lain atau id tak dikenal", async () => {
    const foreign = (await asA((tx) => loadPortfolio(tx))).pockets[0].id;
    await expect(asB((tx) => saveFullCheckin(tx, { [foreign]: 1 }))).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      asA((tx) => saveFullCheckin(tx, { [p1]: 1, [p2]: 1, "00000000-0000-4000-8000-000000000099": 1 })),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("menyimpan check-in lengkap secara atomik dan mengembalikan id", async () => {
    const id = await asA((tx) => saveFullCheckin(tx, { [p1]: 1_100_000, [p2]: 400_000 }));
    const c = await asA((tx) => loadCheckin(tx, id));
    expect(c).toMatchObject({ kind: "full" });
    expect(Object.fromEntries(c!.balances)).toEqual({ [p1]: 1_100_000, [p2]: 400_000 });
  });

  it("user B tidak bisa melihat check-in user A", async () => {
    const id = (await asA((tx) => loadFullCheckins(tx)))[0].id;
    expect(await asB((tx) => loadCheckin(tx, id))).toBeNull();
    expect(await asB((tx) => loadFullCheckins(tx))).toEqual([]);
  });
});

describe("ringkasan dan edit saldo", () => {
  let first: string;
  let second: string;

  it("dua full check-in: ringkasan membandingkan dengan yang sebelumnya", async () => {
    first = (await asA((tx) => loadFullCheckins(tx)))[0].id;
    // kantong baru di tengah periode (check-in opening), lalu full check-in kedua
    p3 = (await mk("Three", 300_000)).pocketId;
    second = await asA((tx) => saveFullCheckin(tx, { [p1]: 1_300_000, [p2]: 400_000, [p3]: 350_000 }));

    const detail = await asA(async (tx) => {
      const cur = (await loadCheckin(tx, second))!;
      const prev = (await loadPreviousFull(tx, cur.takenAt, cur.id))!;
      return { cur, prev, openings: await loadOpenings(tx, prev.takenAt, cur.takenAt) };
    });
    expect(detail.prev.id).toBe(first);
    expect(detail.openings.get(p3)).toBe(300_000);

    const c = checkinChanges({ previous: detail.prev.balances, current: detail.cur.balances, openings: detail.openings });
    expect(c).toMatchObject({ totalPrevious: 1_500_000, totalCurrent: 2_050_000, newlyTracked: 300_000, delta: 550_000 });
    expect(c.changes.reduce((s, x) => s + x.delta, 0) + c.newlyTracked).toBe(c.delta);
  });

  it("edit saldo mengubah ringkasan", async () => {
    await asA((tx) => updateCheckinBalances(tx, second, { [p1]: 1_500_000, [p2]: 400_000, [p3]: 350_000 }));
    const c = await asA(async (tx) => {
      const cur = (await loadCheckin(tx, second))!;
      const prev = (await loadPreviousFull(tx, cur.takenAt, cur.id))!;
      return checkinChanges({ previous: prev.balances, current: cur.balances, openings: await loadOpenings(tx, prev.takenAt, cur.takenAt) });
    });
    expect(c.totalCurrent).toBe(2_250_000);
    expect(c.delta).toBe(750_000);
    expect(c.changes.find((x) => x.pocketId === p1)).toMatchObject({ previous: 1_100_000, current: 1_500_000, delta: 400_000 });
  });

  it("edit check-in lama mengubah pembanding check-in berikutnya", async () => {
    await asA((tx) => updateCheckinBalances(tx, first, { [p1]: 1_000_000, [p2]: 400_000 }));
    const c = await asA(async (tx) => {
      const cur = (await loadCheckin(tx, second))!;
      const prev = (await loadPreviousFull(tx, cur.takenAt, cur.id))!;
      return checkinChanges({ previous: prev.balances, current: cur.balances, openings: await loadOpenings(tx, prev.takenAt, cur.takenAt) });
    });
    expect(c.totalPrevious).toBe(1_400_000);
  });

  it("edit hanya boleh mengubah saldo: himpunan kantong harus sama", async () => {
    await expect(asA((tx) => updateCheckinBalances(tx, second, { [p1]: 1, [p2]: 1 }))).rejects.toMatchObject({ code: "INVALID" });
    await expect(asA((tx) => updateCheckinBalances(tx, second, { [p1]: 1, [p2]: 1, [p3]: 1, [crypto.randomUUID()]: 1 }))).rejects.toMatchObject({ code: "INVALID" });
  });

  it("user B tidak bisa mengedit check-in user A; check-in opening tidak bisa diedit", async () => {
    await expect(asB((tx) => updateCheckinBalances(tx, second, { [p1]: 1, [p2]: 1, [p3]: 1 }))).rejects.toMatchObject({ code: "NOT_FOUND" });
    const opening = (await admin.query(`select id from public.checkins where user_id = $1 and kind = 'opening' limit 1`, [A])).rows[0].id as string;
    await expect(asA((tx) => updateCheckinBalances(tx, opening, { [p1]: 1 }))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("saldo negatif ditolak DB walau validasi dilewati", async () => {
    await expect(asA((tx) => updateCheckinBalances(tx, second, { [p1]: -1, [p2]: 1, [p3]: 1 }))).rejects.toThrow();
  });
});

describe("kantong arsip", () => {
  it("tidak lagi wajib ada di full check-in berikutnya, ringkasan menghitungnya turun ke 0", async () => {
    // kantong berisi 0 pada check-in terbaru supaya boleh diarsip
    const { pocketId: zero } = await mk("Zero", 0);
    const withZero = await asA((tx) => saveFullCheckin(tx, { [p1]: 1_500_000, [p2]: 400_000, [p3]: 350_000, [zero]: 0 }));
    await asA((tx) => archivePocket(tx, zero));
    const next = await asA((tx) => saveFullCheckin(tx, { [p1]: 1_500_000, [p2]: 400_000, [p3]: 350_000 }));
    const c = await asA(async (tx) => {
      const cur = (await loadCheckin(tx, next))!;
      const prev = (await loadPreviousFull(tx, cur.takenAt, cur.id))!;
      expect(prev.id).toBe(withZero);
      return checkinChanges({ previous: prev.balances, current: cur.balances });
    });
    expect(c.delta).toBe(0);
    expect(c.changes.find((x) => x.pocketId === zero)).toMatchObject({ current: 0, delta: 0 });
  });
});
