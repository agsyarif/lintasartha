import { describe, expect, it } from "vitest";
import {
  allocationSummary, allocationWarnings, canEdit, canTick, canUntick, freelanceSuggestions, isStep2Locked,
  itemsFromTemplate, type ItemInfo, type RuleInfo,
} from "./allocation-plan";
import { periodWindow } from "./dates";
import type { PocketInfo } from "./types";

const pocket = (id: string, over: Partial<PocketInfo> = {}): PocketInfo => ({
  id, platform: "X", name: id, goalId: "g", group: "personal", kind: "cash", monthlyLimit: null, archived: false, ...over,
});
const bca = pocket("bca", { kind: "daily" });
const main = pocket("main", { kind: "daily" });
const saas = pocket("saas", { group: "business", monthlyLimit: 500_000 });
const saving = pocket("saving");
const inv = pocket("inv", { kind: "investment" });
const pockets = [bca, main, saas, saving, inv];

const rule = (id: string, step: 1 | 2, from: string, to: string, amount: number | null, over: Partial<RuleInfo> = {}): RuleInfo => ({
  id, step, fromId: from, toId: to, amount, isTopup: amount === null, sortOrder: 0, ...over,
});
const item = (id: string, step: 1 | 2, from: string, to: string, amount: number, ticked = false): ItemInfo => ({
  id, ruleId: null, step, fromId: from, toId: to, amount, sortOrder: 0, ticked,
});

describe("itemsFromTemplate (template vs bulan ini)", () => {
  const rules = [
    rule("r2b", 2, "main", "saving", 200_000),
    rule("r1", 1, "bca", "main", 4_400_000),
    rule("r2a", 2, "main", "saas", null), // top-up SaaS
    rule("r2c", 2, "main", "inv", 600_000),
  ];

  it("membuat item dari template, step 1 lebih dulu; top-up dihitung saat itu", () => {
    const { items, skipped } = itemsFromTemplate({ rules, pockets, estimates: new Map([["saas", 100_000]]) });
    expect(skipped).toEqual([]);
    expect(items.map((i) => [i.step, i.toId, i.amount])).toEqual([
      [1, "main", 4_400_000],
      [2, "saving", 200_000], // urutan masukan dipertahankan untuk sortOrder yang sama
      [2, "saas", 400_000], // 500,000 - 100,000
      [2, "inv", 600_000],
    ]);
    expect(items.every((i) => rules.some((r) => r.id === i.ruleId))).toBe(true);
  });

  it("top-up: saldo 100,000 / 500,000 / 700,000 -> 400,000 / tidak dibuat / tidak dibuat", () => {
    const run = (bal: number) => itemsFromTemplate({ rules: [rules[2]], pockets, estimates: new Map([["saas", bal]]) });
    expect(run(100_000).items.map((i) => i.amount)).toEqual([400_000]);
    expect(run(500_000)).toMatchObject({ items: [], skipped: [{ ruleId: "r2a", reason: "FULL" }] });
    expect(run(700_000)).toMatchObject({ items: [], skipped: [{ reason: "FULL" }] });
  });

  it("nominal tetap tidak berubah walau saldo tujuan berubah (template != bulan ini)", () => {
    const a = itemsFromTemplate({ rules: [rules[0]], pockets, estimates: new Map([["saving", 0]]) });
    const b = itemsFromTemplate({ rules: [rules[0]], pockets, estimates: new Map([["saving", 9_999_999]]) });
    expect(a.items[0].amount).toBe(200_000);
    expect(b.items[0].amount).toBe(200_000);
  });

  it("top-up tanpa monthly_limit dan kantong arsip dilewati dengan alasan", () => {
    const noLimit = [pockets[0], pockets[1], { ...saas, monthlyLimit: null }, saving, inv];
    expect(itemsFromTemplate({ rules: [rules[2]], pockets: noLimit, estimates: new Map() }).skipped).toEqual([{ ruleId: "r2a", reason: "NO_LIMIT" }]);
    const archived = [bca, main, saas, { ...saving, archived: true }, inv];
    expect(itemsFromTemplate({ rules: [rules[0]], pockets: archived, estimates: new Map() }).skipped).toEqual([{ ruleId: "r2b", reason: "INACTIVE_POCKET" }]);
    expect(itemsFromTemplate({ rules: [rules[0]], pockets: [], estimates: new Map() }).skipped[0].reason).toBe("INACTIVE_POCKET");
  });

  it("tanpa template: tidak ada item", () => {
    expect(itemsFromTemplate({ rules: [], pockets, estimates: new Map() })).toEqual({ items: [], skipped: [] });
  });
});

