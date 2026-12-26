-- MindMapper — Private Single-User Supabase Schema
-- Run this once in your Supabase project: SQL Editor → New query → Paste → Run.

-- 1) Nodes table (every mind map attaches to the single root node via parent_id)
create table if not exists public.nodes (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  parent_id text null,
  title text not null,
  description text not null default '',
  links jsonb not null default '[]'::jsonb,
  extras jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  updated_at bigint not null,
  deleted_at bigint null
);

create index if not exists nodes_user_id_idx on public.nodes (user_id);
create index if not exists nodes_parent_id_idx on public.nodes (parent_id);

-- 2) Strict Row Level Security: ONLY your authenticated account can read/write its rows
alter table public.nodes enable row level security;

drop policy if exists "owner_select_nodes" on public.nodes;
create policy "owner_select_nodes" on public.nodes
  for select using (auth.uid() = user_id);

drop policy if exists "owner_insert_nodes" on public.nodes;
create policy "owner_insert_nodes" on public.nodes
  for insert with check (auth.uid() = user_id);

drop policy if exists "owner_update_nodes" on public.nodes;
create policy "owner_update_nodes" on public.nodes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_delete_nodes" on public.nodes;
create policy "owner_delete_nodes" on public.nodes
  for delete using (auth.uid() = user_id);

-- 3) Enable live cross-device sync via Supabase Realtime
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'nodes'
  ) then
    alter publication supabase_realtime add table public.nodes;
  end if;
end $$;
