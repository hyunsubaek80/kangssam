-- Supabase Dashboard > SQL Editor에서 한 번 실행합니다.
-- 먼저 Vault에 아래 두 Secret을 등록하세요:
--   repair_reminder_project_url = https://oatpjlsqxforvnlzlkvy.supabase.co
--   repair_reminder_cron_secret = (Edge Function의 CRON_SECRET과 동일한 임의의 긴 값)
-- Edge Function은 매일 23:00 UTC (한국시간 오전 8시)에 실행됩니다.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
declare
  existing_job_id bigint;
begin
  select jobid into existing_job_id
  from cron.job
  where jobname = 'send-visit-reminders-daily';
  if existing_job_id is not null then
    perform cron.unschedule(existing_job_id);
  end if;
end;
$$;

select cron.schedule(
  'send-visit-reminders-daily',
  '0 23 * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'repair_reminder_project_url')
        || '/functions/v1/send-visit-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'repair_reminder_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    ) as request_id;
  $job$
);
