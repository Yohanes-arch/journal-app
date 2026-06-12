create table if not exists public.entry_reflections (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reflection_json jsonb not null,
  entry_updated_at_snapshot timestamptz not null,
  model text not null,
  prompt_version text not null default 'v1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint entry_reflections_json_object check (jsonb_typeof(reflection_json) = 'object'),
  constraint entry_reflections_user_entry_key unique (user_id, entry_id)
);

create index if not exists entry_reflections_user_idx
on public.entry_reflections (user_id, updated_at desc);

create index if not exists entry_reflections_entry_idx
on public.entry_reflections (entry_id);

drop trigger if exists entry_reflections_set_updated_at on public.entry_reflections;
create trigger entry_reflections_set_updated_at
before update on public.entry_reflections
for each row execute function public.set_updated_at();

alter table public.entry_reflections enable row level security;

drop policy if exists "Users can read own entry reflections" on public.entry_reflections;
create policy "Users can read own entry reflections"
on public.entry_reflections for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create own entry reflections" on public.entry_reflections;
create policy "Users can create own entry reflections"
on public.entry_reflections for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries
    where entries.id = entry_reflections.entry_id
      and entries.user_id = auth.uid()
  )
);

drop policy if exists "Users can update own entry reflections" on public.entry_reflections;
create policy "Users can update own entry reflections"
on public.entry_reflections for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.entries
    where entries.id = entry_reflections.entry_id
      and entries.user_id = auth.uid()
  )
);

drop policy if exists "Users can delete own entry reflections" on public.entry_reflections;
create policy "Users can delete own entry reflections"
on public.entry_reflections for delete
to authenticated
using (auth.uid() = user_id);
