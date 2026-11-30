-- Delivery functions are callable only with the server-side service role.
create table public.briefing_deliveries (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'uncertain')),
  claimed_at timestamptz not null default now(),
  primary key (user_id, local_date)
);

alter table public.briefing_deliveries enable row level security;
revoke all on table public.briefing_deliveries from public, anon, authenticated;
grant select, insert, update, delete on table public.briefing_deliveries to service_role;

create function public.briefing_recipients()
returns table (user_id uuid, email text, preferences jsonb)
language sql
security definer
set search_path = ''
as $$
  select u.id, u.email::text, p.preferences
  from public.profiles p
  join auth.users u on u.id = p.id
  where u.email_confirmed_at is not null and u.email is not null
    and p.preferences ->> 'dailyEmail' = 'true'
  order by u.id;
$$;

create function public.claim_briefing(recipient_id uuid, delivery_date date, expected_email text, expected_preferences jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.briefing_deliveries (user_id, local_date)
  select p.id, delivery_date from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = recipient_id and p.preferences ->> 'dailyEmail' = 'true'
    and p.preferences = expected_preferences and u.email = expected_email and u.email_confirmed_at is not null
  on conflict do nothing;
  return found;
end;
$$;

create function public.unsubscribe_briefing(recipient_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set preferences = jsonb_set(preferences, '{dailyEmail}', 'false'::jsonb)
  where id = recipient_id and preferences is not null;
$$;

revoke all on function public.briefing_recipients() from public, anon, authenticated;
revoke all on function public.claim_briefing(uuid, date, text, jsonb) from public, anon, authenticated;
revoke all on function public.unsubscribe_briefing(uuid) from public, anon, authenticated;
grant execute on function public.briefing_recipients() to service_role;
grant execute on function public.claim_briefing(uuid, date, text, jsonb) to service_role;
grant execute on function public.unsubscribe_briefing(uuid) to service_role;
