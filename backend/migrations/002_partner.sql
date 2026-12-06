-- Chronogolf/Lightspeed Partner API compatibility layer.

alter table tenants
  add column if not exists online_booking_enabled boolean not null default true,
  add column if not exists tax_inclusive boolean not null default false,
  add column if not exists default_player_type_id uuid;

alter table courses
  add column if not exists cart_mandatory boolean not null default false,
  add column if not exists distance_m integer;

alter table products
  add column if not exists bookable_holes smallint,
  add column if not exists partner_state text not null default 'active';

alter table tee_slots
  add column if not exists format text not null default 'normal',
  add column if not exists hole smallint not null default 1;

alter table customers
  add column if not exists date_of_birth date,
  add column if not exists gender smallint,
  add column if not exists bag_number text,
  add column if not exists activation_state text not null default 'active',
  add column if not exists prefers_to_be_hidden boolean not null default false,
  add column if not exists default_player_type_id uuid,
  add column if not exists extended_data jsonb not null default '{}'::jsonb,
  add column if not exists integrators jsonb not null default '[]'::jsonb,
  add column if not exists user_uuid uuid not null default gen_random_uuid(),
  add column if not exists house_account_id uuid,
  add column if not exists family_account_primary_customer_id uuid;

alter table bookings
  add column if not exists holes smallint not null default 18,
  add column if not exists cart_count smallint not null default 0,
  add column if not exists medium text not null default 'partner_api',
  add column if not exists booker_customer_id uuid,
  add column if not exists tour_operator_id uuid,
  add column if not exists reservation_request_id uuid,
  add column if not exists linked_group_id uuid;

alter table booking_players
  add column if not exists player_type_id uuid,
  add column if not exists price_cents integer not null default 0,
  add column if not exists round_state text not null default 'reserved',
  add column if not exists paid boolean not null default false,
  add column if not exists cancelled_at timestamptz,
  add column if not exists extras jsonb not null default '[]'::jsonb,
  add column if not exists kits jsonb not null default '[]'::jsonb,
  add column if not exists promo_codes text[] not null default '{}'::text[],
  add column if not exists deal_ids uuid[] not null default '{}'::uuid[];

