-- Supabase SQL Editor에서 이 파일 전체를 실행합니다.
create table if not exists public.repair_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text,
  phone text,
  role text not null default 'technician' check (role in ('admin', 'dispatcher', 'technician')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.repair_records (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.repair_reminder_logs (
  record_id text not null references public.repair_records(id) on delete cascade,
  visit_date date not null,
  status text not null check (status in ('sending', 'sent', 'failed')),
  sent_at timestamptz,
  error_message text,
  primary key (record_id, visit_date)
);
alter table public.repair_reminder_logs enable row level security;
revoke all on public.repair_reminder_logs from anon, authenticated;

alter table public.repair_profiles add column if not exists email text;
alter table public.repair_profiles add column if not exists phone text;
update public.repair_profiles p set email = u.email from auth.users u where u.id = p.id and p.email is distinct from u.email;

alter table public.repair_profiles enable row level security;
alter table public.repair_records enable row level security;

create or replace function public.create_repair_profile_for_signup()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  insert into public.repair_profiles (id, display_name, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$;

drop trigger if exists on_repair_user_created on auth.users;
create trigger on_repair_user_created
  after insert on auth.users
  for each row execute function public.create_repair_profile_for_signup();

create or replace function public.is_approved_repair_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.repair_profiles
    where id = (select auth.uid()) and approved = true
  );
$$;

create or replace function public.is_repair_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $is_repair_admin$
  select exists (
    select 1 from public.repair_profiles
    where id = (select auth.uid()) and approved = true and role = 'admin'
  );
$is_repair_admin$;

revoke all on function public.is_repair_admin() from public, anon;
grant execute on function public.is_repair_admin() to authenticated;

drop policy if exists "staff can read own profile" on public.repair_profiles;
drop policy if exists "staff and admins can read profiles" on public.repair_profiles;
create policy "staff and admins can read profiles"
  on public.repair_profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_repair_admin());

drop policy if exists "admins can update staff profiles" on public.repair_profiles;
drop policy if exists "staff can update own basic profile" on public.repair_profiles;
create policy "staff can update own basic profile"
  on public.repair_profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
revoke update on public.repair_profiles from authenticated;
grant update (display_name, phone) on public.repair_profiles to authenticated;

create or replace function public.set_repair_staff_access(target_id uuid, new_role text, new_approved boolean)
returns boolean language plpgsql security definer set search_path = public, auth, pg_temp
as $set_repair_staff_access$
begin
  if not public.is_repair_admin() or new_role not in ('admin','dispatcher','technician') then return false; end if;
  if target_id = (select auth.uid()) then return false; end if;
  update public.repair_profiles set role = new_role, approved = new_approved where id = target_id;
  return found;
end;
$set_repair_staff_access$;

create or replace function public.delete_repair_staff(target_id uuid)
returns boolean language plpgsql security definer set search_path = public, auth, pg_temp
as $delete_repair_staff$
begin
  if not public.is_repair_admin() or target_id = (select auth.uid()) then return false; end if;
  if exists (select 1 from public.repair_profiles where id = target_id and role = 'admin') then return false; end if;
  delete from auth.users where id = target_id;
  return found;
end;
$delete_repair_staff$;

revoke all on function public.set_repair_staff_access(uuid,text,boolean) from public, anon;
grant execute on function public.set_repair_staff_access(uuid,text,boolean) to authenticated;
revoke all on function public.delete_repair_staff(uuid) from public, anon;
grant execute on function public.delete_repair_staff(uuid) to authenticated;

drop policy if exists "approved staff can read repair records" on public.repair_records;
create policy "approved staff can read repair records"
  on public.repair_records for select to authenticated
  using (public.is_approved_repair_staff());

drop policy if exists "approved staff can add repair records" on public.repair_records;
create policy "approved staff can add repair records"
  on public.repair_records for insert to authenticated
  with check (public.is_approved_repair_staff());

drop policy if exists "approved staff can update repair records" on public.repair_records;
create policy "approved staff can update repair records"
  on public.repair_records for update to authenticated
  using (public.is_approved_repair_staff())
  with check (public.is_approved_repair_staff());

drop function if exists public.claim_repair_record(text, text);
create or replace function public.claim_repair_record(
  record_id text,
  technician_name text,
  scheduled_date text,
  scheduled_slot text
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  changed_count integer;
begin
  if not public.is_approved_repair_staff() then
    return false;
  end if;

  update public.repair_records
  set data = data || jsonb_build_object(
        'status', 'assigned',
        'tech', technician_name,
        'techId', (select auth.uid())::text,
        'scheduledVisitDate', coalesce(nullif(scheduled_date, ''), data ->> 'visit1Date'),
        'scheduledVisitSlot', coalesce(nullif(scheduled_slot, ''), data ->> 'visit1Slot')
      ) || jsonb_build_object(
        'history', coalesce(data -> 'history', '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object('text', technician_name || ' 기사 배정', 'date', now())
        )
      ),
      updated_at = now()
  where id = record_id and data ->> 'status' = 'unassigned';

  get diagnostics changed_count = row_count;
  return changed_count = 1;
end;
$$;

revoke all on function public.is_approved_repair_staff() from public, anon;
grant execute on function public.is_approved_repair_staff() to authenticated;
revoke all on function public.claim_repair_record(text, text, text, text) from public, anon;
grant execute on function public.claim_repair_record(text, text, text, text) to authenticated;
grant select on public.repair_profiles to authenticated;
grant select, insert, update on public.repair_records to authenticated;

-- 첫 관리자 승인 후, 관리자만 아래 예시처럼 다른 직원 계정을 승인합니다.
-- update public.repair_profiles set approved = true, role = 'admin'
-- where id = (select id from auth.users where email = '관리자이메일');


-- 관리자만 진행 중인 수리의뢰를 삭제할 수 있습니다.
create or replace function public.delete_repair_record(target_id text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.is_repair_admin() then
    return false;
  end if;

  delete from public.repair_records
  where id = target_id
    and data ->> 'status' in ('unassigned', 'assigned', 'progress');

  return found;
end;
$$;

revoke all on function public.delete_repair_record(text) from public, anon;
grant execute on function public.delete_repair_record(text) to authenticated;
