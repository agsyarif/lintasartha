import { describe, expect, it } from "vitest";
import { buildHomeView } from "./home-view";
import { estimateAll } from "./estimate";
import { formatDayMonth, formatMonthShort } from "./dates";
import { closing, goals, movements, opening, pockets, quick } from "../../tests/helpers/november";

const snapshots = [...opening.snapshots, ...quick.snapshots, ...closing.snapshots];
const fulls = [
  { takenAt: opening.takenAt, total: 14_150_000 },
  { takenAt: closing.takenAt, total: 16_820_000 },
];
const base = {
  pockets,
  goals,
  estimates: estimateAll(pockets, snapshots, movements),
  fulls,
  hasActivityAfterLastFull: false,
  timeZone: "Asia/Jakarta",
};

// SPEC bagian 10: Home dari saldo akhir fixture.
describe("buildHomeView (fixture November)", () => {
  const v = buildHomeView(base);

  it("total, tiga kolom, dan perubahan", () => {
    expect(v.total).toBe(16_820_000);
    expect(v.columns).toEqual({ personal: 16_020_000, committed: 300_000, business: 500_000 });
    expect(v.change).toEqual({ delta: 2_670_000, baselineAt: opening.takenAt });
    expect(v.verifiedAt).toEqual(closing.takenAt);
    expect(v.isEstimated).toBe(false);
  });

  it("By goal dan By account", () => {
    expect(v.byGoal.map((s) => [s.label, s.amount, s.percent])).toEqual([
      ["Emergency fund", 6_030_000, 36],
      ["Investments", 4_180_000, 25],
      ["Savings", 3_760_000, 22],
      ["Daily needs", 2_050_000, 12],
      ["Business", 500_000, 3],
      ["Arisan", 300_000, 2],
    ]);
    expect(v.byAccount.map((s) => [s.label, s.amount, s.percent])).toEqual([
      ["Bibit", 8_590_000, 51],
      ["Bank Jago", 3_400_000, 20],
      ["Stockbit", 3_050_000, 18],
      ["Nanovest", 1_130_000, 7],
      ["BCA", 650_000, 4],
    ]);
  });

  it("Target progress: Emergency 50%, Arisan 50%, Runway 33%; 0 of 3 reached", () => {
    expect(v.targets.map((t) => [t.name, t.percent, t.column])).toEqual([
      ["Emergency fund", 50, "personal"],
      ["Arisan", 50, "committed"],
      ["Business", 33, "business"],
    ]);
    expect(v.targets[0]).toMatchObject({ kind: "amount", current: 6_030_000, target: 12_000_000 });
    expect(v.targets[2]).toMatchObject({ kind: "runway", current: 1, target: 3, needsLimit: false });
    expect(v.reachedCount).toBe(0);
  });

  it("tren: satu titik per bulan", () => {
    expect(v.trend.map((p) => [p.month, p.total])).toEqual([
      ["2026-10", 14_150_000],
      ["2026-11", 16_820_000],
    ]);
  });
});

describe("buildHomeView: kasus lain", () => {
  it("ada aktivitas sesudah full check-in: Estimated dan dibandingkan dengan full terakhir", () => {
    const withSalary = [...movements, { from: null, to: "BCA/Main account", amount: 1_000_000, occurredAt: new Date("2026-11-27T07:00:00+07:00") }];
    const v = buildHomeView({
      ...base,
      estimates: estimateAll(pockets, snapshots, withSalary),
      hasActivityAfterLastFull: true,
    });
    expect(v.isEstimated).toBe(true);
    expect(v.total).toBe(17_820_000);
    expect(v.change).toEqual({ delta: 1_000_000, baselineAt: closing.takenAt });
  });

  it("belum ada full check-in: tanpa perubahan dan tanpa verified", () => {
    const v = buildHomeView({ ...base, fulls: [], hasActivityAfterLastFull: false });
    expect(v.change).toBeNull();
    expect(v.verifiedAt).toBeNull();
    expect(v.isEstimated).toBe(false);
  });

  it("satu full check-in: tanpa pembanding (null)", () => {
    expect(buildHomeView({ ...base, fulls: [fulls[1]] }).change).toBeNull();
  });

  it("tanpa kantong: kosong", () => {
    const v = buildHomeView({ ...base, pockets: [], estimates: new Map(), fulls: [] });
    expect(v).toMatchObject({ isEmpty: true, total: 0, targets: expect.any(Array) });
  });

  it("runway tanpa monthly_limit usaha: butuh limit, tidak membagi nol", () => {
    const noLimit = pockets.map((p) => ({ ...p, monthlyLimit: null }));
    const t = buildHomeView({ ...base, pockets: noLimit }).targets.find((x) => x.kind === "runway")!;
    expect(t).toMatchObject({ percent: 0, needsLimit: true, reached: false });
  });

  it("target tercapai dihitung", () => {
    const g = goals.map((x) => (x.name === "Arisan" ? { ...x, targetAmount: 300_000 } : x));
    expect(buildHomeView({ ...base, goals: g }).reachedCount).toBe(1);
  });

  it("kantong arsip tidak ikut hitungan", () => {
    const archived = pockets.map((p) => (p.id === "Stockbit/Portfolio" ? { ...p, archived: true } : p));
    const v = buildHomeView({ ...base, pockets: archived, estimates: estimateAll(archived, snapshots, movements) });
    expect(v.total).toBe(16_820_000 - 3_050_000);
    expect(v.byAccount.find((s) => s.label === "Stockbit")).toBeUndefined();
  });
});

describe("label tanggal", () => {
  it("formatDayMonth dan formatMonthShort", () => {
    expect(formatDayMonth("2026-10-26")).toBe("26 Oct");
    expect(formatMonthShort("2026-11")).toBe("Nov");
    expect(() => formatMonthShort("2026-13")).toThrow();
  });
});
