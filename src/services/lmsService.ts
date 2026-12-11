import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  BLUEPRINT_LIMITS,
  OperationType,
  type AccessResolution,
  type Enrollment,
  type EnrollmentStatus,
  type FileChunk,
  type ParsedExcelPayload,
  type ProgressStatus,
  type StudentProgress,
  type UserProfile,
  type WeekModule,
} from '../types';

function makeSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${randomPart}`;
}

export async function resolveUserAccess(firebaseUser: User): Promise<AccessResolution> {
  if (!firebaseUser.email || !firebaseUser.emailVerified) {
    return {
      status: 'unauthorized',
      reason: 'unverified_email',
      email: firebaseUser.email ?? '',
      displayName: firebaseUser.displayName ?? 'User',
    };
  }

  const emailLower = firebaseUser.email.trim().toLowerCase();
  const displayName = (firebaseUser.displayName?.trim() || emailLower.split('@')[0]).slice(
    0,
    BLUEPRINT_LIMITS.MAX_NAME_LENGTH
  );
  const photoURL = firebaseUser.photoURL?.slice(0, 500);

  let isUserAdmin = emailLower === ADMIN_BOOTSTRAP_EMAIL;
  if (!isUserAdmin) {
    const adminPath = `admins/${firebaseUser.uid}`;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
      isUserAdmin = adminSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, adminPath);
    }
  }

  const userPath = `users/${firebaseUser.uid}`;

  if (isUserAdmin) {
    let existingProfile: UserProfile | null = null;
    try {
      const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (userSnap.exists()) {
        existingProfile = userSnap.data() as UserProfile;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (!existingProfile) {
      try {
        await setDoc(doc(db, 'users', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: emailLower,
          displayName,
          ...(photoURL ? { photoURL } : {}),
          role: 'admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const freshSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        existingProfile = freshSnap.data() as UserProfile;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }

    return {
      status: 'authorized',
      profile: existingProfile,
    };
  }

  // Non-admin: verify active enrollment matching email
  const enrollmentsPath = 'enrollments';
  let matchingEnrollments: Enrollment[] = [];
  try {
    const q = query(
      collection(db, enrollmentsPath),
      where('email', '==', emailLower),
      limit(5)
    );
    const snap = await getDocs(q);
    matchingEnrollments = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Enrollment, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, enrollmentsPath);
  }

  if (matchingEnrollments.length === 0) {
    return {
      status: 'unauthorized',
      reason: 'not_enrolled',
      email: emailLower,
      displayName,
    };
  }

  const activeEnrollment = matchingEnrollments.find((e) => e.status === 'active');
  if (!activeEnrollment) {
    return {
      status: 'unauthorized',
      reason: 'revoked',
      email: emailLower,
      displayName,
    };
  }

  let studentProfile: UserProfile | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
    if (snap.exists()) {
      studentProfile = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!studentProfile) {
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid), {
        uid: firebaseUser.uid,
        email: emailLower,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role: 'student',
        enrollmentId: activeEnrollment.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const freshSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
      studentProfile = freshSnap.data() as UserProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else if (
    studentProfile.enrollmentId !== activeEnrollment.id ||
    studentProfile.displayName !== displayName
  ) {
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        enrollmentId: activeEnrollment.id,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
      studentProfile = {
        ...studentProfile,
        enrollmentId: activeEnrollment.id,
        displayName,
        ...(photoURL ? { photoURL } : {}),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  return {
    status: 'authorized',
    profile: studentProfile,
    enrollment: activeEnrollment,
  };
}

export async function fetchWeeks(includeDrafts: boolean): Promise<WeekModule[]> {
  const weeksPath = 'weeks';
  try {
    const q = includeDrafts
      ? query(collection(db, weeksPath), limit(100))
      : query(collection(db, weeksPath), where('isPublished', '==', true), limit(60));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<WeekModule, 'id'>),
    }));
    return items.sort((a, b) => a.weekNumber - b.weekNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, weeksPath);
  }
}

export async function fetchWeekChunks(weekId: string): Promise<FileChunk[]> {
  const chunksPath = `weeks/${weekId}/chunks`;
  try {
    const snap = await getDocs(query(collection(db, chunksPath), limit(20)));
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FileChunk, 'id'>),
      }))
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export interface SaveWeekInput {
  existingWeek?: WeekModule;
  weekNumber: number;
  title: string;
  description: string;
  lessonNote: string;
  isPublished: boolean;
  parsedFile?: ParsedExcelPayload;
  adminUid: string;
}

export async function saveWeekModule(input: SaveWeekInput): Promise<WeekModule> {
  const weekNumber = Math.trunc(input.weekNumber);
  if (
    !Number.isInteger(weekNumber) ||
    weekNumber < BLUEPRINT_LIMITS.MIN_WEEK_NUMBER ||
    weekNumber > BLUEPRINT_LIMITS.MAX_WEEK_NUMBER
  ) {
    throw new Error(
      `Week number must be between ${BLUEPRINT_LIMITS.MIN_WEEK_NUMBER} and ${BLUEPRINT_LIMITS.MAX_WEEK_NUMBER}.`
    );
  }

  const title = input.title.trim().slice(0, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH);
  const description = input.description.trim().slice(0, BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH);
  const lessonNote = input.lessonNote.trim().slice(0, BLUEPRINT_LIMITS.MAX_LESSON_NOTE_LENGTH);

  if (title.length < 2) throw new Error('Title must be at least 2 characters.');
  if (description.length < 2) throw new Error('Description must be at least 2 characters.');

  if (!input.existingWeek && !input.parsedFile) {
    throw new Error('Please attach an Excel workbook before saving a new week.');
  }

  const weekId =
    input.existingWeek?.id ?? makeSafeId(`week_${String(weekNumber).padStart(2, '0')}`);
  const weekPath = `weeks/${weekId}`;

  const fileName = input.parsedFile
    ? input.parsedFile.fileName
    : input.existingWeek!.fileName;
  const fileSize = input.parsedFile
    ? input.parsedFile.fileSize
    : input.existingWeek!.fileSize;
  const mimeType = input.parsedFile
    ? input.parsedFile.mimeType
    : input.existingWeek!.mimeType;
  const sheetNames = input.parsedFile
    ? input.parsedFile.sheetNames
    : input.existingWeek!.sheetNames;
  const chunkCount = input.parsedFile
    ? input.parsedFile.chunks.length
    : input.existingWeek!.chunkCount;

  if (!input.existingWeek) {
    // Create week document first so chunk subcollection rules pass exists() check
    try {
      await setDoc(doc(db, 'weeks', weekId), {
        weekNumber,
        title,
        description,
        lessonNote,
        fileName,
        fileSize,
        mimeType,
        sheetNames,
        chunkCount,
        isPublished: input.isPublished,
        createdBy: input.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, weekPath);
    }

    if (input.parsedFile) {
      const chunksPath = `weeks/${weekId}/chunks`;
      try {
        const batch = writeBatch(db);
        input.parsedFile.chunks.forEach((chunkData, idx) => {
          const chunkId = `chunk_${String(idx).padStart(2, '0')}`;
          batch.set(doc(db, 'weeks', weekId, 'chunks', chunkId), {
            weekId,
            chunkIndex: idx,
            data: chunkData,
            createdAt: serverTimestamp(),
          });
        });
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, chunksPath);
      }
    }
  } else {
    // If replacing file, update chunks cleanly
    if (input.parsedFile) {
      const existingChunks = await fetchWeekChunks(weekId);
      const chunksPath = `weeks/${weekId}/chunks`;
      try {
        const batch = writeBatch(db);
        input.parsedFile.chunks.forEach((chunkData, idx) => {
          const chunkId = `chunk_${String(idx).padStart(2, '0')}`;
          batch.set(doc(db, 'weeks', weekId, 'chunks', chunkId), {
            weekId,
            chunkIndex: idx,
            data: chunkData,
            createdAt: serverTimestamp(),
          });
        });
        existingChunks.forEach((oldChunk) => {
          if (oldChunk.chunkIndex >= input.parsedFile!.chunks.length) {
            batch.delete(doc(db, 'weeks', weekId, 'chunks', oldChunk.id));
          }
        });
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, chunksPath);
      }
    }

    try {
      await updateDoc(doc(db, 'weeks', weekId), {
        weekNumber,
        title,
        description,
        lessonNote,
        fileName,
        fileSize,
        mimeType,
        sheetNames,
        chunkCount,
        isPublished: input.isPublished,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, weekPath);
    }
  }

  try {
    const snap = await getDoc(doc(db, 'weeks', weekId));
    return {
      id: snap.id,
      ...(snap.data() as Omit<WeekModule, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, weekPath);
  }
}

export async function toggleWeekPublish(week: WeekModule): Promise<WeekModule> {
  const weekPath = `weeks/${week.id}`;
  try {
    await updateDoc(doc(db, 'weeks', week.id), {
      isPublished: !week.isPublished,
      updatedAt: serverTimestamp(),
    });
    return { ...week, isPublished: !week.isPublished };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, weekPath);
  }
}

export async function deleteWeekModule(weekId: string): Promise<void> {
  const chunks = await fetchWeekChunks(weekId);
  const chunksPath = `weeks/${weekId}/chunks`;
  if (chunks.length > 0) {
    try {
      const batch = writeBatch(db);
      chunks.forEach((c) => {
        batch.delete(doc(db, 'weeks', weekId, 'chunks', c.id));
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }
  }

  const weekPath = `weeks/${weekId}`;
  try {
    await deleteDoc(doc(db, 'weeks', weekId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, weekPath);
  }
}

export async function fetchUserProgress(userId: string): Promise<Record<string, StudentProgress>> {
  const progressPath = `users/${userId}/progress`;
  try {
    const snap = await getDocs(query(collection(db, progressPath), limit(100)));
    const map: Record<string, StudentProgress> = {};
    snap.docs.forEach((d) => {
      map[d.id] = {
        id: d.id,
        ...(d.data() as Omit<StudentProgress, 'id'>),
      };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, progressPath);
  }
}

export async function recordWeekDownload(
  userId: string,
  weekId: string,
  existing?: StudentProgress
): Promise<StudentProgress> {
  const path = `users/${userId}/progress/${weekId}`;
  const nowIso = new Date().toISOString();

  if (!existing) {
    try {
      await setDoc(doc(db, 'users', userId, 'progress', weekId), {
        userId,
        weekId,
        status: 'in_progress',
        downloadCount: 1,
        personalNote: '',
        downloadedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(doc(db, 'users', userId, 'progress', weekId));
      return { id: snap.id, ...(snap.data() as Omit<StudentProgress, 'id'>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const nextStatus: ProgressStatus =
      existing.status === 'not_started' ? 'in_progress' : existing.status;
    const nextCount = Math.min(1000, existing.downloadCount + 1);
    try {
      await updateDoc(doc(db, 'users', userId, 'progress', weekId), {
        status: nextStatus,
        downloadCount: nextCount,
        downloadedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        status: nextStatus,
        downloadCount: nextCount,
        downloadedAt: nowIso,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function saveStudentProgressUpdate(
  userId: string,
  weekId: string,
  updates: { status?: ProgressStatus; personalNote?: string },
  existing?: StudentProgress
): Promise<StudentProgress> {
  const path = `users/${userId}/progress/${weekId}`;
  const nowIso = new Date().toISOString();
  const safeNote = (updates.personalNote ?? existing?.personalNote ?? '')
    .slice(0, BLUEPRINT_LIMITS.MAX_PERSONAL_NOTE_LENGTH);
  const nextStatus: ProgressStatus = updates.status ?? existing?.status ?? 'not_started';
  const completedAt =
    nextStatus === 'completed'
      ? existing?.completedAt || nowIso
      : '';

  if (!existing) {
    try {
      await setDoc(doc(db, 'users', userId, 'progress', weekId), {
        userId,
        weekId,
        status: nextStatus,
        downloadCount: 0,
        personalNote: safeNote,
        ...(completedAt ? { completedAt } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(doc(db, 'users', userId, 'progress', weekId));
      return { id: snap.id, ...(snap.data() as Omit<StudentProgress, 'id'>) };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(doc(db, 'users', userId, 'progress', weekId), {
        status: nextStatus,
        personalNote: safeNote,
        completedAt,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        status: nextStatus,
        personalNote: safeNote,
        completedAt,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

// --- Admin Roster & Enrollment Management ---
export async function fetchAllEnrollments(): Promise<Enrollment[]> {
  const path = 'enrollments';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Enrollment, 'id'>),
      }))
      .sort((a, b) => a.studentName.localeCompare(b.studentName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllStudentUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEnrollment(input: {
  email: string;
  studentName: string;
  cohort: string;
  adminUid: string;
}): Promise<Enrollment> {
  const email = input.email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH);
  const studentName = input.studentName.trim().slice(0, BLUEPRINT_LIMITS.MAX_NAME_LENGTH);
  const cohort = input.cohort.trim().slice(0, BLUEPRINT_LIMITS.MAX_COHORT_LENGTH) || 'Fall 2026';

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Enter a valid student Google email address.');
  }
  if (!studentName) {
    throw new Error('Enter the student full name.');
  }

  const enrollmentId = makeSafeId('enr');
  const path = `enrollments/${enrollmentId}`;
  try {
    await setDoc(doc(db, 'enrollments', enrollmentId), {
      email,
      studentName,
      cohort,
      status: 'active',
      enrolledBy: input.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'enrollments', enrollmentId));
    return {
      id: snap.id,
      ...(snap.data() as Omit<Enrollment, 'id'>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEnrollmentStatus(
  enrollment: Enrollment,
  status: EnrollmentStatus
): Promise<Enrollment> {
  const path = `enrollments/${enrollment.id}`;
  try {
    await updateDoc(doc(db, 'enrollments', enrollment.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    return { ...enrollment, status };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEnrollment(enrollmentId: string): Promise<void> {
  const path = `enrollments/${enrollmentId}`;
  try {
    await deleteDoc(doc(db, 'enrollments', enrollmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
