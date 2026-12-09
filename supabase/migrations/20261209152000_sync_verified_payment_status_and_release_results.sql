-- Keep verified Paystack success, the canonical payment status, income totals,
-- and result access grants in sync. Paystack status is only set after server-side
-- verification in the verification, webhook, and reconciliation handlers.

create or replace function public.release_results_after_successful_payment()
returns trigger
language plpgsql
as $$
begin
  if (new.status = 'success' or new.paystack_status = 'success')
     and new.amount_kobo = 100000
     and upper(coalesce(new.currency, '')) = 'NGN'
     and new.student_id is not null
     and new.term_id is not null then

    if new.status is distinct from 'success' then
      update public.result_access_payments
      set status = 'success',
          paid_at = coalesce(paid_at, now())
      where id = new.id;
    end if;

    insert into public.result_access_grants (student_id, term_id, payment_id)
    values (new.student_id, new.term_id, new.id)
    on conflict (student_id, term_id) where term_id is not null do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_release_results_after_successful_payment on public.result_access_payments;
create trigger trg_release_results_after_successful_payment
after insert or update of status, paystack_status on public.result_access_payments
for each row
when (new.status = 'success' or new.paystack_status = 'success')
execute function public.release_results_after_successful_payment();
