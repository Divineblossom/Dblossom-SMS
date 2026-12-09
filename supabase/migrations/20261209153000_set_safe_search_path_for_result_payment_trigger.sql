-- Pin the trigger function search path to avoid object shadowing.
alter function public.release_results_after_successful_payment()
set search_path = public, pg_temp;
