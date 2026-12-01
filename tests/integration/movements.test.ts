import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { loadBalanceTimes, loadPendingDailyAllocation, loadRecentMovements } from "@/server/queries/movements";
import { loadPortfolio, loadSettings } from "@/server/queries/portfolio";
import { recordMovement, saveQuickUpdate, saveSettings } from "@/server/services/movements";
import { archivePocket, createPocket } from "@/server/services/pockets";
import type { MovementInput } from "@/server/validation";

const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;
const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

const mkPocket = async (name: string, kind: "daily" | "cash" | "investment", group: "personal" | "business", balance: number) =>
  (
    await asA((tx) =>
      createPocket(tx, {
        platform: "Bank", name, goalId: "new", newGoalName: `Goal ${name}`, group, kind,
        monthlyLimit: undefined, openingBalance: balance,
      }),
    )
  ).pocketId;

const mv = (over: Partial<MovementInput>): MovementInput => ({
  amount: 100_000, from: null, to: null, incomeSource: undefined, alreadyIncluded: undefined, note: undefined, allocationItemId: undefined, occurredAt: undefined, ...over,
});
const est = async (id: string) => (await asA(loadPortfolio)).estimates.get(id);
const total = async () => [...(await asA(loadPortfolio)).estimates.values()].reduce((s, v) => s + v, 0);

let main: string, saving: string, inv: string, saas: string, old: string;

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  await admin.query(`delete from public.pockets where user_id = $1`, [A]);
  await admin.query(`delete from public.goals where user_id = $1`, [A]);
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));
  main = await mkPocket("Main", "daily", "personal", 2_000_000);
  saving = await mkPocket("Saving", "cash", "personal", 1_000_000);
  inv = await mkPocket("Inv", "investment", "personal", 3_000_000);
  saas = await mkPocket("SaaS", "cash", "business", 500_000);
  old = await mkPocket("Old", "cash", "personal", 0);
  // semua saldo awal dibuat "lama" (3 hari lalu) supaya aturan 1 tidak aktif kecuali sengaja dipicu
  await admin.query(`update public.checkins set taken_at = now() - interval '72 hours' where user_id = $1`, [A]);
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

describe("jenis dan hitungan (saldo lama: tanpa pertanyaan)", () => {
  it("pemasukan menaikkan total; occurredAt = sekarang", async () => {
    const before = await total();
    const r = await asA((tx) => recordMovement(tx, mv({ from: null, to: main, amount: 5_000_000, incomeSource: "salary" })));
    expect(r.kind).toBe("income");
    expect(await est(main)).toBe(7_000_000);
    expect(await total()).toBe(before + 5_000_000);
  });
  it("transfer biasa menggeser saldo, total tetap", async () => {
    const before = await total();
    expect((await asA((tx) => recordMovement(tx, mv({ from: main, to: saving, amount: 400_000 })))).kind).toBe("normal");
    expect([await est(main), await est(saving)]).toEqual([6_600_000, 1_400_000]);
    expect(await total()).toBe(before);
  });
  it("setoran ke investasi bukan pengeluaran: total tetap; penarikan juga", async () => {
    const before = await total();
    expect((await asA((tx) => recordMovement(tx, mv({ from: main, to: inv, amount: 600_000 })))).kind).toBe("to_investment");
    expect((await asA((tx) => recordMovement(tx, mv({ from: inv, to: saving, amount: 100_000 })))).kind).toBe("from_investment");
    expect(await total()).toBe(before);
  });
  it("uang keluar menurunkan total", async () => {
    const before = await total();
    expect((await asA((tx) => recordMovement(tx, mv({ from: main, to: null, amount: 250_000 })))).kind).toBe("spending");
    expect(await total()).toBe(before - 250_000);
  });
  it("pemasukan wajib punya sumber; sumber diabaikan untuk transfer", async () => {
    await expect(asA((tx) => recordMovement(tx, mv({ from: null, to: main })))).rejects.toMatchObject({ code: "INVALID", field: "incomeSource" });
    await asA((tx) => recordMovement(tx, mv({ from: main, to: saving, incomeSource: "salary" })));
    const row = (await admin.query(`select income_source from public.movements where user_id = $1 order by created_at desc limit 1`, [A])).rows[0];
    expect(row.income_source).toBeNull();
  });
  it("investasi tidak boleh jadi pemasukan atau uang keluar; usaha <-> investasi ditolak", async () => {
    for (const input of [mv({ from: null, to: inv, incomeSource: "other" }), mv({ from: inv, to: null }), mv({ from: saas, to: inv }), mv({ from: inv, to: saas })]) {
      await expect(asA((tx) => recordMovement(tx, input))).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    }
  });
  it("jumlah 0 ditolak DB walau validasi dilewati", async () => {
    await expect(asA((tx) => recordMovement(tx, mv({ from: main, to: saving, amount: 0 })))).rejects.toThrow();
  });
  it("movement muncul di daftar terbaru dengan jumlah number", async () => {
    const rows = await asA((tx) => loadRecentMovements(tx, 20));
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(typeof rows[0].amount).toBe("number");
  });
});

