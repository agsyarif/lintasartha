import { describe, expect, it } from "vitest";
import { classifyTransfer, resolveOccurredAt, RECENT_BALANCE_MS, type InvolvedPocket } from "./movements";
import { quickUpdateBudget } from "./allocation";
import { estimatePocket } from "./estimate";
import type { PocketInfo } from "./types";

const pocket = (id: string, group: PocketInfo["group"], kind: PocketInfo["kind"], archived = false): PocketInfo => ({
  id, platform: "X", name: id, goalId: "g", group, kind, monthlyLimit: null, archived,
});
const main = pocket("main", "personal", "daily");
const saving = pocket("saving", "personal", "cash");
const inv = pocket("inv", "personal", "investment");
const inv2 = pocket("inv2", "personal", "investment");
const saas = pocket("saas", "business", "cash");

describe("classifyTransfer", () => {
  const kind = (f: PocketInfo | null, t: PocketInfo | null) => {
    const v = classifyTransfer(f, t);
    return v.valid ? v.kind : "invalid";
  };
  it("jenis otomatis", () => {
    expect(kind(null, main)).toBe("income");
    expect(kind(saas, null)).toBe("spending");
    expect(kind(main, saving)).toBe("normal");
    expect(kind(main, inv)).toBe("to_investment");
    expect(kind(inv, saving)).toBe("from_investment");
    expect(kind(inv, inv2)).toBe("between_investments");
    expect(kind(main, saas)).toBe("personal_to_business");
    expect(kind(saas, main)).toBe("business_to_personal");
    expect(kind(saas, pocket("saas2", "business", "cash"))).toBe("normal");
  });
  it("investasi tidak boleh jadi pemasukan atau uang keluar", () => {
    expect(kind(null, inv)).toBe("invalid");
    expect(kind(inv, null)).toBe("invalid");
  });
  it("usaha <-> investasi ditolak dengan petunjuk lewat kantong pribadi", () => {
    for (const [f, t] of [[saas, inv], [inv, saas]] as const) {
      const v = classifyTransfer(f, t);
      expect(v.valid).toBe(false);
      expect(v.explain).toContain("Personal pocket first");
    }
  });
  it("asal = tujuan, kosong dua-duanya, dan kantong arsip ditolak (aturan 4)", () => {
    expect(kind(main, main)).toBe("invalid");
    expect(kind(null, null)).toBe("invalid");
    const old = pocket("old", "personal", "cash", true);
    expect(kind(main, old)).toBe("invalid");
    expect(kind(old, main)).toBe("invalid");
    expect(kind(null, old)).toBe("invalid");
    expect(kind(old, null)).toBe("invalid");
  });
});

