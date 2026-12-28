-- Cote communautaire BubbleDex : prix d'achat et de vente partagés anonymement.
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.

create table if not exists public.price_reports (
  id text primary key,                       -- empreinte anonyme (évite les doublons)
  type text not null check (type in ('achat', 'vente')),
  card_set text not null check (char_length(card_set) between 1 and 40),
  card_num text not null check (char_length(card_num) between 1 and 20),
  variant text not null check (variant in ('normal', 'reverse')),
  condition text not null default 'nm' check (char_length(condition) <= 20),
  grade text check (grade is null or char_length(grade) <= 30),
  price_eur numeric(10, 2) not null check (price_eur > 0.1 and price_eur < 100000),
  platform text not null check (char_length(platform) <= 30),
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  created_at timestamptz not null default now()
);

create index if not exists price_reports_card on public.price_reports (card_set, card_num, variant);

alter table public.price_reports enable row level security;

-- Tout le monde peut ajouter un prix (anonyme) ; personne ne peut lire, modifier
-- ni supprimer les lignes une par une depuis le site.
drop policy if exists "ajout anonyme" on public.price_reports;
create policy "ajout anonyme" on public.price_reports
  for insert to anon, authenticated with check (true);

-- Lecture publique seulement des moyennes, et seulement à partir de 5 prix par carte.
create or replace view public.price_reports_stats
with (security_invoker = false) as
select
  card_set,
  card_num,
  variant,
  type,
  count(*) as reports,
  round(percentile_cont(0.5) within group (order by price_eur)::numeric, 2) as median_eur,
  max(month) as last_month
from public.price_reports
where condition = 'nm' and grade is null
group by card_set, card_num, variant, type
having count(*) >= 5;

grant select on public.price_reports_stats to anon, authenticated;
