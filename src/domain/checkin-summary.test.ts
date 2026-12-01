import { describe, expect, it } from "vitest";
import { actualVsPlan, buildCheckinSummary, DEFAULT_GAIN_THRESHOLD, summaryWarnings } from "./checkin-summary";
import { periodFlows, summarizePeriod } from "./summary";
import { buildHomeView } from "./home-view";
import { estimateAll } from "./estimate";
import type { ItemInfo } from "./allocation-plan";
import { closing, expected, goals, movements, opening, pockets, quick, toMap } from "../../tests/helpers/november";

// Rencana alokasi November pada fixture: 1 item step 1 dan 7 item step 2, semuanya sudah dicentang.
const item = (id: string, step: 1 | 2, from: string, to: string, amount: number, ticked = true): ItemInfo => ({
  id, ruleId: null, step, fromId: from, toId: to, amount, sortOrder: 0, ticked,
});
const items: ItemInfo[] = [
  item("a", 1, "BCA/Main account", "Bank Jago/Main", 4_400_000),
  item("b", 2, "Bank Jago/Main", "Bank Jago/SaaS", 400_000),
  item("c", 2, "Bank Jago/Main", "Bank Jago/Saving", 200_000),
  item("d", 2, "Bank Jago/Main", "Bank Jago/Arisan", 100_000),
  item("e", 2, "Bank Jago/Main", "Bibit/Emergency Fund", 600_000),
  item("f", 2, "Bank Jago/Main", "Bibit/Savings", 600_000),
  item("g", 2, "Bank Jago/Main", "Stockbit/Portfolio", 800_000),
  item("h", 2, "Bank Jago/Main", "Nanovest/Portfolio", 300_000),
];

const base = {
  pockets,
  goals,
  previous: { takenAt: opening.takenAt, balances: toMap(opening.balances) },
  current: { takenAt: closing.takenAt, balances: toMap(closing.balances) },
  openings: new Map<string, number>(),
  movements,
  items,
  salary: 5_000_000 as number | null,
};

describe("buildCheckinSummary (fixture November): identitas ringkasan", () => {
  const s = buildCheckinSummary(base);

  it("asal perubahan sama dengan fixture dan identitas = 0", () => {
    expect(s.period).toMatchObject({
      totalOpening: expected.summary.totalOpening,
      totalClosing: expected.summary.totalClosing,
      income: expected.summary.income,
      investmentDeposit: expected.summary.investmentDeposit,
      usedPersonal: expected.summary.usedPersonal,
      usedBusiness: expected.summary.usedBusiness,
      investmentGain: expected.summary.investmentGain,
      newlyTracked: 0,
      identityGap: 0,
      investmentOpening: 10_500_000,
    });
    expect(s.changes.delta).toBe(2_670_000);
    // total awal + newly tracked + pemasukan - terpakai pribadi - terpakai usaha + untung/rugi = total akhir
    const p = s.period;
    expect(p.totalOpening + p.newlyTracked + p.income - p.usedPersonal - p.usedBusiness + p.investmentGain).toBe(p.totalClosing);
  });

  it("tanpa peringatan pada data lengkap", () => {
    expect(s.warnings).toEqual([]);
  });

  it("actual vs plan: Daily needs 1.85M dari 2M, dan tiap goal sesuai rencana (mockup Ringkasan)", () => {
    const row = (key: string) => s.plan.rows.find((r) => r.key === key || r.label === key)!;
    expect(row("daily")).toMatchObject({ actual: 1_850_000, plan: 2_000_000, percent: 93 });
    expect(row("Business")).toMatchObject({ actual: 400_000, plan: 400_000, percent: 100 });
    expect(row("Emergency fund")).toMatchObject({ actual: 800_000, plan: 800_000 }); // Saving 200K + Bibit 600K
    expect(row("Savings")).toMatchObject({ actual: 600_000, plan: 600_000 });
    expect(row("Investments")).toMatchObject({ actual: 1_100_000, plan: 1_100_000 }); // Stockbit 800K + Nanovest 300K
    expect(row("Arisan")).toMatchObject({ actual: 100_000, plan: 100_000, column: "committed" });
    expect(s.plan.rows).toHaveLength(6);
    expect(s.plan.dailyUnderPlan).toBe(150_000); // "Daily needs were Rp150,000 under plan"
  });

  it("satu setoran lupa dicatat: dua angka rusak sekaligus, identitas tetap 0 (peringatan bergantung ambang)", () => {
    const noStockbit = buildCheckinSummary({ ...base, movements: movements.filter((m) => m.to !== "Stockbit/Portfolio") });
    expect(noStockbit.period).toMatchObject({ usedPersonal: 2_650_000, investmentGain: 770_000, identityGap: 0 });
    // 770,000 / 10,500,000 = 7.3%: di bawah ambang 10% bawaan, di atas ambang 5%
    expect(noStockbit.warnings).toEqual([]);
    expect(summaryWarnings(noStockbit.period, { gainThreshold: 0.05 })).toEqual([
      { kind: "DEPOSIT_NOT_RECORDED", gain: 770_000, opening: 10_500_000, threshold: 0.05 },
    ]);
  });
});

