create table public.story_feedback (
  user_id uuid not null references auth.users (id) on delete cascade,
  url text not null check (url ~* '^https?://' and length(url) <= 2048),
  title text not null check (length(title) between 1 and 500),
  sentiment text not null check (sentiment in ('more', 'less')),
  updated_at timestamptz not null default now(),
  primary key (user_id, url)
);

revoke all on table public.story_feedback from anon, authenticated;
grant select, insert, update, delete on table public.story_feedback to authenticated;
grant select, insert, update, delete on table public.story_feedback to service_role;
alter table public.story_feedback enable row level security;

create policy "Users can view their own feedback"
  on public.story_feedback for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can add their own feedback"
  on public.story_feedback for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own feedback"
  on public.story_feedback for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own feedback"
  on public.story_feedback for delete to authenticated using ((select auth.uid()) = user_id);
