alter table public.entries
  add column if not exists body_json jsonb,
  add column if not exists body_html text,
  add column if not exists body_text text;

update public.entries
set body_text = body_markdown
where body_text is null;

insert into storage.buckets (id, name, public)
values ('entry-attachments', 'entry-attachments', false)
on conflict (id) do update set public = false;

drop policy if exists "Users can read own entry attachments" on storage.objects;
create policy "Users can read own entry attachments"
on storage.objects for select
to authenticated
using (
  bucket_id = 'entry-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can upload own entry attachments" on storage.objects;
create policy "Users can upload own entry attachments"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'entry-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can update own entry attachments" on storage.objects;
create policy "Users can update own entry attachments"
on storage.objects for update
to authenticated
using (
  bucket_id = 'entry-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'entry-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users can delete own entry attachments" on storage.objects;
create policy "Users can delete own entry attachments"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'entry-attachments'
  and (storage.foldername(name))[1] = auth.uid()::text
);
