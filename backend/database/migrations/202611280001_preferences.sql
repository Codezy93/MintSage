begin;
create table public.local_preferences (
  owner_id uuid primary key references auth.users(id),
  provider text not null default 'gemini',
  model text not null default '',
  periodic_sync boolean not null default false,
  last_sync timestamptz
);
create table public.credential_refs (
  owner_id uuid references auth.users(id), ref text, remembered boolean not null, primary key(owner_id,ref)
);
create table public.bank_history (
    owner_id uuid references auth.users(id), item_id text, transactions jsonb not null,
    primary key(owner_id,item_id)
);
commit;
