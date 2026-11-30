import { describe, expect, it } from "vitest";
import { estimateAll, totalChange, totalOf, verification } from "./estimate";
import { homeTotals } from "./home";
import { amountProgress, runwayMonths, runwayProgress } from "./goals";
import { summarizePeriod } from "./summary";
import { trend } from "./trend";
import { closing, expected, goals, movements, opening, pockets, quick, toMap } from "../../tests/helpers/november";

describe("estimate (fixture November)", () => {
  it("sebelum quick update: total = saldo awal + gaji", () => {
    const est = estimateAll(pockets, opening.snapshots, movements);
    expect(totalOf(est)).toBe(expected.estimateBeforeQuick.total);
    expect(est.get("Stockbit/Portfolio")).toBe(expected.estimateBeforeQuick["Stockbit/Portfolio"]);
  });

  it("setelah quick update: arus lama tidak dihitung dua kali", () => {
    const est = estimateAll(pockets, [...opening.snapshots, ...quick.snapshots], movements);
    expect(totalOf(est)).toBe(expected.estimateAfterQuick.total);
    expect(est.get("BCA/Main account")).toBe(expected.estimateAfterQuick["BCA/Main account"]);
    expect(est.get("Stockbit/Portfolio")).toBe(expected.estimateAfterQuick["Stockbit/Portfolio"]);
  });

  it("menjumlah saldo terakhir saja memang salah (14,450,000)", () => {
    const latestSum = 14_150_000 - 600_000 - 1_300_000 + 700_000 + 1_500_000;
    expect(latestSum).toBe(expected.estimateAfterQuick.wrongTotalIfSummingLatestBalances);
    expect(latestSum).not.toBe(expected.estimateAfterQuick.total);
  });

  it("kantong arsip tidak masuk total", () => {
    const archived = pockets.map((p) => (p.id === "Stockbit/Portfolio" ? { ...p, archived: true } : p));
    const est = estimateAll(archived, opening.snapshots, movements);
    expect(est.has("Stockbit/Portfolio")).toBe(false);
    expect(totalOf(est)).toBe(expected.estimateBeforeQuick.total - 3_600_000);
  });
});

describe("Home (saldo akhir fixture)", () => {
  const estimates = estimateAll(pockets, [...opening.snapshots, ...quick.snapshots, ...closing.snapshots], movements);
  const home = homeTotals({ pockets, goals, estimates });

  it("total dan tiga kolom", () => {
    expect(home.total).toBe(16_820_000);
    expect(home.columns).toEqual({ personal: 16_020_000, committed: 300_000, business: 500_000 });
  });

  it("By goal", () => {
    expect(home.byGoal.map((s) => [s.label, s.amount, s.percent])).toEqual([
      ["Emergency fund", 6_030_000, 36],
      ["Investments", 4_180_000, 25],
      ["Savings", 3_760_000, 22],
      ["Daily needs", 2_050_000, 12],
      ["Business", 500_000, 3],
      ["Arisan", 300_000, 2],
    ]);
  });

  it("By account", () => {
    expect(home.byAccount.map((s) => [s.label, s.amount, s.percent])).toEqual([
      ["Bibit", 8_590_000, 51],
      ["Bank Jago", 3_400_000, 20],
      ["Stockbit", 3_050_000, 18],
      ["Nanovest", 1_130_000, 7],
      ["BCA", 650_000, 4],
    ]);
  });

  it("Target progress: Emergency 50%, Arisan 50%, Runway 33%, 0 of 3 reached", () => {
    const sumOf = (goalId: string) =>
      home.byGoal.find((s) => s.key === goalId)?.amount ?? 0;
    const business = pockets.filter((p) => p.group === "business");
    const runway = runwayMonths(
      business.reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0),
      business.reduce((s, p) => s + (p.monthlyLimit ?? 0), 0),
    );
    const progress = [
      amountProgress("Emergency fund", sumOf("Emergency fund"), 12_000_000),
      amountProgress("Arisan", sumOf("Arisan"), 600_000),
      runwayProgress("Business", runway, 3),
    ];
    expect(progress.map((p) => p.percent)).toEqual([50, 50, 33]);
    expect(progress.filter((p) => p.reached)).toHaveLength(0);
  });
});

