-- Full Partner API parity follow-ups.

alter table tenants
  add column if not exists organization_type text not null default 'club',
  add column if not exists parent_organization_id uuid references tenants(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenants_organization_type_check') then
    alter table tenants add constraint tenants_organization_type_check
      check (organization_type in ('club', 'management_company'));
  end if;
end $$;

alter table oauth_clients
  add column if not exists shared_fields text[] not null default '{}'::text[];

update oauth_clients
set shared_fields = '{gender,date_of_birth,email,phone,address,tags,extended_data}'::text[]
where shared_fields = '{}'::text[];

alter table products
  add column if not exists kit_lines jsonb not null default '[]'::jsonb;

alter table house_account_payments
  add column if not exists family_payment_id uuid;

create index if not exists house_account_payments_family_idx
  on house_account_payments (tenant_id, family_payment_id)
  where family_payment_id is not null;

update customers
set address = address || jsonb_build_object('id', gen_random_uuid())
where address is not null and address->>'id' is null;
