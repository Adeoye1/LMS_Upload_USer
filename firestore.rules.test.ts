/**
 * Security Rule Verification Harness for Business Spreadsheet Lab
 * Verifies all "Dirty Dozen" adversarial payloads against DRAFT_firestore.rules / firestore.rules.
 * Designed for @firebase/rules-unit-testing when running against the Firestore Emulator.
 */
import assert from 'node:assert/strict';

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unenrolled student reading weeks',
    collectionPath: '/weeks/week_01',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Student self-assigning admin role on user profile creation',
    collectionPath: '/users/student_uid_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'student_uid_1',
      email: 'student@example.edu',
      displayName: 'Student One',
      role: 'admin',
    },
  },
  {
    id: 3,
    name: 'Unverified email spoofing admin account',
    collectionPath: '/weeks/week_01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      weekNumber: 1,
      title: 'Spoofed Week',
    },
  },
  {
    id: 4,
    name: 'Shadow field injection on enrollment document',
    collectionPath: '/enrollments/enr_shadow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      email: 'student@example.edu',
      studentName: 'Test',
      cohort: 'Fall 2026',
      status: 'active',
      enrolledBy: 'admin_uid',
      isSuperUser: true,
    },
  },
  {
    id: 5,
    name: 'Cross-user PII scraping via /users list',
    collectionPath: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Enrolled student reading unpublished draft week chunks',
    collectionPath: '/weeks/draft_week/chunks/chunk_0',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Revoked student accessing published week',
    collectionPath: '/weeks/week_01',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Enrolled student modifying week lesson note',
    collectionPath: '/weeks/week_01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      lessonNote: 'Unauthorized edit',
    },
  },
  {
    id: 9,
    name: 'ID poisoning with invalid characters',
    collectionPath: '/weeks/bad$id_poison',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client timestamp forgery bypassing request.time',
    collectionPath: '/users/student_uid_1/progress/week_01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      userId: 'student_uid_1',
      weekId: 'week_01',
      status: 'in_progress',
      downloadCount: 1,
      personalNote: '',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 11,
    name: 'Orphaned progress write for non-existent weekId',
    collectionPath: '/users/student_uid_1/progress/missing_week_99',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Value poisoning on student progress personalNote (> 2000 chars)',
    collectionPath: '/users/student_uid_1/progress/week_01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      personalNote: 'x'.repeat(2500),
      status: 'completed',
    },
  },
];

assert.equal(DIRTY_DOZEN_SCENARIOS.length, 12, 'Must define all 12 Dirty Dozen adversarial scenarios.');
