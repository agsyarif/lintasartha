\set ON_ERROR_STOP on
\pset footer off
-- helper: jalankan statement yang HARUS gagal
create or replace function public.t_fail(label text, q text) returns text language plpgsql as $$
begin
  begin execute q; exception when others then return 'PASS ditolak: ' || label || '  [' || sqlerrm || ']'; end;
  raise exception 'FAIL seharusnya ditolak: %', label;
end $$;
grant execute on function public.t_fail(text, text) to app_user;
create or replace function public.t_eq(label text, got bigint, want bigint) returns text language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL %: dapat %, harusnya %', label, got, want; end if;
  return 'PASS ' || label || ' = ' || got;
end $$;
grant execute on function public.t_eq(text, bigint, bigint) to app_user;

insert into public."user"(id, name, email, "emailVerified") values
 ('00000000-0000-0000-0000-00000000000a', 'A', 'a@example.test', true),
 ('00000000-0000-0000-0000-00000000000b', 'B', 'b@example.test', true);
set role app_user;
set app.user_id = '00000000-0000-0000-0000-00000000000a';

insert into goals (name, target_amount, target_months, is_committed) values
 ('Daily needs', null, null, false), ('Emergency fund', 12000000, null, false), ('Savings', null, null, false),
 ('Investments', null, null, false), ('Arisan', 600000, null, true), ('Business', null, 3, false);

insert into pockets (goal_id, platform, name, pocket_group, kind, monthly_limit)
select g.id, v.platform, v.name, v.grp, v.kind, v.lim
from (values
 ('Daily needs','BCA','Main account','personal','daily',null::bigint),
 ('Daily needs','Bank Jago','Main','personal','daily',null),
 ('Emergency fund','Bank Jago','Saving','personal','cash',null),
 ('Arisan','Bank Jago','Arisan','personal','cash',null),
 ('Business','Bank Jago','SaaS','business','cash',500000),
 ('Business','Bank Jago','Freelance','business','cash',null),
 ('Emergency fund','Bibit','Emergency Fund','personal','investment',null),
 ('Savings','Bibit','Savings','personal','investment',null),
 ('Investments','Stockbit','Portfolio','personal','investment',null),
 ('Investments','Nanovest','Portfolio','personal','investment',null)
) v(goal, platform, name, grp, kind, lim) join goals g on g.name = v.goal;

create temp view p as select id, platform || '/' || name as k from pockets;
create temp table bal (k text, o bigint, c bigint);
-- o = saldo 26 Okt (rekaan, total 14.150.000), c = angka mockup 26 Nov (total 16.820.000)
insert into bal values
 ('BCA/Main account', 600000, 650000), ('Bank Jago/Main', 1300000, 1400000), ('Bank Jago/Saving', 1000000, 1200000),
 ('Bank Jago/Arisan', 200000, 300000), ('Bank Jago/SaaS', 550000, 500000), ('Bank Jago/Freelance', 0, 0),
 ('Bibit/Emergency Fund', 3800000, 4830000), ('Bibit/Savings', 3100000, 3760000),
 ('Stockbit/Portfolio', 2800000, 3050000), ('Nanovest/Portfolio', 800000, 1130000);

select save_checkin('full', (select jsonb_object_agg(p.id, bal.o) from bal join p using (k)), '2026-10-26 09:00+07') is not null as opening_full_saved;

-- gaji + alokasi
insert into movements (to_pocket_id, amount, income_source, occurred_at)
select id, 5000000, 'salary', '2026-11-25 07:00+07' from p where k = 'BCA/Main account';
insert into allocation_items (period, step, from_pocket_id, to_pocket_id, amount)
select '2026-11-01', v.step, f.id, t.id, v.amt from (values
 (1,'BCA/Main account','Bank Jago/Main',4400000), (2,'Bank Jago/Main','Bank Jago/SaaS',400000),
 (2,'Bank Jago/Main','Bank Jago/Saving',200000), (2,'Bank Jago/Main','Bank Jago/Arisan',100000),
 (2,'Bank Jago/Main','Bibit/Emergency Fund',600000), (2,'Bank Jago/Main','Bibit/Savings',600000),
 (2,'Bank Jago/Main','Stockbit/Portfolio',800000), (2,'Bank Jago/Main','Nanovest/Portfolio',300000)
) v(step, f, t, amt) join p f on f.k = v.f join p t on t.k = v.t;
insert into movements (from_pocket_id, to_pocket_id, amount, allocation_item_id, occurred_at)
select from_pocket_id, to_pocket_id, amount, id, '2026-11-25 08:00+07' from allocation_items;

-- estimasi per kantong: saldo terakhir + arus setelah saldo itu
create temp view estimate as
select p.k,
  l.balance
  + coalesce((select sum(amount) from movements m where m.to_pocket_id = p.id and m.occurred_at > l.taken_at), 0)
  - coalesce((select sum(amount) from movements m where m.from_pocket_id = p.id and m.occurred_at > l.taken_at), 0) as est
