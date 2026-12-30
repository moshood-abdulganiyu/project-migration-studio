# SmartRecruit privacy and data-retention note (Phase 6)

## Data minimisation

SmartRecruit stores account and recruitment information needed to operate the service: profile details, education and work history, skills, CV metadata and private CV files, vacancies, applications, interviews, reports, matching results, notifications and security/audit events. CV contents must not be copied into application logs, analytics events or audit metadata. Matching must not use protected or irrelevant personal characteristics; the Phase 4 fairness invariant excludes name, gender, age, photo, religion, marital status and state of origin.

## Access

- Job seekers can access their own profile and CV records.
- Employers can access applicant information only where the product workflow and RLS permit it.
- Administrators receive only the access required for moderation, support and security review.
- Anonymous users must not read private profile, application, CV, report or audit data.
- Service credentials must remain server-side and must never be shipped to the browser.

## Retention proposal requiring product-owner approval

The migrated schema does not define approved retention periods. The following is a proposal, not a claim about current automated deletion:

| Data | Proposed retention | Handling |
|---|---:|---|
| Active account/profile | While account is active | Allow correction and account closure workflow |
| CV file and extracted draft | While account is active; delete on verified account deletion unless a legal hold applies | Private storage; never log file contents |
| Applications and interview records | 24 months after the relevant recruitment process closes | Restrict access; then delete or irreversibly anonymise |
| Reports and moderation decisions | 24 months after closure | Keep minimum evidence needed for safety and dispute handling |
| Security/audit events | 12 months | Append-only; redact unnecessary personal data |
| Operational backups | 35 days rolling | Restricted access; expire automatically |

Before adoption, the data controller must approve periods against applicable Nigerian data-protection requirements, contractual obligations and any legal holds. A documented deletion/anonymisation process and backup-expiry process must be implemented before claiming these periods are enforced.

## User transparency

The privacy notice should explain purposes, categories, recipients, retention, user rights, complaint route, AI-assisted CV extraction, and that extraction output is a draft requiring user review before profile writes. Obtain explicit consent immediately before sending a CV to the AI extraction service.

## Incident and access review

Review administrator access periodically. Investigate unusual access, preserve relevant audit events, contain exposure, assess notification obligations, and document remediation. Do not include CV text, passwords, access tokens or secrets in audit details.
