-- Home Butler: users, login PINs, sessions, properties, ownership, releases, records.

create extension if not exists pgcrypto;

create table users (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique check (email = lower(email)),
  name        text not null,
  phone       text not null,
  created_at  timestamptz not null default now()
);

-- One-time login codes. Only a keyed hash of the PIN is stored.
create table login_pins (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  pin_hash    text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index login_pins_email_idx on login_pins (email, created_at desc);

-- A session starts once the PIN is verified. user_id stays empty until a
-- new person finishes signup (name + phone).
create table sessions (
  id          uuid primary key default gen_random_uuid(),
  token_hash  text not null unique,
  email       text not null,
  user_id     uuid references users(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

create table properties (
  id              uuid primary key default gen_random_uuid(),
  street          text not null,
  apt             text not null default '',
  city            text not null,
  state           text not null,
  zip             text not null,
  normalized_key  text not null unique,
  created_at      timestamptz not null default now()
);

-- Ownership history. end_date null = current owner.
create table property_associations (
  id           uuid primary key default gen_random_uuid(),
  property_id  uuid not null references properties(id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  role         text not null default 'owner' check (role in ('owner')),
  start_date   date not null,
  end_date     date,
  created_at   timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create unique index one_current_owner_per_property
  on property_associations (property_id) where end_date is null and role = 'owner';
create index property_associations_user_idx on property_associations (user_id);

-- A prior owner sharing history with a later owner.
-- to_user_id null + status released = released in advance to whoever associates next.
create table release_requests (
  id                 uuid primary key default gen_random_uuid(),
  property_id        uuid not null references properties(id) on delete cascade,
  from_user_id       uuid not null references users(id) on delete cascade,
  to_user_id         uuid references users(id) on delete cascade,
  status             text not null check (status in ('pending', 'released', 'declined', 'expired')),
  token_hash         text unique,
  release_from_date  date,
  sent_at            timestamptz,
  responded_at       timestamptz,
  created_at         timestamptz not null default now()
);
create index release_requests_property_idx on release_requests (property_id, status);

-- Anything tracked about a home. Future features add their own tables with
-- property_id + record_date so the same visibility rule applies.
create table home_records (
  id                  uuid primary key default gen_random_uuid(),
  property_id         uuid not null references properties(id) on delete cascade,
  created_by_user_id  uuid not null references users(id),
  title               text not null,
  notes               text not null default '',
  record_date         date not null,
  created_at          timestamptz not null default now()
);
create index home_records_property_idx on home_records (property_id, record_date);
