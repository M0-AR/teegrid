-- Subscriptions billing, event operations, notification delivery, and multi-org partner access.

alter table subscriptions
  add column if not exists plan_code text,
  add column if not exists currency text not null default 'SAR',
  add column if not exists next_billing_on date,
  add column if not exists trial_ends_on date,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists cancelled_at timestamptz,
  add column if not exists ended_at timestamptz;

update subscriptions
set next_billing_on = case billing_interval
  when 'month' then (starts_on + interval '1 month')::date
  when 'year' then (starts_on + interval '1 year')::date
  else null
end
where next_billing_on is null and billing_interval <> 'one_time';

create table if not exists subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  subscription_id uuid not null references subscriptions(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  invoice_number text not null,
  period_start date not null,
  period_end date not null,
  due_on date not null,
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null default 'SAR',
  status text not null default 'open' check (status in ('open', 'paid', 'void', 'uncollectible')),
  line_items jsonb not null default '[]'::jsonb,
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, invoice_number),
  check (period_end > period_start)
);

create index if not exists subscription_invoices_subscription_idx
  on subscription_invoices (tenant_id, subscription_id, issued_at desc);
create index if not exists subscription_invoices_due_idx
  on subscription_invoices (tenant_id, status, due_on);

create table if not exists notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  outbox_event_id uuid references outbox_events(id) on delete set null,
  channel text not null check (channel in ('email', 'sms')),
  recipient text not null,
  template text not null,
  subject text,
  body text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed')),
  provider text,
  attempts integer not null default 0,
  locked_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notification_dispatch_idx
  on notification_deliveries (status, next_attempt_at, created_at);
create index if not exists notification_recipient_idx
  on notification_deliveries (tenant_id, recipient, created_at desc);

