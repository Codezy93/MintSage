begin;
-- The encryption key is stored separately from PostgreSQL.
create extension if not exists pgcrypto;
create table public.credential_secrets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  ref text not null,
  sealed bytea not null,
  primary key (owner_id, ref)
);
revoke all on public.credential_secrets from public, anon, authenticated;
-- AI is required: Setup completes only after the selected model answers a test prompt.
alter table public.local_preferences add column ai_verified_at timestamptz;
commit;
