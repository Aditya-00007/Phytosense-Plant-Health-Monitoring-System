-- Unique public handles, profile photos, and user approved friendships.
alter table public.farmer_profiles
  add column if not exists username text,
  add column if not exists profile_photo_path text,
  add column if not exists profile_photo_url text;

-- Existing accounts receive stable unique handles based on their Auth UUID.
update public.farmer_profiles
   set username = 'farmer_' || substring(replace(user_id::text, '-', '') from 1 for 17)
 where username is null or btrim(username) = '';

alter table public.farmer_profiles alter column username set not null;
create unique index if not exists farmer_profiles_username_lower_uidx
  on public.farmer_profiles (lower(username));
alter table public.farmer_profiles drop constraint if exists farmer_profiles_username_format;
alter table public.farmer_profiles add constraint farmer_profiles_username_format
  check (username ~ '^[a-z0-9_]{3,24}$');

create or replace view public.public_farmer_profiles as
select user_id, username, profile_name, farm_location as region,
       primary_crops, profile_photo_path, profile_photo_url
  from public.farmer_profiles;
grant select on public.public_farmer_profiles to authenticated;

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  requested_at timestamptz not null default now(),
  responded_at timestamptz,
  check (sender_id <> recipient_id),
  unique (sender_id, recipient_id)
);
create index if not exists friend_requests_recipient_pending_idx
  on public.friend_requests (recipient_id, requested_at desc) where status = 'pending';
create index if not exists friend_requests_sender_idx
  on public.friend_requests (sender_id, requested_at desc);

alter table public.friend_requests enable row level security;
grant select, insert, update on public.friend_requests to authenticated;
revoke update on public.friend_requests from authenticated;
grant update (status, responded_at) on public.friend_requests to authenticated;
drop policy if exists friend_requests_read_participant on public.friend_requests;
create policy friend_requests_read_participant on public.friend_requests
  for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);
drop policy if exists friend_requests_send_as_self on public.friend_requests;
create policy friend_requests_send_as_self on public.friend_requests
  for insert to authenticated
  with check ((select auth.uid()) = sender_id and sender_id <> recipient_id and status = 'pending');
drop policy if exists friend_requests_recipient_respond on public.friend_requests;
create policy friend_requests_recipient_respond on public.friend_requests
  for update to authenticated
  using ((select auth.uid()) = recipient_id and status = 'pending')
  with check ((select auth.uid()) = recipient_id and status in ('accepted', 'declined'));

create or replace function public.get_profile_friends(target_user uuid)
returns table(user_id uuid, username text, profile_name text, region text,
              primary_crops text[], profile_photo_url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or (
    auth.uid() <> target_user and not exists (
      select 1 from public.friend_requests f
       where f.status = 'accepted'
         and ((f.sender_id = auth.uid() and f.recipient_id = target_user)
           or (f.recipient_id = auth.uid() and f.sender_id = target_user))
    )
  ) then
    raise exception 'Profile friends are visible only to the profile owner and accepted friends';
  end if;
  return query
    select p.user_id, p.username, p.profile_name, p.farm_location,
           p.primary_crops, p.profile_photo_url
      from public.friend_requests f
      join public.farmer_profiles p
        on p.user_id = case when f.sender_id = target_user then f.recipient_id else f.sender_id end
     where f.status = 'accepted'
       and (f.sender_id = target_user or f.recipient_id = target_user)
     order by p.username;
end;
$$;
grant execute on function public.get_profile_friends(uuid) to authenticated;

-- Signup trigger creates the profile before the user chooses a handle.
create or replace function public.create_farmer_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.farmer_profiles (user_id, profile_name, username)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'profile_name'), ''), 'Farmer'),
    coalesce(nullif(lower(regexp_replace(new.raw_user_meta_data ->> 'username', '[^a-zA-Z0-9_]', '', 'g')), ''),
             'farmer_' || substring(replace(new.id::text, '-', '') from 1 for 17))
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;
