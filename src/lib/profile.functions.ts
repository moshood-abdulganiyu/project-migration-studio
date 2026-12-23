import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { profileSchema,validateCvMeta,validateCvSignature,DOCX_MIME } from './phase-two';
export const getProfile = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {requireActiveRole}=await import('./phase-two.server'); await requireActiveRole(context.supabase,context.userId,'job_seeker');
 const db=context.supabase; const uid=context.userId;
 const main=await db.from('seeker_profiles').select('headline,summary,location,updated_at').eq('id',uid).single(); if(main.error) throw new Error('Could not load your profile.');
 const results=await Promise.all([db.from('education').select('institution,degree,field,start_year,end_year').eq('seeker_id',uid).limit(40),db.from('work_experience').select('title,company,start_date,end_date,description,years').eq('seeker_id',uid).limit(40),db.from('certifications').select('name,issuer,year').eq('seeker_id',uid).limit(40),db.from('projects').select('name,description').eq('seeker_id',uid).limit(40),db.from('seeker_skills').select('skill_id,skills(name)').eq('seeker_id',uid).limit(100),db.from('resumes').select('id,file_name,reviewed_at').eq('seeker_id',uid).order('created_at',{ascending:false}).limit(1)]);
 if(results.some(r=>r.error)) throw new Error('Could not load profile sections.');
 const [education,experience,certifications,projects,skills,resumes]=results;
 return {profile:{headline:main.data.headline??'',summary:main.data.summary??'',location:main.data.location??'',education:education.data??[],experience:experience.data??[],certifications:certifications.data??[],projects:projects.data??[],skills:(skills.data??[]).flatMap(s=>s.skills?[s.skills.name]:[])},version:main.data.updated_at,resume:resumes.data?.[0]??null};
});
export const getSkills = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const r=await context.supabase.from('skills').select('id,name').order('name').limit(500);if(r.error)throw new Error('Could not load skills.');return r.data;
});
export const uploadCv = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((value:unknown)=>{
 if(!(value instanceof FormData))throw new Error('Choose a CV file.'); const file=value.get('file');if(!(file instanceof File))throw new Error('Choose a CV file.');validateCvMeta(file);return file;
}).handler(async({context,data:file})=>{
 const {requireActiveRole,readDocx}=await import('./phase-two.server');await requireActiveRole(context.supabase,context.userId,'job_seeker');
 const bytes=new Uint8Array(await file.arrayBuffer());validateCvSignature(bytes,file.type);if(file.type===DOCX_MIME)readDocx(bytes);
 const path=`${context.userId}/${crypto.randomUUID()}.${file.type===DOCX_MIME?'docx':'pdf'}`;
 const result=await context.supabase.storage.from('resumes').upload(path,bytes,{contentType:file.type,upsert:false});if(result.error)throw new Error('Your CV could not be uploaded. Please try again.');
 const saved=await context.supabase.from('resumes').insert({seeker_id:context.userId,storage_path:path,file_name:file.name.slice(0,200),mime_type:file.type,size_bytes:file.size}).select('id,file_name,reviewed_at').single();
 if(saved.error){await context.supabase.storage.from('resumes').remove([path]);throw new Error('Could not register your CV. Please try again.');}return saved.data;
});
export const extractCv = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({resumeId:z.uuid(),consent:z.literal(true)})).handler(async({context,data})=>{
 const {requireActiveRole}=await import('./phase-two.server');await requireActiveRole(context.supabase,context.userId,'job_seeker');
 const r=await context.supabase.from('resumes').select('storage_path,mime_type,file_name').eq('id',data.resumeId).eq('seeker_id',context.userId).single();if(r.error)throw new Error('CV not found.');
 const f=await context.supabase.storage.from('resumes').download(r.data.storage_path);if(f.error)throw new Error('Could not read your CV.');
 try {const {extractProfile}=await import('./profile-ai.server');return {profile:await extractProfile(new Uint8Array(await f.data.arrayBuffer()),r.data.mime_type,r.data.file_name),error:null};}
 catch(e){console.error('CV extraction failed',e instanceof Error?e.message:'Unknown error');return {profile:null,error:'We could not read this CV. Your upload is safe; enter your details manually and review before saving.'};}
});
export const saveProfile = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({profile:profileSchema,reviewed:z.literal(true),resumeId:z.uuid().nullable(),version:z.string()})).handler(async({context,data})=>{
 const {requireActiveRole}=await import('./phase-two.server');await requireActiveRole(context.supabase,context.userId,'job_seeker');
 const names=[...new Set(data.profile.skills)];const skills=names.length?await context.supabase.from('skills').select('id,name').in('name',names):{data:[],error:null};
 if(skills.error || skills.data?.length!==names.length)throw new Error('Select all skills from the standard skills list before saving.');
 const r=await context.supabase.rpc('save_reviewed_profile',{p_data:{...data.profile,skills:(skills.data??[]).map(s=>s.id)},p_reviewed:data.reviewed,...(data.resumeId?{p_resume_id:data.resumeId}:{}),p_version:data.version});if(r.error)throw new Error(r.error.message);return {saved:true};
});
