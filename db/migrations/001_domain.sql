-- Skema domain app keuangan, PostgreSQL 15+ (draft 28 Nov 2026)
--
-- Urutan:
--   1. Migrasi tabel Better Auth lebih dulu (generateId: "uuid"):
--      public."user", session, account, verification
--   2. Buat role aplikasi sekali saja, JANGAN simpan password di repo:
--      create role app_user login password '<password-kuat>';
--   3. Jalankan file ini sebagai pemilik database (role migrasi).
--   4. DATABASE_URL aplikasi memakai app_user. Pemilik tabel melewati RLS.
begin;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user' and not rolsuper and not rolbypassrls)
     or pg_has_role('app_user', current_user, 'member') then
    raise exception 'Buat role app_user dulu: bukan superuser, tanpa bypassrls, bukan anggota role pemilik';
  end if;
end $$;

-- user aktif, diisi server per transaksi:
--   select set_config('app.user_id', $1, true)
-- Kosong berarti tidak ada baris yang terlihat.
create function public.app_user_id() returns uuid
language sql stable set search_path = '' as
$$ select nullif(pg_catalog.current_setting('app.user_id', true), '')::uuid $$;

-- =========================================================
-- FASE 1: total, tempat, target, tren
-- =========================================================

create table public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  name          text not null,
  color         text not null default '#0A5FC2',
  target_amount bigint check (target_amount > 0),    -- Emergency fund, Arisan
  target_months smallint check (target_months > 0),  -- Business runway
  due_date      date,
  is_committed  boolean not null default false,      -- kolom "Committed" di Home
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id),
  check (target_amount is null or target_months is null)
);

create table public.pockets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  goal_id       uuid not null,
  platform      text not null,                       -- BCA, Bank Jago, Bibit, ...
  name          text not null,
  pocket_group  text not null check (pocket_group in ('personal', 'business')),
  kind          text not null check (kind in ('daily', 'cash', 'investment')),
  monthly_limit bigint check (monthly_limit > 0),    -- SaaS: 500000
  sort_order    smallint not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, platform, name),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals (id, user_id),
  -- rumus ringkasan hanya benar jika daily dan investment milik pribadi
  check (kind = 'cash' or pocket_group = 'personal')
);

create table public.checkins (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  kind       text not null check (kind in ('opening', 'full', 'quick')),
  taken_at   timestamptz not null default now(),
  note       text,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index checkins_user_time on public.checkins (user_id, taken_at desc);

create table public.balances (
  checkin_id uuid not null,
  pocket_id  uuid not null,
  user_id    uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  balance    bigint not null check (balance >= 0),   -- rupiah utuh
  primary key (checkin_id, pocket_id),
  foreign key (checkin_id, user_id) references public.checkins (id, user_id) on delete cascade,
  foreign key (pocket_id, user_id) references public.pockets (id, user_id)
);
create index balances_pocket on public.balances (pocket_id);

-- =========================================================
-- FASE 2: arus uang dan alokasi
-- =========================================================

create table public.user_settings (
  user_id    uuid primary key default public.app_user_id() references public."user" (id) on delete cascade,
  payday_day smallint not null default 25 check (payday_day between 1 and 28),
  timezone   text not null default 'Asia/Jakarta'
);

create table public.allocation_rules (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  step           smallint not null check (step in (1, 2)),
  from_pocket_id uuid not null,
  to_pocket_id   uuid not null,
  amount         bigint check (amount > 0),
  is_topup       boolean not null default false,     -- isi sampai monthly_limit
  sort_order     smallint not null default 0,
  unique (user_id, from_pocket_id, to_pocket_id),
  unique (id, user_id),
  check (from_pocket_id <> to_pocket_id),
  check (is_topup = (amount is null)),
  foreign key (from_pocket_id, user_id) references public.pockets (id, user_id),
  foreign key (to_pocket_id, user_id) references public.pockets (id, user_id)
);

create table public.allocation_items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  period         date not null check (extract(day from period) = 1),
  rule_id        uuid,                               -- null = hanya bulan ini
  step           smallint not null check (step in (1, 2)),
  from_pocket_id uuid not null,
  to_pocket_id   uuid not null,
  amount         bigint not null check (amount > 0),
  sort_order     smallint not null default 0,
  unique (user_id, period, from_pocket_id, to_pocket_id),
  unique (id, user_id),
  check (from_pocket_id <> to_pocket_id),
  foreign key (rule_id, user_id) references public.allocation_rules (id, user_id)
    on delete set null (rule_id),
  foreign key (from_pocket_id, user_id) references public.pockets (id, user_id),
  foreign key (to_pocket_id, user_id) references public.pockets (id, user_id)
);