from p join lateral (
  select b.balance, c.taken_at from balances b join checkins c on c.id = b.checkin_id
  where b.pocket_id = p.id order by c.taken_at desc limit 1) l on true;

select t_eq('estimasi Stockbit', (select est from estimate where k='Stockbit/Portfolio')::bigint, 3600000);
select t_eq('estimasi total = 14.15jt + gaji', (select sum(est) from estimate)::bigint, 19150000);

-- quick update SESUDAH transfer: arus lama tidak boleh dihitung lagi
select save_checkin('quick', (select jsonb_object_agg(id, case k when 'BCA/Main account' then 700000 else 1500000 end) from p where k in ('BCA/Main account','Bank Jago/Main')), '2026-11-25 09:00+07') is not null as quick_saved;
select t_eq('BCA setelah quick update', (select est from estimate where k='BCA/Main account')::bigint, 700000);
select t_eq('Stockbit tetap +800rb', (select est from estimate where k='Stockbit/Portfolio')::bigint, 3600000);
-- risiko dobel: dicatat belakangan dengan jam "sekarang"
insert into movements (from_pocket_id, to_pocket_id, amount, occurred_at)
select a.id, b.id, 100000, '2026-11-25 10:00+07' from p a, p b where a.k='Bank Jago/Main' and b.k='Bank Jago/Saving';
select t_eq('Main terpotong 2x bila jam salah', (select est from estimate where k='Bank Jago/Main')::bigint, 1400000);
update movements set occurred_at = '2026-11-25 09:00+07' where amount = 100000 and income_source is null and allocation_item_id is null;
select t_eq('Main benar bila ditandai "sudah termasuk saldo"', (select est from estimate where k='Bank Jago/Main')::bigint, 1500000);
delete from movements where amount = 100000 and income_source is null and allocation_item_id is null;

select save_checkin('full', (select jsonb_object_agg(p.id, bal.c) from bal join p using (k)), '2026-11-26 09:00+07') is not null as closing_full_saved;

-- rumus ringkasan antara dua full check-in
create temp view per as
with win as (select '2026-10-26 09:00+07'::timestamptz a, '2026-11-26 09:00+07'::timestamptz z),
m as (
  select m.amount, m.income_source, f.pocket_group fg, f.kind fk, t.pocket_group tg, t.kind tk
  from movements m cross join win
  left join pockets f on f.id = m.from_pocket_id
  left join pockets t on t.id = m.to_pocket_id
  where m.occurred_at > win.a and m.occurred_at <= win.z),
b as (
  select pk.pocket_group g, (pk.kind = 'investment') inv, bal.o, bal.c
  from bal join p using (k) join pockets pk on pk.id = p.id),
x as (select
  (select sum(o) from b) total_o, (select sum(c) from b) total_c,
  (select sum(o) from b where g='personal' and not inv) po, (select sum(c) from b where g='personal' and not inv) pc,
  (select sum(o) from b where g='business') bo, (select sum(c) from b where g='business') bc,
  (select sum(o) from b where inv) io, (select sum(c) from b where inv) ic,
  coalesce((select sum(amount) from m where fg is null and tg='personal'),0) inc_p,
  coalesce((select sum(amount) from m where fg is null and tg='business'),0) inc_b,
  coalesce((select sum(amount) from m where fg='business' and tg='personal'),0) b2p,
  coalesce((select sum(amount) from m where fg='personal' and tg='business'),0) p2b,
  coalesce((select sum(amount) from m where fk in ('daily','cash') and tk='investment'),0) dep,
  coalesce((select sum(amount) from m where fk='investment' and tk in ('daily','cash')),0) wd)
select *, po + inc_p + b2p - p2b - dep + wd - pc as used_p,
          bo + inc_b + p2b - b2p - bc as used_b,
          ic - io - dep + wd as gain from x;

select t_eq('setoran investasi', (select dep from per)::bigint, 2300000);
select t_eq('terpakai pribadi', (select used_p from per)::bigint, 1850000);
select t_eq('terpakai usaha', (select used_b from per)::bigint, 450000);
select t_eq('untung/rugi investasi', (select gain from per)::bigint, -30000);
select t_eq('identitas: awal + masuk - terpakai + gain = akhir', (select total_o + inc_p + inc_b - used_p - used_b + gain from per)::bigint, 16820000);

-- satu SIP 800rb lupa dicatat -> dua angka rusak sekaligus
begin;
delete from movements m using p where p.id = m.to_pocket_id and p.k = 'Stockbit/Portfolio';
select t_eq('lupa catat: terpakai pribadi membengkak', (select used_p from per)::bigint, 2650000);
select t_eq('lupa catat: untung palsu', (select gain from per)::bigint, 770000);
rollback;

