-- EXPLICIT RELEASE STEP: run only in the reviewed target test/production database.
-- Requires the assessment migration and Supabase Cron extension enabled by an owner.
create extension if not exists pg_cron;
select cron.schedule('ssg-power-bi-assessment-timeout','* * * * *','select ssg_private.exam_expire()');
-- Verify: select jobname,schedule,active from cron.job where jobname='ssg-power-bi-assessment-timeout';
-- Observe job results in cron.job_run_details. Client reads/writes also finalize deadlines.
