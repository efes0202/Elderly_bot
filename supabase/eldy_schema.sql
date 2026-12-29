-- Eldy — één idempotent SQL-bestand voor de Supabase SQL Editor.
-- Maakt alleen objecten met het voorvoegsel eldy_.
-- Bestaande tabellen, zoals thuis_gerust, worden niet gelezen, gewijzigd of verwijderd.
--
-- Na het uitvoeren: vul de Project URL en de anon key of publishable key in js/config.js.
-- Zonder die gegevens blijft Eldy lokaal werken.
-- Opnieuw uitvoeren is veilig.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end $$;

create table if not exists public.eldy_households (
  id uuid primary key default gen_random_uuid(),
  owner_token_hash text,
  pairing_token text,
  state jsonb not null default '{}'::jsonb,
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.eldy_households add column if not exists owner_token_hash text;
alter table public.eldy_households add column if not exists revision integer not null default 1;
alter table public.eldy_households alter column pairing_token drop not null;

create unique index if not exists eldy_households_owner_hash_uidx
  on public.eldy_households (owner_token_hash)
  where owner_token_hash is not null;

create table if not exists public.eldy_links (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.eldy_households(id) on delete cascade,
  token_hash text not null unique,
  role text not null check (role in ('family', 'friend')),
  friend_id text,
  label text not null default '',
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.eldy_rate (
  token_hash text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 0
);

alter table public.eldy_households enable row level security;
alter table public.eldy_households force row level security;
alter table public.eldy_links enable row level security;
alter table public.eldy_links force row level security;
alter table public.eldy_rate enable row level security;
alter table public.eldy_rate force row level security;

revoke all on table public.eldy_households from public, anon, authenticated;
revoke all on table public.eldy_links from public, anon, authenticated;
revoke all on table public.eldy_rate from public, anon, authenticated;

create or replace function public.eldy_token_ok(p_token text)
returns boolean
language sql
immutable
as $$
  select p_token is not null
    and char_length(p_token) between 32 and 128
    and p_token ~ '^[A-Za-z0-9_-]+$';
$$;

create or replace function public.eldy_hash(p_token text)
returns text
language sql
immutable
as $$
  select encode(sha256(convert_to(p_token, 'utf8')), 'hex');
$$;

create or replace function public.eldy_rate_ok(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text := public.eldy_hash(p_token);
  v_hits integer;
begin
  insert into public.eldy_rate (token_hash, window_start, hits)
  values (v_hash, now(), 1)
  on conflict (token_hash) do update
    set hits = case
          when public.eldy_rate.window_start < now() - interval '1 minute' then 1
          else public.eldy_rate.hits + 1
        end,
        window_start = case
          when public.eldy_rate.window_start < now() - interval '1 minute' then now()
          else public.eldy_rate.window_start
        end
  returning hits into v_hits;
  return v_hits <= 180;
end;
$$;

create or replace function public.eldy_union_by_id(p_a jsonb, p_b jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_map jsonb := '{}'::jsonb;
  v_item jsonb;
begin
  for v_item in select value from jsonb_array_elements(coalesce(p_a, '[]'::jsonb))
  loop
    if v_item ? 'id' then
      v_map := v_map || jsonb_build_object(v_item->>'id', v_item);
    end if;
  end loop;
  for v_item in select value from jsonb_array_elements(coalesce(p_b, '[]'::jsonb))
  loop
    if v_item ? 'id' then
      v_map := v_map || jsonb_build_object(
        v_item->>'id',
        coalesce(v_map -> (v_item->>'id'), '{}'::jsonb) || v_item
      );
    end if;
  end loop;
  return coalesce((select jsonb_agg(value) from jsonb_each(v_map)), '[]'::jsonb);
end;
$$;

create or replace function public.eldy_merge_state(p_old jsonb, p_new jsonb, p_replace_scalars boolean)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_base jsonb := case when p_replace_scalars then coalesce(p_new, '{}'::jsonb) else coalesce(p_old, '{}'::jsonb) end;
begin
  v_base := jsonb_set(v_base, '{familyMessages}', public.eldy_union_by_id(p_old->'familyMessages', p_new->'familyMessages'), true);
  v_base := jsonb_set(v_base, '{friendMessages}', public.eldy_union_by_id(p_old->'friendMessages', p_new->'friendMessages'), true);
  v_base := jsonb_set(v_base, '{feed}', public.eldy_union_by_id(p_old->'feed', p_new->'feed'), true);
  v_base := jsonb_set(v_base, '{requests}', public.eldy_union_by_id(p_old->'requests', p_new->'requests'), true);
  v_base := jsonb_set(v_base, '{friends}', public.eldy_union_by_id(p_old->'friends', p_new->'friends'), true);
  v_base := jsonb_set(v_base, '{pendingApprovals}', public.eldy_union_by_id(p_old->'pendingApprovals', p_new->'pendingApprovals'), true);
  v_base := jsonb_set(v_base, '{calendar}', public.eldy_union_by_id(p_old->'calendar', p_new->'calendar'), true);
  return v_base;
end;
$$;

create or replace function public.eldy_owner_save(p_token text, p_state jsonb, p_revision integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_row public.eldy_households%rowtype;
  v_state jsonb;
  v_replace boolean;
begin
  if not public.eldy_token_ok(p_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if not public.eldy_rate_ok(p_token) then
    raise exception 'te veel verzoeken';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'ongeldige gegevens';
  end if;
  if octet_length(p_state::text) > 180000 then
    raise exception 'gegevens te groot';
  end if;

  v_hash := public.eldy_hash(p_token);
  select * into v_row from public.eldy_households where owner_token_hash = v_hash for update;

  if not found then
    insert into public.eldy_households (owner_token_hash, state, revision, updated_at)
    values (v_hash, p_state, 1, now())
    returning * into v_row;
    return jsonb_build_object('revision', v_row.revision, 'state', v_row.state, 'conflict', false);
  end if;

  v_replace := p_revision is null or p_revision = 0 or p_revision = v_row.revision;
  v_state := public.eldy_merge_state(v_row.state, p_state, v_replace);
  update public.eldy_households
    set state = v_state,
        revision = v_row.revision + 1,
        updated_at = now()
    where id = v_row.id
    returning * into v_row;

  return jsonb_build_object('revision', v_row.revision, 'state', v_row.state, 'conflict', not v_replace);
end;
$$;

create or replace function public.eldy_owner_load(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.eldy_households%rowtype;
begin
  if not public.eldy_token_ok(p_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if not public.eldy_rate_ok(p_token) then
    raise exception 'te veel verzoeken';
  end if;
  select * into v_row from public.eldy_households where owner_token_hash = public.eldy_hash(p_token);
  if not found then
    return null;
  end if;
  return jsonb_build_object('revision', v_row.revision, 'state', v_row.state, 'updatedAt', v_row.updated_at);
end;
$$;

create or replace function public.eldy_create_link(p_owner_token text, p_link_token text, p_role text, p_friend_id text, p_label text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_house public.eldy_households%rowtype;
  v_count integer;
  v_id uuid;
begin
  if not public.eldy_token_ok(p_owner_token) or not public.eldy_token_ok(p_link_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if not public.eldy_rate_ok(p_owner_token) then
    raise exception 'te veel verzoeken';
  end if;
  if p_role not in ('family', 'friend') then
    raise exception 'ongeldige rol';
  end if;
  if p_role = 'friend' and (p_friend_id is null or char_length(p_friend_id) < 2 or char_length(p_friend_id) > 80) then
    raise exception 'vriend ontbreekt';
  end if;

  select * into v_house from public.eldy_households where owner_token_hash = public.eldy_hash(p_owner_token);
  if not found then
    raise exception 'huishouden ontbreekt';
  end if;

  select count(*) into v_count from public.eldy_links where household_id = v_house.id and revoked_at is null;
  if v_count >= 20 then
    raise exception 'te veel links';
  end if;

  insert into public.eldy_links (household_id, token_hash, role, friend_id, label)
  values (v_house.id, public.eldy_hash(p_link_token), p_role, nullif(p_friend_id, ''), left(coalesce(p_label, ''), 80))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'role', p_role);
end;
$$;

create or replace function public.eldy_list_links(p_owner_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_house_id uuid;
begin
  if not public.eldy_token_ok(p_owner_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  select id into v_house_id from public.eldy_households where owner_token_hash = public.eldy_hash(p_owner_token);
  if v_house_id is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'role', role,
      'friendId', friend_id,
      'label', label,
      'revoked', revoked_at is not null,
      'createdAt', created_at
    ) order by created_at)
    from public.eldy_links
    where household_id = v_house_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.eldy_revoke_link(p_owner_token text, p_link_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_house_id uuid;
begin
  if not public.eldy_token_ok(p_owner_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if not public.eldy_rate_ok(p_owner_token) then
    raise exception 'te veel verzoeken';
  end if;
  select id into v_house_id from public.eldy_households where owner_token_hash = public.eldy_hash(p_owner_token);
  update public.eldy_links
    set revoked_at = now()
    where id = p_link_id and household_id = v_house_id and revoked_at is null;
  return found;
end;
$$;

create or replace function public.eldy_link_row(p_token text)
returns public.eldy_links
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
begin
  if not public.eldy_token_ok(p_token) then
    raise exception 'ongeldige koppelcode';
  end if;
  if not public.eldy_rate_ok(p_token) then
    raise exception 'te veel verzoeken';
  end if;
  select * into v_link
  from public.eldy_links
  where token_hash = public.eldy_hash(p_token) and revoked_at is null;
  if not found then
    raise exception 'link ongeldig of ingetrokken';
  end if;
  return v_link;
end;
$$;

create or replace function public.eldy_family_load(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_profile jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'family' then
    raise exception 'geen familielink';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id;
  v_profile := coalesce(v_state->'profile', '{}'::jsonb);
  return jsonb_build_object(
    'role', 'family',
    'seniorName', v_profile->>'fullName',
    'greeting', v_profile->>'greeting',
    'city', v_profile->>'city',
    'familyName', v_state->'contacts'->'family'->>'name',
    'familySeesMeds', coalesce((v_profile->>'familySeesMeds')::boolean, false),
    'familySeesAgenda', coalesce((v_profile->>'familySeesAgenda')::boolean, false),
    'familySeesSpending', coalesce((v_profile->>'familySeesSpending')::boolean, false),
    'medications', case when coalesce((v_profile->>'familySeesMeds')::boolean, false) then coalesce(v_state->'medications', '[]'::jsonb) else '[]'::jsonb end,
    'medLog', case when coalesce((v_profile->>'familySeesMeds')::boolean, false) then coalesce(v_state->'medLog', '{}'::jsonb) else '{}'::jsonb end,
    'calendar', case when coalesce((v_profile->>'familySeesAgenda')::boolean, false) then coalesce(v_state->'calendar', '[]'::jsonb) else '[]'::jsonb end,
    'pendingApprovals', coalesce(v_state->'pendingApprovals', '[]'::jsonb),
    'familyMessages', coalesce(v_state->'familyMessages', '[]'::jsonb),
    'feed', coalesce(v_state->'feed', '[]'::jsonb),
    'requests', coalesce(v_state->'requests', '[]'::jsonb)
  );
end;
$$;

create or replace function public.eldy_family_message(p_token text, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_msg jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'family' then
    raise exception 'geen familielink';
  end if;
  if p_text is null or char_length(btrim(p_text)) < 1 or char_length(p_text) > 500 then
    raise exception 'bericht ongeldig';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id for update;
  v_msg := jsonb_build_object(
    'id', 'fm-' || replace(gen_random_uuid()::text, '-', ''),
    'from', 'family',
    'text', btrim(p_text),
    'at', now()
  );
  v_state := jsonb_set(v_state, '{familyMessages}', coalesce(v_state->'familyMessages', '[]'::jsonb) || jsonb_build_array(v_msg), true);
  update public.eldy_households
    set state = v_state, revision = revision + 1, updated_at = now()
    where id = v_link.household_id;
  return v_msg;
end;
$$;

create or replace function public.eldy_family_decide(p_token text, p_approval_id text, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'family' then
    raise exception 'geen familielink';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'beslissing ongeldig';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id for update;
  for v_item in select value from jsonb_array_elements(coalesce(v_state->'pendingApprovals', '[]'::jsonb))
  loop
    if v_item->>'id' = p_approval_id and v_item->>'status' = 'pending' then
      v_item := jsonb_set(v_item, '{status}', to_jsonb(p_decision), true);
    end if;
    v_items := v_items || jsonb_build_array(v_item);
  end loop;
  v_state := jsonb_set(v_state, '{pendingApprovals}', v_items, true);
  update public.eldy_households
    set state = v_state, revision = revision + 1, updated_at = now()
    where id = v_link.household_id;
  return v_state->'pendingApprovals';
end;
$$;

create or replace function public.eldy_friend_load(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_friend jsonb;
  v_messages jsonb;
  v_invites jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'friend' then
    raise exception 'geen vriendenlink';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id;
  select value into v_friend
  from jsonb_array_elements(coalesce(v_state->'friends', '[]'::jsonb))
  where value->>'id' = v_link.friend_id
  limit 1;
  select coalesce(jsonb_agg(value), '[]'::jsonb) into v_messages
  from jsonb_array_elements(coalesce(v_state->'friendMessages', '[]'::jsonb))
  where value->>'friendId' = v_link.friend_id;
  select coalesce(jsonb_agg(value), '[]'::jsonb) into v_invites
  from jsonb_array_elements(coalesce(v_state->'requests', '[]'::jsonb))
  where value->>'kind' = 'invite' and value->>'friendId' = v_link.friend_id;
  return jsonb_build_object(
    'role', 'friend',
    'seniorName', coalesce(v_state->'profile'->>'greeting', v_state->'profile'->>'fullName', 'de oudere'),
    'friend', case when v_friend is null then null else jsonb_build_object('id', v_friend->>'id', 'name', v_friend->>'name', 'status', v_friend->>'status') end,
    'messages', v_messages,
    'invites', v_invites
  );
end;
$$;

create or replace function public.eldy_friend_accept(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_friends jsonb := '[]'::jsonb;
  v_item jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'friend' then
    raise exception 'geen vriendenlink';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id for update;
  for v_item in select value from jsonb_array_elements(coalesce(v_state->'friends', '[]'::jsonb))
  loop
    if v_item->>'id' = v_link.friend_id then
      v_item := jsonb_set(v_item, '{status}', '"accepted"', true);
    end if;
    v_friends := v_friends || jsonb_build_array(v_item);
  end loop;
  v_state := jsonb_set(v_state, '{friends}', v_friends, true);
  update public.eldy_households set state = v_state, revision = revision + 1, updated_at = now() where id = v_link.household_id;
  return public.eldy_friend_load(p_token);
end;
$$;

create or replace function public.eldy_friend_message(p_token text, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_msg jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'friend' then
    raise exception 'geen vriendenlink';
  end if;
  if p_text is null or char_length(btrim(p_text)) < 1 or char_length(p_text) > 500 then
    raise exception 'bericht ongeldig';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id for update;
  v_msg := jsonb_build_object(
    'id', 'frm-' || replace(gen_random_uuid()::text, '-', ''),
    'friendId', v_link.friend_id,
    'from', 'friend',
    'text', btrim(p_text),
    'at', now()
  );
  v_state := jsonb_set(v_state, '{friendMessages}', coalesce(v_state->'friendMessages', '[]'::jsonb) || jsonb_build_array(v_msg), true);
  update public.eldy_households set state = v_state, revision = revision + 1, updated_at = now() where id = v_link.household_id;
  return v_msg;
end;
$$;

create or replace function public.eldy_friend_respond(p_token text, p_request_id text, p_answer text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.eldy_links%rowtype;
  v_state jsonb;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
begin
  v_link := public.eldy_link_row(p_token);
  if v_link.role <> 'friend' then
    raise exception 'geen vriendenlink';
  end if;
  if p_answer not in ('accepted', 'declined') then
    raise exception 'antwoord ongeldig';
  end if;
  select state into v_state from public.eldy_households where id = v_link.household_id for update;
  for v_item in select value from jsonb_array_elements(coalesce(v_state->'requests', '[]'::jsonb))
  loop
    if v_item->>'id' = p_request_id and v_item->>'friendId' = v_link.friend_id then
      v_item := jsonb_set(v_item, '{status}', to_jsonb(p_answer), true);
    end if;
    v_items := v_items || jsonb_build_array(v_item);
  end loop;
  v_state := jsonb_set(v_state, '{requests}', v_items, true);
  update public.eldy_households set state = v_state, revision = revision + 1, updated_at = now() where id = v_link.household_id;
  return public.eldy_friend_load(p_token);
end;
$$;

-- Oude functies van de eerste koppeling blijven bestaan maar geven geen volledige toegang meer aan een gedeelde code.
drop function if exists public.eldy_save_state(text, jsonb);
drop function if exists public.eldy_load_state(text);

revoke all on function public.eldy_token_ok(text) from public, anon, authenticated;
revoke all on function public.eldy_hash(text) from public, anon, authenticated;
revoke all on function public.eldy_rate_ok(text) from public, anon, authenticated;
revoke all on function public.eldy_union_by_id(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.eldy_merge_state(jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.eldy_link_row(text) from public, anon, authenticated;

revoke all on function public.eldy_owner_save(text, jsonb, integer) from public;
revoke all on function public.eldy_owner_load(text) from public;
revoke all on function public.eldy_create_link(text, text, text, text, text) from public;
revoke all on function public.eldy_list_links(text) from public;
revoke all on function public.eldy_revoke_link(text, uuid) from public;
revoke all on function public.eldy_family_load(text) from public;
revoke all on function public.eldy_family_message(text, text) from public;
revoke all on function public.eldy_family_decide(text, text, text) from public;
revoke all on function public.eldy_friend_load(text) from public;
revoke all on function public.eldy_friend_accept(text) from public;
revoke all on function public.eldy_friend_message(text, text) from public;
revoke all on function public.eldy_friend_respond(text, text, text) from public;

grant execute on function public.eldy_owner_save(text, jsonb, integer) to anon, authenticated;
grant execute on function public.eldy_owner_load(text) to anon, authenticated;
grant execute on function public.eldy_create_link(text, text, text, text, text) to anon, authenticated;
grant execute on function public.eldy_list_links(text) to anon, authenticated;
grant execute on function public.eldy_revoke_link(text, uuid) to anon, authenticated;
grant execute on function public.eldy_family_load(text) to anon, authenticated;
grant execute on function public.eldy_family_message(text, text) to anon, authenticated;
grant execute on function public.eldy_family_decide(text, text, text) to anon, authenticated;
grant execute on function public.eldy_friend_load(text) to anon, authenticated;
grant execute on function public.eldy_friend_accept(text) to anon, authenticated;
grant execute on function public.eldy_friend_message(text, text) to anon, authenticated;
grant execute on function public.eldy_friend_respond(text, text, text) to anon, authenticated;
