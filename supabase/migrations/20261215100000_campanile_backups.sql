-- Campanile: salvataggio del gioco con un codice (per cambiare telefono o reinstallare)
create table if not exists public.campanile_backups (
  code text primary key check (code ~ '^[a-z0-9]{10}$'),
  dev text not null unique,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.campanile_backups enable row level security;
revoke all on public.campanile_backups from anon, authenticated;

-- pulizia: risultati più vecchi di 24 mesi (come indicato nell'informativa privacy)
select cron.schedule('campanile-pulizia', '17 3 * * *', $$delete from public.campanile_results where created_at < now() - interval '24 months'; delete from public.campanile_challenge_results where created_at < now() - interval '24 months'$$);
