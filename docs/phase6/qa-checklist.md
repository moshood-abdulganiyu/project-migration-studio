# Phase 6 QA checklist

## Core journeys

- [ ] Seeker: sign up/sign in, complete profile, upload CV, review extraction, save profile, discover/apply to a job, track application.
- [ ] Employer: sign up/sign in, remain unverified, save draft, complete verification, publish vacancy, review applicants, update status, schedule interview.
- [ ] Admin: sign in, verify/reject employer, moderate job, process report, suspend/restore eligible account, inspect audit trail.

## CV validation

- [ ] Valid PDF below 5 MB accepted.
- [ ] Valid DOCX below 5 MB accepted.
- [ ] Empty, >5 MB, unsupported extension/MIME, MIME/signature mismatch and malformed DOCX rejected.
- [ ] DOCX decompression limits enforced.
- [ ] Extraction consent required; extraction result remains a draft until user review.
- [ ] Five permitted extraction calls in a rolling hour; sixth and concurrent excess attempts rejected before AI invocation.

## Admin and audit

- [ ] Admin-only route and data access.
- [ ] User suspension/restore uses trusted operation, prevents self/last-admin suspension and creates audit event.
- [ ] Job moderation and report status transitions create audit events.
- [ ] Audit events cannot be altered by client roles.
- [ ] No CV text, secrets or tokens in logs/audit details.

## Accessibility and responsive checks

- [ ] At 375 CSS px: no horizontal overflow; controls and tables remain usable.
- [ ] Every interactive control reachable and operable by keyboard.
- [ ] Visible focus indicator and logical focus order.
- [ ] Tabs expose current state; icon-only controls have accessible names.
- [ ] Loading, empty, permission-denied, validation and network-error states announced appropriately.

## RLS matrix

Run each operation directly against Supabase as anonymous, seeker A, seeker B, employer A, employer B and admin. Include cross-tenant attempts and private storage object paths. Record the expected and observed result for each table and storage policy. A UI-only check is insufficient.

## Candidate/job ranking fixtures

The file `test-data/candidate-job-ranking-fixtures.json` contains 20 synthetic pairs and expected relative ordering across five job families. These are regression-oracle labels only. Expand each fixture with explicit requirement/profile evidence and execute against the actual Phase 4 scoring module before treating the ranking QA as passed. The supplied repository snapshot does not currently contain a matching/scoring implementation, so a passing matcher regression test cannot honestly be claimed from this snapshot.
