-- Existing databases may predate the public author-name snapshot column.
alter table public.posts
  add column if not exists author_name text not null default 'Farmer';
