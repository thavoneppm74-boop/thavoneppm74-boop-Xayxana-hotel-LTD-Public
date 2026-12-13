// Security TDD Test Specification for Thavone Grand Hotel Firestore Rules
// Verifies the Dirty Dozen payloads against firestore.rules expectations.

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated financial ledger access',
    collection: 'transactions',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'request.auth is null',
  },
  {
    id: 2,
    name: 'Unverified email spoofing bootstrapped admin',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'request.auth.token.email_verified must be true',
  },
  {
    id: 3,
    name: 'Self-assigned admin role on user registration',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Non-admin self-registration strictly locks role == "pending"',
  },
  {
    id: 4,
    name: 'Non-admin writing to staff registry',
    collection: 'staff',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Only isAdmin() can create/update/delete /staff documents',
  },
  {
    id: 5,
    name: 'Shadow field injection on transaction create',
    collection: 'transactions',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'data.keys().hasOnly(...) rejects undeclared shadow keys',
  },
  {
    id: 6,
    name: 'Orphaned room referencing missing floor',
    collection: 'rooms',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'existsAfter(/floors/$(floorId)) enforces parent existence',
  },
  {
    id: 7,
    name: 'Orphaned booking referencing missing room',
    collection: 'bookings',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'existsAfter(/rooms/$(roomId)) enforces room existence',
  },
  {
    id: 8,
    name: 'ID poisoning with invalid characters',
    collection: 'floors',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId(floorId) rejects non-[a-zA-Z0-9_-] or >128 chars',
  },
  {
    id: 9,
    name: 'Backdated timestamp forgery on transaction',
    collection: 'transactions',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().createdAt == request.time strictly enforced',
  },
  {
    id: 10,
    name: 'Immutable createdByUid mutation on update',
    collection: 'transactions',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().createdByUid == existing().createdByUid enforced',
  },
  {
    id: 11,
    name: 'PII blanket read by unauthorized signed-in user',
    collection: 'users',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Only isOwner(userId) or isAdmin() can read /users/{userId}',
  },
  {
    id: 12,
    name: 'Staff reopening terminal checked_out booking',
    collection: 'bookings',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Terminal status checked_out/cancelled locked for non-admin',
  },
];
