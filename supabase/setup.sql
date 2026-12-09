-- Home Butler database setup for Supabase.
-- Run this once: Supabase dashboard -> SQL Editor -> New query -> paste all of this -> Run.
-- It is safe to run again; it won't duplicate or remove anything.
--
-- Who can see what:
--   * Everyone has a profile (name, phone) that only they can read and change.
--   * A property is one row per address. Addresses are standardized, so "12 Oak Street" and "12 oak st."
--     are the same property.
--   * Ownership is kept with dates in property_associations. The row with no end_date is the current owner.
--   * Someone who adds an address that is already in Home Butler always becomes its owner from today
--     (the current owner, if any, ends today). They see only records dated from today on, unless the previous
--     owner released their history, either in advance when moving out or by answering a request.
--   * A previous owner keeps seeing the records from their own time there.
--   * Tables are read and changed only through the functions below; the tables themselves are closed to the app.

-- ============ tables ============

create table if not exists profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  name        text not null check (length(trim(name)) > 0),
  phone       text not null check (length(trim(phone)) > 0),
  created_at  timestamptz not null default now()
);

create table if not exists properties (
  id              uuid primary key default gen_random_uuid(),
  street          text not null,
  apt             text not null default '',
  city            text not null,
  state           text not null,
  zip             text not null,
  normalized_key  text not null unique,
  created_at      timestamptz not null default now()
);

