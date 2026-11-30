import { describe, expect, it } from "vitest";
import { formatMoney, formatMoneyShort, formatPercent, percent, toRupiah } from "./money";

describe("formatMoney", () => {
  it("full", () => {
    expect(formatMoney(16_820_000)).toBe("Rp16,820,000");
    expect(formatMoney(0)).toBe("Rp0");
    expect(formatMoney(999)).toBe("Rp999");
  });
  it("negatif memakai minus U+2212 dan spasi", () => {
    expect(formatMoney(-30_000)).toBe("− Rp30,000");
  });
});

describe("formatMoneyShort", () => {
  it.each([
    [16_820_000, "16.82M"],
    [16_020_000, "16.02M"],
    [1_100_000, "1.1M"],
    [70_689, "70.7K"],
    [300_000, "300K"],
    [1_000_000, "1M"],
    [1_000, "1K"],
    [999, "999"],
    [0, "0"],
  ])("%i -> %s", (n, text) => expect(formatMoneyShort(n)).toBe(text));

  it("membulatkan dengan aritmetika bulat, bukan float", () => {
    expect(formatMoneyShort(1_005_000)).toBe("1.01M");
    expect(formatMoneyShort(1_995_000)).toBe("2M");
  });
  it("tidak menghasilkan 1000K di batas atas", () => {
    expect(formatMoneyShort(999_999)).toBe("1M");
    expect(formatMoneyShort(999_949)).toBe("999.9K");
  });
  it("negatif", () => {
    expect(formatMoneyShort(-30_000)).toBe("−30K");
  });
});

describe("percent", () => {
  it("membulatkan ke bilangan bulat terdekat", () => {
    expect(percent(6_030_000, 16_820_000)).toBe(36);
    expect(formatPercent(300_000, 600_000)).toBe("50%");
    expect(percent(1, 3)).toBe(33);
  });
  it("whole 0 atau negatif menghasilkan 0", () => {
    expect(percent(5, 0)).toBe(0);
  });
});

describe("toRupiah", () => {
  it("menerima number, string, dan bigint", () => {
    expect(toRupiah(5)).toBe(5);
    expect(toRupiah("16820000")).toBe(16_820_000);
    expect(toRupiah(BigInt(16820000))).toBe(16_820_000);
  });
  it("menolak desimal, NaN, kosong, dan di luar rentang aman", () => {
    expect(() => toRupiah("1.5")).toThrow();
    expect(() => toRupiah("abc")).toThrow();
    expect(() => toRupiah(null)).toThrow();
    expect(() => toRupiah("")).toThrow();
    expect(() => toRupiah("9007199254740993")).toThrow();
  });
});