describe("aturan 6: urutan step", () => {
  const s1 = item("a", 1, "bca", "main", 4_400_000);
  const s2a = item("b", 2, "main", "saving", 200_000);
  const s2b = item("c", 2, "main", "inv", 600_000);

  it("step 2 terkunci selama ada step 1 yang belum tercentang", () => {
    expect(isStep2Locked([s1, s2a])).toBe(true);
    expect(canTick(s2a, [s1, s2a])).toEqual({ ok: false, reason: "Tick step 1 first." });
    expect(canTick(s1, [s1, s2a])).toEqual({ ok: true });
  });
  it("terbuka setelah SEMUA step 1 tercentang (dua item step 1: satu saja belum cukup)", () => {
    const s1b = item("a2", 1, "bca", "saving", 100, false);
    const one = [{ ...s1, ticked: true }, s1b, s2a];
    expect(isStep2Locked(one)).toBe(true);
    expect(canTick(s2a, one).ok).toBe(false);
    const both = [{ ...s1, ticked: true }, { ...s1b, ticked: true }, s2a];
    expect(isStep2Locked(both)).toBe(false);
    expect(canTick(s2a, both)).toEqual({ ok: true });
  });
  it("tanpa item step 1, step 2 tidak terkunci", () => {
    expect(isStep2Locked([s2a])).toBe(false);
  });
  it("step 1 tidak bisa dibatalkan selama ada step 2 tercentang; step 2 selalu bisa", () => {
    const all = [{ ...s1, ticked: true }, { ...s2a, ticked: true }, s2b];
    expect(canUntick(all[0], all)).toEqual({ ok: false, reason: "Untick the items in step 2 first." });
    expect(canUntick(all[1], all)).toEqual({ ok: true });
    const afterUntick2 = [{ ...s1, ticked: true }, s2a, s2b];
    expect(canUntick(afterUntick2[0], afterUntick2)).toEqual({ ok: true });
  });
  it("tidak bisa mencentang dua kali atau membatalkan yang belum tercentang", () => {
    expect(canTick({ ...s1, ticked: true }, [s1]).ok).toBe(false);
    expect(canUntick(s1, [s1]).ok).toBe(false);
  });
});

describe("aturan 5: item tercentang tidak bisa diubah", () => {
  it("canEdit", () => {
    expect(canEdit(item("a", 2, "main", "saving", 1))).toEqual({ ok: true });
    expect(canEdit(item("a", 2, "main", "saving", 1, true))).toEqual({ ok: false, reason: "Already ticked. Untick it first to edit." });
  });
});