const NOW = new Date("2026-12-01T10:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const H = 3600_000;
const P = (id: string, latest: number | null, opening: number | null): InvolvedPocket => ({
  id,
  latestBalanceAt: latest === null ? null : ago(latest),
  openingAt: opening === null ? null : ago(opening),
});

describe("resolveOccurredAt, aturan 1 (saldo < 24 jam)", () => {
  it("saldo lama (>= 24 jam): tanpa pertanyaan, occurredAt = sekarang", () => {
    const r = resolveOccurredAt({ now: NOW, involved: [P("a", 24 * H, 100 * H), P("b", 48 * H, 100 * H)] });
    expect(r).toEqual({ ok: true, occurredAt: NOW, includedInBalance: false });
  });
  it("tepat 24 jam dianggap lama; 23j59m dianggap baru", () => {
    expect(resolveOccurredAt({ now: NOW, involved: [P("a", RECENT_BALANCE_MS, null)] }).ok).toBe(true);
    const r = resolveOccurredAt({ now: NOW, involved: [P("a", RECENT_BALANCE_MS - 60_000, null)] });
    expect(r).toMatchObject({ ok: false, code: "NEEDS_CONFIRMATION", recentPocketIds: ["a"] });
  });
  it("saldo baru tanpa jawaban: wajib bertanya", () => {
    expect(resolveOccurredAt({ now: NOW, involved: [P("a", 2 * H, 100 * H), P("b", 200 * H, 300 * H)] })).toMatchObject({
      ok: false, code: "NEEDS_CONFIRMATION", recentPocketIds: ["a"],
    });
  });
  it("Ya: occurredAt = takenAt paling awal di antara saldo baru (saldo lama diabaikan)", () => {
    const r = resolveOccurredAt({ now: NOW, alreadyIncluded: true, involved: [P("a", 2 * H, 100 * H), P("b", 5 * H, 100 * H), P("c", 90 * H, 100 * H)] });
    expect(r).toEqual({ ok: true, occurredAt: ago(5 * H), includedInBalance: true });
  });
  it("Tidak: occurredAt = sekarang", () => {
    expect(resolveOccurredAt({ now: NOW, alreadyIncluded: false, involved: [P("a", 2 * H, 100 * H)] })).toEqual({
      ok: true, occurredAt: NOW, includedInBalance: false,
    });
  });
  it("jawaban diabaikan bila tidak ada saldo baru", () => {
    expect(resolveOccurredAt({ now: NOW, alreadyIncluded: true, involved: [P("a", 30 * H, 100 * H)] })).toEqual({
      ok: true, occurredAt: NOW, includedInBalance: false,
    });
  });
  it("tanggal pilihan sendiri melewati pertanyaan", () => {
    const at = ago(10 * H);
    expect(resolveOccurredAt({ now: NOW, requestedAt: at, involved: [P("a", 2 * H, 100 * H)] })).toEqual({
      ok: true, occurredAt: at, includedInBalance: false,
    });
  });
});

describe("resolveOccurredAt, aturan 2 (setelah saldo opening)", () => {
  it("sama dengan atau sebelum opening ditolak; sesudahnya diterima", () => {
    const opening = 10 * H;
    expect(resolveOccurredAt({ now: NOW, requestedAt: ago(opening), involved: [P("a", null, opening)] })).toMatchObject({ ok: false, code: "BEFORE_OPENING" });
    expect(resolveOccurredAt({ now: NOW, requestedAt: ago(opening + 1), involved: [P("a", null, opening)] })).toMatchObject({ ok: false, code: "BEFORE_OPENING" });
    expect(resolveOccurredAt({ now: NOW, requestedAt: ago(opening - 1), involved: [P("a", null, opening)] }).ok).toBe(true);
  });
  it("cukup satu kantong yang melanggar", () => {
    expect(resolveOccurredAt({ now: NOW, requestedAt: ago(5 * H), involved: [P("a", null, 100 * H), P("b", null, 5 * H)] })).toMatchObject({ ok: false, code: "BEFORE_OPENING" });
  });
  it("kantong baru + 'sudah termasuk saldo' = tidak ada yang dicatat (opening = takenAt)", () => {
    const r = resolveOccurredAt({ now: NOW, alreadyIncluded: true, involved: [P("new", 2 * H, 2 * H)] });
    expect(r).toMatchObject({ ok: false, code: "BEFORE_OPENING" });
    expect((r as { message: string }).message).toContain("already part of the balance");
  });
  it("kantong baru + 'belum termasuk' diterima karena sesudah opening", () => {
    expect(resolveOccurredAt({ now: NOW, alreadyIncluded: false, involved: [P("new", 2 * H, 2 * H)] }).ok).toBe(true);
  });
});

describe("tidak ada hitung dobel (estimate memakai occurredAt dari resolveOccurredAt)", () => {
  const snap = (balance: number, takenAt: Date) => ({ pocketId: "a", balance, takenAt });
  it("Ya -> arus tidak dihitung lagi; Tidak -> dihitung", () => {
    const takenAt = ago(2 * H);
    const involved = [P("a", 2 * H, 50 * H)];
    const yes = resolveOccurredAt({ now: NOW, alreadyIncluded: true, involved });
    const no = resolveOccurredAt({ now: NOW, alreadyIncluded: false, involved });
    if (!yes.ok || !no.ok) throw new Error("harus ok");
    const mv = (at: Date) => [{ from: "a", to: "x", amount: 100_000, occurredAt: at }];
    expect(estimatePocket(snap(1_000_000, takenAt), mv(yes.occurredAt))).toBe(1_000_000); // sudah di saldo
    expect(estimatePocket(snap(1_000_000, takenAt), mv(no.occurredAt))).toBe(900_000); // dipotong sekali
  });
});

describe("quickUpdateBudget", () => {
  it("angka dari mockup: (700,000 + 3,700,000 - 2,300,000) / 30 hari = 70,000", () => {
    expect(quickUpdateBudget({ dailyTotal: 4_400_000, pendingAllocation: 2_300_000, today: "2026-11-25", paydayDay: 25 })).toEqual({
      days: 30, perDay: 70_000, available: 2_100_000, short: false,
    });
  });
  it("alokasi melebihi saldo: short, per hari 0, available negatif", () => {
    expect(quickUpdateBudget({ dailyTotal: 1_000_000, pendingAllocation: 2_300_000, today: "2026-11-26", paydayDay: 25 })).toEqual({
      days: 29, perDay: 0, available: -1_300_000, short: true,
    });
  });
});
