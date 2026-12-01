import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { loadItems, loadRules, loadSalaryInPeriod } from "@/server/queries/allocation";
import { loadPendingDailyAllocation } from "@/server/queries/movements";
import { loadPortfolio } from "@/server/queries/portfolio";
import {
  addItem, confirmSalary, createFromTemplate, deleteItem, getPeriodContext, recordFreelance, tickItem, untickItem, updateItem,
} from "@/server/services/allocation";
import { recordMovement, saveQuickUpdate } from "@/server/services/movements";
import { archivePocket, createGoal, createPocket } from "@/server/services/pockets";
import type { AddItemInput } from "@/server/validation";

const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;
const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

let bca: string, main: string, saving: string, inv: string, saas: string, freelance: string, ef: string, period: string;

const mk = async (name: string, kind: "daily" | "cash" | "investment", group: "personal" | "business", balance: number, extra: { goalId?: string; limit?: number } = {}) =>
  (
    await asA((tx) =>
      createPocket(tx, {
        platform: "Bank", name, goalId: extra.goalId ?? "new", newGoalName: extra.goalId ? undefined : `Goal ${name}`,
        group, kind, monthlyLimit: extra.limit, openingBalance: balance,
      }),
    )
  ).pocketId;

const add = (over: Partial<AddItemInput>) =>
  asA((tx) => addItem(tx, { step: 2, fromId: main, toId: saving, amount: 200_000, topup: false, scope: "month", ...over }));
const items = () => asA(async (tx) => loadItems(tx, (await getPeriodContext(tx)).period));
const est = async (id: string) => (await asA(loadPortfolio)).estimates.get(id);
const byTo = async (to: string) => (await items()).find((i) => i.toId === to)!;

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  await admin.query(`delete from public.pockets where user_id = $1`, [A]);
  await admin.query(`delete from public.goals where user_id = $1`, [A]);
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));

  const bizGoal = await asA((tx) =>
    createGoal(tx, { name: "Business", color: "#33415C", targetAmount: null, targetMonths: 3, dueDate: null, isCommitted: false }),
  );
  bca = await mk("BCA", "daily", "personal", 650_000);
  main = await mk("Main", "daily", "personal", 1_400_000);
  saving = await mk("Saving", "cash", "personal", 1_200_000);
  inv = await mk("Inv", "investment", "personal", 3_000_000);
  saas = await mk("SaaS", "cash", "business", 100_000, { goalId: bizGoal, limit: 500_000 });
  freelance = await mk("Freelance", "cash", "business", 0, { goalId: bizGoal });
  ef = await mk("EF", "investment", "personal", 4_000_000);
  await admin.query(`update public.checkins set taken_at = now() - interval '72 hours' where user_id = $1`, [A]);
  period = await asA(async (tx) => (await getPeriodContext(tx)).period);
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

