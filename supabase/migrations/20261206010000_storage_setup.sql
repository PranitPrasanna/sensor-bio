-- Safe to apply to an existing Lumi project; keeps all readings and app state.
alter table public.readings add column if not exists respiratory_rate real;
grant all on public.people, public.people_identity, public.readings, public.no_data_days, public.profile_state to service_role;
