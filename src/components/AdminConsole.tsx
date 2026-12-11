import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  buildSampleExcelFile,
  formatFileSize,
  parseExcelFile,
  triggerExcelDownload,
  type SampleTemplatePreset,
} from '../lib/excelUtils';
import {
  createEnrollment,
  deleteEnrollment,
  deleteWeekModule,
  fetchUserProgress,
  fetchWeekChunks,
  saveWeekModule,
  toggleWeekPublish,
  updateEnrollmentStatus,
} from '../services/lmsService';
import {
  BLUEPRINT_LIMITS,
  type Enrollment,
  type ParsedExcelPayload,
  type StudentProgress,
  type UserProfile,
  type WeekModule,
} from '../types';

interface AdminConsoleProps {
  section: 'upload' | 'roster';
  adminProfile: UserProfile;
  weeks: WeekModule[];
  enrollments: Enrollment[];
  studentUsers: UserProfile[];
  onWeeksChange: (weeks: WeekModule[]) => void;
  onEnrollmentsChange: (enrollments: Enrollment[]) => void;
  onOpenPreview: (week: WeekModule) => void;
}

export function AdminConsole({
  section,
  adminProfile,
  weeks,
  enrollments,
  studentUsers,
  onWeeksChange,
  onEnrollmentsChange,
  onOpenPreview,
}: AdminConsoleProps) {
  const nextWeekNumber = useMemo(() => {
    if (weeks.length === 0) return 1;
    const maxWeek = Math.max(...weeks.map((w) => w.weekNumber));
    return Math.min(BLUEPRINT_LIMITS.MAX_WEEK_NUMBER, maxWeek + 1);
  }, [weeks]);

  // --- Upload / Edit Week Form State ---
  const [editingWeek, setEditingWeek] = useState<WeekModule | null>(null);
  const [weekNumber, setWeekNumber] = useState<number>(nextWeekNumber);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [lessonNote, setLessonNote] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [parsedFile, setParsedFile] = useState<ParsedExcelPayload | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmittingWeek, setIsSubmittingWeek] = useState(false);
  const [weekFormError, setWeekFormError] = useState<string | null>(null);
  const [weekFormSuccess, setWeekFormSuccess] = useState<string | null>(null);
  const [confirmDeleteWeekId, setConfirmDeleteWeekId] = useState<string | null>(null);
  const [busyWeekId, setBusyWeekId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Roster & Enrollment State ---
  const [studentName, setStudentName] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [cohort, setCohort] = useState('Fall 2026');
  const [rosterSearch, setRosterSearch] = useState('');
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [rosterSuccess, setRosterSuccess] = useState<string | null>(null);
  const [confirmDeleteEnrollmentId, setConfirmDeleteEnrollmentId] = useState<string | null>(null);
  const [busyEnrollmentId, setBusyEnrollmentId] = useState<string | null>(null);

  // --- Inspect Student Progress State ---
  const [inspectingStudent, setInspectingStudent] = useState<{
    enrollment: Enrollment;
    user: UserProfile;
    progress: Record<string, StudentProgress>;
  } | null>(null);
  const [loadingStudentProgress, setLoadingStudentProgress] = useState(false);

  const resetForm = (targetWeekNum?: number) => {
    setEditingWeek(null);
    setWeekNumber(targetWeekNum ?? nextWeekNumber);
    setTitle('');
    setDescription('');
    setLessonNote('');
    setIsPublished(true);
    setParsedFile(null);
    setWeekFormError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLoadForEdit = (week: WeekModule) => {
    setEditingWeek(week);
    setWeekNumber(week.weekNumber);
    setTitle(week.title);
    setDescription(week.description);
    setLessonNote(week.lessonNote);
    setIsPublished(week.isPublished);
    setParsedFile(null);
    setWeekFormError(null);
    setWeekFormSuccess(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectedFile = async (file: File) => {
    setWeekFormError(null);
    try {
      const payload = await parseExcelFile(file);
      setParsedFile(payload);
    } catch (err) {
      setWeekFormError(err instanceof Error ? err.message : 'Unable to parse Excel file.');
    }
  };

  const handleApplySampleTemplate = async (preset: SampleTemplatePreset) => {
    setWeekFormError(null);
    const sample = buildSampleExcelFile(preset);
    const payload = await parseExcelFile(sample.file);
    setParsedFile(payload);
    if (!title.trim()) setTitle(sample.suggestedTitle);
    if (!description.trim()) setDescription(sample.suggestedDescription);
    if (!lessonNote.trim()) setLessonNote(sample.suggestedNote);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleSelectedFile(dropped);
    }
  };

  const handleWeekSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeekFormError(null);
    setWeekFormSuccess(null);
    setIsSubmittingWeek(true);

    try {
      const saved = await saveWeekModule({
        existingWeek: editingWeek ?? undefined,
        weekNumber,
        title,
        description,
        lessonNote,
        isPublished,
        parsedFile: parsedFile ?? undefined,
        adminUid: adminProfile.uid,
      });

      const updatedList = editingWeek
        ? weeks.map((w) => (w.id === saved.id ? saved : w))
        : [...weeks, saved];
      updatedList.sort((a, b) => a.weekNumber - b.weekNumber);
      onWeeksChange(updatedList);

      const actionWord = editingWeek ? 'updated' : 'published';
      setWeekFormSuccess(
        `Week ${String(saved.weekNumber).padStart(2, '0')} (${saved.title}) ${actionWord}.`
      );
      resetForm(
        editingWeek
          ? Math.min(BLUEPRINT_LIMITS.MAX_WEEK_NUMBER, Math.max(...updatedList.map((w) => w.weekNumber)) + 1)
          : Math.min(BLUEPRINT_LIMITS.MAX_WEEK_NUMBER, saved.weekNumber + 1)
      );
    } catch (err) {
      setWeekFormError(err instanceof Error ? err.message : 'Could not save weekly module.');
    } finally {
      setIsSubmittingWeek(false);
    }
  };

  const handleTogglePublish = async (week: WeekModule) => {
    setBusyWeekId(week.id);
    try {
      const updated = await toggleWeekPublish(week);
      onWeeksChange(weeks.map((w) => (w.id === updated.id ? updated : w)));
    } finally {
      setBusyWeekId(null);
    }
  };

  const handleDeleteWeek = async (weekId: string) => {
    setBusyWeekId(weekId);
    try {
      await deleteWeekModule(weekId);
      onWeeksChange(weeks.filter((w) => w.id !== weekId));
      if (editingWeek?.id === weekId) resetForm();
      setConfirmDeleteWeekId(null);
    } finally {
      setBusyWeekId(null);
    }
  };

  const handleAdminDownload = async (week: WeekModule) => {
    setBusyWeekId(week.id);
    try {
      const chunks = await fetchWeekChunks(week.id);
      if (chunks.length > 0) {
        triggerExcelDownload(chunks, week.fileName, week.mimeType);
      }
    } finally {
      setBusyWeekId(null);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setRosterError(null);
    setRosterSuccess(null);

    const normalized = studentEmail.trim().toLowerCase();
    if (enrollments.some((enr) => enr.email === normalized)) {
      setRosterError(`${normalized} is already on the enrollment roster.`);
      return;
    }

    setIsAddingStudent(true);
    try {
      const created = await createEnrollment({
        email: normalized,
        studentName,
        cohort,
        adminUid: adminProfile.uid,
      });
      onEnrollmentsChange(
        [...enrollments, created].sort((a, b) => a.studentName.localeCompare(b.studentName))
      );
      setStudentName('');
      setStudentEmail('');
      setRosterSuccess(`Enrolled ${created.studentName} (${created.email}).`);
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Could not enroll student.');
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleToggleEnrollment = async (enrollment: Enrollment) => {
    setBusyEnrollmentId(enrollment.id);
    try {
      const nextStatus = enrollment.status === 'active' ? 'revoked' : 'active';
      const updated = await updateEnrollmentStatus(enrollment, nextStatus);
      onEnrollmentsChange(enrollments.map((e) => (e.id === updated.id ? updated : e)));
    } finally {
      setBusyEnrollmentId(null);
    }
  };

  const handleRemoveEnrollment = async (enrollmentId: string) => {
    setBusyEnrollmentId(enrollmentId);
    try {
      await deleteEnrollment(enrollmentId);
      onEnrollmentsChange(enrollments.filter((e) => e.id !== enrollmentId));
      setConfirmDeleteEnrollmentId(null);
    } finally {
      setBusyEnrollmentId(null);
    }
  };

  const handleInspectStudent = async (enrollment: Enrollment, user: UserProfile) => {
    setLoadingStudentProgress(true);
    try {
      const progress = await fetchUserProgress(user.uid);
      setInspectingStudent({ enrollment, user, progress });
    } finally {
      setLoadingStudentProgress(false);
    }
  };

  const userByEmail = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    studentUsers.forEach((u) => {
      map[u.email.toLowerCase()] = u;
    });
    return map;
  }, [studentUsers]);

  const filteredEnrollments = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return enrollments;
    return enrollments.filter(
      (e) =>
        e.studentName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.cohort.toLowerCase().includes(q)
    );
  }, [enrollments, rosterSearch]);

  if (section === 'roster') {
    const activeCount = enrollments.filter((e) => e.status === 'active').length;
    const signedInCount = enrollments.filter((e) => Boolean(userByEmail[e.email])).length;

    return (
      <div className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Google Sign-In Access Control
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
              Student Roster &amp; Enrollment
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-8">
            <div>
              <div className="text-xs text-slate-500">Total Roster</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {enrollments.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active Access</div>
              <div className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-0.5">
                {activeCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Activated</div>
              <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
                {signedInCount}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Enroll Student Form */}
          <form
            onSubmit={handleAddStudent}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Enroll Student
              </h2>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Only Google accounts listed here as Active can access released weeks and download
              Excel templates.
            </p>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="enroll-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="enroll-name"
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.MAX_NAME_LENGTH}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Maya Lin"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="enroll-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Google Email Address
                </label>
                <input
                  id="enroll-email"
                  type="email"
                  required
                  maxLength={BLUEPRINT_LIMITS.MAX_EMAIL_LENGTH}
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="maya.lin@gmail.com"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700 font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="enroll-cohort"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Cohort
                </label>
                <input
                  id="enroll-cohort"
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.MAX_COHORT_LENGTH}
                  value={cohort}
                  onChange={(e) => setCohort(e.target.value)}
                  placeholder="Fall 2026"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            {rosterError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {rosterError}
              </p>
            )}
            {rosterSuccess && (
              <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                {rosterSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={isAddingStudent}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAddingStudent ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enrolling...
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  Add to Roster
                </>
              )}
            </button>
          </form>

          {/* Roster List */}
          <div className="lg:col-span-8 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search students by name, email, or cohort..."
                aria-label="Search enrolled students"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {filteredEnrollments.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {enrollments.length === 0
                    ? 'No students enrolled yet. Add a student Google email on the left to grant course access.'
                    : 'No students match your search query.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-3.5 px-5">Student</th>
                        <th className="py-3.5 px-5">Cohort</th>
                        <th className="py-3.5 px-5">Access</th>
                        <th className="py-3.5 px-5">Account</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredEnrollments.map((enr) => {
                        const linkedUser = userByEmail[enr.email.toLowerCase()];
                        const isBusy = busyEnrollmentId === enr.id;
                        return (
                          <tr key={enr.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-5">
                              <div className="font-medium text-slate-900">
                                {enr.studentName}
                              </div>
                              <div className="font-mono text-xs text-slate-500">
                                {enr.email}
                              </div>
                            </td>
                            <td className="py-3.5 px-5 text-xs text-slate-600 whitespace-nowrap">
                              {enr.cohort}
                            </td>
                            <td className="py-3.5 px-5 whitespace-nowrap">
                              {enr.status === 'active' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Active
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700">
                                  <UserX className="w-3.5 h-3.5" />
                                  Revoked
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-5 text-xs text-slate-500 whitespace-nowrap">
                              {linkedUser ? 'Signed in' : 'Invited'}
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {linkedUser && (
                                  <button
                                    type="button"
                                    onClick={() => handleInspectStudent(enr, linkedUser)}
                                    disabled={loadingStudentProgress}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                                  >
                                    Progress
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleEnrollment(enr)}
                                  disabled={isBusy}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  {enr.status === 'active' ? 'Revoke' : 'Restore'}
                                </button>
                                {confirmDeleteEnrollmentId === enr.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveEnrollment(enr.id)}
                                      disabled={isBusy}
                                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEnrollmentId(null)}
                                      className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                                      aria-label="Cancel removal"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEnrollmentId(enr.id)}
                                    aria-label={`Remove ${enr.studentName}`}
                                    className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {inspectingStudent && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {inspectingStudent.enrollment.studentName} — Weekly Progress
                    </h3>
                    <div className="font-mono text-xs text-slate-500">
                      {inspectingStudent.enrollment.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectingStudent(null)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
                    aria-label="Close student progress"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="divide-y divide-slate-200">
                  {weeks.map((w) => {
                    const p = inspectingStudent.progress[w.id];
                    return (
                      <div
                        key={w.id}
                        className="py-2.5 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-xs text-slate-500 mr-2 tabular-nums">
                            W{String(w.weekNumber).padStart(2, '0')}
                          </span>
                          <span className="font-medium text-slate-900">{w.title}</span>
                        </div>
                        <div className="flex items-center gap-4 text-xs shrink-0 tabular-nums">
                          <span className="font-mono text-slate-500">
                            {p?.downloadCount ?? 0} downloads
                          </span>
                          <span
                            className={
                              p?.status === 'completed'
                                ? 'text-emerald-700 font-semibold'
                                : p?.status === 'in_progress'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-400'
                            }
                          >
                            {p?.status === 'completed'
                              ? 'Completed'
                              : p?.status === 'in_progress'
                              ? 'In Progress'
                              : 'Not Started'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Section: Admin Upload & Curriculum Publisher ---
  const publishedCount = weeks.filter((w) => w.isPublished).length;
  const draftCount = weeks.length - publishedCount;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Instructor Delivery Console
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            Weekly Template Delivery &amp; Notes
          </h1>
        </div>
        <div className="grid grid-cols-3 gap-8">
          <div>
            <div className="text-xs text-slate-500">Total Weeks</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {weeks.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Published</div>
            <div className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-0.5">
              {publishedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Drafts</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {draftCount}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Upload & Lesson Note Panel */}
        <form
          onSubmit={handleWeekSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingWeek
                ? `Edit Week ${String(editingWeek.weekNumber).padStart(2, '0')}`
                : 'Post Weekly Excel Template'}
            </h2>
            {editingWeek && (
              <button
                type="button"
                onClick={() => resetForm()}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-1">
              <label
                htmlFor="week-number"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Week #
              </label>
              <input
                id="week-number"
                type="number"
                min={BLUEPRINT_LIMITS.MIN_WEEK_NUMBER}
                max={BLUEPRINT_LIMITS.MAX_WEEK_NUMBER}
                required
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="week-title"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Module Title
              </label>
              <input
                id="week-title"
                type="text"
                required
                minLength={2}
                maxLength={BLUEPRINT_LIMITS.MAX_TITLE_LENGTH}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Three-Statement Operating Forecast"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="week-description"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Description
            </label>
            <textarea
              id="week-description"
              rows={2}
              required
              minLength={2}
              maxLength={BLUEPRINT_LIMITS.MAX_DESCRIPTION_LENGTH}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objectives and deliverables for this week's Excel template..."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700 resize-y"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="week-lesson-note"
                className="block text-xs font-medium text-slate-700"
              >
                Weekly Lesson Note
              </label>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {lessonNote.length}/{BLUEPRINT_LIMITS.MAX_LESSON_NOTE_LENGTH}
              </span>
            </div>
            <textarea
              id="week-lesson-note"
              rows={4}
              maxLength={BLUEPRINT_LIMITS.MAX_LESSON_NOTE_LENGTH}
              value={lessonNote}
              onChange={(e) => setLessonNote(e.target.value)}
              placeholder="Write a short lesson note explaining key formulas, modeling conventions, or common pitfalls to watch for..."
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 resize-y"
            />
          </div>

          {/* Excel File Dropzone */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Excel Workbook (.xlsx, .xls, .xlsm, .csv)
              </span>
              {!editingWeek && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleApplySampleTemplate('three_statement')}
                    className="text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                  >
                    Load Sample .xlsx
                  </button>
                </div>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-emerald-700 bg-emerald-50/60'
                  : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.xlsm,.xlsb,.csv"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleSelectedFile(chosen);
                }}
              />
              {parsedFile ? (
                <div className="space-y-1">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-700 mx-auto" />
                  <div className="font-mono text-xs font-semibold text-slate-900">
                    {parsedFile.fileName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatFileSize(parsedFile.fileSize)} · {parsedFile.sheetNames.length}{' '}
                    {parsedFile.sheetNames.length === 1 ? 'sheet' : 'sheets'} (
                    {parsedFile.sheetNames.join(', ')})
                  </div>
                  <div className="text-xs text-emerald-700 pt-1">
                    Click or drop a file to replace
                  </div>
                </div>
              ) : editingWeek ? (
                <div className="space-y-1">
                  <FileSpreadsheet className="w-6 h-6 text-slate-500 mx-auto" />
                  <div className="font-mono text-xs font-medium text-slate-800">
                    Current: {editingWeek.fileName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatFileSize(editingWeek.fileSize)} · Drop a new workbook to replace, or leave as-is
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                  <div className="text-sm font-medium text-slate-700">
                    Drop Excel file here or click to browse
                  </div>
                  <div className="text-xs text-slate-500">
                    Maximum size {formatFileSize(BLUEPRINT_LIMITS.MAX_FILE_SIZE_BYTES)}
                  </div>
                </div>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>Release immediately to enrolled students</span>
          </label>

          {weekFormError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {weekFormError}
            </p>
          )}
          {weekFormSuccess && (
            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {weekFormSuccess}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmittingWeek}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSubmittingWeek ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving Module...
              </>
            ) : editingWeek ? (
              'Update Weekly Module'
            ) : isPublished ? (
              'Upload & Publish Week'
            ) : (
              'Save Week as Draft'
            )}
          </button>
        </form>

        {/* Published & Draft Weeks Manager */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Released &amp; Draft Modules
              </h2>
              <div className="flex items-center gap-3 text-xs">
                <span className="text-slate-500">Quick sample templates:</span>
                <button
                  type="button"
                  onClick={() => void handleApplySampleTemplate('saas_unit_economics')}
                  className="text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                >
                  SaaS Metrics
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplySampleTemplate('cash_flow_13week')}
                  className="text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                >
                  13-Week Cash Flow
                </button>
              </div>
            </div>

            {weeks.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">
                  No weekly templates posted yet
                </div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Use the upload panel on the left to attach your first Excel template and lesson
                  note, or click Load Sample .xlsx to test right away.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {weeks.map((week) => {
                  const isBusy = busyWeekId === week.id;
                  return (
                    <div
                      key={week.id}
                      className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                          <span className="font-semibold text-slate-800">
                            Week {String(week.weekNumber).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatFileSize(week.fileSize)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {week.sheetNames.length}{' '}
                            {week.sheetNames.length === 1 ? 'sheet' : 'sheets'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              week.isPublished
                                ? 'text-emerald-700 font-semibold font-sans'
                                : 'text-amber-700 font-medium font-sans'
                            }
                          >
                            {week.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </div>

                        <h3 className="font-display text-base font-semibold text-slate-900">
                          {week.title}
                        </h3>

                        <p className="text-sm text-slate-600 line-clamp-2 max-w-xl">
                          {week.description}
                        </p>

                        <div className="text-xs font-mono text-slate-500 pt-0.5 truncate">
                          {week.fileName}
                          {week.lessonNote ? ' · Includes lesson note' : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenPreview(week)}
                          title="Preview workbook"
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdminDownload(week)}
                          disabled={isBusy}
                          title="Download Excel file"
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadForEdit(week)}
                          title="Edit week and lesson note"
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(week)}
                          disabled={isBusy}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {week.isPublished ? 'Unpublish' : 'Publish'}
                        </button>

                        {confirmDeleteWeekId === week.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteWeek(week.id)}
                              disabled={isBusy}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-800 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteWeekId(null)}
                              aria-label="Cancel delete"
                              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWeekId(week.id)}
                            aria-label={`Delete ${week.title}`}
                            className="p-2 text-slate-400 hover:text-rose-700 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
