-- Page « Données partagées et visites » : à lancer une fois dans le SQL Editor de Supabase.
-- La dernière ligne affiche l'e-mail du compte administrateur : vérifie que c'est le tien.
create table if not exists public.bubbledex_admins (user_id uuid primary key);
alter table public.bubbledex_admins enable row level security;
insert into public.bubbledex_admins select id from auth.users order by created_at limit 1 on conflict do nothing;
create or replace function public.is_bubbledex_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from public.bubbledex_admins where user_id = auth.uid()) $$;
create table if not exists public.site_visits (id bigint generated always as identity primary key, day date not null default current_date check (day between current_date - 1 and current_date + 1), new_visitor boolean not null default false);
alter table public.site_visits enable row level security;
drop policy if exists "ajout visite" on public.site_visits;
create policy "ajout visite" on public.site_visits for insert to anon, authenticated with check (true);
grant insert on public.site_visits to anon, authenticated;
drop policy if exists "lecture admin" on public.price_reports;
create policy "lecture admin" on public.price_reports for select to authenticated using (public.is_bubbledex_admin());
drop policy if exists "lecture admin" on public.site_visits;
create policy "lecture admin" on public.site_visits for select to authenticated using (public.is_bubbledex_admin());
grant select on public.price_reports, public.site_visits to authenticated;
select email from auth.users where id in (select user_id from public.bubbledex_admins);
