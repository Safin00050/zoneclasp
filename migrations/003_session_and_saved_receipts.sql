create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists pending_results (
  token_id text primary key,
  payload jsonb not null,
  expires_at timestamptz not null
);

create table if not exists saved_receipts (
  id text primary key,
  owner_key text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  payload jsonb not null
);

create index if not exists saved_receipts_owner_created_idx
  on saved_receipts (owner_key, created_at desc);

create index if not exists saved_receipts_expires_idx
  on saved_receipts (expires_at);
