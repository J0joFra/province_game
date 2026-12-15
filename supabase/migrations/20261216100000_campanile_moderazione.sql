-- Campanile: moderazione dei contenuti scritti dai giocatori (nomi, messaggi delle sfide, nomi dei gruppi)
-- Ogni giocatore nelle classifiche ha un codice pubblico (pid) che non rivela il codice del dispositivo.
alter table public.campanile_players add column if not exists pid text;
alter table public.campanile_players add column if not exists hidden boolean not null default false;
update public.campanile_players set pid = left(md5('campanile-pid:' || dev), 12) where pid is null;
create unique index if not exists campanile_players_pid on public.campanile_players (pid);
alter table public.campanile_challenges add column if not exists msg_hidden boolean not null default false;
alter table public.campanile_groups add column if not exists hidden boolean not null default false;

-- segnalazioni: una per persona e per contenuto; dopo 3 persone diverse (2 per un messaggio) il contenuto si nasconde da solo
create table if not exists public.campanile_reports (
  id bigserial primary key,
  by_dev text not null,
  target_dev text not null,
  kind text not null check (kind in ('name', 'msg', 'group')),
  ref text not null,                -- pid del giocatore, codice della sfida o del gruppo
  snapshot text,                    -- il testo segnalato, per poterlo rivedere
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (by_dev, kind, ref)
);
create index if not exists campanile_reports_target on public.campanile_reports (kind, ref);
alter table public.campanile_reports enable row level security;
revoke all on public.campanile_reports from anon, authenticated;

-- pulizia notturna: anche le segnalazioni vecchie di 12 mesi
select cron.unschedule('campanile-pulizia');
select cron.schedule('campanile-pulizia', '17 3 * * *', $$delete from public.campanile_results where created_at < now() - interval '24 months'; delete from public.campanile_challenge_results where created_at < now() - interval '24 months'; delete from public.campanile_reports where created_at < now() - interval '12 months'$$);
