alter table promo_codes
  add column if not exists usage_count integer not null default 0;
