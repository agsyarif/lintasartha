import { afterAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { adminPool, requireEnv } from "./helpers";
import { assertSafeRole, readRoleInfo } from "@/server/db/role-guard";
import { Pool } from "pg";

const admin = adminPool();
const app = new Pool({ connectionString: requireEnv("DATABASE_URL"), max: 2 });
afterAll(async () => {
  await admin.end();
  await app.end();
});

describe("role guard (database nyata)", () => {
  it("role app_user lolos", async () => {
    const db = drizzle(app);
    const info = await readRoleInfo(db);
    expect(info).toMatchObject({ role: "app_user", superuser: false, bypassRls: false, ownedTables: [] });
    await expect(assertSafeRole(db)).resolves.toBeUndefined();
  });

  it("URL role pemilik ditolak", async () => {
    await expect(assertSafeRole(drizzle(admin))).rejects.toThrow(/Role guard/);
  });
});
