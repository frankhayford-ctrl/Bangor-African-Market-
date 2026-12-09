create table if not exists app_credentials (
  profile_id text primary key references profiles(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists app_sessions (
  token_hash text primary key,
  profile_id text not null references profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_app_sessions_profile on app_sessions(profile_id);
create index if not exists idx_app_sessions_expires on app_sessions(expires_at);

create table if not exists oauth_accounts (
  provider text not null,
  provider_account_id text not null,
  profile_id text not null references profiles(id) on delete cascade,
  email text not null default '',
  created_at timestamptz not null default now(),
  primary key (provider, provider_account_id)
);

create index if not exists idx_oauth_accounts_profile on oauth_accounts(profile_id);

create table if not exists auth_attempts (
  id bigserial primary key,
  bucket_key text not null,
  kind text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_attempts_lookup
  on auth_attempts (bucket_key, kind, created_at);

create unique index if not exists idx_profiles_email_lower
  on profiles (lower(email))
  where email <> '';
