-- Détail des visites (région d'après le fuseau horaire, provenance, appareil, robots).
-- À lancer une fois dans le SQL Editor de Supabase. Aucune adresse IP n'est enregistrée.
alter table public.site_visits add column if not exists tz text;
alter table public.site_visits add column if not exists lang text;
alter table public.site_visits add column if not exists device text;
alter table public.site_visits add column if not exists source text;
alter table public.site_visits add column if not exists bot boolean not null default false;
