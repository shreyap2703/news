-- Private bookmarks, removed automatically when an account is deleted.
create table public.saved_stories (
  user_id uuid not null references auth.users (id) on delete cascade,
  url text not null check (url ~* '^https?://'),
  title text not null,
  source text not null,
  published text not null default '',
  saved_at timestamptz not null default now(),
  primary key (user_id, url)
);

revoke all on table public.saved_stories from anon, authenticated;
grant select, insert, delete on table public.saved_stories to authenticated;
grant select, insert, update, delete on table public.saved_stories to service_role;

alter table public.saved_stories enable row level security;

create policy "Users can view their own saved stories"
  on public.saved_stories for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can save their own stories"
  on public.saved_stories for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can remove their own saved stories"
  on public.saved_stories for delete to authenticated
  using ((select auth.uid()) = user_id);
