CREATE FUNCTION public.save_reviewed_profile(p_data jsonb, p_reviewed boolean, p_resume_id uuid DEFAULT NULL, p_version timestamptz DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); current_version timestamptz;
BEGIN
 IF uid IS NULL OR NOT public.has_role(uid,'job_seeker') OR NOT EXISTS(SELECT 1 FROM profiles WHERE id=uid AND NOT suspended) THEN RAISE EXCEPTION 'Active job seeker account required'; END IF;
 IF p_reviewed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Review and confirm your profile first'; END IF;
 SELECT updated_at INTO current_version FROM seeker_profiles WHERE id=uid FOR UPDATE;
 IF current_version IS NULL THEN RAISE EXCEPTION 'Profile not found'; END IF;
 IF p_version IS DISTINCT FROM current_version THEN RAISE EXCEPTION 'Profile changed. Reload before saving'; END IF;
 IF p_resume_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM resumes WHERE id=p_resume_id AND seeker_id=uid) THEN RAISE EXCEPTION 'Resume not found'; END IF;
 IF jsonb_typeof(p_data->'education') <> 'array' OR jsonb_typeof(p_data->'experience') <> 'array' OR jsonb_typeof(p_data->'skills') <> 'array' OR jsonb_typeof(p_data->'certifications') <> 'array' OR jsonb_typeof(p_data->'projects') <> 'array' THEN RAISE EXCEPTION 'Invalid profile sections'; END IF;
 UPDATE seeker_profiles SET headline=p_data->>'headline',summary=p_data->>'summary',location=p_data->>'location' WHERE id=uid;
 DELETE FROM education WHERE seeker_id=uid;
 INSERT INTO education(seeker_id,institution,degree,field,start_year,end_year) SELECT uid,institution,degree,field,start_year,end_year FROM jsonb_to_recordset(p_data->'education') AS x(institution text,degree text,field text,start_year int,end_year int);
 DELETE FROM work_experience WHERE seeker_id=uid;
 INSERT INTO work_experience(seeker_id,title,company,start_date,end_date,description,years) SELECT uid,title,company,start_date,end_date,description,years FROM jsonb_to_recordset(p_data->'experience') AS x(title text,company text,start_date date,end_date date,description text,years numeric);
 DELETE FROM certifications WHERE seeker_id=uid;
 INSERT INTO certifications(seeker_id,name,issuer,year) SELECT uid,name,issuer,year FROM jsonb_to_recordset(p_data->'certifications') AS x(name text,issuer text,year int);
 DELETE FROM projects WHERE seeker_id=uid;
 INSERT INTO projects(seeker_id,name,description) SELECT uid,name,description FROM jsonb_to_recordset(p_data->'projects') AS x(name text,description text);
 DELETE FROM seeker_skills WHERE seeker_id=uid;
 INSERT INTO seeker_skills(seeker_id,skill_id) SELECT DISTINCT uid,value::uuid FROM jsonb_array_elements_text(p_data->'skills');
 UPDATE seeker_profiles SET years_experience=coalesce((SELECT sum(years) FROM work_experience WHERE seeker_id=uid),0) WHERE id=uid;
 IF p_resume_id IS NOT NULL THEN UPDATE resumes SET reviewed_at=now() WHERE id=p_resume_id AND seeker_id=uid; END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_reviewed_profile(jsonb,boolean,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_reviewed_profile(jsonb,boolean,uuid,timestamptz) TO authenticated;
CREATE FUNCTION public.save_employer_vacancy(p_data jsonb, p_job_id uuid DEFAULT NULL, p_version timestamptz DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE uid uuid:=auth.uid(); cid uuid; is_verified boolean; jid uuid; current_version timestamptz;
BEGIN
 IF uid IS NULL OR NOT public.has_role(uid,'employer') OR NOT EXISTS(SELECT 1 FROM profiles WHERE id=uid AND NOT suspended) THEN RAISE EXCEPTION 'Active employer account required'; END IF;
 SELECT id,verified INTO cid,is_verified FROM companies WHERE owner_id=uid ORDER BY created_at LIMIT 1 FOR UPDATE;
 IF cid IS NULL THEN RAISE EXCEPTION 'Company profile required'; END IF;
 IF NOT is_verified AND p_data->>'status' IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Unverified companies can save drafts only'; END IF;
 IF length(trim(coalesce(p_data->>'title',''))) = 0 OR length(trim(coalesce(p_data->>'description',''))) = 0 OR jsonb_typeof(p_data->'requirements') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Complete the job details and requirements'; END IF;
 IF (p_data->>'salary_min')::numeric < 0 OR (p_data->>'salary_max')::numeric < (p_data->>'salary_min')::numeric THEN RAISE EXCEPTION 'Invalid salary range'; END IF;
 IF p_job_id IS NOT NULL THEN
 SELECT updated_at INTO current_version FROM jobs WHERE id=p_job_id AND company_id=cid FOR UPDATE;
 IF current_version IS NULL THEN RAISE EXCEPTION 'Vacancy not found'; END IF;
 IF current_version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Vacancy changed. Reload before saving'; END IF;
 UPDATE jobs SET title=p_data->>'title',department=p_data->>'department',location=p_data->>'location',work_type=p_data->>'work_type',employment_type=p_data->>'employment_type',salary_min=(p_data->>'salary_min')::numeric,salary_max=(p_data->>'salary_max')::numeric,description=p_data->>'description',closing_date=(p_data->>'closing_date')::date,status=(p_data->>'status')::job_status WHERE id=p_job_id;
 jid:=p_job_id;
 ELSE
 INSERT INTO jobs(company_id,title,department,location,work_type,employment_type,salary_min,salary_max,description,closing_date,status) VALUES(cid,p_data->>'title',p_data->>'department',p_data->>'location',p_data->>'work_type',p_data->>'employment_type',(p_data->>'salary_min')::numeric,(p_data->>'salary_max')::numeric,p_data->>'description',(p_data->>'closing_date')::date,(p_data->>'status')::job_status) RETURNING id INTO jid;
 END IF;
 DELETE FROM job_requirements WHERE job_id=jid;
 INSERT INTO job_requirements(job_id,type,category,value,min_years) SELECT jid,type::requirement_type,category::requirement_category,value,min_years FROM jsonb_to_recordset(p_data->'requirements') AS x(type text,category text,value text,min_years numeric);
 RETURN jid;
END $$;
REVOKE ALL ON FUNCTION public.save_employer_vacancy(jsonb,uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_employer_vacancy(jsonb,uuid,timestamptz) TO authenticated;