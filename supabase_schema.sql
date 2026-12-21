-- RUW AI: схема приватной истории чатов.
-- Выполни весь скрипт в Supabase Dashboard -> SQL Editor -> New query.

create table if not exists public.ruw_chats (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    title text not null default 'Новый чат',
    messages jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists ruw_chats_user_updated_idx
    on public.ruw_chats (user_id, updated_at desc);

alter table public.ruw_chats enable row level security;

-- Удали старые политики, если этот скрипт запускается повторно.
drop policy if exists "Users can read own RUW chats" on public.ruw_chats;
drop policy if exists "Users can create own RUW chats" on public.ruw_chats;
drop policy if exists "Users can update own RUW chats" on public.ruw_chats;
drop policy if exists "Users can delete own RUW chats" on public.ruw_chats;

create policy "Users can read own RUW chats"
    on public.ruw_chats for select to authenticated
    using (auth.uid() = user_id);

create policy "Users can create own RUW chats"
    on public.ruw_chats for insert to authenticated
    with check (auth.uid() = user_id);

create policy "Users can update own RUW chats"
    on public.ruw_chats for update to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

create policy "Users can delete own RUW chats"
    on public.ruw_chats for delete to authenticated
    using (auth.uid() = user_id);

grant select, insert, update, delete on public.ruw_chats to authenticated;

-- RuW Studio: облачное хранение личных проектов HTML/CSS/JS.
-- Выполни один раз в Supabase Dashboard -> SQL Editor -> New query.

create table if not exists public.ruw_studio_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Новый проект',
  html text not null default '',
  css text not null default '',
  js text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ruw_studio_projects_user_updated_idx
  on public.ruw_studio_projects (user_id, updated_at desc);

alter table public.ruw_studio_projects enable row level security;

drop policy if exists "Users can read own RUW Studio projects" on public.ruw_studio_projects;
drop policy if exists "Users can create own RUW Studio projects" on public.ruw_studio_projects;
drop policy if exists "Users can update own RUW Studio projects" on public.ruw_studio_projects;
drop policy if exists "Users can delete own RUW Studio projects" on public.ruw_studio_projects;

create policy "Users can read own RUW Studio projects"
  on public.ruw_studio_projects for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can create own RUW Studio projects"
  on public.ruw_studio_projects for insert to authenticated
  with check (auth.uid() = user_id);
create policy "Users can update own RUW Studio projects"
  on public.ruw_studio_projects for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "Users can delete own RUW Studio projects"
  on public.ruw_studio_projects for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.ruw_studio_projects to authenticated;
