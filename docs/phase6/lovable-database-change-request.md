# Phase 6 database changes — apply through Lovable

This repository is connected to Lovable. Per `AGENTS.md`, do not hand-edit `supabase/migrations/` or `drizzle/`. Submit this request in the Lovable editor and review the generated migration before applying it.

## 1. Atomic CV extraction quota

Create a server-only quota table keyed by `user_id` and event timestamp (or an equivalent atomic bucket design). Enable RLS with no client policies. Create `consume_cv_extraction_quota(p_user_id uuid)` as a `SECURITY DEFINER` function with a fixed safe `search_path`, revoked from `PUBLIC`, `anon` and `authenticated`, and callable only by the trusted server/service context. The function must atomically count attempts in the preceding 60 minutes, permit at most five, record permitted attempts, and return `{ allowed: boolean, retry_after_seconds: integer }`. Ensure concurrent requests cannot exceed five. Do not accept a caller-supplied user ID from browser input; the server passes the authenticated `context.userId`.

The application now calls this RPC before downloading the CV or invoking the AI gateway. It fails closed if the RPC is unavailable or returns an invalid response.

## 2. Admin account management

Add a narrowly scoped server-side admin operation for suspending/unsuspending a non-admin account. It must verify `has_role(auth.uid(), 'admin'::public.app_role)` and prevent self-suspension and suspension of the last active administrator. It must update only the intended account status and write an audit event in the same transaction. Do not grant broad client UPDATE access to `profiles`.

## 3. Audit-log coverage

Add transactional audit events for: account suspension/unsuspension; company verification approval/rejection; job publish/close/moderation; report status/resolution changes; and relevant role/permission changes. Record actor, action, target type/id, timestamp and minimal before/after metadata. Never store CV contents, secrets, tokens or unnecessary personal data. Keep the audit table append-only for client roles; administrators may read it, but clients must not insert/update/delete events.

## 4. RLS verification

Use separate test identities for seeker, employer, admin and anonymous. Verify SELECT/INSERT/UPDATE/DELETE on every sensitive table and private resume storage. Include both allowed and denied cases, direct API attempts (not just UI), cross-user access, unverified-employer restrictions and hidden seeker-profile visibility. Do not weaken existing policies to make tests pass.

## 5. Migration safety

Generate a forward-only migration; do not rewrite existing migrations. Review function ownership, `SECURITY DEFINER`, fixed `search_path`, grants/revokes and transaction boundaries. Apply to a non-production environment first and verify rollback/recovery strategy.