describe("aturan 4: kantong arsip tidak bisa menerima movement", () => {
  it("arsip lalu kirim atau terima ditolak (service) ", async () => {
    await asA((tx) => archivePocket(tx, old));
    await expect(asA((tx) => recordMovement(tx, mv({ from: main, to: old })))).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(asA((tx) => recordMovement(tx, mv({ from: old, to: main })))).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(asA((tx) => recordMovement(tx, mv({ from: null, to: old, incomeSource: "other" })))).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await expect(asA((tx) => recordMovement(tx, mv({ from: old, to: null })))).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });
});

describe("aturan 1: saldo < 24 jam dan tidak ada hitung dobel", () => {
  let startMain: number;

  it("quick update menyimpan saldo baru; arus sebelumnya tidak dihitung lagi", async () => {
    // pemasukan dicatat dulu (terhitung), lalu saldo Main diketik: saldo itu kebenarannya
    await asA((tx) => recordMovement(tx, mv({ from: null, to: main, amount: 1_000_000, incomeSource: "freelance" })));
    const id = await asA((tx) => saveQuickUpdate(tx, { [main]: 7_500_000 }));
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await est(main)).toBe(7_500_000); // tepat saldo yang diketik, tanpa arus lama
    startMain = 7_500_000;
  });

  it("saldo baru + tanpa jawaban: server wajib bertanya (di field alreadyIncluded)", async () => {
    await expect(asA((tx) => recordMovement(tx, mv({ from: main, to: saving, amount: 300_000 })))).rejects.toMatchObject({
      code: "NEEDS_CONFIRMATION",
      field: "alreadyIncluded",
    });
    expect(await est(main)).toBe(startMain); // tidak ada yang tersimpan
  });

  it("Ya (sudah termasuk): occurredAt = waktu saldo baru; Main tidak dipotong dua kali, Saving (saldo lama) bertambah", async () => {
    const savingBefore = (await est(saving))!;
    const r = await asA((tx) => recordMovement(tx, mv({ from: main, to: saving, amount: 300_000, alreadyIncluded: true })));
    expect(r.includedInBalance).toBe(true);
    const times = await asA(loadBalanceTimes);
    expect(r.occurredAt.getTime()).toBe(times.get(main)!.latest.getTime());
    expect(await est(main)).toBe(startMain); // sudah ada di saldo yang diketik
    expect(await est(saving)).toBe(savingBefore + 300_000);
  });

  it("Tidak (terjadi sesudah): dihitung sekali", async () => {
    const r = await asA((tx) => recordMovement(tx, mv({ from: main, to: saving, amount: 200_000, alreadyIncluded: false })));
    expect(r.includedInBalance).toBe(false);
    expect(await est(main)).toBe(startMain - 200_000);
  });

  it("jawaban diabaikan kalau semua saldo yang terlibat sudah lama", async () => {
    // SaaS dan Saving tidak pernah di-quick-update: saldo keduanya berumur 3 hari.
    const r = await asA((tx) => recordMovement(tx, mv({ from: saas, to: saving, amount: 50_000, alreadyIncluded: true })));
    expect(r.includedInBalance).toBe(false);
  });

  it("quick update: harus memuat semua kantong daily aktif, dan hanya daily", async () => {
    const main2 = await mkPocket("Main2", "daily", "personal", 100_000);
    await expect(asA((tx) => saveQuickUpdate(tx, { [main]: 1 }))).rejects.toMatchObject({ code: "INVALID" }); // Main2 kurang
    await expect(asA((tx) => saveQuickUpdate(tx, { [main]: 1, [main2]: 1, [saving]: 1 }))).rejects.toMatchObject({ code: "INVALID" }); // cash ikut
    await asA((tx) => saveQuickUpdate(tx, { [main]: 7_000_000, [main2]: 120_000 }));
    expect([await est(main), await est(main2)]).toEqual([7_000_000, 120_000]);
  });

  it("quick update tanpa kantong daily: ditolak", async () => {
    // B belum punya kantong sama sekali
    await expect(asB((tx) => saveQuickUpdate(tx, { [main]: 1 }))).rejects.toMatchObject({ code: "INVALID" });
  });
});

