create extension if not exists pgcrypto;
create extension if not exists citext;

create or replace function teegrid_current_tenant()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

create or replace function teegrid_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table tenants (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique,
  name text not null,
  timezone text not null default 'Asia/Riyadh',
  currency text not null default 'SAR',
  locale text not null default 'en',
  status text not null default 'active' check (status in ('active', 'suspended')),
  brand jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  email citext not null,
  password_hash text not null,
  name text not null,
  role text not null default 'viewer' check (role in ('owner', 'manager', 'assistant', 'booking_agent', 'starter', 'viewer', 'limited_viewer')),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  phone text,
  avatar_url text,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create index users_tenant_idx on users (tenant_id);

create table refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index refresh_tokens_user_idx on refresh_tokens (tenant_id, user_id);

create table courses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  holes smallint not null default 18 check (holes in (9, 18, 27, 36)),
  par smallint,
  online_booking_enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index courses_tenant_idx on courses (tenant_id, sort_order);

create table tee_slots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  play_date date not null,
  start_time time not null,
  capacity smallint not null default 4 check (capacity between 1 and 4),
  status text not null default 'open' check (status in ('open', 'blocked', 'event', 'frozen')),
  price_cents integer not null default 0 check (price_cents >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, course_id, play_date, start_time)
);

create index tee_slots_lookup_idx on tee_slots (tenant_id, play_date, course_id, start_time);

create table customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  ref text not null default ('TG-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  first_name text not null,
  last_name text not null,
  email citext,
  phone text,
  member_no text,
  tags text[] not null default '{}',
  notes text,
  marketing_consent boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, ref),
  unique (tenant_id, email)
);

create index customers_name_idx on customers (tenant_id, last_name, first_name);
create index customers_updated_idx on customers (tenant_id, updated_at);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  slot_id uuid not null references tee_slots(id) on delete restrict,
  customer_id uuid references customers(id) on delete set null,
  booking_ref text not null,
  status text not null default 'confirmed' check (status in ('confirmed', 'checked_in', 'cancelled', 'no_show')),
  source text not null default 'staff',
  notes text,
  total_cents integer not null default 0 check (total_cents >= 0),
  created_by uuid references users(id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, booking_ref)
);

create index bookings_slot_idx on bookings (tenant_id, slot_id);
create index bookings_customer_idx on bookings (tenant_id, customer_id);
create index bookings_updated_idx on bookings (tenant_id, updated_at);

create table booking_players (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  booking_id uuid not null references bookings(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  first_name text not null,
  last_name text not null,
  player_type text not null default 'public' check (player_type in ('member', 'public', 'guest', 'junior', 'senior')),
  green_fee_cents integer not null default 0 check (green_fee_cents >= 0),
  cart_fee_cents integer not null default 0 check (cart_fee_cents >= 0),
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);

create index booking_players_booking_idx on booking_players (tenant_id, booking_id);

create table products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  sku text not null,
  name text not null,
  category text not null check (category in ('green_fee', 'cart', 'retail', 'fnb', 'service', 'membership')),
  price_cents integer not null default 0 check (price_cents >= 0),
  tax_rate_bps integer not null default 1500 check (tax_rate_bps between 0 and 10000),
  stock_qty integer,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, sku)
);

create index products_category_idx on products (tenant_id, category, active);

create table pos_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  booking_id uuid references bookings(id) on delete set null,
  customer_id uuid references customers(id) on delete set null,
  order_no text not null,
  status text not null default 'paid' check (status in ('open', 'paid', 'void', 'refunded')),
  subtotal_cents integer not null default 0 check (subtotal_cents >= 0),
  tax_cents integer not null default 0 check (tax_cents >= 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  payment_method text not null default 'card' check (payment_method in ('card', 'cash', 'apple_pay', 'stc_pay', 'bank_transfer', 'house_account')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, order_no)
);

create index pos_orders_created_idx on pos_orders (tenant_id, created_at desc);

