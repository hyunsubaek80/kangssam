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
