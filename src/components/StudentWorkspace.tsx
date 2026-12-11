import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Search,
} from 'lucide-react';
import { formatFileSize, triggerExcelDownload } from '../lib/excelUtils';
import {
  fetchWeekChunks,
  recordWeekDownload,
  saveStudentProgressUpdate,
} from '../services/lmsService';
import {
  BLUEPRINT_LIMITS,
  type Enrollment,
  type ProgressStatus,
  type StudentProgress,
  type UserProfile,
  type WeekModule,
} from '../types';

interface StudentWorkspaceProps {
  activeSection: 'curriculum' | 'progress';
  profile: UserProfile;
  enrollment?: Enrollment;
  weeks: WeekModule[];
  progressMap: Record<string, StudentProgress>;
  isLoading: boolean;
  onProgressUpdated: (weekId: string, progress: StudentProgress) => void;
  onOpenPreview: (week: WeekModule) => void;
}

type FilterTab = 'all' | 'remaining' | 'completed';

function formatTimestampLabel(ts?: { toDate?: () => Date } | string): string {
  if (!ts) return 'Recently';
  try {
    const date = typeof ts === 'string' ? new Date(ts) : ts.toDate?.();
    if (!date || Number.isNaN(date.getTime())) return 'Recently';
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recently';
  }
}

