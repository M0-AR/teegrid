alter table bookings add column if not exists is_linked_return boolean not null default false;

create index if not exists bookings_linked_return_idx
  on bookings (tenant_id, is_linked_return)
  where is_linked_return = true;
