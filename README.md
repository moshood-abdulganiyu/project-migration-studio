# SmartRecruit

A responsive recruitment platform with explainable matching, job seeker and employer accounts, and a privacy-focused recruitment data foundation.

## Migrated application

- Public landing page at `/`
- Job seeker and employer registration, login and password recovery at `/auth`
- Authenticated, role-aware account page at `/workspace`
- Lovable Cloud email authentication, recruitment tables, row-level access rules and private resume storage

Existing records and users from the original project are not included yet. Their migration remains pending until sanitized exports are supplied.

## Development

Use Node.js 20+ and Bun:

```sh
bun install
bun run dev
```

Lovable Cloud's public browser configuration is stored in `.env`. No service-role key or database password is needed in application code.

## Validation

```sh
bun run test
```

The editor's build check validates the production build and TypeScript. Account creation requires email confirmation. Verify sign-up, email confirmation, sign-in, password recovery and role-specific access before production cutover.

## Data and storage

The Lovable Cloud schema contains profiles, separate user roles, seeker details, companies, jobs, applications, matching, interviews, notifications, reports and audit records. Private resumes accept PDF and DOCX files up to 5 MB. Existing users must verify their email and choose a new password when their imported identity is linked; old passwords and sessions do not carry over.
