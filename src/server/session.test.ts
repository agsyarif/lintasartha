import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("./auth", () => ({ getAuth: () => ({ api: { getSession: async () => state.session } }) }));

const fake = (email: string) => ({ user: { id: "a0000000-0000-4000-8000-0000000000a1", email, name: "A" } });

beforeEach(() => {
  process.env.DATABASE_URL = "postgres://x";
  process.env.BETTER_AUTH_SECRET = "x".repeat(40);
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  process.env.GOOGLE_CLIENT_ID = "id";
  process.env.GOOGLE_CLIENT_SECRET = "secret";
  process.env.ALLOWED_EMAILS = "me@example.test";
  vi.resetModules();
});

describe("getAppSession", () => {
  it("null tanpa session", async () => {
    state.session = null;
    const { getAppSession } = await import("./session");
    expect(await getAppSession()).toBeNull();
  });
  it("mengembalikan user untuk email di allowlist", async () => {
    state.session = fake("ME@example.test");
    const { getAppSession } = await import("./session");
    expect(await getAppSession()).toMatchObject({ email: "ME@example.test" });
  });
  it("email yang sudah dicabut dari allowlist kehilangan akses walau session hidup", async () => {
    state.session = fake("revoked@example.test");
    const { getAppSession } = await import("./session");
    expect(await getAppSession()).toBeNull();
  });
});
