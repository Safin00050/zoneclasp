create table if not exists receipts (
  id text primary key,
  domain text not null,
  check_name text not null,
  kind text not null,
  created_at timestamptz not null default now(),
  payload jsonb not null
);

create index if not exists receipts_domain_created_idx
  on receipts (domain, created_at desc);
