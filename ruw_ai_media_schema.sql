-- RUW AI media storage migration.
-- Run once in Supabase Dashboard -> SQL Editor -> New query.
-- Chat images are private. Studio game assets are public so exported games can load them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ruw-chat-images', 'ruw-chat-images', false, 8388608, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ruw-studio-assets', 'ruw-studio-assets', true, 8388608, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg'];

drop policy if exists "RUW users upload own chat images" on storage.objects;
drop policy if exists "RUW users read own chat images" on storage.objects;
drop policy if exists "RUW users delete own chat images" on storage.objects;
drop policy if exists "RUW users upload own studio assets" on storage.objects;
drop policy if exists "RUW users update own studio assets" on storage.objects;
drop policy if exists "RUW users delete own studio assets" on storage.objects;

create policy "RUW users upload own chat images"
on storage.objects for insert to authenticated
with check (bucket_id = 'ruw-chat-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "RUW users read own chat images"
on storage.objects for select to authenticated
using (bucket_id = 'ruw-chat-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "RUW users delete own chat images"
on storage.objects for delete to authenticated
using (bucket_id = 'ruw-chat-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "RUW users upload own studio assets"
on storage.objects for insert to authenticated
with check (bucket_id = 'ruw-studio-assets' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "RUW users update own studio assets"
on storage.objects for update to authenticated
using (bucket_id = 'ruw-studio-assets' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'ruw-studio-assets' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "RUW users delete own studio assets"
on storage.objects for delete to authenticated
using (bucket_id = 'ruw-studio-assets' and (storage.foldername(name))[1] = auth.uid()::text);
