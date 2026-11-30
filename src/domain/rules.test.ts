import { describe, expect, it } from "vitest";
import { dailyBudget, freelanceSplit, topUp } from "./allocation";
import { allocationPeriod, daysBetween, localDate, monthsUntil, nextPayday } from "./dates";
import { amountProgress, monthlySetAside, runwayMonths, runwayProgress } from "./goals";

// SPEC bagian 10: fungsi kecil.
describe("topUp", () => {
  it.each([
    [100_000, 400_000],
    [500_000, 0],
    [700_000, 0],
  ])("limit 500,000, saldo %i -> %i", (balance, want) => expect(topUp(500_000, balance)).toBe(want));
});

describe("freelanceSplit", () => {
  it("2,000,000; 3 bulan; limit 500,000; SaaS 500,000", () => {
    expect(freelanceSplit({ income: 2_000_000, targetMonths: 3, monthlyLimit: 500_000, saasBalance: 500_000 })).toEqual({
      toSaas: 1_000_000,
      toSelf: 1_000_000,
    });
  });
  it("pemasukan lebih kecil dari ruang: semua ke SaaS", () => {
    expect(freelanceSplit({ income: 300_000, targetMonths: 3, monthlyLimit: 500_000, saasBalance: 0 })).toEqual({
      toSaas: 300_000,
      toSelf: 0,
    });
  });
  it("SaaS sudah penuh atau lebih: semua bayar diri sendiri", () => {
    expect(freelanceSplit({ income: 1_000_000, targetMonths: 3, monthlyLimit: 500_000, saasBalance: 2_000_000 })).toEqual({
      toSaas: 0,
      toSelf: 1_000_000,
    });
  });
});

describe("dailyBudget", () => {
  it("2,050,000, pending 0, 2026-11-26, gajian 25 -> 29 hari; 70,689", () => {
    expect(dailyBudget({ dailyEstimate: 2_050_000, pendingAllocation: 0, today: "2026-11-26", paydayDay: 25 })).toEqual({
      days: 29,
      perDay: 70_689,
    });
  });
  it("4,400,000, pending 2,300,000, 2026-11-25 -> 30 hari; 70,000", () => {
    expect(dailyBudget({ dailyEstimate: 4_400_000, pendingAllocation: 2_300_000, today: "2026-11-25", paydayDay: 25 })).toEqual({
      days: 30,
      perDay: 70_000,
    });
  });
  it("alokasi lebih besar dari saldo: 0, tidak negatif", () => {
    expect(dailyBudget({ dailyEstimate: 100_000, pendingAllocation: 500_000, today: "2026-11-26", paydayDay: 25 }).perDay).toBe(0);
  });
});

describe("periode dan gajian", () => {
  it.each([
    ["2026-11-25", "2026-11"],
    ["2026-12-10", "2026-11"],
    ["2026-12-25", "2026-12"],
    ["2027-01-10", "2026-12"], // lintas tahun
    ["2027-01-25", "2027-01"],
  ])("periode %s -> %s", (today, want) => expect(allocationPeriod(today, 25)).toBe(want));

  it("gajian berikutnya selalu > hari ini", () => {
    expect(nextPayday("2026-11-24", 25)).toBe("2026-11-25");
    expect(nextPayday("2026-11-25", 25)).toBe("2026-12-25");
    expect(nextPayday("2026-12-26", 25)).toBe("2027-01-25");
  });
  it("menolak tanggal gajian di luar 1-28", () => {
    expect(() => nextPayday("2026-11-25", 31)).toThrow();
    expect(() => allocationPeriod("2026-11-25", 0)).toThrow();
  });
  it("daysBetween melewati akhir tahun dan tahun kabisat", () => {
    expect(daysBetween("2026-12-25", "2027-01-25")).toBe(31);
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2);
  });
  it("localDate memakai zona waktu user (WIB = UTC+7)", () => {
    expect(localDate(new Date("2026-11-25T18:00:00Z"), "Asia/Jakarta")).toBe("2026-11-26");
    expect(localDate(new Date("2026-11-25T18:00:00Z"), "UTC")).toBe("2026-11-25");
  });
  it("monthsUntil: selisih bulan kalender, minimal 1", () => {
    expect(monthsUntil("2026-11-26", "2027-02-10")).toBe(3);
    expect(monthsUntil("2026-11-26", "2026-11-30")).toBe(1);
    expect(monthsUntil("2026-11-26", "2026-01-01")).toBe(1);
  });
});

describe("goals", () => {
  it("sisihan: target 600,000, saldo 300,000, 3 bulan -> 100,000", () => {
    expect(monthlySetAside(600_000, 300_000, 3)).toBe(100_000);
  });
  it("sisihan dibulatkan ke atas, 0 jika sudah tercapai, bulan minimal 1", () => {
    expect(monthlySetAside(1_000_000, 0, 3)).toBe(333_334);
    expect(monthlySetAside(600_000, 700_000, 3)).toBe(0);
    expect(monthlySetAside(600_000, 0, 0)).toBe(600_000);
  });
  it("runway: usaha 500,000, limit 500,000, target 3 -> 1 bulan; 33%", () => {
    const runway = runwayMonths(500_000, 500_000);
    expect(runway).toBe(1);
    const p = runwayProgress("Business", runway, 3);
    expect(p.percent).toBe(33);
    expect(p.reached).toBe(false);
  });
  it("runway tanpa limit usaha tidak membagi nol", () => {
    expect(runwayMonths(500_000, 0)).toBeNull();
    expect(runwayProgress("Business", null, 3)).toMatchObject({ percent: 0, reached: false });
  });
  it("target nominal: reached jika >= 100%", () => {
    expect(amountProgress("g", 599_999, 600_000).reached).toBe(false);
    expect(amountProgress("g", 600_000, 600_000)).toMatchObject({ percent: 100, reached: true });
  });
});
