-- Remaining Chronogolf parity and market table-stakes foundations.

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  email citext,
  phone text,
  first_name text,
  last_name text,
  date_of_birth date,
  gender smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists people_email_idx on people (email) where email is not null;
create index if not exists people_name_phone_idx on people (lower(first_name), lower(last_name), phone);

alter table customers
  add column if not exists person_id uuid references people(id) on delete set null;

create index if not exists customers_person_idx on customers (tenant_id, person_id);

do $$
declare
  customer_row record;
  v_person_id uuid;
begin
  for customer_row in select * from customers where person_id is null loop
    v_person_id := null;

    if customer_row.email is not null then
      select id into v_person_id from people where email = customer_row.email limit 1;
    end if;

    if v_person_id is null and customer_row.phone is not null then
      select id into v_person_id from people
      where lower(first_name) = lower(customer_row.first_name)
        and lower(last_name) = lower(customer_row.last_name)
        and phone = customer_row.phone
      limit 1;
    end if;

    if v_person_id is null then
      insert into people (email, phone, first_name, last_name, date_of_birth, gender)
      values (
        customer_row.email, customer_row.phone, customer_row.first_name,
        customer_row.last_name, customer_row.date_of_birth, customer_row.gender
      )
      returning id into v_person_id;
    end if;

    update customers set person_id = v_person_id where id = customer_row.id;
  end loop;
end $$;

create or replace function teegrid_person_find_or_create(
  p_email citext,
  p_phone text,
  p_first_name text,
  p_last_name text,
  p_date_of_birth date,
  p_gender smallint
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  person_id uuid;
begin
  if p_email is not null then
    select id into person_id from people where email = p_email limit 1;
  end if;

  if person_id is null and p_phone is not null and p_first_name is not null and p_last_name is not null then
    select id into person_id from people
    where lower(first_name) = lower(p_first_name)
      and lower(last_name) = lower(p_last_name)
      and phone = p_phone
    limit 1;
  end if;

  if person_id is null then
    insert into people (email, phone, first_name, last_name, date_of_birth, gender)
    values (p_email, p_phone, p_first_name, p_last_name, p_date_of_birth, p_gender)
    returning id into person_id;
  else
    update people set
      email = coalesce(email, p_email),
      phone = coalesce(phone, p_phone),
      updated_at = now()
    where id = person_id;
  end if;

  return person_id;
end $$;

revoke all on function teegrid_person_find_or_create(citext, text, text, text, date, smallint) from public;
grant execute on function teegrid_person_find_or_create(citext, text, text, text, date, smallint) to teegrid_app;

create table if not exists course_pairings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  return_course_id uuid not null references courses(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, course_id),
  check (course_id <> return_course_id)
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

alter table tee_slots
  add column if not exists event_id uuid references events(id) on delete set null;

create index if not exists tee_slots_event_idx on tee_slots (tenant_id, event_id);

create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  plan_name text not null,
  status text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired')),
  starts_on date not null,
  ends_on date,
  price_cents integer not null default 0 check (price_cents >= 0),
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year', 'one_time')),
  entitlements jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_customer_idx on subscriptions (tenant_id, customer_id, status);
create index if not exists subscriptions_plan_idx on subscriptions (tenant_id, plan_name);

create table if not exists waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  play_date date not null,
  earliest_time time not null default '00:00',
  latest_time time not null default '23:59',
  players smallint not null default 1 check (players between 1 and 4),
  priority integer not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'converted', 'expired', 'cancelled')),
  offered_slot_id uuid references tee_slots(id) on delete set null,
  offer_expires_at timestamptz,
  booking_id uuid references bookings(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (latest_time >= earliest_time)
);

create index if not exists waitlist_lookup_idx on waitlist_entries (tenant_id, play_date, course_id, status, priority desc, created_at);

create table if not exists outbox_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  event_type text not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'processing', 'sent', 'failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists outbox_dispatch_idx on outbox_events (status, available_at, created_at);

alter table courses
  add column if not exists archived_at timestamptz;

update tenants set settings = settings || jsonb_build_object('familyAccountsEnabled', true)
where not (settings ? 'familyAccountsEnabled');
update tenants set settings = settings || jsonb_build_object('waitlistEnabled', true)
where not (settings ? 'waitlistEnabled');
update tenants set settings = settings || jsonb_build_object('dynamicPricingEnabled', false)
where not (settings ? 'dynamicPricingEnabled');
update tenants set settings = settings || jsonb_build_object('dynamicPricingMaxAdjustmentBps', 1500)
where not (settings ? 'dynamicPricingMaxAdjustmentBps');
update tenants set settings = settings || jsonb_build_object('dynamicPricingMemberFloorBps', 0)
where not (settings ? 'dynamicPricingMemberFloorBps');
update tenants set settings = settings || jsonb_build_object('cancellationWindowHours', 24)
where not (settings ? 'cancellationWindowHours');
update tenants set settings = settings || jsonb_build_object('noShowFeeCents', 0)
where not (settings ? 'noShowFeeCents');
update tenants set settings = settings || jsonb_build_object('depositPercentBps', 0)
where not (settings ? 'depositPercentBps');

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'course_pairings', 'events', 'subscriptions', 'waitlist_entries', 'outbox_events'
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

create or replace function teegrid_outbox_claim(p_limit integer default 20)
returns table (
  id uuid,
  tenant_id uuid,
  event_type text,
  aggregate_type text,
  aggregate_id uuid,
  payload jsonb
)
language sql security definer set search_path = public as $$
  with claimed as (
    select e.id from outbox_events e
    where e.status = 'queued' and e.available_at <= now()
    order by e.created_at
    limit greatest(1, p_limit)
    for update skip locked
  ), updated as (
    update outbox_events e
    set status = 'processing', locked_at = now(), attempts = e.attempts + 1
    from claimed c
    where e.id = c.id
    returning e.id, e.tenant_id, e.event_type, e.aggregate_type, e.aggregate_id, e.payload
  )
  select * from updated
$$;

create or replace function teegrid_outbox_mark_sent(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  update outbox_events
  set status = 'sent', sent_at = now(), locked_at = null
  where id = p_id
$$;

revoke all on function teegrid_outbox_claim(integer) from public;
revoke all on function teegrid_outbox_mark_sent(uuid) from public;
grant execute on function teegrid_outbox_claim(integer) to teegrid_app;
grant execute on function teegrid_outbox_mark_sent(uuid) to teegrid_app;
