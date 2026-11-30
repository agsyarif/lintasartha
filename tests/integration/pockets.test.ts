import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { A, B, adminPool, requireEnv, seedUsersAndData } from "./helpers";
import { ServiceError } from "@/server/services/errors";
import { archivePocket, createGoal, createPocket, updatePocket } from "@/server/services/pockets";
import { loadPortfolio } from "@/server/queries/portfolio";
import type { CreatePocketInput } from "@/server/validation";

// Service dipanggil lewat runAsUser pada database nyata sebagai app_user (RLS aktif).
const admin = adminPool();
let runAsUser: typeof import("@/server/db/with-user").runAsUser;
let getDb: typeof import("@/server/db/client").getDb;
let getPool: typeof import("@/server/db/client").getPool;

const asA = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), A, fn);
const asB = <T>(fn: Parameters<typeof runAsUser<T>>[2]) => runAsUser(getDb(), B, fn);

const input = (over: Partial<CreatePocketInput> = {}): CreatePocketInput => ({
  platform: "Bank Jago",
  name: "Saving",
  goalId: "new",
  newGoalName: "Emergency fund",
  group: "personal",
  kind: "cash",
  monthlyLimit: undefined,
  openingBalance: 1_200_000,
  ...over,
});

const count = async (table: string) =>
  Number((await admin.query(`select count(*)::int as n from public.${table} where user_id = $1`, [A])).rows[0].n);

beforeAll(async () => {
  requireEnv("DATABASE_URL");
  await seedUsersAndData(admin);
  // seed menyisakan satu goal dan satu kantong milik A; mulai dari bersih supaya hitungan jelas
  await admin.query(`delete from public.pockets where user_id = $1`, [A]);
  await admin.query(`delete from public.goals where user_id = $1`, [A]);
  ({ runAsUser } = await import("@/server/db/with-user"));
  ({ getDb, getPool } = await import("@/server/db/client"));
});

afterAll(async () => {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.end();
  await getPool().end();
});

