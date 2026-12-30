# Phase 6 implementation notes

## Implemented in this working copy

- Replaced the administrator dashboard placeholder with a role-guarded platform oversight console.
- Added an overview of the latest account, report, published-job and suspended-account records.
- Added a reports queue with reviewing, resolve and dismiss actions.
- Added job moderation actions to publish or close listings. Publishing is disabled for unverified companies and remains subject to database policy enforcement.
- Added a read-only account directory and audit-log viewer.
- Added loading, error, empty, search and refresh states. The console does not display CV files or extracted CV contents.
- Kept the existing Supabase schema, migrations and generated files unchanged, as required by `AGENTS.md`.

## Database work still required before Phase 6 can be called complete

The repository's current database rules allow administrators to read profiles and audit entries, update reports, and manage jobs. They do not grant administrators permission to update the `profiles` table. The account directory is therefore intentionally read-only; do not add suspension controls in the browser without an approved database-side policy and audit mechanism.

The `audit_log` table currently has an administrator SELECT policy, but no authenticated INSERT policy. This console displays recorded events and does not fabricate audit entries. Administrative mutations should be recorded by trusted database triggers or server-side functions after the owner approves the database changes.

The CV extraction handler currently has no per-user hourly quota. A reliable limit of five extraction calls per user per rolling hour must be enforced atomically in the database or another shared server-side store. An in-memory counter is not safe for multiple server instances and is deliberately not used. The Lovable-managed database owner must add and test a transactional quota function before the server handler can depend on it.

## QA work to complete against the connected project

- Run the existing automated suite and production build in the project's supported Node/Bun environment.
- Verify admin-only access to `/admin/dashboard` and direct API/database access as anonymous, seeker, employer and administrator.
- Verify report status transitions and job moderation using non-production test records.
- Verify that unverified companies cannot publish jobs, including attempts made outside the UI.
- Verify audit events are generated for administrative changes after database-side audit recording is added.
- Verify CV upload validation for supported PDF/DOCX files, MIME/signature mismatch, malformed documents, oversized files and empty files.
- Verify the five-per-hour CV extraction quota under concurrent requests and confirm the sixth request is rejected without calling the AI provider.
- Run responsive, keyboard-navigation, empty-state and error-state checks.
- Supply the agreed anonymized candidate/job fixtures and expected ranking results before adding the ranking regression suite; expected rankings must not be invented.

## Safety notes

- Do not commit `.env`, service-role credentials, access tokens or real CV contents.
- Use synthetic accounts and documents for QA.
- Do not edit generated route/client files or Lovable-managed database migrations by hand.

## Additional Phase 6 work in progress

- Added a server-side extraction-quota gate. It calls the database RPC `consume_cv_extraction_quota` before private file download and AI invocation, and fails closed if the RPC is unavailable or malformed. The RPC itself must be created and verified through Lovable; no migration was hand-edited.
- Added unit tests for quota allow/deny, unavailable service and malformed responses.
- Added a privacy/retention note with proposed periods clearly marked as requiring data-controller approval.
- Added a Lovable database-change request covering atomic quota enforcement, narrowly scoped admin account suspension, transactional audit coverage and security review.
- Added a Phase 6 QA checklist and 20 synthetic candidate/job ranking labels. The ranking fixtures still need detailed profile/job evidence and execution against the Phase 4 matcher; this repository snapshot contains no matching/scoring module.

## Verification limitation

Automated tests and production build have not been run: dependency installation did not complete in this environment (`vitest` is unavailable). Live Supabase RLS checks, database RPC verification, audit-trigger verification and the three end-to-end journeys require the connected non-production Supabase environment and test accounts. Do not mark these checks passed until executed.

## Update, 30 December 2026

- Fixed: the CV quota RPC was called with the user client (the function is service-role only) and detached from its client object.
- Added suspend/restore controls in the Users tab (needs the database script).
- Added `docs/phase6/phase6-database.sql` (quota, suspension, audit triggers). Not yet applied or tested. This supersedes the earlier "read-only directory" note.
- Still unverified: tests, build, RLS and QA checklist. Ranking tests need the Phase 4 matcher.
