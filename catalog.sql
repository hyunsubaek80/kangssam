-- Run once in Supabase SQL Editor. Add an existing Auth user UUID below separately.
begin;
create table public.catalog_managers (uid uuid primary key references auth.users on delete cascade);
alter table public.catalog_managers enable row level security;
revoke all on public.catalog_managers from public, anon, authenticated;
grant select on public.catalog_managers to authenticated;
create policy own_membership on public.catalog_managers for select to authenticated using (uid=auth.uid());

create table public.product_catalog (
 id int primary key check (id=1),
 revision int not null check (revision>0),
 items jsonb not null check (jsonb_typeof(items)='array')
);
alter table public.product_catalog enable row level security;
revoke all on public.product_catalog from public, anon, authenticated;
grant select,insert,update on public.product_catalog to authenticated;
create policy catalog_staff on public.product_catalog for all to authenticated
 using (exists(select 1 from public.catalog_managers where uid=auth.uid()))
 with check (exists(select 1 from public.catalog_managers where uid=auth.uid()));

create function public.visible_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_agg(entry - 'review' order by ord)
 from jsonb_array_elements(items) with ordinality as t(entry,ord)
 where entry->>'state'='공개'),'[]'::jsonb)
 from public.product_catalog where id=1
$$;
revoke all on function public.visible_catalog() from public;
grant execute on function public.visible_catalog() to anon, authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('catalog-images','catalog-images',true,5242880,array['image/webp']);
create policy catalog_upload on storage.objects for insert to authenticated
 with check (bucket_id='catalog-images' and exists(select 1 from public.catalog_managers where uid=auth.uid()));
commit;
-- insert into public.catalog_managers(uid) values ('관리자 계정 UUID');
