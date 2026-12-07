-- PostgreSQL / Supabase SQL.
-- Run in the Supabase SQL editor (Dashboard → SQL → New query → paste → Run).
-- Every table has row level security ON with no policies: only the server's service-role key can read or write.
-- The browser never talks to Supabase directly.

create table if not exists public.people (
  id                 text primary key,                 -- Lumi profile id (e.g. sb-<sensor bio user id>)
  sensorbio_user_id  text unique,
  alias              text not null unique,             -- pseudonym shown everywhere in the app
  initials           text not null,
  color              text not null default 'sage',
  twin_name          text not null default 'Sprout',
  source             text not null default 'sensorbio',
  key_hash           text,                             -- sha-256 of an optional device key; never the key
  key_hint           text,
  last_sync_at       timestamptz,
  last_bio_ts        bigint,
  created_at         timestamptz not null default now()
);

-- Real identity, kept apart from everything else. Never returned by the Lumi API.
create table if not exists public.people_identity (
  person_id  text primary key references public.people(id) on delete cascade,
  real_name  text not null,
  email      text,
  updated_at timestamptz not null default now()
);

create table if not exists public.readings (
  id           uuid primary key,
  person_id    text not null references public.people(id) on delete cascade,
  recorded_at  timestamptz not null,
  received_at  timestamptz not null default now(),
  source       text not null,
  device       text not null default '',
  event_id     text,
  context      text not null default 'resting',
  symptoms     boolean not null default false,
  heart_rate   real, spo2 real, hrv real, sleep_hours real, steps integer, stress real, fatigue real, respiratory_rate real,
  unique (person_id, device, event_id)
);
create index if not exists readings_person_time on public.readings (person_id, recorded_at desc);
-- Also upgrade projects created before respiratory rate was added.
alter table public.readings add column if not exists respiratory_rate real;

-- Days on which Sensor Bio recorded nothing (from the export's no_data folder), so the app can say so plainly.
create table if not exists public.no_data_days (
  person_id text not null references public.people(id) on delete cascade,
  day       date not null,
  metrics   text[] not null default '{}',
  primary key (person_id, day)
);

-- Alerts, XP, calendar and other per-profile app state.
create table if not exists public.profile_state (
  person_id  text primary key references public.people(id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb,
  alerts     jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.people          enable row level security;
alter table public.people_identity enable row level security;
alter table public.readings        enable row level security;
alter table public.no_data_days    enable row level security;
alter table public.profile_state   enable row level security;
-- No policies on purpose: the anon and authenticated roles get nothing. Revoke direct grants as well.
revoke all on public.people, public.people_identity, public.readings, public.no_data_days, public.profile_state from anon, authenticated;
grant all on public.people, public.people_identity, public.readings, public.no_data_days, public.profile_state to service_role;
