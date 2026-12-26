# Migration tasks

## External Supabase cutover
- [x] Verify the connected smart-web-app project and refresh managed environment bindings.
- [x] Recreate the existing 22-table schema, access rules, signup triggers and private resumes bucket.
- [x] Restore 60 skills, 120 synonyms and the three approved test accounts with their existing passwords.
- [x] Verify all role dashboards, refresh, mobile layout, sign-out, target host and profile privacy against the external project.
- [ ] Verify confirmation and recovery emails after the owner reviews Supabase Authentication → URL Configuration and uses a real inbox.
- [ ] Import any additional old Cloud records or files if the owner supplies an export; this cutover recreated Phase 1, not a full backup restore.

## Phase 1
- [x] Create role-guarded seeker, employer and administrator dashboard shells; redirect workspace by role.
- [x] Seed and verify 60 Nigerian-market skills and 120 synonyms.
- [x] Create three confirmed role-based test accounts using the user's approved Gmail aliases.
- [x] Verify real sign-in, role access, redirects, refresh, mobile layout and sign-out in the running app.
- [x] Align the three dashboard shells to the shared Drive design direction; Phase 3+ tools remain marked “Soon.”

- [x] Recreate SmartRecruit's landing, authentication and workspace pages.
- [x] Move the recruitment schema, authorization policies and private resume storage to the connected Supabase project.
- [x] Verify the build, routes, responsive UI and database structure.
- [ ] Verify live email confirmation, password recovery and application-data cross-user access (sign-in and dashboard role checks passed).
- [ ] Import existing application records, users and resume files when exports are supplied.
- [ ] Implement and verify imported-user first-login linking after identity exports are supplied.

## Phase 2
- [x] Build private CV upload, validated AI extraction with explicit consent, mandatory review and manual-entry fallback.
- [x] Build employer vacancy create/edit with structured essential/preferred requirements and verification restrictions.
- [x] Add focused validation tests and responsive interfaces aligned to the shared Drive references.
- [x] Verify real PDF/DOCX upload, AI extraction, correction, saved profile sections, vacancy drafts, publishing/closing, mobile layout, sign-out and private-data restrictions.
