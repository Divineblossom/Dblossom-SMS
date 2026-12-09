-- Automatically grant access to a student's report card when the verified
-- result-access payment record transitions to success.
-- This is intentionally idempotent and does not modify marks or result rows.

create or replace function public.release_results_after_successful_payment()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'success'
     and new.amount_kobo = 100000
     and upper(coalesce(new.currency, '')) = 'NGN'
     and new.student_id is not null
     and new.term_id is not null then
    insert into public.result_access_grants (student_id, term_id, payment_id)
    values (new.student_id, new.term_id, new.id)
    on conflict (student_id, term_id) where term_id is not null do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_release_results_after_successful_payment
  on public.result_access_payments;

create trigger trg_release_results_after_successful_payment
after insert or update of status on public.result_access_payments
for each row
when (new.status = 'success')
execute function public.release_results_after_successful_payment();