describe("template vs bulan ini", () => {
  it("tanpa template: 'Create from template' ditolak dengan petunjuk", async () => {
    await expect(asA((tx) => createFromTemplate(tx))).rejects.toMatchObject({ code: "INVALID" });
  });

  it("'Also template' membuat aturan; 'This month only' tidak", async () => {
    await add({ step: 1, fromId: bca, toId: main, amount: 4_400_000, scope: "template" });
    await add({ step: 2, fromId: main, toId: saving, amount: 200_000, scope: "template" });
    await add({ step: 2, fromId: main, toId: saas, topup: true, amount: undefined, scope: "template" }); // top-up: 500,000 - 100,000
    await add({ step: 2, fromId: main, toId: inv, amount: 600_000, scope: "month" });
    const rules = await asA(loadRules);
    expect(rules.map((r) => [r.step, r.amount, r.isTopup])).toEqual([[1, 4_400_000, false], [2, 200_000, false], [2, null, true]]);
    const its = await items();
    expect(its.map((i) => [i.step, i.amount, i.ruleId !== null])).toEqual([
      [1, 4_400_000, true], [2, 200_000, true], [2, 400_000, true], [2, 600_000, false],
    ]);
  });

  it("item duplikat (periode, dari, ke) dan aturan duplikat ditolak", async () => {
    await expect(add({ toId: inv, amount: 1 })).rejects.toMatchObject({ code: "DUPLICATE" });
    await expect(add({ toId: inv, amount: 1, scope: "template" })).rejects.toThrow(); // item month sudah ada
  });

  it("ubah nominal: 'This month only' tidak menyentuh template; 'Also template' ikut mengubahnya", async () => {
    const saving1 = await byTo(saving);
    await asA((tx) => updateItem(tx, saving1.id, { amount: 250_000, scope: "month" }));
    expect((await byTo(saving)).amount).toBe(250_000);
    expect((await asA(loadRules)).find((r) => r.toId === saving)!.amount).toBe(200_000);
    await asA((tx) => updateItem(tx, saving1.id, { amount: 300_000, scope: "template" }));
    expect((await byTo(saving)).amount).toBe(300_000);
    expect((await asA(loadRules)).find((r) => r.toId === saving)!.amount).toBe(300_000);
  });

  it("item top-up: 'Also template' ditolak (mengikuti limit), 'This month only' boleh", async () => {
    const t = await byTo(saas);
    await expect(asA((tx) => updateItem(tx, t.id, { amount: 123_000, scope: "template" }))).rejects.toMatchObject({ code: "INVALID" });
    await asA((tx) => updateItem(tx, t.id, { amount: 300_000, scope: "month" }));
    expect((await byTo(saas)).amount).toBe(300_000);
    expect((await asA(loadRules)).find((r) => r.toId === saas)!.isTopup).toBe(true);
  });

  it("item 'This month only' dihapus bersih; template tetap", async () => {
    const invItem = await byTo(inv);
    await asA((tx) => deleteItem(tx, invItem.id, "month"));
    expect((await items()).some((i) => i.toId === inv)).toBe(false);
    expect((await asA(loadRules)).length).toBe(3);
  });

  it("bulan baru dari template: item 'month only' tidak ikut, top-up dihitung ulang, nominal tetap dari template", async () => {
    // simulasi periode baru: kosongkan item periode ini (semua belum tercentang), saldo SaaS berubah
    for (const it of await items()) await asA((tx) => deleteItem(tx, it.id, "month"));
    expect(await items()).toEqual([]);
    await admin.query(`update public.balances set balance = 350000 where pocket_id = $1 and user_id = $2`, [saas, A]); // saldo SaaS 350,000
    const res = await asA((tx) => createFromTemplate(tx));
    expect(res).toMatchObject({ created: 3, skipped: [] });
    const its = await items();
    expect(its.map((i) => [i.step, i.toId, i.amount])).toEqual([
      [1, main, 4_400_000],
      [2, saving, 300_000], // nominal tetap = template (sudah diubah 'Also template')
      [2, saas, 150_000], // top-up baru: 500,000 - 350,000
    ]);
    expect(its.every((i) => i.ruleId !== null && !i.ticked)).toBe(true);
  });

  it("'Create from template' hanya bila periode belum punya item", async () => {
    await expect(asA((tx) => createFromTemplate(tx))).rejects.toMatchObject({ code: "INVALID", message: expect.stringContaining("already has a plan") });
  });

  it("hapus 'Also template' membuang aturan juga; top-up penuh dilewati saat membuat dari template", async () => {
    const s = await byTo(saving);
    await asA((tx) => deleteItem(tx, s.id, "template"));
    expect((await asA(loadRules)).some((r) => r.toId === saving)).toBe(false);
    // SaaS penuh: item top-up tidak dibuat
    for (const it of await items()) await asA((tx) => deleteItem(tx, it.id, "month"));
    await admin.query(`update public.balances set balance = 900000 where pocket_id = $1 and user_id = $2`, [saas, A]);
    const res = await asA((tx) => createFromTemplate(tx));
    expect(res.created).toBe(1); // hanya step 1
    expect(res.skipped.map((s) => s.reason)).toEqual(["FULL"]);
  });

  it("kantong arsip di template dilewati dengan alasan", async () => {
    const extra = await mk("Extra", "cash", "personal", 0);
    await asA((tx) => addItem(tx, { step: 2, fromId: main, toId: extra, amount: 50_000, topup: false, scope: "template" }));
    for (const it of await items()) await asA((tx) => deleteItem(tx, it.id, "month"));
    await asA((tx) => archivePocket(tx, extra));
    const res = await asA((tx) => createFromTemplate(tx));
    expect(res.skipped.some((s) => s.reason === "INACTIVE_POCKET")).toBe(true);
    expect((await items()).some((i) => i.toId === extra)).toBe(false);
  });
});

