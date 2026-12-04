-- Community media is hosted on Cloudinary; Supabase stores only metadata.
alter table public.post_media
  add column if not exists public_url text;

alter table public.post_media
  alter column storage_provider set default 'cloudinary';