describe("summaryWarnings (aturan 7)", () => {
  const ok = summarizePeriod({
    pockets, start: base.previous, end: base.current, newlyTracked: [], movements,
  });

  it("terpakai < 0: pemasukan belum dicatat (pribadi dan usaha)", () => {
    const noIncome = movements.filter((m) => m.from !== null);
    const s = buildCheckinSummary({ ...base, movements: noIncome });
    expect(s.period.usedPersonal).toBe(1_850_000 - 5_000_000);
    expect(s.warnings).toEqual([{ kind: "INCOME_NOT_RECORDED", scope: "personal", amount: -3_150_000 }]);
    expect(summaryWarnings({ ...ok, usedBusiness: -1 })).toContainEqual({ kind: "INCOME_NOT_RECORDED", scope: "business", amount: -1 });
  });
  it("untung investasi > ambang x nilai awal; tepat di ambang tidak memperingatkan", () => {
    expect(DEFAULT_GAIN_THRESHOLD).toBe(0.1);
    const w = (gain: number, opening = 1_000_000, t?: number) => summaryWarnings({ ...ok, investmentGain: gain, investmentOpening: opening, identityGap: 0 }, { gainThreshold: t });
    expect(w(100_000)).toEqual([]); // tepat 10%
    expect(w(100_001)).toHaveLength(1);
    expect(w(-500_000)).toEqual([]); // penurunan nilai = pasar, bukan peringatan
    expect(w(5, 0)).toEqual([]); // tanpa nilai awal investasi tidak ada dasar perbandingan
    expect(w(250_000, 1_000_000, 0.3)).toEqual([]); // ambang bisa disetel
  });
  it("identitas tidak nol dilaporkan sebagai kesalahan hitung", () => {
    expect(summaryWarnings({ ...ok, identityGap: 5 })).toEqual([{ kind: "IDENTITY_BROKEN", gap: 5 }]);
  });
});

describe("kantong baru dan arsip: identitas selalu 0", () => {
  it("kantong baru dengan catatan opening: masuk newly tracked", () => {
    const prev = toMap(opening.balances);
    prev.delete("Nanovest/Portfolio");
    const s = buildCheckinSummary({ ...base, previous: { takenAt: opening.takenAt, balances: prev }, openings: new Map([["Nanovest/Portfolio", 800_000]]) });
    expect(s.period.newlyTracked).toBe(800_000);
    expect(s.period.identityGap).toBe(0);
    expect(s.changes.newlyTracked).toBe(800_000);
  });
  it("kantong baru tanpa catatan opening: saldo sekarang dipakai, identitas tetap 0", () => {
    const prev = toMap(opening.balances);
    prev.delete("Nanovest/Portfolio");
    const s = buildCheckinSummary({ ...base, previous: { takenAt: opening.takenAt, balances: prev } });
    expect(s.period.identityGap).toBe(0);
  });
  it("kantong diarsip (hilang dari check-in baru, saldo 0)", () => {
    const cur = toMap(closing.balances);
    cur.delete("Bank Jago/Freelance"); // saldo 0 di kedua check-in
    const s = buildCheckinSummary({ ...base, current: { takenAt: closing.takenAt, balances: cur }, pockets: pockets.map((p) => (p.id === "Bank Jago/Freelance" ? { ...p, archived: true } : p)) });
    expect(s.period.identityGap).toBe(0);
    expect(s.period.totalClosing).toBe(16_820_000);
  });
});

