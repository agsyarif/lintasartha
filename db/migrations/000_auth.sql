-- Tabel Better Auth (v1.7, adapter pg, advanced.database.generateId: "uuid").
-- Dihasilkan dari `npx auth@latest generate` lalu diberi skema public + indeks.
-- Nama kolom camelCase (dikutip) sengaja dipertahankan: itu yang dibaca Better Auth.
-- Tanpa RLS: tabel ini dibaca sebelum user diketahui. Hak akses app_user ada di 001.
-- Jalankan sebagai pemilik database, sebelum 001_domain.sql.
begin;

create table public."user" (
  "id"            uuid primary key default pg_catalog.gen_random_uuid(),
  "name"          text not null,
  "email"         text not null unique,
  "emailVerified" boolean not null,
  "image"         text,
  "createdAt"     timestamptz not null default current_timestamp,
  "updatedAt"     timestamptz not null default current_timestamp
);

create table public.session (
  "id"        uuid primary key default pg_catalog.gen_random_uuid(),
  "expiresAt" timestamptz not null,
  "token"     text not null unique,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId"    uuid not null references public."user" ("id") on delete cascade
);
create index "session_userId_idx" on public.session ("userId");

create table public.account (
  "id"                    uuid primary key default pg_catalog.gen_random_uuid(),
  "accountId"             text not null,
  "providerId"            text not null,
  "userId"                uuid not null references public."user" ("id") on delete cascade,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope"                 text,
  "password"              text,
  "createdAt"             timestamptz not null default current_timestamp,
  "updatedAt"             timestamptz not null
);
create index "account_userId_idx" on public.account ("userId");

create table public.verification (
  "id"         uuid primary key default pg_catalog.gen_random_uuid(),
  "identifier" text not null,
  "value"      text not null,
  "expiresAt"  timestamptz not null,
  "createdAt"  timestamptz not null default current_timestamp,
  "updatedAt"  timestamptz not null default current_timestamp
);
create index "verification_identifier_idx" on public.verification ("identifier");

commit;
