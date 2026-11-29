# Security Specification — Wasel Chat (Firestore)

## 1. Data Invariants
1. Every document write and read requires an authenticated, email-verified Firebase Auth session (`request.auth != null && request.auth.token.email_verified == true`).
2. A user profile `/users/{userId}` can only be created or modified by its owner (`userId == request.auth.uid`), and its `code` is permanently reserved via atomic batch creation of `/codeIndex/{code}`.
3. A `/codeIndex/{code}` lookup is strictly single-document `get` by exact 5-digit code (`allow list: if false`), immutable once created, and contains zero PII.
4. A `/friendRequests/{requestId}` can only be created by `fromUid == request.auth.uid` targeting an existing user `toUid != request.auth.uid` who is not already a friend. Only `toUid` can transition `status` from `pending` to `accepted` or `declined`, and once transitioned, the terminal state is locked. Accepting requires atomic creation of `/friendships/{friendshipId}`.
5. A `/friendships/{friendshipId}` can only be created atomically alongside an `accepted` `/friendRequests/{requestId}` approved by `toUid == request.auth.uid`.
6. Messages under `/friendships/{friendshipId}/messages/{messageId}` can only be read, listed, or sent by the two verified participants of that friendship. Only `receiverUid` can update `readAt` from `null` to `request.time`.

## 2. Adversarial Payloads Blocked
1. Unauthenticated read/write to any collection -> `PERMISSION_DENIED`.
2. Shadow field injection (`isAdmin: true`) on `users`, `codeIndex`, `friendRequests`, `friendships`, or `messages` -> `PERMISSION_DENIED` (`hasOnly` enforced).
3. Identity spoofing (`fromUid != request.auth.uid` or `senderUid != request.auth.uid`) -> `PERMISSION_DENIED`.
4. Blanket listing of `/users`, `/codeIndex`, or `/users/{uid}/credentials` -> `PERMISSION_DENIED`.
5. Non-5-digit code injection in `/codeIndex/{code}` -> `PERMISSION_DENIED`.
6. Self-friend-request (`fromUid == toUid`) -> `PERMISSION_DENIED`.
7. Sender accepting their own friend request (`toUid != request.auth.uid`) -> `PERMISSION_DENIED`.
8. Mutating a terminal `accepted` or `declined` friend request -> `PERMISSION_DENIED`.
9. Accepting a friend request without atomically creating the `friendships` doc -> `PERMISSION_DENIED`.
10. Forging a `friendships` doc without an accepted `friendRequests` doc -> `PERMISSION_DENIED`.
11. Sending a chat message as a non-member of the friendship -> `PERMISSION_DENIED`.
12. Oversized payload (`text.size() > 2000` or `id.size() > 260`) -> `PERMISSION_DENIED`.
