import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminPool } from "./helpers";
import type { getAuth as GetAuth } from "@/server/auth";

// Better Auth sungguhan di atas 000_auth.sql, tersambung sebagai app_user.
const admin = adminPool();
let getAuth: typeof GetAuth;
let getPool: typeof import("@/server/db/client").getPool;
const created: string[] = [];

beforeAll(async () => {
  ({ getAuth } = await import("@/server/auth"));
  ({ getPool } = await import("@/server/db/client"));
});

afterAll(async () => {
  if (created.length) await admin.query(`delete from public."user" where id = any($1)`, [created]);
  await admin.query(`delete from public."user" where email like '%@auth-test.example'`);
  await admin.end();
  await getPool().end();
});

const account = (id: string) => ({ accountId: id, providerId: "google", accessToken: "t" });

describe("pendaftaran dibatasi allowlist", () => {
  it("email di luar ALLOWED_EMAILS ditolak dan tidak membuat baris", async () => {
    const ctx = await getAuth().$context;
    await expect(
      ctx.internalAdapter.createOAuthUser(
        { email: "stranger@auth-test.example", name: "Stranger", emailVerified: true },
        account("g-stranger"),
      ),
    ).rejects.toThrow();
    const r = await admin.query(`select count(*)::int as n from public."user" where email = 'stranger@auth-test.example'`);
    expect(r.rows[0].n).toBe(0);
  });

  it("email di allowlist tapi belum terverifikasi ditolak", async () => {
    const ctx = await getAuth().$context;
    await expect(
      ctx.internalAdapter.createOAuthUser(
        { email: "unverified@example.test", name: "U", emailVerified: false },
        account("g-unverified"),
      ),
    ).rejects.toThrow();
  });

  it("email di allowlist diterima; skema 000_auth.sql cocok dengan Better Auth", async () => {
    const ctx = await getAuth().$context;
    const res = await ctx.internalAdapter.createOAuthUser(
      { email: "Allowed@Example.test", name: "Allowed", emailVerified: true },
      account("g-allowed"),
    );
    created.push(res.user.id);
    expect(res.user.id).toMatch(/^[0-9a-f-]{36}$/);
    const session = await ctx.internalAdapter.createSession(res.user.id);
    expect(session.token).toBeTruthy();
    const found = await ctx.internalAdapter.findSession(session.token);
    expect(found?.user.id).toBe(res.user.id);
    await ctx.internalAdapter.deleteSession(session.token);
  });
});
