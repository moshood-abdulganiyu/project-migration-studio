create extension if not exists pgcrypto with schema extensions;

create type public.app_role as enum ('job_seeker', 'employer', 'admin');
create type public.profile_visibility as enum ('public', 'employers_on_apply', 'hidden');
create type public.job_status as enum ('draft', 'published', 'closed');
create type public.requirement_type as enum ('essential', 'preferred');
create type public.requirement_category as enum ('skill', 'education', 'experience', 'certification', 'other');
create type public.application_status as enum ('applied', 'shortlisted', 'interview', 'rejected', 'hired', 'withdrawn');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.profiles to authenticated;
grant all on public.profiles to service_role;

create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

create table public.seeker_profiles (
  id uuid primary key references public.profiles (id) on delete cascade,
  headline text,
  summary text,
  location text,
  visibility public.profile_visibility not null default 'employers_on_apply',
  years_experience numeric(5, 2) not null default 0 check (years_experience >= 0),
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.seeker_profiles to authenticated;
grant all on public.seeker_profiles to service_role;

create table public.education (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  institution text not null,
  degree text,
  field text,
  start_year integer,
  end_year integer,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.education to authenticated;
grant all on public.education to service_role;

create table public.work_experience (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  title text not null,
  company text,
  start_date date,
  end_date date,
  description text,
  years numeric(5, 2) not null default 0 check (years >= 0),
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.work_experience to authenticated;
grant all on public.work_experience to service_role;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.projects to authenticated;
grant all on public.projects to service_role;

create table public.certifications (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  name text not null,
  issuer text,
  year integer,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.certifications to authenticated;
grant all on public.certifications to service_role;

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.skills to authenticated;
grant all on public.skills to service_role;

create table public.skill_synonyms (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills (id) on delete cascade,
  synonym text not null unique
);

grant select, insert, update, delete on public.skill_synonyms to authenticated;
grant all on public.skill_synonyms to service_role;

create table public.seeker_skills (
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (seeker_id, skill_id)
);

grant select, insert, update, delete on public.seeker_skills to authenticated;
grant all on public.seeker_skills to service_role;

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.resumes to authenticated;
grant all on public.resumes to service_role;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null,
  description text,
  website text,
  location text,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.companies to authenticated;
grant all on public.companies to service_role;

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null,
  department text,
  location text,
  work_type text,
  employment_type text,
  salary_min numeric(12, 2),
  salary_max numeric(12, 2),
  description text not null default '',
  closing_date date,
  status public.job_status not null default 'draft',
  search_document tsvector generated always as (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(location, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (salary_min is null or salary_max is null or salary_min <= salary_max)
);

grant select, insert, update, delete on public.jobs to authenticated;
grant all on public.jobs to service_role;

create table public.job_requirements (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  type public.requirement_type not null,
  category public.requirement_category not null,
  value text not null,
  min_years numeric(5, 2) check (min_years is null or min_years >= 0),
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.job_requirements to authenticated;
grant all on public.job_requirements to service_role;

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  resume_id uuid references public.resumes (id) on delete set null,
  status public.application_status not null default 'applied',
  cover_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (seeker_id, job_id)
);

grant select, insert, update, delete on public.applications to authenticated;
grant all on public.applications to service_role;

create table public.saved_jobs (
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (seeker_id, job_id)
);

grant select, insert, update, delete on public.saved_jobs to authenticated;
grant all on public.saved_jobs to service_role;

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  seeker_id uuid not null references public.seeker_profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  score numeric(5, 2) not null check (score >= 0 and score <= 100),
  essentials_met boolean not null,
  breakdown jsonb not null default '[]'::jsonb,
  computed_at timestamptz not null default now(),
  unique (seeker_id, job_id)
);

grant select, insert, update, delete on public.matches to authenticated;
grant all on public.matches to service_role;

create table public.interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications (id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 15 and 240),
  mode text not null check (mode in ('online', 'in_person')),
  meeting_details text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.interviews to authenticated;
grant all on public.interviews to service_role;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

grant select, insert, update, delete on public.reports to authenticated;
grant all on public.reports to service_role;

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.audit_log to authenticated;
grant all on public.audit_log to service_role;

-- Additional foreign-key and policy lookup indexes required for Data API access.
create index education_seeker_id_idx on public.education (seeker_id);
create index work_experience_seeker_id_idx on public.work_experience (seeker_id);
create index projects_seeker_id_idx on public.projects (seeker_id);
create index certifications_seeker_id_idx on public.certifications (seeker_id);
create index skill_synonyms_skill_id_idx on public.skill_synonyms (skill_id);
create index seeker_skills_skill_id_idx on public.seeker_skills (skill_id);
create index resumes_seeker_id_idx on public.resumes (seeker_id);
create index jobs_company_id_idx on public.jobs (company_id);
create index job_requirements_job_id_idx on public.job_requirements (job_id);
create index applications_resume_id_idx on public.applications (resume_id);
create index saved_jobs_job_id_idx on public.saved_jobs (job_id);
create index interviews_created_by_idx on public.interviews (created_by);
create index notifications_user_id_idx on public.notifications (user_id, created_at desc);
create index reports_reporter_id_idx on public.reports (reporter_id, created_at desc);
create index audit_log_actor_id_idx on public.audit_log (actor_id);

-- Server-only mapping for a future import of original Supabase Auth identities.
create table public.legacy_user_id_map (
  id uuid primary key default gen_random_uuid(),
  original_user_id uuid not null unique,
  normalized_email text not null,
  lovable_user_id uuid unique,
  linked_at timestamptz,
  created_at timestamptz not null default now()
);
grant all on public.legacy_user_id_map to service_role;
alter table public.legacy_user_id_map enable row level security;

create index jobs_search_document_idx on public.jobs using gin (search_document);
create index jobs_status_created_idx on public.jobs (status, created_at desc);
create index applications_seeker_idx on public.applications (seeker_id, created_at desc);
create index applications_job_idx on public.applications (job_id, created_at desc);
create index matches_seeker_score_idx on public.matches (seeker_id, score desc);
create index matches_job_score_idx on public.matches (job_id, score desc);
create index notifications_user_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;

create function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = _user_id and role = _role
  );
$$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role public.app_role;
  company_name text;
begin
  requested_role := case
    when new.raw_user_meta_data ->> 'selected_role' = 'employer' then 'employer'::public.app_role
    else 'job_seeker'::public.app_role
  end;
  company_name := nullif(trim(new.raw_user_meta_data ->> 'company_name'), '');

  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), coalesce(new.email, ''));

  insert into public.user_roles (user_id, role) values (new.id, requested_role);

  if requested_role = 'employer' then
    insert into public.companies (owner_id, name)
    values (new.id, coalesce(company_name, 'Company profile'));
  else
    insert into public.seeker_profiles (id) values (new.id);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.protect_admin_managed_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.has_role((select auth.uid()), 'admin'), false) then
    if tg_table_name = 'companies' and new.verified is distinct from old.verified then
      raise exception 'Only an administrator can change company verification';
    end if;
    if tg_table_name = 'profiles' and new.suspended is distinct from old.suspended then
      raise exception 'Only an administrator can change account suspension';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute procedure public.set_updated_at();