create table if not exists player_types (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  code text not null,
  default_player_role text not null default 'public',
  booking_range integer not null default 14,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table if not exists product_courses (
  tenant_id uuid not null references tenants(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  primary key (product_id, course_id)
);

create table if not exists price_overrides (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  player_type_id uuid references player_types(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  starts_at timestamptz,
  ends_at timestamptz,
  price_cents integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  state text not null default 'enabled',
  start_date date,
  end_date date,
  translations jsonb not null default '{}'::jsonb,
  rules jsonb not null default '[]'::jsonb,
  available_periods jsonb not null default '[]'::jsonb,
  course_ids uuid[] not null default '{}'::uuid[],
  player_type_ids uuid[] not null default '{}'::uuid[],
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists promo_codes_tenant_code_idx on promo_codes (tenant_id, upper(code));

create table if not exists deals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  deal_type text not null default 'club',
  state text not null default 'enabled',
  start_date date,
  end_date date,
  translations jsonb not null default '{}'::jsonb,
  rules jsonb not null default '[]'::jsonb,
  available_periods jsonb not null default '[]'::jsonb,
  course_ids uuid[] not null default '{}'::uuid[],
  player_type_ids uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists reservation_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  slot_id uuid not null references tee_slots(id) on delete restrict,
  linked_slot_id uuid references tee_slots(id) on delete restrict,
  holes smallint not null default 18,
  cart_count smallint not null default 0,
  note text,
  tour_operator_id uuid,
  status text not null default 'open',
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists round_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  reservation_request_id uuid not null references reservation_requests(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  guest jsonb,
  player_type_id uuid not null references player_types(id) on delete restrict,
  cart_fee_cents integer,
  green_fee_cents integer,
  extras jsonb not null default '[]'::jsonb,
  kits jsonb not null default '[]'::jsonb,
  promo_codes text[] not null default '{}'::text[],
  deal_ids uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists check_ins (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  booking_id uuid not null references bookings(id) on delete cascade,
  player_ids uuid[] not null default '{}'::uuid[],
  checked_in_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists payment_confirmations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  amount_cents integer not null,
  reference text,
  player_ids uuid[] not null default '{}'::uuid[],
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists house_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  holder_type text not null default 'customer',
  customer_id uuid references customers(id) on delete set null,
  family_account_id uuid,
  holder_name text not null,
  name text,
  pos_account_id text,
  currency_code text not null default 'SAR',
  credit_limit_cents integer not null default 0,
  activated_at timestamptz,
  fnb_minimum_cents integer not null default 0,
  fnb_period_start date,
  fnb_period_end date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists house_account_transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  house_account_id uuid not null references house_accounts(id) on delete cascade,
  amount_cents integer not null,
  pos_category text not null default 'retail',
  receipt_ref text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists house_account_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  house_account_id uuid not null references house_accounts(id) on delete cascade,
  family_account_id uuid,
  amount_cents integer not null,
  state text not null default 'paid',
  origin text not null default 'chronogolf',
  pos_category text not null default 'retail',
  is_family_account_payment boolean not null default false,
  automatic boolean not null default false,
  statement_period text,
  surcharged boolean not null default false,
  surcharge_cents integer,
  note text,
  cancellation_reason text,
  cancelled_at timestamptz,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists family_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  primary_customer_id uuid not null references customers(id) on delete restrict,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists family_account_members (
  tenant_id uuid not null references tenants(id) on delete cascade,
  family_account_id uuid not null references family_accounts(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (family_account_id, customer_id)
);

create table if not exists oauth_clients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  client_id text not null unique,
  client_secret_hash text not null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists oauth_refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  client_id text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists player_types_tenant_idx on player_types (tenant_id);
create index if not exists price_overrides_lookup_idx on price_overrides (tenant_id, course_id, player_type_id);
create index if not exists reservation_requests_slot_idx on reservation_requests (tenant_id, slot_id);
create index if not exists round_requests_request_idx on round_requests (tenant_id, reservation_request_id);
create index if not exists house_accounts_tenant_idx on house_accounts (tenant_id);
create index if not exists house_account_transactions_account_idx on house_account_transactions (tenant_id, house_account_id, occurred_at);
create index if not exists house_account_payments_account_idx on house_account_payments (tenant_id, house_account_id, paid_at);
create index if not exists family_accounts_tenant_idx on family_accounts (tenant_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenants_default_player_type_fk') then
    alter table tenants add constraint tenants_default_player_type_fk
      foreign key (default_player_type_id) references player_types(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_default_player_type_fk') then
    alter table customers add constraint customers_default_player_type_fk
      foreign key (default_player_type_id) references player_types(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_house_account_fk') then
    alter table customers add constraint customers_house_account_fk
      foreign key (house_account_id) references house_accounts(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'house_accounts_family_account_fk') then
    alter table house_accounts add constraint house_accounts_family_account_fk
      foreign key (family_account_id) references family_accounts(id) on delete set null;
  end if;
end $$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'player_types', 'product_courses', 'price_overrides', 'promo_codes', 'deals',
    'reservation_requests', 'round_requests', 'check_ins', 'payment_confirmations',
    'house_accounts', 'house_account_transactions', 'house_account_payments',
    'family_accounts', 'family_account_members', 'oauth_clients', 'oauth_refresh_tokens'
  ] loop
    execute format('alter table %I enable row level security', table_name);
    execute format('alter table %I force row level security', table_name);
    execute format('drop policy if exists %I on %I', table_name || '_tenant_isolation', table_name);
    execute format(
      'create policy %I on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)',
      table_name || '_tenant_isolation', table_name
    );
  end loop;
end $$;

create or replace function teegrid_partner_client_lookup(p_client_id text)
returns table (tenant_id uuid, client_id text, client_secret_hash text)
language sql security definer set search_path = public as $$
  select c.tenant_id, c.client_id, c.client_secret_hash
  from oauth_clients c
  where c.client_id = p_client_id and c.active = true
$$;

create or replace function teegrid_partner_refresh_lookup(p_token_hash text)
returns table (id uuid, tenant_id uuid, client_id text, expires_at timestamptz, revoked_at timestamptz)
language sql security definer set search_path = public as $$
  select r.id, r.tenant_id, r.client_id, r.expires_at, r.revoked_at
  from oauth_refresh_tokens r
  where r.token_hash = p_token_hash
$$;

create or replace function teegrid_partner_refresh_issue(
  p_tenant_id uuid, p_client_id text, p_token_hash text, p_expires_at timestamptz
) returns void
language sql security definer set search_path = public as $$
  insert into oauth_refresh_tokens (tenant_id, client_id, token_hash, expires_at)
  values (p_tenant_id, p_client_id, p_token_hash, p_expires_at)
$$;

create or replace function teegrid_partner_refresh_revoke(p_token_hash text)
returns void
language sql security definer set search_path = public as $$
  update oauth_refresh_tokens set revoked_at = now() where token_hash = p_token_hash and revoked_at is null
$$;

grant execute on function teegrid_partner_client_lookup(text) to teegrid_app;
grant execute on function teegrid_partner_refresh_lookup(text) to teegrid_app;
grant execute on function teegrid_partner_refresh_issue(uuid, text, text, timestamptz) to teegrid_app;
grant execute on function teegrid_partner_refresh_revoke(text) to teegrid_app;
