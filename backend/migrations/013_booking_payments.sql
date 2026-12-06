alter table bookings
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists deposit_cents integer not null default 0,
  add column if not exists paid_at timestamp with time zone;

alter table bookings
  drop constraint if exists bookings_payment_status_check;
alter table bookings
  add constraint bookings_payment_status_check
  check (payment_status in ('unpaid', 'deposit_paid', 'paid', 'refunded'));

create table if not exists booking_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  booking_id uuid not null references bookings(id) on delete cascade,
  kind text not null check (kind in ('deposit', 'balance', 'refund', 'cancellation_fee', 'no_show_fee')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'captured' check (status in ('recorded', 'captured', 'failed')),
  provider text,
  provider_reference text,
  notes text,
  created_by uuid references users(id) on delete set null,
  captured_at timestamp with time zone,
  created_at timestamp with time zone not null default now()
);

create index if not exists booking_payments_booking_idx
  on booking_payments (tenant_id, booking_id, created_at);
create unique index if not exists booking_payments_provider_ref_idx
  on booking_payments (tenant_id, provider, provider_reference)
  where provider_reference is not null;

alter table booking_payments enable row level security;
alter table booking_payments force row level security;
drop policy if exists booking_payments_tenant_isolation on booking_payments;
create policy booking_payments_tenant_isolation on booking_payments
  using (tenant_id = (nullif(current_setting('app.tenant_id', true), ''))::uuid)
  with check (tenant_id = (nullif(current_setting('app.tenant_id', true), ''))::uuid);

grant select, insert, update, delete on booking_payments to teegrid_app;
