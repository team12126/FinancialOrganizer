-- Best crab-game score per team member, for the team-wide TOP SCORE on the Settings page.
create table public.game_scores (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  best integer not null check (best >= 0),
  updated_at timestamptz not null default now()
);

alter table public.game_scores enable row level security;
create policy game_scores_select on public.game_scores for select to authenticated using (true);
create policy game_scores_insert on public.game_scores for insert to authenticated with check (user_id = auth.uid());
create policy game_scores_update on public.game_scores for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.game_scores to authenticated;