describe("aturan 6: step 2 terkunci sampai step 1 tercentang", () => {
  let s1: string, s2a: string, s2b: string;
  beforeAll(async () => {
    for (const it of await items()) await asA((tx) => deleteItem(tx, it.id, "month"));
    s1 = await add({ step: 1, fromId: bca, toId: main, amount: 1_000_000 });
    s2a = await add({ step: 2, fromId: main, toId: saving, amount: 200_000 });
    s2b = await add({ step: 2, fromId: main, toId: inv, amount: 300_000 });
  });

  it("tick step 2 saat step 1 belum: terkunci, tidak ada movement", async () => {
    await expect(asA((tx) => tickItem(tx, s2a))).rejects.toMatchObject({ code: "LOCKED", message: "Tick step 1 first." });
    expect(await est(saving)).toBe(1_200_000);
  });

  it("tick step 1 membuat movement (kantong bergeser), lalu step 2 terbuka", async () => {
    const before = [await est(bca), await est(main)];
    await asA((tx) => tickItem(tx, s1));
    expect([await est(bca), await est(main)]).toEqual([before[0]! - 1_000_000, before[1]! + 1_000_000]);
    expect((await byTo(main)).ticked).toBe(true);
    await asA((tx) => tickItem(tx, s2a));
    expect(await est(saving)).toBe(1_400_000);
    // movement terhubung ke item
    const mv = await admin.query(`select amount::text as a from public.movements where allocation_item_id = $1`, [s2a]);
    expect(mv.rows).toEqual([{ a: "200000" }]);
  });

  it("centang dua kali ditolak (satu item = satu movement)", async () => {
    await expect(asA((tx) => tickItem(tx, s2a))).rejects.toMatchObject({ code: "DUPLICATE" });
    expect(Number((await admin.query(`select count(*)::int as n from public.movements where allocation_item_id = $1`, [s2a])).rows[0].n)).toBe(1);
  });

  it("batal centang step 1 ditolak selama ada step 2 tercentang", async () => {
    await expect(asA((tx) => untickItem(tx, s1))).rejects.toMatchObject({ code: "LOCKED", message: "Untick the items in step 2 first." });
    expect((await byTo(main)).ticked).toBe(true);
  });

  it("batal centang step 2 menghapus movement dan mengembalikan saldo; lalu step 1 bisa dibatalkan", async () => {
    await asA((tx) => untickItem(tx, s2a));
    expect(await est(saving)).toBe(1_200_000);
    expect((await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2a)!)).ticked).toBe(false);
    await asA((tx) => untickItem(tx, s1));
    expect((await byTo(main)).ticked).toBe(false);
    await expect(asA((tx) => untickItem(tx, s1))).rejects.toMatchObject({ code: "INVALID", message: "This item is not ticked." });
  });

  it("dua item step 1: step 2 baru terbuka setelah KEDUANYA tercentang", async () => {
    const s1b = await add({ step: 1, fromId: bca, toId: saving, amount: 50_000 });
    await asA((tx) => tickItem(tx, s1)); // satu dari dua
    await expect(asA((tx) => tickItem(tx, s2b))).rejects.toMatchObject({ code: "LOCKED" });
    await asA((tx) => tickItem(tx, s1b)); // keduanya
    await expect(asA((tx) => tickItem(tx, s2b))).resolves.toBeDefined();
    // bersihkan urutan: step 2 dulu, lalu step 1
    await asA((tx) => untickItem(tx, s2b));
    await asA((tx) => untickItem(tx, s1b));
    await asA((tx) => untickItem(tx, s1));
    await asA((tx) => deleteItem(tx, s1b, "month"));
  });
});

