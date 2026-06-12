create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  status text not null default 'active' check (status in ('active', 'drafted', 'accepted', 'archived')),
  generated_draft_json jsonb,
  accepted_entry_id uuid references public.entries(id) on delete set null,
  provider_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_conversations_user_updated_idx
on public.ai_conversations (user_id, updated_at desc);

create index if not exists ai_conversations_accepted_entry_idx
on public.ai_conversations (accepted_entry_id);

create index if not exists ai_messages_conversation_created_idx
on public.ai_messages (conversation_id, created_at);

create index if not exists ai_messages_user_created_idx
on public.ai_messages (user_id, created_at desc);

drop trigger if exists ai_conversations_set_updated_at on public.ai_conversations;
create trigger ai_conversations_set_updated_at
before update on public.ai_conversations
for each row execute function public.set_updated_at();

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

drop policy if exists "Users can read own AI conversations" on public.ai_conversations;
create policy "Users can read own AI conversations"
on public.ai_conversations for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create own AI conversations" on public.ai_conversations;
create policy "Users can create own AI conversations"
on public.ai_conversations for insert
to authenticated
with check (
  auth.uid() = user_id
  and (
    accepted_entry_id is null
    or exists (
      select 1
      from public.entries
      where entries.id = ai_conversations.accepted_entry_id
        and entries.user_id = auth.uid()
    )
  )
);

drop policy if exists "Users can update own AI conversations" on public.ai_conversations;
create policy "Users can update own AI conversations"
on public.ai_conversations for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and (
    accepted_entry_id is null
    or exists (
      select 1
      from public.entries
      where entries.id = ai_conversations.accepted_entry_id
        and entries.user_id = auth.uid()
    )
  )
);

drop policy if exists "Users can delete own AI conversations" on public.ai_conversations;
create policy "Users can delete own AI conversations"
on public.ai_conversations for delete
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can read own AI messages" on public.ai_messages;
create policy "Users can read own AI messages"
on public.ai_messages for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create own AI messages" on public.ai_messages;
create policy "Users can create own AI messages"
on public.ai_messages for insert
to authenticated
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.ai_conversations
    where ai_conversations.id = ai_messages.conversation_id
      and ai_conversations.user_id = auth.uid()
  )
);

drop policy if exists "Users can update own AI messages" on public.ai_messages;
create policy "Users can update own AI messages"
on public.ai_messages for update
to authenticated
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.ai_conversations
    where ai_conversations.id = ai_messages.conversation_id
      and ai_conversations.user_id = auth.uid()
  )
);

drop policy if exists "Users can delete own AI messages" on public.ai_messages;
create policy "Users can delete own AI messages"
on public.ai_messages for delete
to authenticated
using (auth.uid() = user_id);
