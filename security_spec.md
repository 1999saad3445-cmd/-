# Dangsaz Security Specification

## 1. Data Invariants
1. A user profile document at `/users/{userId}` can only be read (`get`), created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId`. Listing `/users` is denied to isolate PII (`email`).
2. User writes require a verified email token (`request.auth.token.email_verified == true`), and `email` must match `request.auth.token.email`.
3. Every `UserProfile` strictly enforces allowed and required keys, limits `favoriteVoiceIds` to at most 27 string IDs, and forbids client-spoofed timestamps (`createdAt`/`updatedAt == request.time`).
4. Every `HistoryEntry` under `/users/{userId}/history/{entryId}` requires the parent `/users/{userId}` document to exist, enforces `ownerId == request.auth.uid`, forbids arbitrary updates (`allow update: if false`), and bounds `text` to 1..4000 characters.
5. `allow list` on `/users/{userId}/history` explicitly validates `resource.data.ownerId == request.auth.uid`.
6. Document IDs are strictly validated against `^[a-zA-Z0-9_\-]+$` with length 1..128.

## 2. Dirty Dozen Attack Payloads (All Expected: PERMISSION_DENIED)
1. **Unauthenticated profile read**: `GET /users/userA` with `auth = null`.
2. **Cross-user profile read (PII leak)**: `GET /users/userA` as `auth = userB`.
3. **Blanket user listing**: `LIST /users` as `auth = userA`.
4. **Unverified email write**: `CREATE /users/userA` with `email_verified: false`.
5. **Email spoofing**: `CREATE /users/userA` with `email: "other@gmail.com"` when token email is `"usera@gmail.com"`.
6. **Shadow field injection**: `CREATE /users/userA` including ghost field `"role": "admin"`.
7. **Unbounded favorites array**: `UPDATE /users/userA` with `favoriteVoiceIds` containing 28 items.
8. **Immutable field tampering**: `UPDATE /users/userA` modifying `uid` or `createdAt`.
9. **Client timestamp forgery**: `CREATE /users/userA/history/h1` with `createdAt: "2020-01-01T00:00:00Z"`.
10. **Cross-user history write (Identity spoofing)**: `CREATE /users/userA/history/h1` as `auth = userB` with `ownerId: "userA"`.
11. **Oversized text poisoning**: `CREATE /users/userA/history/h1` with `text` of length 4001.
12. **History mutation tampering**: `UPDATE /users/userA/history/h1` attempting to alter `text` after creation.