export function StudentWorkspace({
  activeSection,
  profile,
  enrollment,
  weeks,
  progressMap,
  isLoading,
  onProgressUpdated,
  onOpenPreview,
}: StudentWorkspaceProps) {
  const [selectedWeekId, setSelectedWeekId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [savingProgressId, setSavingProgressId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedFeedback, setNoteSavedFeedback] = useState(false);

  const filteredWeeks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weeks.filter((w) => {
      const status = progressMap[w.id]?.status ?? 'not_started';
      if (filterTab === 'completed' && status !== 'completed') return false;
      if (filterTab === 'remaining' && status === 'completed') return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.description.toLowerCase().includes(q) ||
        w.fileName.toLowerCase().includes(q) ||
        `week ${w.weekNumber}`.includes(q)
      );
    });
  }, [weeks, progressMap, filterTab, searchQuery]);

  useEffect(() => {
    if (weeks.length === 0) {
      setSelectedWeekId(null);
      return;
    }
    if (!selectedWeekId || !weeks.some((w) => w.id === selectedWeekId)) {
      setSelectedWeekId(weeks[0].id);
    }
  }, [weeks, selectedWeekId]);

  const selectedWeek = useMemo(
    () => weeks.find((w) => w.id === selectedWeekId) ?? filteredWeeks[0] ?? null,
    [weeks, filteredWeeks, selectedWeekId]
  );

  useEffect(() => {
    if (selectedWeek) {
      setNoteDraft(progressMap[selectedWeek.id]?.personalNote ?? '');
      setNoteSavedFeedback(false);
      setDownloadError(null);
    }
  }, [selectedWeek?.id, progressMap]);

  const stats = useMemo(() => {
    const total = weeks.length;
    let downloaded = 0;
    let completed = 0;
    weeks.forEach((w) => {
      const p = progressMap[w.id];
      if (p && p.downloadCount > 0) downloaded += 1;
      if (p && p.status === 'completed') completed += 1;
    });
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, downloaded, completed, rate };
  }, [weeks, progressMap]);

  const handleDownload = async (week: WeekModule) => {
    setDownloadingId(week.id);
    setDownloadError(null);
    try {
      const chunks = await fetchWeekChunks(week.id);
      if (chunks.length === 0) {
        throw new Error('Template file chunks were not found for this week.');
      }
      triggerExcelDownload(chunks, week.fileName, week.mimeType);
      const updated = await recordWeekDownload(
        profile.uid,
        week.id,
        progressMap[week.id]
      );
      onProgressUpdated(week.id, updated);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleToggleComplete = async (week: WeekModule) => {
    const current = progressMap[week.id];
    const nextStatus: ProgressStatus =
      current?.status === 'completed' ? 'in_progress' : 'completed';
    setSavingProgressId(week.id);
    try {
      const updated = await saveStudentProgressUpdate(
        profile.uid,
        week.id,
        { status: nextStatus },
        current
      );
      onProgressUpdated(week.id, updated);
    } finally {
      setSavingProgressId(null);
    }
  };

  const handleSavePersonalNote = async (week: WeekModule) => {
    const current = progressMap[week.id];
    setSavingProgressId(week.id);
    setNoteSavedFeedback(false);
    try {
      const updated = await saveStudentProgressUpdate(
        profile.uid,
        week.id,
        { personalNote: noteDraft },
        current
      );
      onProgressUpdated(week.id, updated);
      setNoteSavedFeedback(true);
      setTimeout(() => setNoteSavedFeedback(false), 2500);
    } finally {
      setSavingProgressId(null);
    }
  };

  const selectedProgress = selectedWeek ? progressMap[selectedWeek.id] : undefined;

  return (
    <div className="space-y-8">
      {/* Contextual Subheader & KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            {enrollment ? `${enrollment.cohort} · ${profile.email}` : `Instructor Preview · ${profile.email}`}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-1">
            {activeSection === 'progress' ? 'My Lab Progress' : 'Weekly Spreadsheet Curriculum'}
          </h1>
        </div>
        <div className="grid grid-cols-4 gap-6 sm:gap-8 pt-2 md:pt-0">
          <div>
            <div className="text-xs text-slate-500">Released</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {stats.total}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Downloaded</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {stats.downloaded}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Completed</div>
            <div className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-0.5">
              {stats.completed}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Completion</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {stats.rate}%
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse"
              />
            ))}
          </div>
          <div className="lg:col-span-8 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      ) : weeks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No weekly templates released yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mt-1.5">
            Your instructor has not published any weekly Excel modules yet. Released
            workbooks and lesson notes will appear here automatically.
          </p>
        </div>
      ) : activeSection === 'progress' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3.5 px-5">Week</th>
                  <th className="py-3.5 px-5">Module Title</th>
                  <th className="py-3.5 px-5">Workbook</th>
                  <th className="py-3.5 px-5">Status</th>
                  <th className="py-3.5 px-5 text-right">Downloads</th>
                  <th className="py-3.5 px-5">Last Downloaded</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {weeks.map((week) => {
                  const prog = progressMap[week.id];
                  const status = prog?.status ?? 'not_started';
                  return (
                    <tr key={week.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        Week {String(week.weekNumber).padStart(2, '0')}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-slate-900">
                        {week.title}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-500 max-w-[220px] truncate">
                        {week.fileName}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        {status === 'completed' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Completed
                          </span>
                        ) : status === 'in_progress' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <Clock className="w-3.5 h-3.5" />
                            In Progress
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <Circle className="w-3.5 h-3.5" />
                            Not Started
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {prog?.downloadCount ?? 0}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {prog?.downloadedAt
                          ? formatTimestampLabel(prog.downloadedAt)
                          : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownload(week)}
                            disabled={downloadingId === week.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 border border-emerald-200 bg-emerald-50/60 rounded-md hover:bg-emerald-100/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingId === week.id ? 'Fetching...' : 'Download'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleComplete(week)}
                            disabled={savingProgressId === week.id}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {status === 'completed' ? 'Reopen' : 'Mark Done'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Rail: Released Weeks List */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter weeks or files..."
                  aria-label="Filter released weeks"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['all', 'remaining', 'completed'] as FilterTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                    filterTab === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
              {filteredWeeks.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  No weeks match your current filter.
                </div>
              ) : (
                filteredWeeks.map((week) => {
                  const prog = progressMap[week.id];
                  const isSelected = selectedWeek?.id === week.id;
                  const status = prog?.status ?? 'not_started';
                  return (
                    <button
                      key={week.id}
                      type="button"
                      onClick={() => setSelectedWeekId(week.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer block ${
                        isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-xs text-slate-500 mb-1">
                        <span className="font-mono font-medium text-slate-700 tabular-nums">
                          Week {String(week.weekNumber).padStart(2, '0')} ·{' '}
                          {formatFileSize(week.fileSize)}
                        </span>
                        {status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Done
                          </span>
                        ) : status === 'in_progress' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                            Started
                          </span>
                        ) : null}
                      </div>
                      <div
                        className={`font-display text-sm font-semibold leading-snug ${
                          isSelected ? 'text-emerald-950' : 'text-slate-900'
                        }`}
                      >
                        {week.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 truncate font-mono">
                        {week.fileName}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane: Selected Week Detail, Lesson Note, Download & Progress */}
          <section className="lg:col-span-8">
            {selectedWeek ? (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {/* Module Header */}
                <div className="p-6 sm:p-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      Week {String(selectedWeek.weekNumber).padStart(2, '0')} ·{' '}
                      {selectedWeek.sheetNames.length}{' '}
                      {selectedWeek.sheetNames.length === 1 ? 'Sheet' : 'Sheets'} ·{' '}
                      {formatFileSize(selectedWeek.fileSize)} · Released{' '}
                      {formatTimestampLabel(selectedWeek.createdAt)}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(selectedWeek)}
                      disabled={savingProgressId === selectedWeek.id}
                      className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedProgress?.status === 'completed'
                          ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {selectedProgress?.status === 'completed' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Completed
                        </>
                      ) : (
                        <>
                          <Circle className="w-3.5 h-3.5" />
                          Mark Week Completed
                        </>
                      )}
                    </button>
                  </div>

                  <div>
                    <h2 className="font-display text-2xl font-bold text-slate-900 [text-wrap:balance]">
                      {selectedWeek.title}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-600 leading-relaxed mt-2 max-w-[70ch]">
                      {selectedWeek.description}
                    </p>
                  </div>
                </div>

                {/* Excel File Download Section */}
                <div className="p-6 sm:p-8 bg-slate-50/60 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-emerald-700 shrink-0">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-semibold text-slate-900 truncate">
                          {selectedWeek.fileName}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Sheets: {selectedWeek.sheetNames.join(' · ')}
                        </div>
                        {selectedProgress && selectedProgress.downloadCount > 0 && (
                          <div className="text-xs text-emerald-700 font-medium mt-1 tabular-nums">
                            Downloaded {selectedProgress.downloadCount}{' '}
                            {selectedProgress.downloadCount === 1 ? 'time' : 'times'}
                            {selectedProgress.downloadedAt
                              ? ` · Last on ${formatTimestampLabel(selectedProgress.downloadedAt)}`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenPreview(selectedWeek)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-4 h-4" />
                        Preview Sheets
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(selectedWeek)}
                        disabled={downloadingId === selectedWeek.id}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {downloadingId === selectedWeek.id ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Downloading...
                          </>
                        ) : (
                          <>
                            <Download className="w-4 h-4" />
                            Download Template
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {downloadError && (
                    <p className="text-xs text-rose-700 font-medium">{downloadError}</p>
                  )}
                </div>

                {/* Instructor Lesson Note */}
                <div className="p-6 sm:p-8 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <BookOpen className="w-4 h-4 text-emerald-700" />
                    <span>Instructor Lesson Note</span>
                  </div>
                  {selectedWeek.lessonNote ? (
                    <div className="text-sm sm:text-[15px] text-slate-700 leading-relaxed whitespace-pre-wrap max-w-[70ch]">
                      {selectedWeek.lessonNote}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500 italic">
                      No instructor lesson note was posted for this week.
                    </p>
                  )}
                </div>

                {/* Student Personal Note */}
                <div className="p-6 sm:p-8 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <label
                      htmlFor="student-personal-note"
                      className="text-xs font-semibold text-slate-700"
                    >
                      My Study Notes (Private)
                    </label>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {noteDraft.length}/{BLUEPRINT_LIMITS.MAX_PERSONAL_NOTE_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="student-personal-note"
                    rows={3}
                    value={noteDraft}
                    maxLength={BLUEPRINT_LIMITS.MAX_PERSONAL_NOTE_LENGTH}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Record formula reminders, sensitivity checks, or questions for this week..."
                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 resize-y"
                  />
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-xs text-emerald-700 font-medium">
                      {noteSavedFeedback && (
                        <span className="inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          Study note saved
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSavePersonalNote(selectedWeek)}
                      disabled={savingProgressId === selectedWeek.id}
                      className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {savingProgressId === selectedWeek.id ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
