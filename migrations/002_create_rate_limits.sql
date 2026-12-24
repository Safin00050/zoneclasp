create table if not exists rate_limits (
  key text primary key,
  count integer not null,
  reset_at timestamptz not null
);

create table if not exists proof_usage (
  day date primary key,
  count integer not null
);
