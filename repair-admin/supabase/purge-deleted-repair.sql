-- 휴지통에 있는 의뢰만 관리자 권한으로 영구 삭제합니다.
create or replace function public.purge_deleted_repair_record(target_id text)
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
  where id = target_id and data ->> 'status' = 'deleted';

  return found;
end;
$$;

revoke all on function public.purge_deleted_repair_record(text) from public, anon;
grant execute on function public.purge_deleted_repair_record(text) to authenticated;
