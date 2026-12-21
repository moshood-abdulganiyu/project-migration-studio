-- Keep the migrated access rules while avoiding duplicate policy evaluation.

drop policy "Users and admins can read roles" on public.user_roles;
drop policy "Admins manage roles" on public.user_roles;
create policy "Users and admins can read roles"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins insert roles"
  on public.user_roles for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update roles"
  on public.user_roles for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete roles"
  on public.user_roles for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

drop policy "Seekers manage their own seeker profile" on public.seeker_profiles;
create policy "Seekers insert their own seeker profile"
  on public.seeker_profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "Seekers update their own seeker profile"
  on public.seeker_profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
create policy "Seekers delete their own seeker profile"
  on public.seeker_profiles for delete to authenticated
  using (id = (select auth.uid()));

drop policy "Admins manage skill taxonomy" on public.skills;
create policy "Admins insert skill taxonomy"
  on public.skills for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update skill taxonomy"
  on public.skills for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete skill taxonomy"
  on public.skills for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

drop policy "Admins manage skill synonyms" on public.skill_synonyms;
create policy "Admins insert skill synonyms"
  on public.skill_synonyms for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update skill synonyms"
  on public.skill_synonyms for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete skill synonyms"
  on public.skill_synonyms for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

drop policy "Owners manage resumes" on public.resumes;
drop policy "Applicants' resumes visible to their job's employer" on public.resumes;
create policy "Owners admins and relevant employers read resumes"
  on public.resumes for select to authenticated
  using (
    seeker_id = (select auth.uid())
    or (select public.has_role((select auth.uid()), 'admin'))
    or exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.resume_id = resumes.id and c.owner_id = (select auth.uid())
    )
  );
create policy "Owners and admins insert resumes"
  on public.resumes for insert to authenticated
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners and admins update resumes"
  on public.resumes for update to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners and admins delete resumes"
  on public.resumes for delete to authenticated
  using (seeker_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

drop policy "Owners manage their company" on public.companies;
create policy "Owners and admins insert companies"
  on public.companies for insert to authenticated
  with check (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners and admins update companies"
  on public.companies for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
  with check (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Owners and admins delete companies"
  on public.companies for delete to authenticated
  using (owner_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

drop policy "Owners manage drafts and verified jobs" on public.jobs;
drop policy "Admins manage jobs" on public.jobs;
create policy "Owners and admins insert jobs"
  on public.jobs for insert to authenticated
  with check (
    (select public.has_role((select auth.uid()), 'admin'))
    or exists (
      select 1 from public.companies c
      where c.id = jobs.company_id
        and c.owner_id = (select auth.uid())
        and (jobs.status <> 'published' or c.verified)
    )
  );
create policy "Owners and admins update jobs"
  on public.jobs for update to authenticated
  using (
    (select public.has_role((select auth.uid()), 'admin'))
    or exists (select 1 from public.companies c where c.id = jobs.company_id and c.owner_id = (select auth.uid()))
  )
  with check (
    (select public.has_role((select auth.uid()), 'admin'))
    or exists (
      select 1 from public.companies c
      where c.id = jobs.company_id
        and c.owner_id = (select auth.uid())
        and (jobs.status <> 'published' or c.verified)
    )
  );
create policy "Owners and admins delete jobs"
  on public.jobs for delete to authenticated
  using (
    (select public.has_role((select auth.uid()), 'admin'))
    or exists (select 1 from public.companies c where c.id = jobs.company_id and c.owner_id = (select auth.uid()))
  );

drop policy "Owners manage requirements for their jobs" on public.job_requirements;
create policy "Owners insert requirements for their jobs"
  on public.job_requirements for insert to authenticated
  with check (
    exists (
      select 1 from public.jobs j
      join public.companies c on c.id = j.company_id
      where j.id = job_requirements.job_id and c.owner_id = (select auth.uid())
    )
  );
create policy "Owners update requirements for their jobs"
  on public.job_requirements for update to authenticated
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
create policy "Owners delete requirements for their jobs"
  on public.job_requirements for delete to authenticated
  using (
    exists (
      select 1 from public.jobs j
      join public.companies c on c.id = j.company_id
      where j.id = job_requirements.job_id and c.owner_id = (select auth.uid())
    )
  );

drop policy "Employers schedule interviews for their applicants" on public.interviews;
create policy "Employers insert interviews for their applicants"
  on public.interviews for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = interviews.application_id and c.owner_id = (select auth.uid())
    )
  );
create policy "Employers update interviews for their applicants"
  on public.interviews for update to authenticated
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
create policy "Employers delete interviews for their applicants"
  on public.interviews for delete to authenticated
  using (
    exists (
      select 1 from public.applications a
      join public.jobs j on j.id = a.job_id
      join public.companies c on c.id = j.company_id
      where a.id = interviews.application_id and c.owner_id = (select auth.uid())
    )
  );