create table if not exists property_associations (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references properties(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  role         text not null default 'owner' check (role in ('owner')),
  start_date   date not null,
  end_date     date,
  created_at   timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create unique index if not exists one_current_owner_per_property
  on property_associations (property_id) where end_date is null and role = 'owner';
create index if not exists property_associations_user_idx on property_associations (user_id);

-- A previous owner sharing their history with a later owner.
-- to_user_id empty + status 'released' = released in advance to whoever becomes owner next.
create table if not exists release_requests (
  id                 uuid primary key default gen_random_uuid(),
  property_id        uuid not null references properties(id) on delete cascade,
  from_user_id       uuid not null references profiles(id) on delete cascade,
  to_user_id         uuid references profiles(id) on delete cascade,
  status             text not null check (status in ('pending', 'released', 'declined', 'expired')),
  release_from_date  date,
  notified_at        timestamptz,
  responded_at       timestamptz,
  created_at         timestamptz not null default now()
);
create index if not exists release_requests_property_idx on release_requests (property_id, status);
create index if not exists release_requests_from_idx on release_requests (from_user_id, status);

-- Anything tracked about a home. Later features add their own tables with property_id + a date, so the same
-- visibility rule applies to them.
create table if not exists home_records (
  id                  uuid primary key default gen_random_uuid(),
  property_id         uuid not null references properties(id) on delete cascade,
  created_by_user_id  uuid not null references profiles(id),
  title               text not null check (length(trim(title)) > 0),
  notes               text not null default '',
  record_date         date not null,
  created_at          timestamptz not null default now()
);
create index if not exists home_records_property_idx on home_records (property_id, record_date);

-- ============ access rules ============
-- Profiles: your own only. Everything else: no direct access; use the functions.

alter table profiles enable row level security;
alter table properties enable row level security;
alter table property_associations enable row level security;
alter table release_requests enable row level security;
alter table home_records enable row level security;

drop policy if exists "read own profile" on profiles;
create policy "read own profile" on profiles for select to authenticated using (id = auth.uid());
drop policy if exists "add own profile" on profiles;
create policy "add own profile" on profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "change own profile" on profiles;
create policy "change own profile" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- New Supabase projects no longer give the app's roles access to new tables by default, so profiles needs an
-- explicit grant (the policies above still limit it to your own row). The other tables stay closed: the app
-- reaches them only through the security-definer functions below.
grant select, insert, update on profiles to authenticated;

-- ============ address matching ============

create or replace function hb_words(s text) returns table (w text, n bigint)
language sql immutable as $$
  select w, n from unnest(regexp_split_to_array(trim(regexp_replace(upper(coalesce(s, '')), '[.,#''"]', ' ', 'g')), '\s+'))
    with ordinality as t(w, n)
  where w <> ''
$$;

create or replace function hb_address_key(p_street text, p_apt text, p_zip text) returns text
language sql immutable as $$
  select concat_ws('|',
    (select coalesce(string_agg(case w
        when 'STREET' then 'ST' when 'AVENUE' then 'AVE' when 'AV' then 'AVE' when 'ROAD' then 'RD'
        when 'DRIVE' then 'DR' when 'LANE' then 'LN' when 'BOULEVARD' then 'BLVD' when 'COURT' then 'CT'
        when 'PLACE' then 'PL' when 'TERRACE' then 'TER' when 'CIRCLE' then 'CIR' when 'PARKWAY' then 'PKWY'
        when 'HIGHWAY' then 'HWY' when 'SQUARE' then 'SQ' when 'TRAIL' then 'TRL'
        when 'NORTH' then 'N' when 'SOUTH' then 'S' when 'EAST' then 'E' when 'WEST' then 'W'
        when 'NORTHEAST' then 'NE' when 'NORTHWEST' then 'NW' when 'SOUTHEAST' then 'SE' when 'SOUTHWEST' then 'SW'
        else w end, ' ' order by n), '') from hb_words(p_street)),
    (select coalesce(string_agg(w, ' ' order by n), '') from hb_words(p_apt)
       where w not in ('APT', 'APARTMENT', 'UNIT', 'SUITE', 'STE', 'NO', 'NUMBER')),
    coalesce(substring(p_zip from '\d{5}'), upper(trim(p_zip))))
$$;

-- ============ functions the app calls ============

create or replace function hb_me() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from profiles where id = me) then
    raise exception 'Finish signing up first' using errcode = '28000';
  end if;
  return me;
end $$;

-- Adds an address to the signed-in person's homes. Returns
-- {outcome, property_id, request_id}. outcome is one of:
--   created              new address; you are its first owner
--   already_owner        you already own it; nothing changed
--   associated           you are the owner from today; there was no earlier owner to ask
--   associated_released  you are the owner from today and see the earlier history the last owner released
--   associated_pending   you are the owner from today; the last owner was asked to release (request_id)
create or replace function add_property(p_street text, p_apt text, p_city text, p_state text, p_zip text)
returns json language plpgsql security definer set search_path = public as $$
declare
  me uuid := hb_me();
  k text;
  prop_id uuid;
  cur record;
  last_owner uuid;
  req uuid;
begin
  if coalesce(trim(p_street), '') = '' or coalesce(trim(p_city), '') = '' then
    raise exception 'Enter the street and city' using errcode = '22023';
  end if;
  if trim(p_state) !~ '^[A-Za-z]{2}$' then raise exception 'Enter the 2-letter state code' using errcode = '22023'; end if;
  if trim(p_zip) !~ '^\d{5}(-\d{4})?$' then raise exception 'Enter a 5-digit zip code' using errcode = '22023'; end if;

  k := hb_address_key(p_street, p_apt, p_zip);
  insert into properties (street, apt, city, state, zip, normalized_key)
  values (trim(p_street), trim(coalesce(p_apt, '')), trim(p_city), upper(trim(p_state)), trim(p_zip), k)
  on conflict (normalized_key) do nothing
  returning id into prop_id;
  if prop_id is not null then
    insert into property_associations (property_id, user_id, start_date) values (prop_id, me, current_date);
    return json_build_object('outcome', 'created', 'property_id', prop_id);
  end if;

  select id into prop_id from properties where normalized_key = k for update;
  select id, user_id into cur from property_associations
    where property_id = prop_id and role = 'owner' and end_date is null;
  if cur.user_id = me then
    return json_build_object('outcome', 'already_owner', 'property_id', prop_id);
  end if;

  if cur.id is not null then
    last_owner := cur.user_id;
    update property_associations set end_date = current_date where id = cur.id;
  else
    select user_id into last_owner from property_associations
      where property_id = prop_id and role = 'owner' and user_id <> me
      order by end_date desc nulls first, created_at desc limit 1;
  end if;

  insert into property_associations (property_id, user_id, start_date) values (prop_id, me, current_date);
  if last_owner is null then
    return json_build_object('outcome', 'associated', 'property_id', prop_id);
  end if;

  -- Released to you before (for example you owned it, left, and came back)?
  if exists (select 1 from release_requests where property_id = prop_id and from_user_id = last_owner
             and to_user_id = me and status = 'released') then
    return json_build_object('outcome', 'associated_released', 'property_id', prop_id);
  end if;

  -- Released in advance to whoever comes next: it's yours.
  update release_requests set to_user_id = me
  where id = (select id from release_requests
              where property_id = prop_id and from_user_id = last_owner and to_user_id is null and status = 'released'
              order by created_at desc limit 1)
  returning id into req;
  if req is not null then
    return json_build_object('outcome', 'associated_released', 'property_id', prop_id);
  end if;

  insert into release_requests (property_id, from_user_id, to_user_id, status)
  values (prop_id, last_owner, me, 'pending')
  returning id into req;
  return json_build_object('outcome', 'associated_pending', 'property_id', prop_id, 'request_id', req);
end $$;

-- Your homes, current first. end_date empty = you own it now.
create or replace function my_properties()
returns table (id uuid, street text, apt text, city text, state text, zip text, start_date date, end_date date)
language sql stable security definer set search_path = public as $$
  select p.id, p.street, p.apt, p.city, p.state, p.zip, a.start_date, a.end_date
  from property_associations a join properties p on p.id = a.property_id
  where a.user_id = hb_me()
  order by (a.end_date is null) desc, a.start_date desc
$$;

-- One of your homes (current or past), or null if you never owned it.
create or replace function property_detail(p_property uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare me uuid := hb_me(); a record; p record;
begin
  select start_date, end_date into a from property_associations
    where property_id = p_property and user_id = me
    order by (end_date is null) desc, start_date desc limit 1;
  if not found then return null; end if;
  select street, apt, city, state, zip into p from properties where id = p_property;
  return json_build_object(
    'id', p_property, 'street', p.street, 'apt', p.apt, 'city', p.city, 'state', p.state, 'zip', p.zip,
    'start_date', a.start_date, 'end_date', a.end_date, 'is_current_owner', a.end_date is null,
    'waiting_on_release', exists (select 1 from release_requests where property_id = p_property
                                  and to_user_id = me and status = 'pending'
                                  and created_at > now() - interval '30 days'),
    'has_released_history', exists (select 1 from release_requests where property_id = p_property
                                    and to_user_id = me and status = 'released'));
end $$;

-- Records of a property you may see: ones you added, ones dated inside your ownership, and through a release,
-- what the releasing owner could see (releases chain back through earlier owners).
create or replace function visible_records(p_property uuid)
returns table (id uuid, title text, notes text, record_date date, added_by text)
language sql stable security definer set search_path = public as $$
  with recursive viewers (user_id, min_date) as (
    select hb_me(), null::date
    union
    select rr.from_user_id, greatest(v.min_date, rr.release_from_date)
    from release_requests rr join viewers v on rr.to_user_id = v.user_id
    where rr.property_id = p_property and rr.status = 'released'
  )
  select r.id, r.title, r.notes, r.record_date, pr.name
  from home_records r join profiles pr on pr.id = r.created_by_user_id
  where r.property_id = p_property
    and exists (
      select 1 from viewers v
      where (v.min_date is null or r.record_date >= v.min_date)
        and (r.created_by_user_id = v.user_id
             or exists (select 1 from property_associations a
                        where a.property_id = p_property and a.user_id = v.user_id
                          and r.record_date >= a.start_date
                          and (a.end_date is null or r.record_date < a.end_date))))
  order by r.record_date desc, r.created_at desc
$$;

-- Only the current owner adds records.
create or replace function add_record(p_property uuid, p_title text, p_notes text, p_date date)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := hb_me(); new_id uuid;
begin
  if not exists (select 1 from property_associations
                 where property_id = p_property and user_id = me and end_date is null) then
    raise exception 'Only the current owner can add records' using errcode = '42501';
  end if;
  insert into home_records (property_id, created_by_user_id, title, notes, record_date)
  values (p_property, me, trim(p_title), trim(coalesce(p_notes, '')), p_date)
  returning id into new_id;
  return new_id;
end $$;

-- You leave a home today, optionally releasing your history to whoever owns it next.
create or replace function move_out(p_property uuid, p_release boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := hb_me();
begin
  update property_associations set end_date = current_date
  where property_id = p_property and user_id = me and end_date is null;
  if not found then raise exception 'You are not the current owner' using errcode = '42501'; end if;
  if p_release then
    insert into release_requests (property_id, from_user_id, status, responded_at)
    values (p_property, me, 'released', now());
  end if;
end $$;

-- Requests waiting for your answer: a later owner asking to see your records.
create or replace function my_release_requests()
returns table (id uuid, street text, apt text, city text, state text, zip text, new_owner text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select rr.id, p.street, p.apt, p.city, p.state, p.zip, pr.name, rr.created_at
  from release_requests rr
  join properties p on p.id = rr.property_id
  join profiles pr on pr.id = rr.to_user_id
  where rr.from_user_id = hb_me() and rr.status = 'pending' and rr.created_at > now() - interval '30 days'
  order by rr.created_at desc
$$;

-- Answer a request. Returns the request's status afterwards. Requests expire after 30 days.
create or replace function respond_release(p_request uuid, p_release boolean)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := hb_me(); st text;
begin
  update release_requests
  set status = case when created_at <= now() - interval '30 days' then 'expired'
                    when p_release then 'released' else 'declined' end,
      responded_at = now()
  where id = p_request and from_user_id = me and status = 'pending';
  select status into st from release_requests where id = p_request and from_user_id = me;
  if st is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  return st;
end $$;

-- Only signed-in people may call these.
revoke all on function hb_me(), add_property(text, text, text, text, text), my_properties(),
  property_detail(uuid), visible_records(uuid), add_record(uuid, text, text, date), move_out(uuid, boolean),
  my_release_requests(), respond_release(uuid, boolean) from public, anon;
grant execute on function add_property(text, text, text, text, text), my_properties(), property_detail(uuid),
  visible_records(uuid), add_record(uuid, text, text, date), move_out(uuid, boolean), my_release_requests(),
  respond_release(uuid, boolean) to authenticated;