describe("actualVsPlan: kasus tepi", () => {
  const args = { items, pockets, goals, salary: 5_000_000 as number | null, usedPersonal: 1_850_000 };
  it("tanpa gaji terkonfirmasi: tidak ada baris Daily needs, baris goal tetap ada", () => {
    const r = actualVsPlan({ ...args, salary: null });
    expect(r.rows.some((x) => x.key === "daily")).toBe(false);
    expect(r.rows).toHaveLength(5);
    expect(r.dailyUnderPlan).toBeNull();
  });
  it("tanpa rencana: tidak ada baris sama sekali", () => {
    expect(actualVsPlan({ ...args, items: [] })).toEqual({ rows: [], dailyUnderPlan: null });
  });
  it("rencana melebihi gaji (sisa kebutuhan <= 0): Daily needs tidak ditampilkan", () => {
    expect(actualVsPlan({ ...args, salary: 2_000_000 }).rows.some((x) => x.key === "daily")).toBe(false);
  });
  it("item belum tercentang tidak dihitung sebagai aktual; di atas rencana: persen > 100 dan di atas rencana", () => {
    const partial = items.map((i) => (i.id === "g" ? { ...i, ticked: false } : i));
    expect(actualVsPlan({ ...args, items: partial }).rows.find((r) => r.label === "Investments")).toMatchObject({ actual: 300_000, plan: 1_100_000, percent: 27 });
    const over = actualVsPlan({ ...args, usedPersonal: 2_300_000 });
    expect(over.rows[0]).toMatchObject({ actual: 2_300_000, plan: 2_000_000, percent: 115 });
    expect(over.dailyUnderPlan).toBe(-300_000);
  });
  it("terpakai negatif dihitung 0 untuk Daily needs", () => {
    expect(actualVsPlan({ ...args, usedPersonal: -50 }).rows[0].actual).toBe(0);
  });
});

describe("periodFlows", () => {
  it("fixture: pemasukan 5,000,000 (pribadi), setoran investasi 2,300,000, 9 movement", () => {
    expect(periodFlows(movements, pockets)).toEqual({
      incomePersonal: 5_000_000, incomeBusiness: 0, spendingPersonal: 0, spendingBusiness: 0,
      fromBusiness: 0, toBusiness: 400_000, deposit: 2_300_000, withdrawal: 0, count: 9,
    });
  });
  it("dibatasi rentang (after, upTo]", () => {
    const t = (iso: string) => new Date(iso);
    const f = periodFlows(movements, pockets, { after: t("2026-11-25T07:00:00+07:00"), upTo: t("2026-11-25T08:00:00+07:00") });
    expect(f.incomePersonal).toBe(0); // gaji tepat di batas bawah: tidak termasuk
    expect(f.count).toBe(8);
  });
  it("uang keluar ke luar dipisah menurut grup", () => {
    const f = periodFlows(
      [
        { from: "Bank Jago/Main", to: null, amount: 70_000, occurredAt: new Date("2026-11-26T00:00:00Z") },
        { from: "Bank Jago/SaaS", to: null, amount: 30_000, occurredAt: new Date("2026-11-26T00:00:00Z") },
      ],
      pockets,
    );
    expect(f).toMatchObject({ spendingPersonal: 70_000, spendingBusiness: 30_000, count: 2 });
  });
});

describe("Daily budget di Home", () => {
  const estimates = estimateAll(pockets, [...opening.snapshots, ...quick.snapshots, ...closing.snapshots], movements);
  const input = {
    pockets, goals, estimates,
    fulls: [{ takenAt: opening.takenAt, total: 14_150_000 }, { takenAt: closing.takenAt, total: 16_820_000 }],
    hasActivityAfterLastFull: false, timeZone: "Asia/Jakarta",
  };
  it("2,050,000 saldo daily, 26 Nov, gajian 25 -> 29 hari; Rp70,689 per hari (SPEC bagian 10)", () => {
    const v = buildHomeView({ ...input, budget: { today: "2026-11-26", paydayDay: 25, pendingAllocation: 0 } });
    expect(v.budget).toEqual({ perDay: 70_689, days: 29, dailyEstimate: 2_050_000, pendingAllocation: 0 });
  });
  it("alokasi belum dipindah mengurangi anggaran", () => {
    const v = buildHomeView({ ...input, budget: { today: "2026-11-26", paydayDay: 25, pendingAllocation: 1_000_000 } });
    // (2,050,000 - 1,000,000) / 29 = 36,206.9 -> 36,206
    expect(v.budget).toEqual({ perDay: 36_206, days: 29, dailyEstimate: 2_050_000, pendingAllocation: 1_000_000 });
  });
  it("tanpa masukan budget atau tanpa kantong daily: null", () => {
    expect(buildHomeView(input).budget).toBeNull();
    const noDaily = pockets.filter((p) => p.kind !== "daily");
    expect(buildHomeView({ ...input, pockets: noDaily, budget: { today: "2026-11-26", paydayDay: 25, pendingAllocation: 0 } }).budget).toBeNull();
  });
});
