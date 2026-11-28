import { sql } from "drizzle-orm";
import type { Db } from "./client";

export type RoleInfo = {
  role: string;
  superuser: boolean;
  bypassRls: boolean;
  ownedTables: string[];
};

// Fungsi murni: daftar alasan role aktif tidak aman dipakai app (kosong = aman).
export function describeRoleProblems(info: RoleInfo): string[] {
  const problems: string[] = [];
  if (info.superuser) problems.push("role adalah superuser");
  if (info.bypassRls) problems.push("role punya BYPASSRLS");
  if (info.ownedTables.length > 0) {
    problems.push(`role memiliki tabel (${info.ownedTables.join(", ")}) sehingga melewati RLS`);
  }
  return problems;
}

export async function readRoleInfo(db: Db): Promise<RoleInfo> {
  const res = await db.execute(sql`
    select r.rolname::text as role,
           r.rolsuper as superuser,
           r.rolbypassrls as bypass_rls,
           coalesce((
             select array_agg(c.relname::text order by c.relname)
             from pg_class c
             where c.relkind in ('r', 'p') and c.relowner = r.oid
               and c.relnamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
           ), '{}'::text[]) as owned_tables
    from pg_roles r where r.rolname = current_user`);
  const row = res.rows[0] as
    | { role: string; superuser: boolean; bypass_rls: boolean; owned_tables: string[] }
    | undefined;
  if (!row) throw new Error("Role guard: role aktif tidak ditemukan");
  return { role: row.role, superuser: row.superuser, bypassRls: row.bypass_rls, ownedTables: row.owned_tables };
}

// Menolak melayani jika koneksi bukan role aplikasi yang tunduk pada RLS.
export async function assertSafeRole(db: Db): Promise<void> {
  const info = await readRoleInfo(db);
  const problems = describeRoleProblems(info);
  if (problems.length > 0) {
    throw new Error(
      `Role guard: DATABASE_URL memakai role "${info.role}" yang tidak aman (${problems.join("; ")}). ` +
        "Pakai role app_user. Role pemilik hanya untuk migrasi dan backup.",
    );
  }
}

const checked = new WeakMap<Db, Promise<void>>();

// Dijalankan sekali per koneksi Db; kegagalan tidak di-cache supaya bisa dicoba lagi.
export function ensureSafeRole(db: Db): Promise<void> {
  let p = checked.get(db);
  if (!p) {
    p = assertSafeRole(db);
    checked.set(db, p);
    p.catch(() => checked.delete(db));
  }
  return p;
}
