import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileSpreadsheet,
  Lock,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { type AccessResolution } from '../types';

interface SignInGateProps {
  access: AccessResolution;
  authError: string | null;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const STUDIO_IMAGE_PATH = '/src/assets/images/spreadsheet_lab_studio_1796750611795.jpg';

export function SignInGate({
  access,
  authError,
  isSigningIn,
  onSignIn,
  onSignOut,
}: SignInGateProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const isUnauthorized = access.status === 'unauthorized';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Business Spreadsheet Lab
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm text-slate-500">
            <span className="whitespace-nowrap shrink-0">Weekly Templates</span>
            <span className="whitespace-nowrap shrink-0">Lesson Notes</span>
            <span className="whitespace-nowrap shrink-0">Progress Ledger</span>
          </div>
          <div className="shrink-0">
            {isUnauthorized ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSigningIn ? 'Connecting...' : 'Student Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-7xl mx-auto w-full px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="lg:col-span-6 p-8 sm:p-12 lg:p-14 flex flex-col justify-between">
              {isUnauthorized ? (
                <div className="space-y-6">
                  <div className="flex items-center gap-3 text-amber-700">
                    {access.reason === 'revoked' ? (
                      <ShieldAlert className="w-5 h-5 shrink-0" />
                    ) : (
                      <Lock className="w-5 h-5 shrink-0" />
                    )}
                    <span className="text-sm font-semibold">
                      {access.reason === 'revoked'
                        ? 'Enrollment Revoked'
                        : access.reason === 'unverified_email'
                        ? 'Verified Email Required'
                        : 'Enrolled Students Only'}
                    </span>
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                    {access.reason === 'revoked'
                      ? 'Your access to this cohort has been paused'
                      : 'Your Google account is not yet on the course roster'}
                  </h1>

                  <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                    {access.reason === 'revoked'
                      ? 'An instructor has set your enrollment status to revoked. Contact your course administrator if you believe this was done in error.'
                      : 'Business Spreadsheet Lab templates and weekly lesson notes are restricted to enrolled students. Ask your instructor to add your Google email address to the roster, then sign in again.'}
                  </p>

                  <div className="border-t border-b border-slate-200 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500">Signed in as</div>
                      <div className="font-mono text-sm text-slate-900 mt-0.5">
                        {access.email || access.displayName}
                      </div>
                    </div>
                    {access.email && (
                      <button
                        type="button"
                        onClick={() => handleCopyEmail(access.email)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {copiedEmail ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy Email
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={onSignIn}
                      disabled={isSigningIn}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Switch Google Account
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="px-5 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="text-xs font-medium text-slate-500 tracking-wide">
                    Financial &amp; Operational Modeling Curriculum
                  </div>

                  <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.5rem] font-bold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
                    Weekly Excel templates and guided spreadsheet labs
                  </h1>

                  <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                    Sign in with your enrolled Google account to download each week&apos;s
                    structured Excel workbook, read instructor modeling notes, and track
                    your completion progress across the term.
                  </p>

                  {authError && (
                    <div
                      role="alert"
                      className="flex items-start gap-3 p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onSignIn}
                      disabled={isSigningIn}
                      className="inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                        />
                      </svg>
                      {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-6">
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    .xlsx / .xlsm
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Native Workbooks</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    Weekly Cadence
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Gated Releases</div>
                </div>
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    Roster Verified
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Google Auth</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 relative min-h-[320px] lg:min-h-[540px] bg-slate-100">
              {!imgFailed ? (
                <img
                  src={STUDIO_IMAGE_PATH}
                  alt="Executive desk with laptop showing financial spreadsheet models and grid notebook"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full lg:h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50 text-slate-600">
                  <FileSpreadsheet className="w-12 h-12 text-emerald-700 mb-3" />
                  <p className="font-display text-base font-semibold text-slate-900">
                    Business Spreadsheet Lab
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Weekly financial modeling templates
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
