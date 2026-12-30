# SmartRecruit

A responsive, privacy-first recruitment platform with explainable deterministic matching, employer CAC verification, hiring pipeline management, and human-led admin oversight.

## Application routes

### Public
- `/` — Landing page with explainable match preview
- `/auth` — Sign in, registration, and password recovery
- `/privacy` — NDPA 2023 alignment, matching fairness invariant, and data-retention notice

### Job Seeker workspace (`/seeker/*`)
- `/seeker/dashboard` — Overview, match strength ring, and notifications
- `/seeker/profile` — Profile editor, private CV upload (PDF/DOCX, max 5 MB), rate-limited extraction (5/hour), visibility controls
- `/seeker/matches` — Explainable job matches with missing-essential warnings, save & apply actions
- `/seeker/saved` — Saved opportunities
- `/seeker/applications` — Application status tracking

### Employer workspace (`/employer/*`)
- `/employer/dashboard` — Overview, hiring funnel, and notifications
- `/employer/company` — Company profile & CAC verification submission
- `/employer/jobs` — Vacancy management (draft, published, closed)
- `/employer/jobs/new` & `/employer/jobs/$id/edit` — Structured vacancy editor with JD file import
- `/employer/jobs/$id/matches` — Ranked candidate matches with full breakdown
- `/employer/applicants` — Kanban hiring pipeline
- `/employer/interviews` — WAT (`Africa/Lagos`) interview scheduler & `.ics` export

### Admin suite (`/admin/*`)
- `/admin/dashboard` — Live KPIs, weekly sign-ups chart, needs-action queue, platform health, recent audit activity
- `/admin/accounts` — Search, filter, inspect, suspend/reactivate accounts
- `/admin/verification` — Employer verification queue with inline document preview & undoable decisions
- `/admin/moderation` — Auto-flagged and draft job posting moderation
- `/admin/complaints` — Trust & safety complaints queue and resolution notes
- `/admin/reports` — Activity metrics, state breakdown, safe CSV export, and filterable audit log

## Architecture & Security

- **Protected routes:** Client-only `_authenticated` layout reads verified roles from Supabase and redirects mismatched roles before rendering. Server functions independently validate bearer credentials.
- **Matching fairness:** `src/lib/matching.ts` is pure and deterministic with weights held in `MATCH_CONFIG`. It never reads protected attributes (`name`, `gender`, `age`, `photo`, `religion`, `marital_status`, `state_of_origin`, `location`, or `email`). `essentials_met` is computed separately from score.
- **CV extraction:** Requires explicit consent, stays an unsaved draft until reviewed, and is rate-limited via `src/lib/rate-limit.ts` (5 calls per user per hour).
- **Safe exports:** `buildCsvReport()` in `src/lib/admin-helpers.ts` excludes passwords, CVs, and private messages, and neutralizes spreadsheet formula injection.

## Development & Validation

```sh
npm install
npm run dev
npm run build
npx tsc --noEmit
npm test
```

## Connected Supabase Setup

The connected project (`vrpuykqcjkvmdagdvnyt`) is managed via Lovable and Supabase. Never commit secrets or edit `supabase/migrations/` / `drizzle/` by hand.

Required SQL updates in Supabase SQL Editor / Lovable:
1. **Company profile trigger fix:** Fix `public.protect_admin_managed_fields()` so `new.suspended` is only evaluated when `tg_table_name = 'profiles'` (nested `if tg_table_name = 'companies' then ... elsif tg_table_name = 'profiles' then ... end if;`).
2. **Audit log RPC:** `public.record_admin_audit(p_action, p_target_type, p_target_id, p_details)` (`SECURITY DEFINER`, admin-role checked) so admin mutations write to `public.audit_log`.
3. **Auth URLs:** Confirm preview and production `/auth` URLs in Supabase Authentication → URL Configuration.

## Demo Walkthrough

1. **Seeker:** Sign in → complete profile or upload CV → review `/seeker/matches` (note score ring & missing-essential banner) → save and apply to a role.
2. **Employer:** Sign in → complete `/employer/company` and upload CAC certificate → create a vacancy in `/employer/jobs/new` → manage pipeline in `/employer/applicants` and schedule an interview in `/employer/interviews`.
3. **Admin:** Sign in → review `/admin/verification`, `/admin/moderation`, and `/admin/complaints` → confirm every action appears in `/admin/dashboard` and `/admin/reports` audit log → generate and download a CSV report.

## Post-Launch Backlog

- Provision a private `company-documents` Storage bucket in Lovable for CAC documents larger than 2 MB.
- Add a custom RBAC table to unlock **Roles and permissions** (`A03`).
- Back `src/lib/rate-limit.ts` with a persistent Supabase/KV counter for multi-instance edge deployments.
- Complete live row-by-row RLS verification and production custom domain cutover.
