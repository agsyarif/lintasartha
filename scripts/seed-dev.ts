// DEV SAJA. Mengisi akun yang sudah pernah login dengan data rekaan dari tests/fixtures/november.json
// (goal, 10 kantong, dan dua full check-in: 26 Okt dan 26 Nov 2026). Bukan data nyata.
//
// Pakai:  pnpm db:seed -- email@kamu.com
// Syarat: login Google sekali dulu (supaya user ada). Menolak jika user sudah punya kantong.
import { readFileSync } from "node:fs";
import { Client } from "pg";

if (process.env.NODE_ENV === "production") {
  console.error("Menolak: seed dev tidak boleh jalan di production.");
  process.exit(1);
}
const email = process.argv.slice(2).find((a) => a !== "--")?.trim().toLowerCase();
if (!email) {
  console.error("Pakai: pnpm db:seed -- email@kamu.com");
  process.exit(1);
}
let url = process.env.DATABASE_URL_ADMIN;
if (!url) {
  const m = /^DATABASE_URL_ADMIN=(.*)$/m.exec(readFileSync(".env", "utf8"));
  url = m?.[1];
}
if (!url) {
  console.error("DATABASE_URL_ADMIN belum diisi (env atau .env).");
  process.exit(1);
}

type Fx = {
  pockets: { key: string; platform: string; name: string; pocketGroup: string; kind: string; goal: string }[];
  openingCheckin: { takenAt: string; balances: Record<string, number> };
  closingCheckin: { takenAt: string; balances: Record<string, number> };
};
const fx = JSON.parse(readFileSync("tests/fixtures/november.json", "utf8")) as Fx;

const goals: Record<string, { target_amount?: number; target_months?: number; committed?: boolean; color: string }> = {
  "Daily needs": { color: "#0A5FC2" },
  "Emergency fund": { target_amount: 12_000_000, color: "#1FA893" },
  Savings: { color: "#3B9BF0" },
  Investments: { color: "#52C8F2" },
  Arisan: { target_amount: 600_000, committed: true, color: "#E8981A" },
  Business: { target_months: 3, color: "#33415C" },
};

const db = new Client({ connectionString: url });
await db.connect();
try {
  await db.query("begin");
  const u = await db.query(`select id from public."user" where lower(email) = $1`, [email]);
  if (u.rowCount === 0) throw new Error(`User ${email} belum ada. Login dengan Google sekali dulu.`);
  const userId: string = u.rows[0].id;
  const existing = await db.query(`select count(*)::int as n from public.pockets where user_id = $1`, [userId]);
  if (existing.rows[0].n > 0) throw new Error("User ini sudah punya kantong. Seed dibatalkan (tidak menimpa data).");

  // Konteks user, supaya default user_id dan save_checkin bekerja seperti di app.
  await db.query(`select set_config('app.user_id', $1, true)`, [userId]);

  const goalIds = new Map<string, string>();
  for (const [index, [name, g]] of Object.entries(goals).entries()) {
    const r = await db.query(
      `insert into public.goals (name, color, target_amount, target_months, is_committed, sort_order) values ($1,$2,$3,$4,$5,$6) returning id`,
      [name, g.color, g.target_amount ?? null, g.target_months ?? null, g.committed ?? false, index],
    );
    goalIds.set(name, r.rows[0].id);
  }
  const pocketIds = new Map<string, string>();
  for (const p of fx.pockets) {
    const r = await db.query(
      `insert into public.pockets (goal_id, platform, name, pocket_group, kind, monthly_limit) values ($1,$2,$3,$4,$5,$6) returning id`,
      [goalIds.get(p.goal), p.platform, p.name, p.pocketGroup, p.kind, p.key === "Bank Jago/SaaS" ? 500_000 : null],
    );
    pocketIds.set(p.key, r.rows[0].id);
  }
  for (const c of [fx.openingCheckin, fx.closingCheckin]) {
    const balances = Object.fromEntries(Object.entries(c.balances).map(([k, v]) => [pocketIds.get(k), v]));
    await db.query(`select public.save_checkin('full', $1::jsonb, $2::timestamptz)`, [JSON.stringify(balances), c.takenAt]);
  }
  await db.query("commit");
  console.log(`Seed dev selesai untuk ${email}: ${goalIds.size} goal, ${pocketIds.size} kantong, 2 check-in (data rekaan).`);
} catch (err) {
  await db.query("rollback").catch(() => {});
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.end();
}
