-- Apply through Lovable (see AGENTS.md). Test on non-production first.

create table public.cv_extraction_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.cv_extraction_events (user_id, created_at);
alter table public.cv_extraction_events enable row level security;
revoke all on public.cv_extraction_events from public, anon, authenticated;

create function public.consume_cv_extraction_quota(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare used int; oldest timestamptz;
begin
  -- one request per user at a time, so concurrent calls cannot exceed the limit
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select count(*), min(created_at) into used, oldest
    from public.cv_extraction_events
    where user_id = p_user_id and created_at > clock_timestamp() - interval '1 hour';
  if used >= 5 then
    return jsonb_build_object('allowed', false, 'retry_after_seconds',
      ceil(extract(epoch from oldest + interval '1 hour' - clock_timestamp())));
  end if;
  insert into public.cv_extraction_events (user_id, created_at) values (p_user_id, clock_timestamp());
  return jsonb_build_object('allowed', true, 'retry_after_seconds', 0);
end $$;
revoke all on function public.consume_cv_extraction_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_cv_extraction_quota(uuid) to service_role;

create function public.admin_set_account_suspension(p_user_id uuid, p_suspended boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
     or exists (select 1 from public.profiles where id = auth.uid() and suspended) then
    raise exception 'Not allowed';
  end if;
  -- admins (including yourself) cannot be suspended, so one always remains
  if p_user_id = auth.uid() or public.has_role(p_user_id, 'admin'::public.app_role) then
    raise exception 'Administrator accounts cannot be changed here';
  end if;
  update public.profiles set suspended = p_suspended where id = p_user_id;
  if not found then raise exception 'Account not found'; end if;
end $$;
revoke all on function public.admin_set_account_suspension(uuid, boolean) from public, anon;
grant execute on function public.admin_set_account_suspension(uuid, boolean) to authenticated;

-- Audit trail: TG_ARGV = target type, watched column, id column
create function public.audit_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb := to_jsonb(old); n jsonb := to_jsonb(new);
begin
  if (o -> tg_argv[1]) is distinct from (n -> tg_argv[1]) then
    insert into public.audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), tg_argv[0] || '.' || tg_argv[1] || '_changed', tg_argv[0],
      (n ->> tg_argv[2])::uuid,
      jsonb_build_object('before', o -> tg_argv[1], 'after', n -> tg_argv[1]));
  end if;
  return new;
end $$;
revoke all on function public.audit_change() from public, anon, authenticated;

create trigger audit_suspension after update on public.profiles
  for each row execute function public.audit_change('account', 'suspended', 'id');
create trigger audit_verification after update on public.companies
  for each row execute function public.audit_change('company', 'verified', 'id');
create trigger audit_job_status after update on public.jobs
  for each row execute function public.audit_change('job', 'status', 'id');
create trigger audit_report_status after update on public.reports
  for each row execute function public.audit_change('report', 'status', 'id');
create trigger audit_role after update on public.user_roles
  for each row execute function public.audit_change('role', 'role', 'user_id');
