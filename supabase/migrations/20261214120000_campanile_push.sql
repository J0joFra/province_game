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

-- amici: giocatori, sfide, gruppi
create table if not exists public.campanile_players (
  dev text primary key check (length(dev) between 8 and 64),
  name text not null check (length(name) between 1 and 20),
  prov text check (prov ~ '^[A-Z]{2}$'),
  reg text check (length(reg) <= 40),
  updated_at timestamptz not null default now()
);
create table if not exists public.campanile_challenges (
  code text primary key check (code ~ '^[a-z0-9]{6}$'),
  dev text not null,
  comune text not null check (comune ~ '^[0-9]{6}$'),
  msg text check (length(msg) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists campanile_challenges_dev on public.campanile_challenges (dev, created_at desc);
create table if not exists public.campanile_challenge_results (
  code text not null references public.campanile_challenges(code) on delete cascade,
  dev text not null,
  tries smallint not null check (tries between 1 and 7),
  won boolean not null,
  created_at timestamptz not null default now(),
  primary key (code, dev)
);
create table if not exists public.campanile_groups (
  code text primary key check (code ~ '^[a-z0-9]{6}$'),
  name text not null check (length(name) between 1 and 30),
  dev text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.campanile_members (
  code text not null references public.campanile_groups(code) on delete cascade,
  dev text not null,
  joined_at timestamptz not null default now(),
  primary key (code, dev)
);
create index if not exists campanile_members_dev on public.campanile_members (dev);
create index if not exists campanile_results_dev on public.campanile_results (dev, day);
alter table public.campanile_players enable row level security;
alter table public.campanile_challenges enable row level security;
alter table public.campanile_challenge_results enable row level security;
alter table public.campanile_groups enable row level security;
alter table public.campanile_members enable row level security;
revoke all on public.campanile_players, public.campanile_challenges, public.campanile_challenge_results, public.campanile_groups, public.campanile_members from anon, authenticated;
