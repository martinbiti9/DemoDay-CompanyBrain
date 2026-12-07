# Security & Access Control Specification — The AI First Company (Company Brain)

## 1. Authentication & Roles
- **Authentication Provider**: Firebase Authentication with Google Sign-In (`GoogleAuthProvider`).
- **Strict 2-Role Model (`usuario` | `admin`)**:
  - **`usuario`**: Default role assigned to every authenticated user. May read/write their own `/leads/{uid}` profile, create/manage their own `/games/{code}` rooms (`ownerUid == request.auth.uid`), read `/appConfig/{docId}`, and append their own `/accessLogs/{logId}` entry.
  - **`admin`**: System administrator role (`martin@biti9.com.br` bootstrap admin + any email whose `/userRoles/{emailLower}` document has `role == 'admin'`). Admins can read all `/leads`, read/write `/userRoles` (except demoting `martin@biti9.com.br`), read/manage all `/games`, read/delete `/accessLogs`, and read/write `/appConfig`.

## 2. Firestore Collections & Security Invariants
- **`/leads/{uid}`**:
  - Owner (`request.auth.uid == uid`) or `isAdmin()` can read and update.
  - Immutable fields on update: `uid`, `email`, `createdAt`.
- **`/userRoles/{emailLower}`**:
  - Users can read their own role document (`request.auth.token.email.lower() == emailLower`) and self-register only as `'usuario'` (or `'admin'` if `martin@biti9.com.br`).
  - Only `isAdmin()` can promote/demote users between `'usuario'` and `'admin'`.
  - `martin@biti9.com.br` is protected against deletion or demotion in rules.
- **`/games/{roomId}`**:
  - Owner (`resource.data.ownerUid == request.auth.uid`) or `isAdmin()` can read, update, and delete.
  - The document has the exact shape saved by `public/auth.js` (`saveGame`); scenario, participant and news fields are optional.
  - Immutable fields on update: `id`, `ownerUid`, `ownerEmail`, `ownerKey`, `createdAt`.
  - Participant contacts are never stored here: only first name, roles, AI and function.
- **`/accessLogs/{logId}`**:
  - Authenticated users can create logs where `request.resource.data.uid == request.auth.uid`.
  - Logs are append-only (`allow update: if false`). Only `isAdmin()` can read or delete logs.
- **`/appConfig/{docId}`**:
  - Authenticated users can read configuration snapshots; only `isAdmin()` can create, update, or delete.