describe("aturan 5: item tercentang tidak bisa diubah", () => {
  let s1: string, s2: string;
  beforeAll(async () => {
    for (const it of await items()) await asA((tx) => deleteItem(tx, it.id, "month"));
    s1 = await add({ step: 1, fromId: bca, toId: main, amount: 500_000 });
    s2 = await add({ step: 2, fromId: main, toId: saving, amount: 200_000 });
    await asA((tx) => tickItem(tx, s1));
    await asA((tx) => tickItem(tx, s2));
  });

  it("ubah nominal dan hapus ditolak setelah tercentang", async () => {
    await expect(asA((tx) => updateItem(tx, s2, { amount: 1, scope: "month" }))).rejects.toMatchObject({ code: "LOCKED", message: expect.stringContaining("Untick it first") });
    await expect(asA((tx) => deleteItem(tx, s2, "month"))).rejects.toMatchObject({ code: "LOCKED" });
    await expect(asA((tx) => deleteItem(tx, s2, "template"))).rejects.toMatchObject({ code: "LOCKED" });
    expect((await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2)!)).amount).toBe(200_000);
  });

  it("DB juga menolak menghapus item tercentang walau service dilewati", async () => {
    await expect(asA((tx) => tx.execute(sql.raw(`delete from allocation_items where id = '${s2}'`)))).rejects.toThrow();
  });

  it("setelah batal centang, item bisa diubah lagi", async () => {
    await asA((tx) => untickItem(tx, s2));
    await asA((tx) => updateItem(tx, s2, { amount: 220_000, scope: "month" }));
    expect((await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2)!)).amount).toBe(220_000);
    await asA((tx) => untickItem(tx, s1));
  });

  it("centang dengan nominal baru (dari /transfer) mengubah item lalu mencatat movement sebesar itu", async () => {
    await asA((tx) => tickItem(tx, s1));
    await asA((tx) => tickItem(tx, s2, { amount: 250_000 }));
    expect((await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2)!)).amount).toBe(250_000);
    const mv = await admin.query(`select amount::text as a from public.movements where allocation_item_id = $1`, [s2]);
    expect(mv.rows[0].a).toBe("250000");
    await asA((tx) => untickItem(tx, s2));
    await asA((tx) => untickItem(tx, s1));
  });
});

describe("centang dan pertanyaan 'sudah termasuk saldo?' (aturan 1)", () => {
  it("saldo Main baru diketik: centang tanpa jawaban ditolak dan tidak mengubah apa pun", async () => {
    const its = await items();
    const s1 = its.find((i) => i.step === 1)!;
    const s2 = its.find((i) => i.step === 2)!;
    await asA((tx) => tickItem(tx, s1.id));
    await asA((tx) => saveQuickUpdate(tx, { [bca]: 100_000, [main]: 2_000_000 })); // saldo baru
    await expect(asA((tx) => tickItem(tx, s2.id, { amount: 230_000 }))).rejects.toMatchObject({ code: "NEEDS_CONFIRMATION", field: "alreadyIncluded" });
    const after = await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2.id)!);
    expect(after).toMatchObject({ amount: s2.amount, ticked: false }); // nominal tidak berubah (transaksi dibatalkan)
    const r = await asA((tx) => tickItem(tx, s2.id, { alreadyIncluded: true }));
    expect(r.includedInBalance).toBe(true);
    expect(await est(main)).toBe(2_000_000); // sudah ada di saldo yang diketik
    expect((await asA(async (tx) => (await loadItems(tx, period)).find((i) => i.id === s2.id)!)).ticked).toBe(true);
  });
});

describe("alokasi belum dipindah (dasar daily budget)", () => {
  it("hanya item daily -> non-daily yang belum tercentang", async () => {
    for (const it of await items()) {
      if (it.ticked) await asA((tx) => untickItem(tx, it.id)).catch(() => {});
    }
    for (const it of await items()) if (it.ticked) await asA((tx) => untickItem(tx, it.id)).catch(() => {});
    const pending = await asA((tx) => loadPendingDailyAllocation(tx, period));
    const expected = (await items()).filter((i) => !i.ticked && (i.toId === saving || i.toId === inv || i.toId === saas)).reduce((s, i) => s + i.amount, 0);
    expect(pending).toBe(expected);
  });
});

describe("konfirmasi gaji", () => {
  it("pemasukan 'salary' ke kantong daily; kedua kali ditolak; periode lain tidak dihitung", async () => {
    // gaji bulan lalu (di luar jendela periode ini) tidak dihitung
    await admin.query(`insert into public.movements (user_id, to_pocket_id, amount, income_source, occurred_at) values ($1,$2,9000000,'salary', now() - interval '70 days')`, [A, main]);
    const ctx = await asA(getPeriodContext);
    expect((await asA((tx) => loadSalaryInPeriod(tx, ctx.period, ctx.paydayDay, ctx.timezone))).amount).toBe(0);

    await expect(asA((tx) => confirmSalary(tx, { amount: 5_000_000, toId: saving }))).rejects.toMatchObject({ code: "INVALID", field: "toId" });
    await expect(asA((tx) => confirmSalary(tx, { amount: 5_000_000, toId: saas }))).rejects.toMatchObject({ code: "INVALID" });
    const r = await asA((tx) => confirmSalary(tx, { amount: 5_000_000, toId: bca, alreadyIncluded: false }));
    expect(r.kind).toBe("income");
    const sal = await asA((tx) => loadSalaryInPeriod(tx, ctx.period, ctx.paydayDay, ctx.timezone));
    expect(sal).toEqual({ amount: 5_000_000, toId: bca });
    await expect(asA((tx) => confirmSalary(tx, { amount: 1, toId: bca }))).rejects.toMatchObject({ code: "DUPLICATE" });
  });
});