create trigger seeker_profiles_updated_at before update on public.seeker_profiles
  for each row execute procedure public.set_updated_at();
create trigger companies_updated_at before update on public.companies
  for each row execute procedure public.set_updated_at();
create trigger jobs_updated_at before update on public.jobs
  for each row execute procedure public.set_updated_at();
create trigger applications_updated_at before update on public.applications
  for each row execute procedure public.set_updated_at();
create trigger protect_profiles_admin_fields before update on public.profiles
  for each row execute procedure public.protect_admin_managed_fields();
create trigger protect_company_verification before update on public.companies
  for each row execute procedure public.protect_admin_managed_fields();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.seeker_profiles enable row level security;
alter table public.education enable row level security;
alter table public.work_experience enable row level security;
alter table public.projects enable row level security;
alter table public.certifications enable row level security;
alter table public.skills enable row level security;
alter table public.skill_synonyms enable row level security;
alter table public.seeker_skills enable row level security;
alter table public.resumes enable row level security;
alter table public.companies enable row level security;
alter table public.jobs enable row level security;
alter table public.job_requirements enable row level security;
alter table public.applications enable row level security;
alter table public.saved_jobs enable row level security;
alter table public.matches enable row level security;
alter table public.interviews enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;
alter table public.audit_log enable row level security;

create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Users and admins can read roles"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins manage roles"
  on public.user_roles for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create policy "Seekers and admins read seeker profiles"
  on public.seeker_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.has_role((select auth.uid()), 'admin'))
    or (
      (select public.has_role((select auth.uid()), 'employer'))
      and (
        visibility = 'public'
        or exists (
          select 1 from public.applications a
          join public.jobs j on j.id = a.job_id
          join public.companies c on c.id = j.company_id
          where a.seeker_id = seeker_profiles.id and c.owner_id = (select auth.uid())
        )
      )
    )
  );
create policy "Seekers manage their own seeker profile"
  on public.seeker_profiles for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Owners manage education"
  on public.education for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners manage work experience"
  on public.work_experience for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners manage projects"
  on public.projects for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners manage certifications"
  on public.certifications for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Authenticated users read skill taxonomy"
  on public.skills for select to authenticated using (true);
create policy "Admins manage skill taxonomy"
  on public.skills for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Authenticated users read skill synonyms"
  on public.skill_synonyms for select to authenticated using (true);
create policy "Admins manage skill synonyms"
  on public.skill_synonyms for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Owners manage seeker skills"
  on public.seeker_skills for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create policy "Owners manage resumes"
  on public.resumes for all to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Applicants' resumes visible to their job's employer"
  on public.resumes for select to authenticated
  using (
    exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.resume_id = resumes.id and c.owner_id = (select auth.uid())
    )
  );