-- constraint
select t_fail('hapus item tercentang', $q$delete from allocation_items$q$);
select t_fail('centang dua kali', $q$insert into movements (from_pocket_id,to_pocket_id,amount,allocation_item_id) select from_pocket_id,to_pocket_id,amount,id from allocation_items limit 1$q$);
select t_fail('movement tidak cocok item', $q$insert into allocation_items (id,period,step,from_pocket_id,to_pocket_id,amount) select '11111111-1111-1111-1111-111111111111','2026-12-01',2,a.id,b.id,1 from p a,p b where a.k='Bank Jago/Main' and b.k='Bank Jago/Saving'; insert into movements (from_pocket_id,to_pocket_id,amount,allocation_item_id) select a.id,b.id,1,'11111111-1111-1111-1111-111111111111' from p a,p b where a.k='Bank Jago/Main' and b.k='Bank Jago/Arisan'$q$);
select t_fail('usaha ke investasi', $q$insert into movements (from_pocket_id,to_pocket_id,amount) select a.id,b.id,1 from p a,p b where a.k='Bank Jago/SaaS' and b.k='Stockbit/Portfolio'$q$);
select t_fail('pemasukan ke investasi', $q$insert into movements (to_pocket_id,amount,income_source) select id,1,'other' from p where k='Stockbit/Portfolio'$q$);
select t_fail('uang keluar dari investasi', $q$insert into movements (from_pocket_id,amount) select id,1 from p where k='Stockbit/Portfolio'$q$);
select t_fail('pemasukan tanpa sumber', $q$insert into movements (to_pocket_id,amount) select id,1 from p limit 1$q$);
select t_fail('ubah group kantong', $q$update pockets set pocket_group='business'$q$);
select t_fail('investasi di grup usaha', $q$insert into pockets (goal_id,platform,name,pocket_group,kind) select id,'X','Y','business','investment' from goals limit 1$q$);
select t_fail('full check-in tidak lengkap', $q$select save_checkin('full', (select jsonb_object_agg(id, 1) from p where k like 'BCA%'))$q$);
select t_fail('saldo negatif', $q$select save_checkin('quick', (select jsonb_object_agg(id, -1) from p where k like 'BCA%'))$q$);
select t_eq('tidak ada check-in yatim setelah gagal', (select count(*) from checkins), 3);
insert into movements (from_pocket_id, amount) select id, 100000 from p where k='Bank Jago/Arisan';
select 'PASS setor arisan (uang keluar) diterima';

-- isolasi antar user
create temp table a_ids as select id from p; grant select on a_ids to app_user;
set app.user_id = '00000000-0000-0000-0000-00000000000b';
select t_eq('user B tidak melihat kantong A', (select count(*) from pockets), 0);
select t_eq('user B tidak melihat saldo A', (select count(*) from balances), 0);
select t_fail('user B menulis ke kantong A', $q$insert into movements (to_pocket_id,amount,income_source) select id,1,'other' from a_ids limit 1$q$);
select t_fail('user B check-in kantong A', $q$select save_checkin('quick', (select jsonb_object_agg(id, 1) from a_ids))$q$);

-- tanpa konteks user: tertutup
reset app.user_id;
select t_eq('tanpa user_id tidak ada baris', (select count(*) from pockets), 0);
select t_fail('tanpa user_id tidak bisa check-in', $q$select save_checkin('quick','{"00000000-0000-0000-0000-000000000001":1}'::jsonb)$q$);
-- konteks per transaksi hilang setelah commit (aman untuk koneksi yang dipakai ulang)
begin;
select set_config('app.user_id', '00000000-0000-0000-0000-00000000000a', true) is not null;
select t_eq('dalam transaksi user A melihat kantongnya', (select count(*) from pockets), 10);
commit;
select t_eq('setelah commit koneksi tertutup lagi', (select count(*) from pockets), 0);
set app.user_id = '00000000-0000-0000-0000-00000000000b';
select t_fail('user B memalsukan user_id', $q$insert into goals (user_id, name) values ('00000000-0000-0000-0000-00000000000a', 'x')$q$);
insert into goals (name) values ('Emergency fund');
select 'PASS user B boleh punya nama tujuan yang sama';
select t_fail('hapus check-in', $q$delete from checkins$q$);
select t_fail('hapus saldo', $q$delete from balances$q$);
select t_fail('app_user mengubah skema', $q$alter table public.pockets disable row level security$q$);
reset role;
-- bukti jebakan: koneksi sebagai pemilik tabel melewati RLS
select t_eq('PEMILIK melihat data semua user', (select count(distinct user_id) from goals), 2);

delete from public."user";
select t_eq('hapus user membersihkan data', (select count(*) from pockets) + (select count(*) from movements) + (select count(*) from goals), 0);
