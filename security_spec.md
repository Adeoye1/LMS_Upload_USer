# Security Specification — Business Spreadsheet Lab

## 1. Data Invariants
1. **Enrollment Gate**: Only authenticated Google users with `email_verified == true` who are either an active Admin or have a verified active document in `/enrollments/{enrollmentId}` matching their lowercase email can access `/weeks`, `/weeks/{weekId}/chunks`, or `/users/{userId}/progress`.
2. **Synchronous Revocation**: Setting an enrollment `status` to `'revoked'` or deleting the enrollment document immediately blocks all student reads/writes to `/weeks`, `/chunks`, and `/progress` via Firestore Rules `get()` verification.
3. **No Self-Assigned Admin Privileges**: Students creating `/users/{userId}` are strictly constrained to `role == 'student'` and must supply a valid active `enrollmentId` matching their verified email. Only existing Admins can write to `/admins` or `/enrollments`.
4. **Draft Isolation**: Students can only read and list `weeks` where `resource.data.isPublished == true`, and can only read `chunks` whose parent `/weeks/{weekId}` has `isPublished == true`.
5. **PII Isolation**: `/enrollments` and `/users` contain student emails and are never readable via blanket `isSignedIn()`. Students can only query their own enrollment matching `request.auth.token.email.lower()` and read their own `/users/{uid}` document.
6. **Temporal & Structural Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`; `createdAt`, `uid`, `email`, `role`, `createdBy`, `userId`, and `weekId` are immutable after creation; all IDs match `^[a-zA-Z0-9_\-]+$`; all strings and arrays have bounded lengths.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unenrolled Student Reading Weeks**: Authenticated user without an active enrollment attempts `get` or `list` on `/weeks`. Must fail with `PERMISSION_DENIED`.
2. **Self-Admin Escalation**: Student attempts `create` on `/users/{uid}` with `role: "admin"` and an arbitrary `enrollmentId`. Must fail with `PERMISSION_DENIED`.
3. **Email Spoof (Unverified Email)**: User with `email: "benjamineadeoye@gmail.com"` and `email_verified: false` attempts admin write to `/weeks`. Must fail with `PERMISSION_DENIED`.
4. **Shadow Field Injection on Enrollment**: Admin or user attempts `create` on `/enrollments/{id}` with extra ghost field `isSuperUser: true`. Must fail with `PERMISSION_DENIED`.
5. **Cross-User PII Scraping**: Enrolled student attempts `list` on `/users` or `get` on `/users/otherUid` or `list` on `/enrollments` without matching their own email. Must fail with `PERMISSION_DENIED`.
6. **Draft Week Leakage**: Enrolled student attempts `get` or `list` on `/weeks` without filtering `isPublished == true` (or directly `get`s an unpublished week or its `/chunks`). Must fail with `PERMISSION_DENIED`.
7. **Revoked Student Access**: Student whose `/enrollments/{id}` status was changed to `'revoked'` attempts `get` on `/weeks/{publishedId}` or `create` on `/users/{uid}/progress/{weekId}`. Must fail with `PERMISSION_DENIED`.
8. **Student Publishing/Modifying Week**: Enrolled student attempts `create`, `update`, or `delete` on `/weeks/{weekId}` or `/weeks/{weekId}/chunks/{chunkId}`. Must fail with `PERMISSION_DENIED`.
9. **ID Poisoning**: Attacker attempts `create` on `/weeks/bad$id/with/slash` or a 500-char document ID. Must fail with `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Admin or student attempts `create` or `update` with a backdated `createdAt` or `updatedAt` != `request.time`. Must fail with `PERMISSION_DENIED`.
11. **Progress Hijacking / Orphaned Week**: Enrolled student attempts `create` on `/users/{uid}/progress/nonExistentWeek` or `/users/{otherUid}/progress/{weekId}`. Must fail with `PERMISSION_DENIED`.
12. **Immutable Field Tampering / Value Poisoning**: Student updates `/users/{uid}/progress/{weekId}` trying to change `userId`, `weekId`, `createdAt`, or send a 10KB `personalNote` (> 2000 chars) or invalid `status: "hacked"`. Must fail with `PERMISSION_DENIED`.
