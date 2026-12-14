-- Campanile: iscritti alle notifiche push e configurazione (progetto Supabase "dati-json")
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.campanile_push (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  hour smallint not null default 9 check (hour between 0 and 23),
  tz text not null default 'Europe/Rome',
  done_day int not null default 0,
  sent_day int not null default 0,
  snooze_at timestamptz,
  fails smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.campanile_push enable row level security;
revoke all on public.campanile_push from anon, authenticated;

create table if not exists public.campanile_config (
  k text primary key,
  v text not null
);
alter table public.campanile_config enable row level security;
revoke all on public.campanile_config from anon, authenticated;

insert into public.campanile_config (k, v)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (k) do nothing;

-- invio ogni 15 minuti (sostituire l'indirizzo del progetto se diverso)
select cron.schedule('campanile-push-invio', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://noleeodnpfautgbhpmdv.supabase.co/functions/v1/campanile-push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', (select v from public.campanile_config where k = 'cron_secret')),
    body := '{"a":"cron"}'::jsonb,
    timeout_milliseconds := 55000)
$$);

-- statistiche di tutti: un risultato per telefono e giorno
create table if not exists public.campanile_results (
  day int not null check (day between 1 and 100000),
  dev text not null check (length(dev) between 8 and 64),
  tries smallint not null check (tries between 1 and 7),
  won boolean not null,
  created_at timestamptz not null default now(),
  primary key (day, dev)
);
alter table public.campanile_results enable row level security;
revoke all on public.campanile_results from anon, authenticated;