describe("freelance", () => {
  const input = (over = {}) => ({
    amount: 2_000_000, freelanceId: freelance, reserveId: saas, selfId: main, emergencyId: ef, emergencyAmount: 600_000,
    alreadyIncluded: false as boolean | undefined, ...over,
  });

  it("mencatat pemasukan freelance dan memberi saran yang lewat Main (bukan usaha -> investasi)", async () => {
    await admin.query(`update public.balances set balance = 500000 where pocket_id = $1 and user_id = $2`, [saas, A]); // cadangan 500,000
    const before = (await est(freelance))!;
    const r = await asA((tx) => recordFreelance(tx, input()));
    expect(await est(freelance)).toBe(before + 2_000_000);
    expect(r.reserveTargetMonths).toBe(3);
    expect(r.suggestions.map((s) => [s.key, s.amount])).toEqual([["reserve", 1_000_000], ["self", 1_000_000], ["emergency", 600_000]]);
    expect(r.suggestions.find((s) => s.key === "emergency")).toMatchObject({ fromId: main, toId: ef });
    const src = await admin.query(`select income_source from public.movements where user_id = $1 and to_pocket_id = $2 and income_source is not null`, [A, freelance]);
    expect(src.rows).toEqual([{ income_source: "freelance" }]);
  });

  it("tiap saran dicatat sendiri; usaha langsung ke investasi ditolak", async () => {
    const mv = (from: string, to: string, amount: number) =>
      asA((tx) => recordMovement(tx, { amount, from, to, incomeSource: undefined, alreadyIncluded: false, note: "Freelance", allocationItemId: undefined, occurredAt: undefined }));
    const saasBefore = (await est(saas))!;
    expect((await mv(freelance, saas, 1_000_000)).kind).toBe("normal");
    expect(await est(saas)).toBe(saasBefore + 1_000_000);
    expect((await mv(freelance, main, 1_000_000)).kind).toBe("business_to_personal");
    expect((await mv(main, ef, 600_000)).kind).toBe("to_investment");
    await expect(mv(freelance, ef, 1)).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });

  it("jenis kantong yang salah ditolak; dana darurat terlalu besar tidak disarankan", async () => {
    await expect(asA((tx) => recordFreelance(tx, input({ freelanceId: main })))).rejects.toMatchObject({ code: "INVALID", field: "freelanceId" });
    await expect(asA((tx) => recordFreelance(tx, input({ reserveId: freelance, freelanceId: saas })))).rejects.toMatchObject({ code: "INVALID" });
    await expect(asA((tx) => recordFreelance(tx, input({ selfId: saving })))).rejects.toMatchObject({ code: "INVALID", field: "selfId" });
    const big = await asA((tx) => recordFreelance(tx, input({ amount: 100_000, emergencyAmount: 900_000 })));
    expect(big.emergencyTooLarge).toBe(true);
    expect(big.suggestions.some((s) => s.key === "emergency")).toBe(false);
  });
});

describe("isolasi antar user", () => {
  it("user B tidak melihat atau mengubah rencana user A", async () => {
    const some = (await items())[0];
    expect(await asB(async (tx) => loadItems(tx, period))).toEqual([]);
    expect(await asB(loadRules)).toEqual([]);
    await expect(asB((tx) => tickItem(tx, some.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asB((tx) => untickItem(tx, some.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asB((tx) => updateItem(tx, some.id, { amount: 1, scope: "month" }))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asB((tx) => deleteItem(tx, some.id, "template"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(asB((tx) => createFromTemplate(tx))).rejects.toMatchObject({ code: "INVALID" });
    await expect(asB((tx) => confirmSalary(tx, { amount: 1, toId: main }))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