describe("ringkasan periode (fixture November)", () => {
  const input = {
    pockets,
    start: { takenAt: opening.takenAt, balances: toMap(opening.balances) },
    end: { takenAt: closing.takenAt, balances: toMap(closing.balances) },
    newlyTracked: [] as { pocketId: string; balance: number; takenAt: Date }[],
    movements,
  };

  it("angka sama dengan fixture dan identitas terpenuhi", () => {
    const s = summarizePeriod(input);
    expect(s).toMatchObject({
      totalOpening: expected.summary.totalOpening,
      totalClosing: expected.summary.totalClosing,
      income: expected.summary.income,
      investmentDeposit: expected.summary.investmentDeposit,
      usedPersonal: expected.summary.usedPersonal,
      usedBusiness: expected.summary.usedBusiness,
      investmentGain: expected.summary.investmentGain,
      newlyTracked: expected.summary.newlyTracked,
      identityGap: 0,
    });
  });

  it("satu setoran lupa dicatat: dua angka rusak sekaligus (tetap lolos identitas)", () => {
    const s = summarizePeriod({ ...input, movements: movements.filter((m) => m.to !== "Stockbit/Portfolio") });
    expect(s.usedPersonal).toBe(expected.summaryWithoutStockbitMovement.usedPersonal);
    expect(s.investmentGain).toBe(expected.summaryWithoutStockbitMovement.investmentGain);
    expect(s.identityGap).toBe(0);
  });

  it("arus di luar periode diabaikan", () => {
    const late = { from: null, to: "BCA/Main account", amount: 9_000_000, occurredAt: new Date("2026-11-27T07:00:00+07:00") };
    expect(summarizePeriod({ ...input, movements: [...movements, late] }).income).toBe(5_000_000);
  });

  it("kantong baru di tengah periode: masuk newly tracked dan identitas tetap terpenuhi", () => {
    // Anggap Nanovest baru dilacak 5 Nov dengan saldo 800,000 (bukan bagian saldo awal).
    const startBalances = toMap(opening.balances);
    startBalances.delete("Nanovest/Portfolio");
    const s = summarizePeriod({
      ...input,
      start: { takenAt: opening.takenAt, balances: startBalances },
      newlyTracked: [{ pocketId: "Nanovest/Portfolio", balance: 800_000, takenAt: new Date("2026-11-05T09:00:00+07:00") }],
    });
    expect(s.newlyTracked).toBe(800_000);
    expect(s.totalOpening).toBe(14_150_000 - 800_000);
    expect(s.usedPersonal).toBe(expected.summary.usedPersonal);
    expect(s.investmentGain).toBe(expected.summary.investmentGain);
    expect(s.identityGap).toBe(0);
  });
});

describe("verifikasi, perubahan total, tren", () => {
  const t = (iso: string) => new Date(iso);

  it("Estimated jika ada movement atau quick update sesudah full check-in terakhir", () => {
    const base = { lastFullAt: closing.takenAt, quickAts: [] as Date[], movements: [] as typeof movements };
    expect(verification(base)).toEqual({ verifiedAt: closing.takenAt, isEstimated: false });
    expect(verification({ ...base, quickAts: [t("2026-11-27T09:00:00+07:00")] }).isEstimated).toBe(true);
    expect(verification({ ...base, movements: [{ from: null, to: "x", amount: 1, occurredAt: t("2026-11-27T09:00:00+07:00") }] }).isEstimated).toBe(true);
    expect(verification({ ...base, quickAts: [t("2026-11-20T09:00:00+07:00")] }).isEstimated).toBe(false);
    expect(verification({ lastFullAt: null, quickAts: [], movements: [] })).toEqual({ verifiedAt: null, isEstimated: false });
  });

  const fulls = [
    { takenAt: t("2026-10-26T09:00:00+07:00"), total: 14_150_000 },
    { takenAt: t("2026-11-26T09:00:00+07:00"), total: 16_820_000 },
  ];
  it("tanpa aktivitas: bandingkan dengan full check-in sebelumnya", () => {
    expect(totalChange({ currentTotal: 16_820_000, fulls, hasActivityAfterLastFull: false })?.delta).toBe(2_670_000);
  });
  it("ada aktivitas: bandingkan dengan full check-in terakhir", () => {
    expect(totalChange({ currentTotal: 17_000_000, fulls, hasActivityAfterLastFull: true })?.delta).toBe(180_000);
  });
  it("tanpa pembanding: null", () => {
    expect(totalChange({ currentTotal: 1, fulls: fulls.slice(0, 1), hasActivityAfterLastFull: false })).toBeNull();
    expect(totalChange({ currentTotal: 1, fulls: [], hasActivityAfterLastFull: true })).toBeNull();
  });

  it("tren: satu titik per bulan (terakhir), maksimal 6, menurut zona waktu user", () => {
    const many = [
      { takenAt: t("2026-04-30T20:00:00Z"), total: 1 }, // 1 Mei WIB
      { takenAt: t("2026-05-10T00:00:00Z"), total: 2 },
      { takenAt: t("2026-05-20T00:00:00Z"), total: 3 }, // menang di Mei
      ...[6, 7, 8, 9, 10, 11].map((m, i) => ({ takenAt: t(`2026-${String(m).padStart(2, "0")}-15T00:00:00Z`), total: 10 + i })),
    ];
    const points = trend(many, "Asia/Jakarta");
    expect(points).toHaveLength(6);
    expect(points.map((p) => p.month)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    const all = trend(many, "Asia/Jakarta", 12);
    expect(all.find((p) => p.month === "2026-05")?.total).toBe(3);
  });
});
