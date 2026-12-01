# ReelStudio Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document and `/users/{userId}/projects/{projectId}` document belongs exclusively to `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. **Identity Integrity**: On creation and update, `uid` (for `UserProfile`) and `ownerId` (for `StudioProject`) must match `request.auth.uid` and remain immutable across updates.
3. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create and update.
4. **No Shadow Fields**: `keys().hasAll(...) && keys().hasOnly(...)` on create, and `affectedKeys().hasOnly(...)` per action branch on update.
5. **Path Variable & String Bounds**: All document IDs (`userId`, `projectId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars. Every string field enforces strict `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
All 12 payloads below must evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/userA/projects/proj1`.
2. **Unverified Email Write**: `request.auth.token.email_verified == false` creating `/users/userA`.
3. **Cross-Tenant Profile Read**: `userB` reading `/users/userA` (PII email isolation).
4. **Cross-Tenant Project List**: `userB` listing `/users/userA/projects`.
5. **Identity Spoofing on Create**: `userA` creating `/users/userA/projects/proj1` with `ownerId: "userB"`.
6. **Shadow Field Injection on Create**: `userA` creating `/users/userA` with extra `isAdmin: true`.
7. **Shadow Field Injection on Update**: `userA` updating `/users/userA/projects/proj1` with extra `role: "admin"`.
8. **Immutable Field Tampering (`ownerId` / `createdAt`)**: `userA` updating `ownerId` or `createdAt` on `/users/userA/projects/proj1`.
9. **Client Timestamp Forgery**: `userA` setting `updatedAt` to a past timestamp instead of `request.time`.
10. **Path ID Poisoning**: `userA` writing to `/users/userA/projects/bad$id/..` or `>128` char ID.
11. **Value Type Poisoning**: `userA` updating `project.name` to a boolean `true` or a 500-char string (`> 120` limit).
12. **Blanket Collection Read**: Any user attempting to read `/projects` or `/users` root collection.
