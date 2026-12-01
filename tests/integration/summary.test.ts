import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildHomeView, periodFlows } from "@/domain";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { loadCheckin, loadFullCheckins, loadOpenings, loadPreviousFull } from "@/server/queries/checkins";
import { loadHomeInput } from "@/server/queries/home";
import { dbNow, loadMovementsBetween } from "@/server/queries/movements";
import { loadPortfolio, loadSettings } from "@/server/queries/portfolio";
import { loadCheckinSummary } from "@/server/queries/summary";
import { getPeriodContext } from "@/server/services/allocation";
import { saveFullCheckin } from "@/server/services/checkins";
import { recordMovement } from "@/server/services/movements";
import { createPocket } from "@/server/services/pockets";

// Fixture November (SPEC bagian 10) dimasukkan ke database nyata; ringkasan dibaca lewat loader yang dipakai halaman.
type Fx = {
  pockets: { key: string; platform: string; name: string; pocketGroup: string; kind: string; goal: string }[];
  openingCheckin: { takenAt: string; balances: Record<string, number> };
  quickCheckin: { takenAt: string; balances: Record<string, number> };
  closingCheckin: { takenAt: string; balances: Record<string, number> };
  movements: { from: string | null; to: string | null; amount: number; incomeSource: string | null; occurredAt: string }[];
  expected: { summary: Record<string, number>; summaryWithoutStockbitMovement: { usedPersonal: number; investmentGain: number } };
};
const fx = JSON.parse(readFileSync("tests/fixtures/november.json", "utf8")) as Fx;

const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;
const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

const goalDefs: Record<string, { target?: number; months?: number; committed?: boolean }> = {
  "Daily needs": {}, "Emergency fund": { target: 12_000_000 }, Savings: {}, Investments: {}, Arisan: { target: 600_000, committed: true }, Business: { months: 3 },
};
const ids = new Map<string, string>(); // key fixture -> id kantong
let openingId: string, closingId: string;

