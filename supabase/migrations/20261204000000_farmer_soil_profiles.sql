create table if not exists public.soil_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  moisture double precision not null default 50 check (moisture between 0 and 100),
  color_index double precision not null default 0.3 check (color_index between 0 and 1),
  soil_type text not null default 'Alluvial Soil',
  sand_percent double precision not null default 40 check (sand_percent between 0 and 100),
  soil_age_days integer not null default 30 check (soil_age_days between 0 and 3650),
  ph double precision check (ph is null or ph between 3 and 10.5),
  compost_last_used text not null default '1-3 months ago',
  location text not null default '',
  is_implicit boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists soil_profiles_user_created_idx
  on public.soil_profiles (user_id, created_at desc);

alter table public.soil_profiles enable row level security;
revoke all on public.soil_profiles from anon, authenticated;
grant select, insert, update, delete on public.soil_profiles to authenticated;

drop policy if exists soil_profiles_read_own on public.soil_profiles;
create policy soil_profiles_read_own
  on public.soil_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists soil_profiles_create_own on public.soil_profiles;
create policy soil_profiles_create_own
  on public.soil_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists soil_profiles_update_own on public.soil_profiles;
create policy soil_profiles_update_own
  on public.soil_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists soil_profiles_delete_own on public.soil_profiles;
create policy soil_profiles_delete_own
  on public.soil_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);
