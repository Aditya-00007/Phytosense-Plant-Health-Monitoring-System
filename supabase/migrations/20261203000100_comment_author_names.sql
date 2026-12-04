alter table public.post_comments
  add column if not exists author_name text not null default 'Farmer';

create or replace function public.set_comment_author_name()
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

drop trigger if exists comments_set_author_name on public.post_comments;
create trigger comments_set_author_name
before insert on public.post_comments
for each row execute function public.set_comment_author_name();
