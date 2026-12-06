create or replace function teegrid_partner_refresh_revoke_client(
  p_tenant_id uuid, p_client_id text
) returns void
language sql security definer set search_path = public as $$
  update oauth_refresh_tokens
  set revoked_at = now()
  where tenant_id = p_tenant_id
    and client_id = p_client_id
    and revoked_at is null
$$;

create or replace function teegrid_partner_refresh_rotate(
  p_token_hash text, p_new_hash text, p_expires_at timestamptz
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  current_row oauth_refresh_tokens%rowtype;
begin
  update oauth_refresh_tokens
  set revoked_at = now()
  where token_hash = p_token_hash and revoked_at is null
  returning * into current_row;

  if not found then
    return false;
  end if;

  insert into oauth_refresh_tokens (tenant_id, client_id, token_hash, expires_at)
  values (current_row.tenant_id, current_row.client_id, p_new_hash, p_expires_at);

  return true;
end $$;

revoke all on function teegrid_partner_client_lookup(text) from public;
revoke all on function teegrid_partner_refresh_lookup(text) from public;
revoke all on function teegrid_partner_refresh_issue(uuid, text, text, timestamptz) from public;
revoke all on function teegrid_partner_refresh_revoke(text) from public;
revoke all on function teegrid_partner_refresh_revoke_client(uuid, text) from public;
revoke all on function teegrid_partner_refresh_rotate(text, text, timestamptz) from public;

grant execute on function teegrid_partner_client_lookup(text) to teegrid_app;
grant execute on function teegrid_partner_refresh_lookup(text) to teegrid_app;
grant execute on function teegrid_partner_refresh_issue(uuid, text, text, timestamptz) to teegrid_app;
grant execute on function teegrid_partner_refresh_revoke(text) to teegrid_app;
grant execute on function teegrid_partner_refresh_revoke_client(uuid, text) to teegrid_app;
grant execute on function teegrid_partner_refresh_rotate(text, text, timestamptz) to teegrid_app;
