import { Pool } from "pg";

export const A = "a0000000-0000-4000-8000-0000000000a1";
export const B = "b0000000-0000-4000-8000-0000000000b1";
export const EMAIL_A = "a@example.test";
export const EMAIL_B = "b@example.test";

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} wajib diisi untuk tes integrasi (jalankan lewat pnpm db:test)`);
  return v;
}

// Pool pemilik (melewati RLS), hanya untuk menyiapkan data uji.
export function adminPool(): Pool {
  return new Pool({ connectionString: requireEnv("DATABASE_URL_ADMIN"), max: 2 });
}

export async function seedUsersAndData(admin: Pool): Promise<void> {
  await admin.query(`delete from public."user" where id in ($1, $2)`, [A, B]);
  await admin.query(
    `insert into public."user" (id, name, email, "emailVerified") values ($1,'A',$2,true), ($3,'B',$4,true)`,
    [A, EMAIL_A, B, EMAIL_B],
  );
  const g = await admin.query(
    `insert into public.goals (user_id, name) values ($1, 'Emergency fund') returning id`,
    [A],
  );
  await admin.query(
    `insert into public.pockets (user_id, goal_id, platform, name, pocket_group, kind)
     values ($1, $2, 'BCA', 'Main', 'personal', 'daily')`,
    [A, g.rows[0].id],
  );
}
