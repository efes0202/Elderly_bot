-- Eldy — één idempotent SQL-bestand voor de Supabase SQL Editor.
-- Maakt alleen objecten met het voorvoegsel eldy_.
-- Bestaande tabellen, zoals thuis_gerust, worden niet gelezen, gewijzigd of verwijderd.
--
-- Na het uitvoeren:
-- 1. Kopieer de Project URL en de anon public key uit Supabase (Settings → API).
-- 2. Plak ze in Eldy bij Profiel → Supabase. Zet nooit de service role key in de app.
-- 3. Zonder deze gegevens blijft Eldy lokaal werken in de browser.

create extension if not exists pgcrypto;

create table if not exists public.eldy_households (
  id uuid primary key default gen_random_uuid(),
  pairing_token text not null,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint eldy_households_token_format check (
    char_length(pairing_token) >= 32
    and pairing_token ~ '^[A-Za-z0-9_-]+$'
  )
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'eldy_households_pairing_token_key'
  ) then
    alter table public.eldy_households
      add constraint eldy_households_pairing_token_key unique (pairing_token);
  end if;
end $$;

alter table public.eldy_households enable row level security;
alter table public.eldy_households force row level security;

revoke all on table public.eldy_households from public, anon, authenticated;

create or replace function public.eldy_token_ok(p_token text)
returns boolean
language sql
immutable
as $$
  select p_token is not null
    and char_length(p_token) >= 32
    and p_token ~ '^[A-Za-z0-9_-]+$';
$$;

create or replace function public.eldy_save_state(p_token text, p_state jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated timestamptz;
begin
  if not public.eldy_token_ok(p_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'ongeldige gegevens';
  end if;

  insert into public.eldy_households (pairing_token, state, updated_at)
  values (p_token, p_state, now())
  on conflict (pairing_token) do update
    set state = excluded.state,
        updated_at = now()
  returning updated_at into v_updated;

  return v_updated;
end;
$$;

create or replace function public.eldy_load_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state jsonb;
begin
  if not public.eldy_token_ok(p_token) then
    raise exception 'ongeldige koppelcode';
  end if;

  select state into v_state
  from public.eldy_households
  where pairing_token = p_token;

  return v_state;
end;
$$;

revoke all on function public.eldy_token_ok(text) from public, anon, authenticated;
revoke all on function public.eldy_save_state(text, jsonb) from public;
revoke all on function public.eldy_load_state(text) from public;

grant execute on function public.eldy_save_state(text, jsonb) to anon, authenticated;
grant execute on function public.eldy_load_state(text) to anon, authenticated;
