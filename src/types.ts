import { Timestamp } from 'firebase/firestore';

export const ADMIN_BOOTSTRAP_EMAIL = 'benjamineadeoye@gmail.com';

export const BLUEPRINT_LIMITS = {
  MAX_EMAIL_LENGTH: 200,
  MAX_NAME_LENGTH: 120,
  MAX_COHORT_LENGTH: 80,
  MAX_TITLE_LENGTH: 160,
  MAX_DESCRIPTION_LENGTH: 2000,
  MAX_LESSON_NOTE_LENGTH: 6000,
  MAX_FILE_NAME_LENGTH: 240,
  MAX_MIME_TYPE_LENGTH: 160,
  MAX_FILE_SIZE_BYTES: 5242880, // 5 MB
  MAX_CHUNK_DATA_CHARS: 600000, // safely below 700,000 rule limit
  MAX_CHUNKS: 12,
  MAX_SHEETS: 25,
  MAX_SHEET_NAME_LENGTH: 80,
  MAX_PERSONAL_NOTE_LENGTH: 2000,
  MIN_WEEK_NUMBER: 1,
  MAX_WEEK_NUMBER: 104,
} as const;

export type UserRole = 'student' | 'admin';
export type EnrollmentStatus = 'active' | 'revoked';
export type ProgressStatus = 'not_started' | 'in_progress' | 'completed';

export interface Enrollment {
  id: string;
  email: string;
  studentName: string;
  cohort: string;
  status: EnrollmentStatus;
  enrolledBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  enrollmentId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WeekModule {
  id: string;
  weekNumber: number;
  title: string;
  description: string;
  lessonNote: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  sheetNames: string[];
  chunkCount: number;
  isPublished: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FileChunk {
  id: string;
  weekId: string;
  chunkIndex: number;
  data: string;
  createdAt?: Timestamp;
}

export interface StudentProgress {
  id: string;
  userId: string;
  weekId: string;
  status: ProgressStatus;
  downloadCount: number;
  personalNote: string;
  downloadedAt?: string;
  completedAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ParsedExcelPayload {
  fileName: string;
  fileSize: number;
  mimeType: string;
  sheetNames: string[];
  chunks: string[];
}

export interface SheetPreviewData {
  name: string;
  rows: string[][];
  totalRows: number;
  totalCols: number;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export type AccessResolution =
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'authorized'; profile: UserProfile; enrollment?: Enrollment }
  | {
      status: 'unauthorized';
      reason: 'unverified_email' | 'not_enrolled' | 'revoked';
      email: string;
      displayName: string;
    };
