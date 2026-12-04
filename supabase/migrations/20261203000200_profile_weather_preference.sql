alter table public.farmer_profiles
  add column if not exists receive_weather_alerts boolean not null default true;