alter table events
  add column if not exists description text,
  add column if not exists event_type text not null default 'other',
  add column if not exists start_type text not null default 'tee_times',
  add column if not exists holes smallint not null default 18,
  add column if not exists nine text not null default 'full',
  add column if not exists format text not null default 'normal',
  add column if not exists parent_event_id uuid references events(id) on delete set null,
  add column if not exists capacity integer,
  add column if not exists registration_required boolean not null default false,
  add column if not exists registration_url text,
  add column if not exists organizer text,
  add column if not exists notes text;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'events_status_check') then
    alter table events drop constraint events_status_check;
  end if;
  alter table events add constraint events_status_check
    check (status in ('draft', 'scheduled', 'in_progress', 'completed', 'cancelled'));
  if not exists (select 1 from pg_constraint where conname = 'events_type_check') then
    alter table events add constraint events_type_check
      check (event_type in ('tournament', 'clinic', 'league', 'outing', 'maintenance', 'other'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_start_type_check') then
    alter table events add constraint events_start_type_check
      check (start_type in ('tee_times', 'shotgun', 'crossover'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_holes_check') then
    alter table events add constraint events_holes_check check (holes in (9, 18));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_nine_check') then
    alter table events add constraint events_nine_check
      check (nine in ('front', 'back', 'full'));
  end if;
end $$;

create table if not exists event_registrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  player_name text not null,
  email citext,
  phone text,
  handicap numeric(4,1),
  cart boolean not null default false,
  status text not null default 'registered'
    check (status in ('registered', 'cancelled', 'waitlisted')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists event_registrations_event_idx
  on event_registrations (tenant_id, event_id, status, created_at);

alter table oauth_clients
  add column if not exists organization_scope text not null default 'single';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'oauth_clients_scope_check') then
    alter table oauth_clients add constraint oauth_clients_scope_check
      check (organization_scope in ('single', 'management_company'));
  end if;
end $$;

create table if not exists oauth_client_organizations (
  client_id text not null references oauth_clients(client_id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (client_id, tenant_id)
);

insert into oauth_client_organizations (client_id, tenant_id)
select client_id, tenant_id from oauth_clients
on conflict do nothing;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'subscription_invoices', 'notification_deliveries', 'event_registrations',
    'oauth_client_organizations'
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

create or replace function teegrid_partner_allowed_orgs(p_client_id text)
returns table (tenant_id uuid)
language sql security definer set search_path = public as $$
  select distinct o.tenant_id
  from oauth_client_organizations o
  where o.client_id = p_client_id
$$;

create or replace function teegrid_notification_enqueue_from_outbox(p_outbox_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  event_row outbox_events;
  customer_email citext;
  customer_phone text;
  template_name text;
  subject_text text;
  body_text text;
  queued integer := 0;
begin
  select * into event_row from outbox_events where id = p_outbox_id;

  if event_row.id is null then
    return 0;
  end if;

  if event_row.event_type not in (
    'booking.confirmed', 'booking.cancelled', 'waitlist.offered',
    'subscription.invoice_issued'
  ) then
    return 0;
  end if;

  if event_row.event_type = 'waitlist.offered' then
    select c.email, c.phone into customer_email, customer_phone
    from waitlist_entries w
    join customers c on c.id = w.customer_id
    where w.id = event_row.aggregate_id;
    template_name := 'waitlist_offered';
    subject_text := 'A tee time is available';
    body_text := 'A tee time matching your waitlist request is available. Please confirm before the offer expires.';
  elsif event_row.event_type = 'subscription.invoice_issued' then
    select c.email, c.phone into customer_email, customer_phone
    from subscription_invoices i
    join customers c on c.id = i.customer_id
    where i.id = event_row.aggregate_id;
    template_name := 'invoice_issued';
    subject_text := 'Your membership invoice';
    body_text := 'A new membership invoice has been issued to your account.';
  else
    select c.email, c.phone into customer_email, customer_phone
    from bookings b
    left join customers c on c.id = b.customer_id
    where b.id = event_row.aggregate_id;
    template_name := replace(event_row.event_type, '.', '_');
    subject_text := case
      when event_row.event_type = 'booking.confirmed' then 'Tee time confirmed'
      else 'Tee time cancelled'
    end;
    body_text := case
      when event_row.event_type = 'booking.confirmed' then 'Your tee time is confirmed.'
      else 'Your tee time has been cancelled.'
    end;
  end if;

  if customer_email is not null then
    insert into notification_deliveries (
      tenant_id, outbox_event_id, channel, recipient, template, subject, body
    ) values (
      event_row.tenant_id, event_row.id, 'email', customer_email, template_name, subject_text, body_text
    );
    queued := queued + 1;
  end if;

  if customer_phone is not null then
    insert into notification_deliveries (
      tenant_id, outbox_event_id, channel, recipient, template, subject, body
    ) values (
      event_row.tenant_id, event_row.id, 'sms', customer_phone, template_name, null, body_text
    );
    queued := queued + 1;
  end if;

  return queued;
end $$;

create or replace function teegrid_notification_claim(p_limit integer default 20)
returns table (
  id uuid,
  tenant_id uuid,
  channel text,
  recipient text,
  template text,
  subject text,
  body text,
  attempts integer
)
language sql security definer set search_path = public as $$
  with claimed as (
    select n.id from notification_deliveries n
    where n.status = 'pending' and n.next_attempt_at <= now()
    order by n.created_at
    limit greatest(1, p_limit)
    for update skip locked
  ), updated as (
    update notification_deliveries n
    set status = 'processing', locked_at = now(), attempts = n.attempts + 1,
        updated_at = now()
    from claimed c
    where n.id = c.id
    returning n.id, n.tenant_id, n.channel, n.recipient, n.template,
      n.subject, n.body, n.attempts
  )
  select * from updated
$$;

create or replace function teegrid_notification_mark_sent(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  update notification_deliveries
  set status = 'sent', sent_at = now(), locked_at = null, updated_at = now()
  where id = p_id
$$;

create or replace function teegrid_notification_mark_failed(p_id uuid, p_error text)
returns void
language sql security definer set search_path = public as $$
  update notification_deliveries
  set status = 'failed', last_error = p_error, locked_at = null,
      updated_at = now()
  where id = p_id
$$;

revoke all on function teegrid_partner_allowed_orgs(text) from public;
revoke all on function teegrid_notification_enqueue_from_outbox(uuid) from public;
revoke all on function teegrid_notification_claim(integer) from public;
revoke all on function teegrid_notification_mark_sent(uuid) from public;
revoke all on function teegrid_notification_mark_failed(uuid, text) from public;
grant execute on function teegrid_partner_allowed_orgs(text) to teegrid_app;
grant execute on function teegrid_notification_enqueue_from_outbox(uuid) to teegrid_app;
grant execute on function teegrid_notification_claim(integer) to teegrid_app;
grant execute on function teegrid_notification_mark_sent(uuid) to teegrid_app;
grant execute on function teegrid_notification_mark_failed(uuid, text) to teegrid_app;

create or replace function teegrid_partner_allowed_org_rows(p_client_id text)
returns table (
  id uuid,
  slug text,
  name text,
  timezone text,
  currency text,
  locale text,
  status text,
  organization_type text,
  online_booking_enabled boolean,
  tax_inclusive boolean,
  default_player_type_id uuid,
  created_at timestamptz,
  updated_at timestamptz
)
language sql security definer set search_path = public as $$
  select t.id, t.slug, t.name, t.timezone, t.currency, t.locale, t.status,
    t.organization_type, t.online_booking_enabled, t.tax_inclusive,
    t.default_player_type_id, t.created_at, t.updated_at
  from tenants t
  where t.id in (
    select o.tenant_id from oauth_client_organizations o where o.client_id = p_client_id
    union
    select c.tenant_id from oauth_clients c where c.client_id = p_client_id
  )
  order by t.name
$$;

revoke all on function teegrid_partner_allowed_org_rows(text) from public;
grant execute on function teegrid_partner_allowed_org_rows(text) to teegrid_app;
