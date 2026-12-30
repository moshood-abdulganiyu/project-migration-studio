# SmartRecruit

A responsive recruitment platform with explainable matching, job seeker and employer accounts, and a privacy-focused recruitment data foundation.

## Migrated application

- Public landing page at `/`
- Job seeker and employer registration, login and password recovery at `/auth`
- Authenticated, role-aware account page at `/workspace`
- Job seeker profile at `/seeker/profile`, including private CV upload, optional AI extraction, and review-before-save profile editing
- Employer vacancy management at `/employer/jobs`, including structured essential/preferred requirements and draft-only access while company verification is pending
- Administrator oversight at `/admin/dashboard`, including report review, job moderation, account visibility and audit-log review
- User-managed Supabase email authentication, recruitment tables, row-level access rules and private resume storage

Existing records and users from the original project are not included yet. Their migration remains pending until sanitized exports are supplied.

## Development

Use Node.js 20+ and Bun:

```sh
bun install
bun run dev
```

The connected Supabase project is `smart-web-app` (`vrpuykqcjkvmdagdvnyt`). Lovable manages its public browser configuration in `.env` and the generated client. The service-role credential stays server-only in managed environment variables; never commit it.

## Phase 6 notes

See [`docs/phase-6-implementation-status.md`](docs/phase-6-implementation-status.md) for implemented administration features, database-side dependencies and the remaining QA checklist.

## Validation

```sh
bun run test
```

The editor's build check validates the production build and TypeScript. Account creation requires email confirmation. Verify sign-up, email confirmation, sign-in, password recovery and role-specific access before production cutover.

## Data and storage

The Supabase schema contains profiles, separate user roles, seeker details, companies, jobs, applications, matching, interviews, notifications, reports and audit records. Private resumes accept PDF and DOCX files up to 5 MB. The external project has 22 tables, 53 public access policies, five storage policies, 60 skills, 120 synonyms and three confirmed role-based test accounts recreated with their previously supplied passwords. Real sign-in, role redirects, refresh, mobile layout, sign-out and profile privacy were verified against this project.

Existing application records and original identities still require exports; no full old database backup was imported. In Supabase, review Authentication → URL Configuration for the app's preview and eventual published `/auth` URLs before testing confirmation and recovery emails. Email delivery and recovery remain unverified.

The role-check function intentionally uses SECURITY DEFINER to avoid recursive role policies; the legacy identity map intentionally has no user policies because it is server-only.