create table pos_order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  order_id uuid not null references pos_orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  name text not null,
  qty integer not null check (qty > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  tax_rate_bps integer not null default 1500 check (tax_rate_bps between 0 and 10000),
  line_total_cents integer not null check (line_total_cents >= 0),
  created_at timestamptz not null default now()
);

create index pos_order_items_order_idx on pos_order_items (tenant_id, order_id);

create table ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  code text not null,
  name text not null,
  type text not null check (type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  normal_balance text not null check (normal_balance in ('debit', 'credit')),
  created_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table ledger_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  transaction_id uuid not null,
  account_id uuid not null references ledger_accounts(id) on delete restrict,
  debit_cents integer not null default 0 check (debit_cents >= 0),
  credit_cents integer not null default 0 check (credit_cents >= 0),
  memo text,
  reference_type text,
  reference_id uuid,
  created_at timestamptz not null default now(),
  check ((debit_cents > 0 and credit_cents = 0) or (credit_cents > 0 and debit_cents = 0))
);

create index ledger_entries_transaction_idx on ledger_entries (tenant_id, transaction_id);
create index ledger_entries_account_idx on ledger_entries (tenant_id, account_id, created_at);

create table audit_log (
  id bigserial primary key,
  tenant_id uuid not null references tenants(id) on delete cascade,
  actor_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  ip inet,
  user_agent text,
  prev_hash text,
  hash text not null,
  created_at timestamptz not null default now()
);

create index audit_log_tenant_idx on audit_log (tenant_id, created_at desc);
create index audit_log_entity_idx on audit_log (tenant_id, entity_type, entity_id);

create table custom_fields (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  entity text not null check (entity in ('customer', 'booking', 'course')),
  key text not null,
  label text not null,
  field_type text not null default 'text' check (field_type in ('text', 'number', 'date', 'select', 'boolean')),
  options jsonb not null default '[]'::jsonb,
  required boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, entity, key)
);

create table custom_field_values (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  field_id uuid not null references custom_fields(id) on delete cascade,
  entity_id uuid not null,
  value text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, field_id, entity_id)
);

create index custom_field_values_entity_idx on custom_field_values (tenant_id, entity_id);

create table workflows (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  trigger text not null,
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspace_layouts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  layout jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index workspace_layouts_user_name_idx
  on workspace_layouts (tenant_id, user_id, name)
  where user_id is not null;

create unique index workspace_layouts_tenant_default_idx
  on workspace_layouts (tenant_id, name)
  where user_id is null and is_default;

create table idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  key text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, key)
);

create trigger tenants_updated_at before update on tenants
  for each row execute function teegrid_set_updated_at();
create trigger users_updated_at before update on users
  for each row execute function teegrid_set_updated_at();
create trigger courses_updated_at before update on courses
  for each row execute function teegrid_set_updated_at();
create trigger tee_slots_updated_at before update on tee_slots
  for each row execute function teegrid_set_updated_at();
create trigger customers_updated_at before update on customers
  for each row execute function teegrid_set_updated_at();
create trigger bookings_updated_at before update on bookings
  for each row execute function teegrid_set_updated_at();
create trigger products_updated_at before update on products
  for each row execute function teegrid_set_updated_at();
create trigger pos_orders_updated_at before update on pos_orders
  for each row execute function teegrid_set_updated_at();
create trigger custom_fields_updated_at before update on custom_fields
  for each row execute function teegrid_set_updated_at();
create trigger custom_field_values_updated_at before update on custom_field_values
  for each row execute function teegrid_set_updated_at();
create trigger workflows_updated_at before update on workflows
  for each row execute function teegrid_set_updated_at();
create trigger workspace_layouts_updated_at before update on workspace_layouts
  for each row execute function teegrid_set_updated_at();

alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenants_isolation on tenants
  using (id = teegrid_current_tenant())
  with check (id = teegrid_current_tenant());

