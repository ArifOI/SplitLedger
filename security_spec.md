# SplitLedger Security Specification & Hardened Rules Audit

## 1. Data Invariants
1. **Owner-Isolated PII**: `users/{userId}` and `users/{userId}/alerts/{alertId}` can only be read or written by the verified authenticated user matching `userId`. No blanket `isSignedIn()` read is allowed on user profiles.
2. **Master Gate Membership**: Every subcollection under `groups/{groupId}` (`members`, `expenses`, `settlements`) MUST verify parent group existence and active membership (`request.auth.uid in get(/databases/$(database)/documents/groups/$(groupId)).data.memberUids`) on single-document `get`, `create`, `update`, and `delete`.
3. **Query Enforcer Without O(n) Reads**: Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid` (`request.auth.uid in resource.data.memberUids` or `groupMemberUids`, or `resource.data.userId == request.auth.uid`) with zero `get()` or `exists()` calls inside `allow list`.
4. **Path ID & Size Hardening**: Every document ID path variable is validated via `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars), and every string and bounded array enforces explicit `.size()` bounds.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update MUST equal `request.time` (server timestamp).
6. **Immutable Ownership & Outcome Locking**: `ownerId`, `createdBy`, `createdAt`, `groupId`, and `id` cannot be mutated after creation. Settlements are immutable (`status: 'completed'`, no update allowed).
7. **Invite-Only Group Joins**: Joining an existing group via `invites/{inviteCode}` requires verifying `exists(/databases/$(database)/documents/invites/$(inviteCode))`, and `invites` forbids `list` queries so invite codes cannot be enumerated.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Ghost Field on User Create**: `users/uid1` with `{ uid: "uid1", ..., isAdmin: true }` -> Blocked by `hasOnly(...)`.
2. **Cross-User PII Read**: Authenticated as `uid2`, `get(/users/uid1)` -> Blocked by `isOwner(userId)`.
3. **Blanket User List Scrape**: Authenticated as `uid1`, `list(/users)` -> Blocked by default deny (no `allow list` on `/users`).
4. **Unverified Email Write**: `request.auth.token.email_verified == false` attempting `create` on `/groups/g1` -> Blocked by `isVerifiedUser()`.
5. **Identity Spoofing on Group Create**: `uid1` creating `/groups/g1` with `ownerId: "uid2"` -> Blocked by `isValidGroupCreate`.
6. **ID Poisoning**: Creating `/groups/../../evil` or 1.5KB group ID -> Blocked by `isValidId(groupId)`.
7. **Client Timestamp Forgery**: Creating expense with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> Blocked by `incoming().createdAt == request.time`.
8. **Orphaned Expense Write**: Creating `/groups/nonexistent/expenses/e1` -> Blocked by `exists(/databases/$(database)/documents/groups/nonexistent)`.
9. **Non-Member Expense Injection**: `uid3` (not in `group.memberUids`) creating expense in `g1` -> Blocked by Master Gate `get(...)`.
10. **Amount Poisoning / Negative Amount**: Creating expense with `amount: -500` or `amount: "100"` -> Blocked by `is number && data.amount > 0`.
11. **Settlement Outcome Tampering**: Updating an existing settlement `/groups/g1/settlements/s1` to change `amount` or `status` -> Blocked by terminal `allow update: if false`.
12. **Invite Code Enumeration**: Running `list(/invites)` to scrape group invite tokens -> Blocked (no `allow list` on `/invites`).