create policy "Authenticated users read company profiles"
  on public.companies for select to authenticated using (true);
create policy "Owners manage their company"
  on public.companies for all to authenticated
  using (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create policy "Published jobs are readable; owners and admins manage jobs"
  on public.jobs for select to authenticated
  using (
    status = 'published'
    or exists (select 1 from public.companies c where c.id = jobs.company_id and c.owner_id = (select auth.uid()))
    or (select public.has_role((select auth.uid()), 'admin'))
  );
create policy "Owners manage drafts and verified jobs"
  on public.jobs for all to authenticated
  using (
    exists (select 1 from public.companies c where c.id = jobs.company_id and c.owner_id = (select auth.uid()))
  )
  with check (
    exists (
      select 1 from public.companies c
      where c.id = jobs.company_id
        and c.owner_id = (select auth.uid())
        and (jobs.status <> 'published' or c.verified)
    )
  );
create policy "Admins manage jobs"
  on public.jobs for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create policy "Job requirements follow job visibility"
  on public.job_requirements for select to authenticated
  using (
    exists (
      select 1 from public.jobs j
      where j.id = job_requirements.job_id
        and (
          j.status = 'published'
          or exists (select 1 from public.companies c where c.id = j.company_id and c.owner_id = (select auth.uid()))
          or (select public.has_role((select auth.uid()), 'admin'))
        )
    )
  );
create policy "Owners manage requirements for their jobs"
  on public.job_requirements for all to authenticated
  using (
    exists (
      select 1 from public.jobs j
      join public.companies c on c.id = j.company_id
      where j.id = job_requirements.job_id and c.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.jobs j
      join public.companies c on c.id = j.company_id
      where j.id = job_requirements.job_id and c.owner_id = (select auth.uid())
    )
  );

create policy "Seekers read and create their applications"
  on public.applications for select to authenticated
  using (
    seeker_id = (select auth.uid())
    or exists (
      select 1 from public.jobs j join public.companies c on c.id = j.company_id
      where j.id = applications.job_id and c.owner_id = (select auth.uid())
    )
    or (select public.has_role((select auth.uid()), 'admin'))
  );
create policy "Seekers apply to published jobs"
  on public.applications for insert to authenticated
  with check (
    seeker_id = (select auth.uid())
    and exists (select 1 from public.jobs j where j.id = applications.job_id and j.status = 'published')
  );
create policy "Employers update applications for their jobs"
  on public.applications for update to authenticated
  using (
    exists (
      select 1 from public.jobs j join public.companies c on c.id = j.company_id
      where j.id = applications.job_id and c.owner_id = (select auth.uid())
    )
    or (select public.has_role((select auth.uid()), 'admin'))
  )
  with check (
    exists (
      select 1 from public.jobs j join public.companies c on c.id = j.company_id
      where j.id = applications.job_id and c.owner_id = (select auth.uid())
    )
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Seekers manage saved jobs"
  on public.saved_jobs for all to authenticated
  using (seeker_id = (select auth.uid()))
  with check (seeker_id = (select auth.uid()));
create policy "Users and relevant employers read matches"
  on public.matches for select to authenticated
  using (
    seeker_id = (select auth.uid())
    or exists (
      select 1 from public.jobs j join public.companies c on c.id = j.company_id
      where j.id = matches.job_id and c.owner_id = (select auth.uid())
        and (
          exists (select 1 from public.applications a where a.seeker_id = matches.seeker_id and a.job_id = matches.job_id)
          or exists (select 1 from public.seeker_profiles s where s.id = matches.seeker_id and s.visibility = 'public')
        )
    )
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Interview participants read interviews"
  on public.interviews for select to authenticated
  using (
    exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = interviews.application_id
        and (a.seeker_id = (select auth.uid()) or c.owner_id = (select auth.uid()))
    )
    or (select public.has_role((select auth.uid()), 'admin'))
  );
create policy "Employers schedule interviews for their applicants"
  on public.interviews for all to authenticated
  using (
    exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = interviews.application_id and c.owner_id = (select auth.uid())
    )
  )
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = interviews.application_id and c.owner_id = (select auth.uid())
    )
  );

create policy "Users manage their notifications"
  on public.notifications for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Users create reports"
  on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));
create policy "Reporters and admins read reports"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins manage reports"
  on public.reports for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins read audit log"
  on public.audit_log for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create policy "Resume owners upload their own files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Resume owners read and delete their own files"
  on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Resume owners update their own files"
  on storage.objects for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Resume owners delete their own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Employers read resumes from their applicants"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'resumes'
    and exists (
      select 1 from public.resumes r
      join public.applications a on a.resume_id = r.id
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where r.storage_path = name and c.owner_id = (select auth.uid())
    )
  );

