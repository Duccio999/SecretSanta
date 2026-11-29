-- Supabase Storage service is required for this migration.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('avatars','avatars',false,2097152,array['image/jpeg']) on conflict(id) do nothing;
create policy avatar_read on storage.objects for select to authenticated using(bucket_id='avatars' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy avatar_insert on storage.objects for insert to authenticated with check(bucket_id='avatars' and public.is_member(((storage.foldername(name))[1])::uuid) and storage.filename(name)=auth.uid()::text||'.jpg');
create policy avatar_update on storage.objects for update to authenticated using(bucket_id='avatars' and storage.filename(name)=auth.uid()::text||'.jpg' and public.is_member(((storage.foldername(name))[1])::uuid)) with check(bucket_id='avatars' and storage.filename(name)=auth.uid()::text||'.jpg' and public.is_member(((storage.foldername(name))[1])::uuid));