describe("createPocket", () => {
  it("membuat goal baru, kantong, dan check-in opening sekaligus", async () => {
    const { pocketId } = await asA((tx) => createPocket(tx, input()));
    expect(await count("goals")).toBe(1);
    expect(await count("pockets")).toBe(1);
    const checkins = await admin.query(`select kind from public.checkins where user_id = $1`, [A]);
    expect(checkins.rows).toEqual([{ kind: "opening" }]);
    const bal = await admin.query(`select balance::text as b from public.balances where pocket_id = $1`, [pocketId]);
    expect(bal.rows[0].b).toBe("1200000");
  });

  it("menyimpan saldo di atas batas int32 tanpa kehilangan nilai", async () => {
    const { pocketId } = await asA((tx) =>
      createPocket(tx, input({ name: "Big", goalId: "new", newGoalName: "Big goal", openingBalance: 5_000_000_000 })),
    );
    const p = await asA(loadPortfolio);
    expect(p.estimates.get(pocketId)).toBe(5_000_000_000);
  });

  it("atomik: gagal di tengah tidak meninggalkan goal atau check-in", async () => {
    const before = { goals: await count("goals"), pockets: await count("pockets"), checkins: await count("checkins") };
    await expect(
      asA((tx) => createPocket(tx, input({ newGoalName: "Goal yang harus hilang" }))), // platform+name sudah dipakai
    ).rejects.toThrow();
    expect({ goals: await count("goals"), pockets: await count("pockets"), checkins: await count("checkins") }).toEqual(before);
  });

  it("memakai goal yang sudah ada, dan menolak goal milik user lain", async () => {
    const goalA = (await asA(loadPortfolio)).goals[0].id;
    await asA((tx) => createPocket(tx, input({ name: "Second", goalId: goalA, newGoalName: undefined, openingBalance: 0 })));
    await expect(
      asB((tx) => createPocket(tx, input({ name: "Curi", goalId: goalA, newGoalName: undefined }))),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("tidak bisa membuat kantong investment di grup business (aturan DB)", async () => {
    await expect(
      asA((tx) => createPocket(tx, input({ name: "X", kind: "investment", group: "business", newGoalName: "G2" }))),
    ).rejects.toThrow();
  });
});

describe("updatePocket", () => {
  it("mengubah nama, goal, dan limit", async () => {
    const p = await asA(loadPortfolio);
    const pocket = p.pockets.find((x) => x.name === "Saving")!;
    await asA((tx) =>
      updatePocket(tx, { id: pocket.id, platform: "Bank Jago", name: "Saving 2", goalId: pocket.goalId, monthlyLimit: 500_000 }),
    );
    const after = (await asA(loadPortfolio)).pockets.find((x) => x.id === pocket.id)!;
    expect(after).toMatchObject({ name: "Saving 2", monthlyLimit: 500_000, group: "personal", kind: "cash" });
  });

  it("user B tidak bisa mengubah kantong user A", async () => {
    const pocket = (await asA(loadPortfolio)).pockets[0];
    await expect(
      asB((tx) => updatePocket(tx, { id: pocket.id, platform: "X", name: "Dibajak", goalId: pocket.goalId, monthlyLimit: undefined })),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const still = (await asA(loadPortfolio)).pockets.find((x) => x.id === pocket.id)!;
    expect(still.name).not.toBe("Dibajak");
  });

  it("group dan kind tidak bisa diubah walau lewat SQL langsung (grant per kolom)", async () => {
    const pocket = (await asA(loadPortfolio)).pockets[0];
    await expect(
      asA((tx) => tx.execute(sql`update pockets set pocket_group = 'business' where id = ${pocket.id}`)),
    ).rejects.toThrow();
  });
});

describe("archivePocket", () => {
  it("ditolak jika saldo bukan 0", async () => {
    const pocket = (await asA(loadPortfolio)).pockets.find((x) => x.name === "Saving 2")!;
    await expect(asA((tx) => archivePocket(tx, pocket.id))).rejects.toMatchObject({ code: "NON_ZERO_BALANCE" });
    expect((await asA(loadPortfolio)).pockets.find((x) => x.id === pocket.id)!.archived).toBe(false);
  });

  it("diterima jika saldo 0, lalu hilang dari total dan tidak bisa diarsip dua kali", async () => {
    const pocket = (await asA(loadPortfolio)).pockets.find((x) => x.name === "Second")!;
    await asA((tx) => archivePocket(tx, pocket.id));
    const p = await asA(loadPortfolio);
    expect(p.pockets.find((x) => x.id === pocket.id)!.archived).toBe(true);
    expect(p.estimates.has(pocket.id)).toBe(false);
    await expect(asA((tx) => archivePocket(tx, pocket.id))).rejects.toBeInstanceOf(ServiceError);
  });

  it("kantong arsip tidak bisa diubah", async () => {
    const pocket = (await asA(loadPortfolio)).pockets.find((x) => x.name === "Second")!;
    await expect(
      asA((tx) => updatePocket(tx, { id: pocket.id, platform: "Bank Jago", name: "Hidup lagi", goalId: pocket.goalId, monthlyLimit: undefined })),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("user B tidak bisa mengarsipkan kantong user A", async () => {
    const pocket = (await asA(loadPortfolio)).pockets.find((x) => x.name === "Saving 2")!;
    await expect(asB((tx) => archivePocket(tx, pocket.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("goals", () => {
  it("target nominal dan target bulan tidak boleh bersamaan (check DB)", async () => {
    await expect(
      asA((tx) =>
        createGoal(tx, { name: "Salah", color: "#0A5FC2", targetAmount: 100, targetMonths: 3, dueDate: null, isCommitted: false }),
      ),
    ).rejects.toThrow();
  });
  it("goal tampil menurut urutan pembuatan, bukan alfabet", async () => {
    const mkGoal = (name: string) =>
      asB((tx) => createGoal(tx, { name, color: "#0A5FC2", targetAmount: null, targetMonths: null, dueDate: null, isCommitted: false }));
    await mkGoal("Zebra");
    await mkGoal("Mango");
    await mkGoal("Apple");
    const names = (await asB(loadPortfolio)).goals.map((g) => g.name);
    expect(names).toEqual(["Zebra", "Mango", "Apple"]);
  });
  it("portofolio B kosong walau A punya banyak data", async () => {
    const p = await asB(loadPortfolio);
    expect(p.pockets.length).toBe(0);
    expect(p.estimates.size).toBe(0);
    expect(p.goals.map((g) => g.name)).not.toContain("Emergency fund");
  });
});
