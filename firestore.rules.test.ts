/**
 * Security TDD Specification Runner for CivicLens Firestore Rules.
 * Run against Firebase Emulator Suite (@firebase/rules-unit-testing) when emulator is active.
 */

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '01. Unauthenticated ticket create',
    auth: null,
    path: 'tickets/CL-2026-0001',
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified email admin spoof',
    auth: { uid: 'spoofUid', email: 'arnavgarg833@gmail.com', email_verified: false },
    path: 'tickets/CL-2026-0002',
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Identity spoofing reporterUid mismatch',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0003',
    payload: { reporterUid: 'userB', status: 'Reported' },
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Shadow field injection',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0004',
    payload: { reporterUid: 'userA', isVerifiedByCity: true },
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. State shortcutting on create (status Resolved)',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0005',
    payload: { reporterUid: 'userA', status: 'Resolved' },
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Client timestamp forgery',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0006',
    payload: { reporterUid: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. ID poisoning (invalid characters)',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/bad..id!!',
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Value poisoning on status update',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0001',
    payload: { status: 'InvalidStatus' },
    op: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Immutable field tampering (priorityScore)',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-0001',
    payload: { priorityScore: 100 },
    op: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Terminal state mutation after Resolved',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/CL-2026-RESOLVED',
    payload: { status: 'Reported' },
    op: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Cross-user PII read',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    path: 'users/userA/private/notifications',
    op: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Orphaned subcollection event write',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    path: 'tickets/nonexistent_ticket/events/ev1',
    op: 'create',
    expected: 'PERMISSION_DENIED',
  },
] as const;