alter table users enable row level security;
alter table users force row level security;
create policy users_isolation on users
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table refresh_tokens enable row level security;
alter table refresh_tokens force row level security;
create policy refresh_tokens_isolation on refresh_tokens
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table courses enable row level security;
alter table courses force row level security;
create policy courses_isolation on courses
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table tee_slots enable row level security;
alter table tee_slots force row level security;
create policy tee_slots_isolation on tee_slots
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table customers enable row level security;
alter table customers force row level security;
create policy customers_isolation on customers
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table bookings enable row level security;
alter table bookings force row level security;
create policy bookings_isolation on bookings
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table booking_players enable row level security;
alter table booking_players force row level security;
create policy booking_players_isolation on booking_players
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table products enable row level security;
alter table products force row level security;
create policy products_isolation on products
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table pos_orders enable row level security;
alter table pos_orders force row level security;
create policy pos_orders_isolation on pos_orders
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table pos_order_items enable row level security;
alter table pos_order_items force row level security;
create policy pos_order_items_isolation on pos_order_items
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table ledger_accounts enable row level security;
alter table ledger_accounts force row level security;
create policy ledger_accounts_isolation on ledger_accounts
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table ledger_entries enable row level security;
alter table ledger_entries force row level security;
create policy ledger_entries_isolation on ledger_entries
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table audit_log enable row level security;
alter table audit_log force row level security;
create policy audit_log_isolation on audit_log
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table custom_fields enable row level security;
alter table custom_fields force row level security;
create policy custom_fields_isolation on custom_fields
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table custom_field_values enable row level security;
alter table custom_field_values force row level security;
create policy custom_field_values_isolation on custom_field_values
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table workflows enable row level security;
alter table workflows force row level security;
create policy workflows_isolation on workflows
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table workspace_layouts enable row level security;
alter table workspace_layouts force row level security;
create policy workspace_layouts_isolation on workspace_layouts
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

alter table idempotency_keys enable row level security;
alter table idempotency_keys force row level security;
create policy idempotency_keys_isolation on idempotency_keys
  using (tenant_id = teegrid_current_tenant())
  with check (tenant_id = teegrid_current_tenant());

create or replace function teegrid_public_tenant(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  timezone text,
  currency text,
  locale text,
  brand jsonb
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select t.id, t.slug::text, t.name, t.timezone, t.currency, t.locale, t.brand
  from tenants t
  where t.slug = p_slug::citext
  limit 1
$$;

create or replace function teegrid_login_lookup(p_slug text, p_email text)
returns table (
  tenant_id uuid,
  tenant_name text,
  tenant_slug text,
  tenant_timezone text,
  tenant_currency text,
  tenant_locale text,
  tenant_brand jsonb,
  user_id uuid,
  user_name text,
  user_role text,
  user_status text,
  user_password_hash text
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select t.id, t.name, t.slug::text, t.timezone, t.currency, t.locale, t.brand,
         u.id, u.name, u.role, u.status, u.password_hash
  from tenants t
  join users u on u.tenant_id = t.id
  where t.slug = p_slug::citext
    and u.email = p_email::citext
  limit 1
$$;

create or replace function teegrid_refresh_lookup(p_token_hash text)
returns table (
  token_id uuid,
  tenant_id uuid,
  user_id uuid,
  expires_at timestamptz,
  revoked_at timestamptz,
  tenant_name text,
  tenant_slug text,
  tenant_timezone text,
  tenant_currency text,
  tenant_locale text,
  tenant_brand jsonb,
  user_name text,
  user_email citext,
  user_role text,
  user_status text
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select rt.id, rt.tenant_id, rt.user_id, rt.expires_at, rt.revoked_at,
         t.name, t.slug::text, t.timezone, t.currency, t.locale, t.brand,
         u.name, u.email, u.role, u.status
  from refresh_tokens rt
  join tenants t on t.id = rt.tenant_id
  join users u on u.id = rt.user_id
  where rt.token_hash = p_token_hash
  limit 1
$$;

revoke all on function teegrid_public_tenant(text) from public;
revoke all on function teegrid_login_lookup(text, text) from public;
revoke all on function teegrid_refresh_lookup(text) from public;

grant execute on function teegrid_public_tenant(text) to teegrid_app;
grant execute on function teegrid_login_lookup(text, text) to teegrid_app;
grant execute on function teegrid_refresh_lookup(text) to teegrid_app;