create table public.movements (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default public.app_user_id() references public."user" (id) on delete cascade,
  from_pocket_id     uuid,                           -- null = pemasukan
  to_pocket_id       uuid,                           -- null = uang keluar (mis. setor arisan)
  amount             bigint not null check (amount > 0),
  income_source      text check (income_source in ('salary', 'freelance', 'arisan', 'other')),
  allocation_item_id uuid unique,                    -- terisi = item alokasi tercentang
  occurred_at        timestamptz not null default now(),
  note               text,
  created_at         timestamptz not null default now(),
  check (from_pocket_id is not null or to_pocket_id is not null),
  check (from_pocket_id is distinct from to_pocket_id),
  check ((from_pocket_id is null) = (income_source is not null)),
  foreign key (from_pocket_id, user_id) references public.pockets (id, user_id),
  foreign key (to_pocket_id, user_id) references public.pockets (id, user_id),
  -- item yang sudah dicentang tidak bisa dihapus
  foreign key (allocation_item_id, user_id) references public.allocation_items (id, user_id)
);
create index movements_user_time on public.movements (user_id, occurred_at desc);

create function public.check_movement() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- pemasukan dan uang keluar hanya lewat kantong daily/cash,
  -- kalau tidak rumus terpakai dan untung/rugi salah
  if exists (
    select 1 from public.pockets p
    where p.kind = 'investment'
      and ((new.from_pocket_id is null and p.id = new.to_pocket_id)
        or (new.to_pocket_id is null and p.id = new.from_pocket_id))
  ) then
    raise exception 'Income and spending cannot use an investment pocket';
  end if;

  -- usaha <-> investasi harus lewat kantong pribadi
  if exists (
    select 1
    from public.pockets f, public.pockets t
    where f.id = new.from_pocket_id and t.id = new.to_pocket_id
      and ((f.pocket_group = 'business' and t.kind = 'investment')
        or (t.pocket_group = 'business' and f.kind = 'investment'))
  ) then
    raise exception 'Move it through a personal pocket first';
  end if;

  -- centang alokasi harus cocok dengan item-nya
  if new.allocation_item_id is not null and not exists (
    select 1 from public.allocation_items i
    where i.id = new.allocation_item_id
      and i.from_pocket_id = new.from_pocket_id
      and i.to_pocket_id = new.to_pocket_id
  ) then
    raise exception 'Movement does not match the allocation item';
  end if;
  return new;
end $$;

create trigger movements_check
  before insert or update on public.movements
  for each row execute function public.check_movement();

-- =========================================================
-- Keamanan: RLS + hak akses role aplikasi
-- =========================================================

grant usage on schema public to app_user;

-- tabel auth dibaca sebelum user diketahui, jadi tanpa RLS
grant select, insert, update, delete
  on public."user", public.session, public.account, public.verification to app_user;

do $$
declare t text;
begin
  foreach t in array array[
    'goals', 'pockets', 'checkins', 'balances',
    'user_settings', 'allocation_rules', 'allocation_items', 'movements'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy own_rows on public.%I for all to app_user
         using (user_id = (select public.app_user_id()))
         with check (user_id = (select public.app_user_id()))', t);
    execute format('grant select, insert, delete on public.%I to app_user', t);
  end loop;
end $$;

-- riwayat saldo tidak boleh dihapus lewat app (edit check-in hanya mengubah saldo).
-- Hapus user tetap membersihkan semuanya lewat FK cascade (dijalankan sebagai pemilik).
revoke delete on public.checkins, public.balances from app_user;

-- update dibatasi per kolom: pocket_group dan kind tidak boleh berubah (merusak riwayat)
grant update (name, color, target_amount, target_months, due_date, is_committed, sort_order)
  on public.goals to app_user;
grant update (goal_id, platform, name, monthly_limit, sort_order, archived_at)
  on public.pockets to app_user;
grant update (taken_at, note) on public.checkins to app_user;
grant update (balance) on public.balances to app_user;
grant update (payday_day, timezone) on public.user_settings to app_user;
grant update (step, amount, is_topup, sort_order) on public.allocation_rules to app_user;
grant update (amount, sort_order) on public.allocation_items to app_user;
grant update (amount, occurred_at, note) on public.movements to app_user;

-- =========================================================
-- Simpan check-in secara atomik
-- p_balances: {"<pocket_id>": 650000, ...}
-- =========================================================

create function public.save_checkin(
  p_kind     text,
  p_balances jsonb,
  p_taken_at timestamptz default now(),
  p_note     text default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  if public.app_user_id() is null then
    raise exception 'No user context';
  end if;

  if p_balances is null or p_balances = '{}'::jsonb then
    raise exception 'No balances given';
  end if;

  if p_kind = 'full' and exists (
    select 1 from public.pockets p
    where p.user_id = public.app_user_id() and p.archived_at is null
      and not (p_balances ? p.id::text)
  ) then
    raise exception 'A full check-in needs every active pocket';
  end if;

  insert into public.checkins (kind, taken_at, note)
  values (p_kind, p_taken_at, p_note)
  returning id into v_id;

  insert into public.balances (checkin_id, pocket_id, balance)
  select v_id, e.key::uuid, e.value::bigint
  from jsonb_each_text(p_balances) e;

  return v_id;
end $$;

revoke execute on function public.save_checkin(text, jsonb, timestamptz, text) from public;
grant execute on function public.save_checkin(text, jsonb, timestamptz, text) to app_user;

revoke execute on function public.app_user_id() from public;
grant execute on function public.app_user_id() to app_user;

commit;