describe("ringkasan dan peringatan (angka mockup)", () => {
  const items = [
    item("1", 1, "bca", "main", 4_400_000, true),
    item("2", 2, "main", "saas", 400_000, true),
    item("3", 2, "main", "saving", 200_000, true),
    item("4", 2, "main", "arisan", 100_000, true),
    item("5", 2, "main", "inv", 600_000),
    item("6", 2, "main", "inv2", 600_000),
    item("7", 2, "main", "inv3", 800_000),
    item("8", 2, "main", "inv4", 300_000),
  ];
  it("moved/planned, sisa untuk kebutuhan, sisa di Main", () => {
    expect(allocationSummary(items, 5_000_000)).toEqual({
      step1Total: 4_400_000, step2Total: 3_000_000, moved: 700_000, planned: 3_000_000, percentMoved: 23,
      leftInTransit: 1_400_000, leftForNeeds: 2_000_000,
    });
  });
  it("gaji belum dikonfirmasi: leftForNeeds null", () => {
    expect(allocationSummary(items, null).leftForNeeds).toBeNull();
    expect(allocationSummary([], null)).toMatchObject({ planned: 0, percentMoved: 0 });
  });
  it("peringatan: step 2 > step 1 dan top-up melebihi limit", () => {
    expect(allocationWarnings(items, pockets)).toEqual([]);
    const over = [item("1", 1, "bca", "main", 1_000_000), item("2", 2, "main", "saas", 600_000), item("3", 2, "main", "saving", 500_000)];
    expect(allocationWarnings(over, pockets)).toEqual([
      { kind: "OVER_TRANSIT", step1Total: 1_000_000, step2Total: 1_100_000 },
      { kind: "OVER_LIMIT", pocketId: "saas", amount: 600_000, limit: 500_000 },
    ]);
  });
  it("tanpa item step 1, tidak ada peringatan transit", () => {
    expect(allocationWarnings([item("2", 2, "main", "saving", 500_000)], pockets)).toEqual([]);
  });
});

describe("freelanceSuggestions", () => {
  const base = { income: 2_000_000, freelanceId: "fl", selfId: "main", reserve: { id: "saas", balance: 500_000, monthlyLimit: 500_000, targetMonths: 3 } };
  it("2,000,000; 3 bulan; limit 500,000; SaaS 500,000 -> SaaS 1,000,000 dan Main 1,000,000", () => {
    const r = freelanceSuggestions(base);
    expect(r.suggestions).toEqual([
      { key: "reserve", fromId: "fl", toId: "saas", amount: 1_000_000 },
      { key: "self", fromId: "fl", toId: "main", amount: 1_000_000 },
    ]);
  });
  it("c: Main -> dana darurat lewat Main (bukan usaha -> investasi), maksimal sebesar bagian b", () => {
    const r = freelanceSuggestions({ ...base, emergency: { id: "ef", amount: 600_000 } });
    expect(r.suggestions.map((s) => [s.key, s.fromId, s.toId, s.amount])).toEqual([
      ["reserve", "fl", "saas", 1_000_000],
      ["self", "fl", "main", 1_000_000],
      ["emergency", "main", "ef", 600_000],
    ]);
    expect(r.suggestions.some((s) => s.fromId === "fl" && s.toId === "ef")).toBe(false);
    const big = freelanceSuggestions({ ...base, emergency: { id: "ef", amount: 1_000_001 } });
    expect(big.emergencyTooLarge).toBe(true);
    expect(big.suggestions.some((s) => s.key === "emergency")).toBe(false);
  });
  it("cadangan penuh: semua ke diri sendiri; cadangan kosong besar: semua ke cadangan", () => {
    expect(freelanceSuggestions({ ...base, reserve: { ...base.reserve, balance: 2_000_000 } }).suggestions.map((s) => s.key)).toEqual(["self"]);
    expect(freelanceSuggestions({ ...base, income: 500_000, reserve: { ...base.reserve, balance: 0 } }).suggestions.map((s) => [s.key, s.amount])).toEqual([["reserve", 500_000]]);
  });
  it("target 0 bulan: tidak ada saran cadangan", () => {
    expect(freelanceSuggestions({ ...base, reserve: { ...base.reserve, targetMonths: 0 } }).suggestions.map((s) => s.key)).toEqual(["self"]);
  });
});

describe("periodWindow", () => {
  it("dari tanggal gajian sampai sebelum gajian berikutnya, lintas tahun", () => {
    expect(periodWindow("2026-11", 25)).toEqual({ start: "2026-11-25", end: "2026-12-25" });
    expect(periodWindow("2026-12", 25)).toEqual({ start: "2026-12-25", end: "2027-01-25" });
    expect(periodWindow("2026-12", 1)).toEqual({ start: "2026-12-01", end: "2027-01-01" });
    expect(() => periodWindow("2026-13", 25)).toThrow();
    expect(() => periodWindow("2026-12", 29)).toThrow();
  });
});
