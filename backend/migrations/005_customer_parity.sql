alter table customers
  add column if not exists address jsonb,
  add column if not exists fnb_spend jsonb;

create index if not exists customers_email_lower_idx on customers (tenant_id, lower(email::text));