describe("aturan 2: tidak boleh bertanggal sebelum atau sama dengan saldo opening", () => {
  it("kantong baru + 'sudah termasuk saldo' = tidak ada yang perlu dicatat", async () => {
    const fresh = await mkPocket("Fresh", "cash", "personal", 800_000);
    await expect(
      asA((tx) => recordMovement(tx, mv({ from: null, to: fresh, amount: 800_000, incomeSource: "other", alreadyIncluded: true }))),
    ).rejects.toMatchObject({ code: "BEFORE_OPENING" });
    expect(await est(fresh)).toBe(800_000);
  });
  it("kantong baru + 'terjadi sesudah' diterima", async () => {
    const fresh = await mkPocket("Fresh2", "cash", "personal", 100_000);
    await asA((tx) => recordMovement(tx, mv({ from: null, to: fresh, amount: 50_000, incomeSource: "other", alreadyIncluded: false })));
    expect(await est(fresh)).toBe(150_000);
  });
  it("tanggal pilihan sendiri: sama dengan atau sebelum opening ditolak, sesudahnya diterima", async () => {
    const opening = (await asA(loadBalanceTimes)).get(saving)!.first;
    const base = mv({ from: main, to: saving, amount: 10_000 });
    await expect(asA((tx) => recordMovement(tx, { ...base, occurredAt: opening }))).rejects.toMatchObject({ code: "BEFORE_OPENING" });
    await expect(asA((tx) => recordMovement(tx, { ...base, occurredAt: new Date(opening.getTime() - 86_400_000) }))).rejects.toMatchObject({ code: "BEFORE_OPENING" });
    const ok = await asA((tx) => recordMovement(tx, { ...base, occurredAt: new Date(opening.getTime() + 60_000) }));
    expect(ok.occurredAt.getTime()).toBe(opening.getTime() + 60_000);
  });
});

describe("isolasi antar user", () => {
  it("user B tidak bisa memakai kantong user A dan tidak melihat movement-nya", async () => {
    await expect(asB((tx) => recordMovement(tx, mv({ from: main, to: saving })))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asB((tx) => recordMovement(tx, mv({ from: null, to: main, incomeSource: "salary" })))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await asB((tx) => loadRecentMovements(tx, 10))).toEqual([]);
    expect((await asB(loadBalanceTimes)).size).toBe(0);
  });
});

describe("alokasi yang belum dipindah (dasar daily budget)", () => {
  it("hanya item daily -> non-daily, periode ini, yang belum dicentang", async () => {
    const p = (await asA(loadPortfolio)).pockets;
    const m2 = p.find((x) => x.name === "Main2")!.id;
    const ins = (period: string, from: string, to: string, amount: number) =>
      admin.query(
        `insert into public.allocation_items (user_id, period, step, from_pocket_id, to_pocket_id, amount) values ($1,$2,2,$3,$4,$5) returning id`,
        [A, period, from, to, amount],
      );
    await ins("2026-12-01", main, saving, 400_000); // dihitung
    await ins("2026-12-01", main, inv, 600_000); // dihitung
    await ins("2026-12-01", main, m2, 999_000); // daily -> daily: tidak
    await ins("2026-11-01", main, saving, 777_000); // periode lain: tidak
    const ticked = (await ins("2026-12-01", main, saas, 250_000)).rows[0].id as string;
    await admin.query(
      `insert into public.movements (user_id, from_pocket_id, to_pocket_id, amount, allocation_item_id, occurred_at) values ($1,$2,$3,250000,$4,now())`,
      [A, main, saas, ticked],
    ); // tercentang: tidak
    expect(await asA((tx) => loadPendingDailyAllocation(tx, "2026-12"))).toBe(1_000_000);
    expect(await asA((tx) => loadPendingDailyAllocation(tx, "2027-01"))).toBe(0);
    expect(await asB((tx) => loadPendingDailyAllocation(tx, "2026-12"))).toBe(0);
  });
});

describe("pengaturan", () => {
  it("default tanpa baris; simpan membuat baris; simpan lagi memperbarui", async () => {
    expect(await asA(loadSettings)).toEqual({ paydayDay: 25, timezone: "Asia/Jakarta" });
    await asA((tx) => saveSettings(tx, { paydayDay: 1, timezone: "Asia/Makassar" }));
    expect(await asA(loadSettings)).toEqual({ paydayDay: 1, timezone: "Asia/Makassar" });
    await asA((tx) => saveSettings(tx, { paydayDay: 28, timezone: "Asia/Jayapura" }));
    expect(await asA(loadSettings)).toEqual({ paydayDay: 28, timezone: "Asia/Jayapura" });
    expect((await admin.query(`select count(*)::int as n from public.user_settings where user_id = $1`, [A])).rows[0].n).toBe(1);
  });
  it("pengaturan user B terpisah", async () => {
    expect(await asB(loadSettings)).toEqual({ paydayDay: 25, timezone: "Asia/Jakarta" });
  });
});
