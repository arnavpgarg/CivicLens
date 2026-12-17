# CivicLens Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. A `Ticket` document at `/tickets/{ticketId}` cannot be created by an unauthenticated or unverified user; `reporterUid` must strictly equal `request.auth.uid`, initial `status` must be `"Reported"`, `visibility` must be `"public"`, and `createdAt` / `updatedAt` must equal `request.time`.
2. `trackingId`, `reporterUid`, `createdAt`, `category`, `lat`, `lng`, and `imageUrl` are immutable after creation.
3. Terminal State Locking: Once `status == "Resolved"`, non-admin updates are strictly rejected.
4. `TicketEvent` documents under `/tickets/{ticketId}/events/{eventId}` require the parent `/tickets/{ticketId}` document to exist and require `actorUid == request.auth.uid`.
5. PII Isolation: User notification email addresses are never stored on `/tickets/{ticketId}` and are strictly isolated to `/users/{userId}/private/{docId}`, readable and writable only by the owning verified user (`request.auth.uid == userId`).
6. Path ID Hardening: Every document ID (`ticketId`, `eventId`, `userId`, `docId`) must match `^[a-zA-Z0-9_-]+$` and `<= 128` characters.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create**: Creating `/tickets/CL-2026-0001` with `auth: null`. -> Expected: `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Creating `/tickets/CL-2026-0002` with `email_verified: false` claiming admin email `arnavgarg833@gmail.com`. -> Expected: `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Signed-in user `uid_A` creating `/tickets/CL-2026-0003` with `reporterUid: "uid_B"`. -> Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Signed-in user creating `/tickets/CL-2026-0004` with extra ghost field `isVerifiedByCity: true`. -> Expected: `PERMISSION_DENIED`.
5. **State Shortcutting on Create**: Signed-in user creating `/tickets/CL-2026-0005` with initial `status: "Resolved"`. -> Expected: `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: Creating `/tickets/CL-2026-0006` with hardcoded past `createdAt` instead of `request.time`. -> Expected: `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/tickets/bad..id!!` or 1.5KB document ID. -> Expected: `PERMISSION_DENIED`.
8. **Value Poisoning on Update**: Updating `status` to `"InvalidStatus"` or `emailAlertMessageId` to a 5KB string. -> Expected: `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Reporter `uid_A` updating `priorityScore` or `reporterUid` during a status update. -> Expected: `PERMISSION_DENIED`.
10. **Terminal State Mutation**: Non-admin user attempting to change `status` on a ticket already marked `"Resolved"`. -> Expected: `PERMISSION_DENIED`.
11. **Cross-User PII Read**: User `uid_B` reading `/users/uid_A/private/notifications`. -> Expected: `PERMISSION_DENIED`.
12. **Orphaned Subcollection Event**: Creating `/tickets/nonexistent_ticket/events/ev1` when parent ticket does not exist. -> Expected: `PERMISSION_DENIED`.