async function insertCheckin(kind: string, c: { takenAt: string; balances: Record<string, number> }): Promise<string> {
  const r = await admin.query(`insert into public.checkins (user_id, kind, taken_at) values ($1,$2,$3) returning id`, [A, kind, c.takenAt]);
  for (const [key, balance] of Object.entries(c.balances)) {
    await admin.query(`insert into public.balances (checkin_id, pocket_id, user_id, balance) values ($1,$2,$3,$4)`, [r.rows[0].id, ids.get(key), A, balance]);
  }
  return r.rows[0].id as string;
}

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  await admin.query(`delete from public.pockets where user_id = $1`, [A]);
  await admin.query(`delete from public.goals where user_id = $1`, [A]);
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));

  const goalIds = new Map<string, string>();
  for (const [index, [name, g]] of Object.entries(goalDefs).entries()) {
    const r = await admin.query(
      `insert into public.goals (user_id, name, target_amount, target_months, is_committed, sort_order) values ($1,$2,$3,$4,$5,$6) returning id`,
      [A, name, g.target ?? null, g.months ?? null, g.committed ?? false, index],
    );
    goalIds.set(name, r.rows[0].id);
  }
  for (const p of fx.pockets) {
    const r = await admin.query(
      `insert into public.pockets (user_id, goal_id, platform, name, pocket_group, kind, monthly_limit) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [A, goalIds.get(p.goal), p.platform, p.name, p.pocketGroup, p.kind, p.key === "Bank Jago/SaaS" ? 500_000 : null],
    );
    ids.set(p.key, r.rows[0].id);
  }
  openingId = await insertCheckin("full", fx.openingCheckin);
  await insertCheckin("quick", fx.quickCheckin);
  closingId = await insertCheckin("full", fx.closingCheckin);

  // rencana alokasi November: item step 1 (BCA -> Main) dan 7 item step 2, semuanya tercentang (movement menunjuknya)
  const plan: [number, string, string][] = [
    [1, "BCA/Main account", "Bank Jago/Main"], [2, "Bank Jago/Main", "Bank Jago/SaaS"], [2, "Bank Jago/Main", "Bank Jago/Saving"],
    [2, "Bank Jago/Main", "Bank Jago/Arisan"], [2, "Bank Jago/Main", "Bibit/Emergency Fund"], [2, "Bank Jago/Main", "Bibit/Savings"],
    [2, "Bank Jago/Main", "Stockbit/Portfolio"], [2, "Bank Jago/Main", "Nanovest/Portfolio"],
  ];
  const itemId = new Map<string, string>();
  for (const [i, [step, from, to]] of plan.entries()) {
    const amount = fx.movements.find((m) => m.from === from && m.to === to)!.amount;
    const r = await admin.query(
      `insert into public.allocation_items (user_id, period, step, from_pocket_id, to_pocket_id, amount, sort_order) values ($1,'2026-11-01',$2,$3,$4,$5,$6) returning id`,
      [A, step, ids.get(from), ids.get(to), amount, i],
    );
    itemId.set(`${from}>${to}`, r.rows[0].id);
  }
  for (const m of fx.movements) {
    await admin.query(
      `insert into public.movements (user_id, from_pocket_id, to_pocket_id, amount, income_source, allocation_item_id, occurred_at) values ($1,$2,$3,$4,$5,$6,$7)`,
      [A, m.from ? ids.get(m.from) : null, m.to ? ids.get(m.to) : null, m.amount, m.incomeSource, itemId.get(`${m.from}>${m.to}`) ?? null, m.occurredAt],
    );
  }
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

const summaryOf = (checkinId: string) =>
  asA(async (tx) => {
    const current = (await loadCheckin(tx, checkinId))!;
    const previous = (await loadPreviousFull(tx, current.takenAt, current.id))!;
    const portfolio = await loadPortfolio(tx);
    return loadCheckinSummary(tx, {
      current, previous, openings: await loadOpenings(tx, previous.takenAt, current.takenAt),
      pockets: portfolio.pockets, goals: portfolio.goals, settings: await loadSettings(tx),
    });
  });

describe("ringkasan check-in dari database (fixture November)", () => {
  it("asal perubahan sama dengan fixture dan identitas = 0", async () => {
    const s = await summaryOf(closingId);
    expect(s.period).toMatchObject({
      totalOpening: fx.expected.summary.totalOpening, totalClosing: fx.expected.summary.totalClosing, income: fx.expected.summary.income,
      investmentDeposit: fx.expected.summary.investmentDeposit, usedPersonal: fx.expected.summary.usedPersonal,
      usedBusiness: fx.expected.summary.usedBusiness, investmentGain: fx.expected.summary.investmentGain, newlyTracked: 0, identityGap: 0,
    });
    expect(s.warnings).toEqual([]);
    expect(s.allocationPeriod).toBe("2026-11");
    expect(s.changes.delta).toBe(2_670_000);
  });

  it("actual vs plan: Daily needs 1.85M dari 2M (gaji 5M - step 2 3M), dan semua goal sesuai rencana", async () => {
    const s = await summaryOf(closingId);
    const row = (k: string) => s.plan.rows.find((r) => r.key === k || r.label === k)!;
    expect(row("daily")).toMatchObject({ actual: 1_850_000, plan: 2_000_000, percent: 93 });
    expect(Object.fromEntries(s.plan.rows.filter((r) => r.key !== "daily").map((r) => [r.label, [r.actual, r.plan]]))).toEqual({
      Business: [400_000, 400_000], "Emergency fund": [800_000, 800_000], Arisan: [100_000, 100_000], Savings: [600_000, 600_000], Investments: [1_100_000, 1_100_000],
    });
    expect(s.plan.dailyUnderPlan).toBe(150_000);
  });

  it("check-in pertama (tanpa pembanding) tidak punya ringkasan periode", async () => {
    expect(await asA((tx) => loadPreviousFull(tx, new Date(fx.openingCheckin.takenAt), openingId))).toBeNull();
  });

  it("satu setoran lupa dicatat: dua angka rusak, identitas tetap 0, tanpa peringatan di ambang 10%", async () => {
    const stock = ids.get("Stockbit/Portfolio")!;
    const saved = (await admin.query(`select * from public.movements where to_pocket_id = $1 and user_id = $2`, [stock, A])).rows[0];
    await admin.query(`delete from public.movements where id = $1`, [saved.id]);
    const s = await summaryOf(closingId);
    expect(s.period).toMatchObject({ usedPersonal: fx.expected.summaryWithoutStockbitMovement.usedPersonal, investmentGain: fx.expected.summaryWithoutStockbitMovement.investmentGain, identityGap: 0 });
    expect(s.warnings).toEqual([]); // 770,000 / 10,500,000 = 7.3%
    // dikembalikan supaya tes berikutnya memakai data lengkap
    await admin.query(
      `insert into public.movements (user_id, from_pocket_id, to_pocket_id, amount, allocation_item_id, occurred_at) values ($1,$2,$3,$4,$5,$6)`,
      [A, saved.from_pocket_id, saved.to_pocket_id, saved.amount, saved.allocation_item_id, saved.occurred_at],
    );
  });
});

describe("kantong baru dan arus sejak check-in terakhir", () => {
  let newPocket: string;
  let secondFull: string;

  it("kantong baru di tengah periode masuk 'Newly tracked' dan identitas tetap 0", async () => {
    newPocket = (
      await asA((tx) =>
        createPocket(tx, { platform: "Jenius", name: "Holiday", goalId: "new", newGoalName: "Holiday fund", group: "personal", kind: "cash", monthlyLimit: undefined, openingBalance: 1_000_000 }),
      )
    ).pocketId;
    const closing = (await asA(loadPortfolio)).estimates;
    const balances: Record<string, number> = {};
    for (const [key, id] of ids) balances[id] = fx.closingCheckin.balances[key];
    balances[newPocket] = 1_250_000;
    expect(closing.size).toBe(11);
    secondFull = await asA((tx) => saveFullCheckin(tx, balances));
    const s = await summaryOf(secondFull);
    expect(s.period).toMatchObject({ newlyTracked: 1_000_000, identityGap: 0, totalOpening: 16_820_000, totalClosing: 18_070_000 });
    expect(s.changes.newlyTracked).toBe(1_000_000);
    // 1,000,000 newly tracked + 250,000 yang naik tanpa arus tercatat = pemasukan belum dicatat? -> terpakai pribadi negatif
    expect(s.period.usedPersonal).toBe(-250_000);
    expect(s.warnings).toEqual([{ kind: "INCOME_NOT_RECORDED", scope: "personal", amount: -250_000 }]);
  });

  it("arus sejak full check-in terakhir terbaca otomatis dan sudah termasuk estimate", async () => {
    await asA((tx) => recordMovement(tx, { amount: 700_000, from: null, to: newPocket, incomeSource: "other", alreadyIncluded: false, note: undefined, allocationItemId: undefined, occurredAt: undefined }));
    const flows = await asA(async (tx) => {
      const last = (await loadFullCheckins(tx, 1))[0];
      return periodFlows(await loadMovementsBetween(tx, last.takenAt, await dbNow(tx)), (await loadPortfolio(tx)).pockets);
    });
    expect(flows).toMatchObject({ incomePersonal: 700_000, count: 1 });
    expect((await asA(loadPortfolio)).estimates.get(newPocket)).toBe(1_950_000);
  });

  it("user B tidak melihat arus maupun ringkasan user A", async () => {
    expect(await asB(async (tx) => loadMovementsBetween(tx, new Date(0), await dbNow(tx)))).toEqual([]);
    expect(await asB((tx) => loadCheckin(tx, closingId))).toBeNull();
  });
});

describe("Daily budget di Home (loader)", () => {
  it("memakai jam DB, tanggal gajian, dan alokasi daily -> non-daily yang belum dicentang", async () => {
    const ctx = await asA(getPeriodContext);
    const main = ids.get("Bank Jago/Main")!;
    const target = ids.get("Bank Jago/Freelance")!; // pasangan yang belum ada di rencana November
    await admin.query(
      `insert into public.allocation_items (user_id, period, step, from_pocket_id, to_pocket_id, amount, sort_order) values ($1,$2,2,$3,$4,350000,0)`,
      [A, `${ctx.period}-01`, main, target],
    );
    const input = await asA(loadHomeInput);
    expect(input.budget).toMatchObject({ today: ctx.today, paydayDay: 25, pendingAllocation: 350_000 });
    const v = buildHomeView(input);
    const dailyEstimate = [ids.get("BCA/Main account")!, main].reduce((s, id) => s + (input.estimates.get(id) ?? 0), 0);
    expect(v.budget).toMatchObject({ dailyEstimate, pendingAllocation: 350_000 });
    expect(v.budget!.perDay).toBe(Math.floor((dailyEstimate - 350_000) / v.budget!.days));
    expect(v.budget!.days).toBeGreaterThanOrEqual(1);
  });
});
