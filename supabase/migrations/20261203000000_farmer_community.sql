-- PhytoSense farmer and community schema.
-- Auth credentials stay in Supabase Auth; do not create a password table.

create table if not exists public.farmer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  profile_name text not null default 'Farmer',
  farm_location text,
  farm_size text,
  farming_type text not null default 'Conventional',
  irrigation text,
  water_availability text,
  income text,
  primary_crops text[] not null default '{}',
  secondary_crops text[] not null default '{}',
  receive_weather_alerts boolean not null default true,
  preferred_language text not null default 'English',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default 'Farmer',
  crop text not null default 'Tomato',
  text text not null check (length(btrim(text)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  media_type text not null check (media_type in ('image', 'video')),
  storage_provider text not null default 'cloudinary',
  object_key text not null unique,
  content_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  text text not null check (length(btrim(text)) > 0),
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists farmer_profiles_set_updated_at on public.farmer_profiles;
create trigger farmer_profiles_set_updated_at
before update on public.farmer_profiles
for each row execute function public.set_updated_at();

drop trigger if exists posts_set_updated_at on public.posts;
create trigger posts_set_updated_at
before update on public.posts
for each row execute function public.set_updated_at();

create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_author_id_idx on public.posts (author_id);
create index if not exists post_media_post_id_sort_idx on public.post_media (post_id, sort_order);
create index if not exists post_likes_user_id_idx on public.post_likes (user_id);
create index if not exists post_comments_post_id_created_idx on public.post_comments (post_id, created_at);

-- Public post feeds display a name snapshot; sensitive profile fields stay private.
create or replace function public.set_post_author_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select coalesce(nullif(btrim(profile_name), ''), 'Farmer')
    into new.author_name
    from public.farmer_profiles
   where user_id = new.author_id;
  new.author_name := coalesce(new.author_name, 'Farmer');
  return new;
end;
$$;

drop trigger if exists posts_set_author_name on public.posts;
create trigger posts_set_author_name
before insert on public.posts
for each row execute function public.set_post_author_name();

-- Create a private profile row when a Supabase Auth user signs up.
create or replace function public.create_farmer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.farmer_profiles (user_id, profile_name)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'profile_name'), ''), 'Farmer')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_farmer_profile on auth.users;
create trigger on_auth_user_created_farmer_profile
after insert on auth.users
for each row execute function public.create_farmer_profile();

alter table public.farmer_profiles enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;

revoke all on public.farmer_profiles, public.posts, public.post_media,
  public.post_likes, public.post_comments from anon, authenticated;

grant select, update on public.farmer_profiles to authenticated;
grant select on public.posts, public.post_media, public.post_likes,
  public.post_comments to anon, authenticated;
grant insert, update, delete on public.posts to authenticated;
grant insert, delete on public.post_media to authenticated;
grant insert, delete on public.post_likes to authenticated;
grant insert, delete on public.post_comments to authenticated;

create policy farmer_profiles_read_own
  on public.farmer_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy farmer_profiles_update_own
  on public.farmer_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy posts_public_read
  on public.posts for select to anon, authenticated using (true);
create policy posts_create_as_self
  on public.posts for insert to authenticated
  with check ((select auth.uid()) = author_id);
create policy posts_update_own
  on public.posts for update to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id);
create policy posts_delete_own
  on public.posts for delete to authenticated
  using ((select auth.uid()) = author_id);

create policy post_media_public_read
  on public.post_media for select to anon, authenticated using (true);
create policy post_media_create_for_own_post
  on public.post_media for insert to authenticated
  with check (exists (
    select 1 from public.posts p
    where p.id = post_id and p.author_id = (select auth.uid())
  ));
create policy post_media_delete_for_own_post
  on public.post_media for delete to authenticated
  using (exists (
    select 1 from public.posts p
    where p.id = post_id and p.author_id = (select auth.uid())
  ));

create policy post_likes_public_read
  on public.post_likes for select to anon, authenticated using (true);
create policy post_likes_create_as_self
  on public.post_likes for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy post_likes_delete_own
  on public.post_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy post_comments_public_read
  on public.post_comments for select to anon, authenticated using (true);
create policy post_comments_create_as_self
  on public.post_comments for insert to authenticated
  with check ((select auth.uid()) = author_id);
create policy post_comments_delete_own
  on public.post_comments for delete to authenticated
  using ((select auth.uid()) = author_id);
