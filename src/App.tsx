import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Loader2, LogOut } from 'lucide-react';
import { AdminConsole } from './components/AdminConsole';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInGate } from './components/SignInGate';
import { SpreadsheetPreviewModal } from './components/SpreadsheetPreviewModal';
import { StudentWorkspace } from './components/StudentWorkspace';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  fetchAllEnrollments,
  fetchAllStudentUsers,
  fetchUserProgress,
  fetchWeeks,
  recordWeekDownload,
  resolveUserAccess,
} from './services/lmsService';
import {
  type AccessResolution,
  type Enrollment,
  type StudentProgress,
  type UserProfile,
  type WeekModule,
} from './types';

type AppTab = 'curriculum' | 'progress' | 'admin_upload' | 'admin_roster';

function LabShell() {
  const [access, setAccess] = useState<AccessResolution>({ status: 'loading' });
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('curriculum');
  const [weeks, setWeeks] = useState<WeekModule[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, StudentProgress>>({});
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [studentUsers, setStudentUsers] = useState<UserProfile[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(false);
  const [previewWeek, setPreviewWeek] = useState<WeekModule | null>(null);

  useEffect(() => {
    void testConnection();
  }, []);

  const loadWorkspaceData = useCallback(async (profile: UserProfile) => {
    setIsDataLoading(true);
    try {
      const isAdmin = profile.role === 'admin';
      const [loadedWeeks, loadedProgress] = await Promise.all([
        fetchWeeks(isAdmin),
        fetchUserProgress(profile.uid),
      ]);
      setWeeks(loadedWeeks);
      setProgressMap(loadedProgress);

      if (isAdmin) {
        const [loadedEnrollments, loadedUsers] = await Promise.all([
          fetchAllEnrollments(),
          fetchAllStudentUsers(),
        ]);
        setEnrollments(loadedEnrollments);
        setStudentUsers(loadedUsers);
      }
    } finally {
      setIsDataLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setAccess({ status: 'signed_out' });
        setWeeks([]);
        setProgressMap({});
        setEnrollments([]);
        setStudentUsers([]);
        return;
      }

      setAccess({ status: 'loading' });
      try {
        const resolved = await resolveUserAccess(firebaseUser);
        setAccess(resolved);
        if (resolved.status === 'authorized') {
          setActiveTab(
            resolved.profile.role === 'admin' ? 'admin_upload' : 'curriculum'
          );
          await loadWorkspaceData(resolved.profile);
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to verify course access.'
        );
        setAccess({ status: 'signed_out' });
      }
    });

    return unsubscribe;
  }, [loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in could not be completed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleProgressUpdated = (weekId: string, updated: StudentProgress) => {
    setProgressMap((prev) => ({ ...prev, [weekId]: updated }));
  };

  const handleModalDownload = async (week: WeekModule) => {
    if (access.status !== 'authorized') return;
    const updated = await recordWeekDownload(
      access.profile.uid,
      week.id,
      progressMap[week.id]
    );
    handleProgressUpdated(week.id, updated);
  };

  if (access.status === 'loading') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
        <span className="text-sm font-medium">Verifying Google account &amp; enrollment...</span>
      </div>
    );
  }

  if (access.status === 'signed_out' || access.status === 'unauthorized') {
    return (
      <SignInGate
        access={access}
        authError={authError}
        isSigningIn={isSigningIn}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />
    );
  }

  const { profile, enrollment } = access;
  const isAdmin = profile.role === 'admin';
  const publishedWeeks = weeks.filter((w) => w.isPublished);

  const navItems: { id: AppTab; label: string }[] = isAdmin
    ? [
        { id: 'admin_upload', label: 'Publish Weeks' },
        { id: 'admin_roster', label: 'Student Roster' },
        { id: 'curriculum', label: 'Student View' },
        { id: 'progress', label: 'My Progress' },
      ]
    : [
        { id: 'curriculum', label: 'Curriculum' },
        { id: 'progress', label: 'My Progress' },
      ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab(isAdmin ? 'admin_upload' : 'curriculum')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer text-left"
          >
            Business Spreadsheet Lab
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-6 overflow-x-auto"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-emerald-700 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 sm:py-10">
        {isAdmin && (activeTab === 'admin_upload' || activeTab === 'admin_roster') ? (
          <AdminConsole
            section={activeTab === 'admin_roster' ? 'roster' : 'upload'}
            adminProfile={profile}
            weeks={weeks}
            enrollments={enrollments}
            studentUsers={studentUsers}
            onWeeksChange={setWeeks}
            onEnrollmentsChange={setEnrollments}
            onOpenPreview={setPreviewWeek}
          />
        ) : (
          <StudentWorkspace
            activeSection={activeTab === 'progress' ? 'progress' : 'curriculum'}
            profile={profile}
            enrollment={enrollment}
            weeks={publishedWeeks}
            progressMap={progressMap}
            isLoading={isDataLoading}
            onProgressUpdated={handleProgressUpdated}
            onOpenPreview={setPreviewWeek}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 mt-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Business Spreadsheet Lab</span>
          <span>Signed in as {profile.displayName} ({profile.email})</span>
        </div>
      </footer>

      <SpreadsheetPreviewModal
        week={previewWeek}
        onClose={() => setPreviewWeek(null)}
        onAfterDownload={handleModalDownload}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LabShell />
    </ErrorBoundary>
  );
}
