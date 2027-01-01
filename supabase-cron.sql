-- Run once in the Supabase SQL Editor after supabase-schema.sql.
-- Requires the pg_cron extension, available in Supabase.
create extension if not exists pg_cron;

-- Keep exactly one scheduled expiry job with this name.
select cron.unschedule(jobid)
from cron.job
where jobname = 'samurai-expire-confirmed-bookings';

select cron.schedule(
  'samurai-expire-confirmed-bookings',
  '* * * * *',
  $$ select public.expire_confirmed_bookings(); $$
);
