import { describe, expect, it } from "vitest";
import { checkinSchema, createPocketSchema, goalSchema, optionalPositiveRupiah, rupiah, updatePocketSchema } from "./validation";

const uuid = "a0000000-0000-4000-8000-0000000000a1";

describe("rupiah", () => {
  it("menerima angka bulat, koma ribuan, dan spasi", () => {
    expect(rupiah.parse("1500000")).toBe(1_500_000);
    expect(rupiah.parse("1,500,000")).toBe(1_500_000);
    expect(rupiah.parse(" 0 ")).toBe(0);
  });
  it("menolak desimal, minus, teks, dan terlalu besar", () => {
    for (const bad of ["1.5", "1.500.000", "-5", "abc", "", "1e6", "99999999999999"]) {
      expect(rupiah.safeParse(bad).success, bad).toBe(false);
    }
  });
  it("opsional: kosong menjadi undefined, 0 ditolak", () => {
    expect(optionalPositiveRupiah.parse("")).toBeUndefined();
    expect(optionalPositiveRupiah.parse("500000")).toBe(500_000);
    expect(optionalPositiveRupiah.safeParse("0").success).toBe(false);
  });
});

const base = { platform: "BCA", name: "Main", goalId: uuid, group: "personal", kind: "daily", monthlyLimit: "", openingBalance: "650000" };

describe("createPocketSchema", () => {
  it("menerima kantong valid dan merapikan spasi", () => {
    const r = createPocketSchema.parse({ ...base, platform: "  BCA  " });
    expect(r).toMatchObject({ platform: "BCA", openingBalance: 650_000, monthlyLimit: undefined });
  });
  it("goal baru wajib diberi nama", () => {
    expect(createPocketSchema.safeParse({ ...base, goalId: "new" }).success).toBe(false);
    expect(createPocketSchema.safeParse({ ...base, goalId: "new", newGoalName: "Emergency fund" }).success).toBe(true);
  });
  it("daily dan investment hanya personal (sama dengan aturan DB)", () => {
    expect(createPocketSchema.safeParse({ ...base, kind: "daily", group: "business" }).success).toBe(false);
    expect(createPocketSchema.safeParse({ ...base, kind: "investment", group: "business" }).success).toBe(false);
    expect(createPocketSchema.safeParse({ ...base, kind: "cash", group: "business" }).success).toBe(true);
  });
  it("saldo awal tidak boleh negatif atau desimal; user_id dari client diabaikan", () => {
    expect(createPocketSchema.safeParse({ ...base, openingBalance: "-1" }).success).toBe(false);
    expect(createPocketSchema.safeParse({ ...base, openingBalance: "1.5" }).success).toBe(false);
    expect("userId" in createPocketSchema.parse({ ...base, userId: uuid, user_id: uuid })).toBe(false);
  });
  it("menolak id goal yang bukan uuid", () => {
    expect(createPocketSchema.safeParse({ ...base, goalId: "bukan-uuid" }).success).toBe(false);
  });
});

describe("updatePocketSchema", () => {
  it("tidak menerima group atau kind (tidak bisa diubah)", () => {
    const r = updatePocketSchema.parse({ id: uuid, platform: "BCA", name: "Main", goalId: uuid, group: "business", kind: "cash" });
    expect(r).not.toHaveProperty("group");
    expect(r).not.toHaveProperty("kind");
  });
});

describe("goalSchema", () => {
  const g = { name: "Emergency fund", color: "#0A5FC2", targetType: "none", targetAmount: "", targetMonths: "", dueDate: "" };
  it("tanpa target", () => {
    expect(goalSchema.parse(g)).toMatchObject({ targetAmount: null, targetMonths: null, dueDate: null, isCommitted: false });
  });
  it("target nominal atau bulan, tidak keduanya (sama dengan check DB)", () => {
    const both = goalSchema.parse({ ...g, targetType: "amount", targetAmount: "12000000", targetMonths: "3" });
    expect(both.targetAmount).toBe(12_000_000);
    expect(both.targetMonths).toBeNull();
    const months = goalSchema.parse({ ...g, targetType: "months", targetAmount: "5", targetMonths: "3" });
    expect(months.targetAmount).toBeNull();
    expect(months.targetMonths).toBe(3);
  });
  it("jenis target wajib diisi angkanya", () => {
    expect(goalSchema.safeParse({ ...g, targetType: "amount" }).success).toBe(false);
    expect(goalSchema.safeParse({ ...g, targetType: "months" }).success).toBe(false);
  });
  it("tanggal dan warna divalidasi; checkbox on = committed", () => {
    expect(goalSchema.safeParse({ ...g, dueDate: "2026-13-40" }).success).toBe(false);
    expect(goalSchema.safeParse({ ...g, color: "biru" }).success).toBe(false);
    expect(goalSchema.parse({ ...g, dueDate: "2027-02-10", isCommitted: "on" })).toMatchObject({ dueDate: "2027-02-10", isCommitted: true });
  });
});

describe("checkinSchema", () => {
  const p1 = "a0000000-0000-4000-8000-0000000000a1";
  const p2 = "a0000000-0000-4000-8000-0000000000a2";

  it("mengumpulkan saldo dari field balance.<id>, mengabaikan field lain", () => {
    const r = checkinSchema.parse({ [`balance.${p1}`]: "1,200,000", [`balance.${p2}`]: "0", id: "x", userId: p1 });
    expect(r.balances).toEqual({ [p1]: 1_200_000, [p2]: 0 });
  });
  it("saldo kosong, desimal, negatif ditolak per field", () => {
    for (const bad of ["", "1.5", "-1", "abc"]) {
      const r = checkinSchema.safeParse({ [`balance.${p1}`]: bad });
      expect(r.success, bad).toBe(false);
      expect(r.error?.issues[0].path).toEqual([`balance.${p1}`]);
    }
  });
  it("id kantong yang bukan uuid ditolak", () => {
    expect(checkinSchema.safeParse({ "balance.123": "5" }).success).toBe(false);
  });
  it("tanpa satu pun saldo ditolak", () => {
    expect(checkinSchema.safeParse({}).success).toBe(false);
  });
});
