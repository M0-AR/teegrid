-- Partner API parity follow-ups.

alter table booking_players
  add column if not exists updated_at timestamptz not null default now();

create index if not exists booking_players_updated_idx on booking_players (tenant_id, updated_at);
