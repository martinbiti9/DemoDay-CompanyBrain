# Security Specification — Company Brain (Leads & Persisted Game Sessions)

## 1. Data Invariants

### Collection `/leads/{userId}`
1. A lead document at `/leads/{userId}` can ONLY be created, read, or updated by the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true` (admin read allowed only for verified admin email).
2. No unauthenticated user or other authenticated user can read (`get` or `list`) PII inside `/leads/{userId}`.
3. `uid`, `authEmail`, `authProviderDomain`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` MUST equal `request.time`.
4. `corporateEmail` and `corporateDomain` MUST match a valid email/domain syntax and MUST NOT belong to any public consumer email provider (`gmail.com`, `hotmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`, `uol.com.br`, `bol.com.br`, `terra.com.br`, `proton.me`, etc.).
5. No shadow/ghost fields (`isAdmin`, `roleOverride`, `isVerified`, etc.) are allowed via strict `hasAll` + `hasOnly` and `affectedKeys().hasOnly(...)` guards.
6. Every string field enforces strict `.size()` bounds and `{userId}` enforces `isValidId(userId)`.

### Collection `/games/{gameId}`
7. A persisted game session at `/games/{gameId}` contains the mediator's room credentials (`ownerKey`), email (`ownerEmail`), and full business-game state; it can ONLY be created, read (`get`/`list`), updated, or deleted by its verified owner (`existing().ownerUid == request.auth.uid`) or verified admin (`isAdmin()`).
8. `id`, `ownerUid`, `ownerEmail`, `ownerKey`, `createdAt`, and `createdAtMs` are immutable after creation. On `create`, `ownerUid == request.auth.uid`, `ownerEmail.lower() == request.auth.token.email.lower()`, `createdAt == request.time`, and `updatedAt == request.time`. On `update`, `updatedAt == request.time`.
9. Terminal State Locking: once `existing().status == 'ended'`, non-admin updates are strictly rejected so finalized game results remain tamper-proof for viewing and reporting.
10. Storage Secrets Isolation: raw OAuth / GitHub tokens are NEVER stored in `/games/{gameId}`; only non-secret metadata (`provider`, `account`, `root`, `config`) is persisted.
11. Strict Volumetric & Type Guarding: every string has explicit `.size()` bounds, every map has `.size()` bounds, every list (`orders`, `snapshots`, `learnings`, `timeline`, `teamDecisions`, `filesSummary`) has strict `.size()` bounds and element type verification (`size() == 0 || list[0] is map`), and `{gameId}` enforces `isValidId(gameId)`.
12. Secure List Queries: `allow list` explicitly evaluates `existing().ownerUid == request.auth.uid || isAdmin()`, preventing unauthorized query scraping even if the client is bypassed.

## 2. The Dirty Dozen Adversarial Payloads (All MUST fail with PERMISSION_DENIED)
1. **Unauthenticated Create (`/leads/u1` or `/games/g1`)**: Request with `request.auth == null`.
2. **Unverified Email Write**: Write to `/leads/u1` or `/games/g1` with `email_verified: false`.
3. **Identity Spoofing (Cross-UID Write)**: User `u1` creates `/games/g1` setting `ownerUid: "u2"` or `/leads/u2` setting `uid: "u2"`.
4. **Auth Email Spoofing**: User with `auth.token.email == "a@corp.com"` writes `ownerEmail: "ceo@other.com"` or `authEmail: "ceo@other.com"`.
5. **Public Domain Bypass (`@gmail.com` / `@hotmail.com`)**: Write lead with `corporateEmail: "user@gmail.com"`.
6. **Shadow Field Injection**: Include extra key `isAdmin: true` or `githubToken: "ghp_secret"` on create or update of `/games/g1` or `/leads/u1`.
7. **Client-Forged Timestamp**: Set `createdAt` or `updatedAt` to a client timestamp instead of `request.time`.
8. **Immutable Field Mutation**: Update `ownerUid`, `ownerKey`, `ownerEmail`, `id`, or `createdAt` on an existing `/games/g1` document.
9. **Terminal State Bypass**: Non-admin owner attempts to mutate KPIs, orders, or status on a `/games/g1` document whose `existing().status == 'ended'`.
10. **Value & Array Poisoning**: Write invalid `status: "hacked"`, `stageIndex: 999`, `orders` with > 80 items, or `orders: ["not-a-map"]` to `/games/g1`.
11. **Resource Exhaustion (Oversized ID / String)**: Write `/games/` with `gameId` > 128 chars or invalid characters (`../evil`), or `name` > 80 chars.
12. **Blanket Read / Query Scrape**: Non-admin user `u1` calls `get` on `/games/g_of_u2`, `get` on `/leads/u2`, or `list` on `/games` without scoping to `ownerUid == u1`.
