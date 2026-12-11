import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, X } from 'lucide-react';
import { previewExcelFromChunks, triggerExcelDownload } from '../lib/excelUtils';
import { fetchWeekChunks } from '../services/lmsService';
import { type FileChunk, type SheetPreviewData, type WeekModule } from '../types';

interface SpreadsheetPreviewModalProps {
  week: WeekModule | null;
  onClose: () => void;
  onAfterDownload?: (week: WeekModule) => void;
}

function getColumnLabel(index: number): string {
  let label = '';
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export function SpreadsheetPreviewModal({
  week,
  onClose,
  onAfterDownload,
}: SpreadsheetPreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<SheetPreviewData[]>([]);
  const [chunks, setChunks] = useState<FileChunk[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  useEffect(() => {
    if (!week) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSheets([]);
    setActiveSheetIdx(0);

    fetchWeekChunks(week.id)
      .then((fetchedChunks) => {
        if (cancelled) return;
        setChunks(fetchedChunks);
        const parsed = previewExcelFromChunks(fetchedChunks);
        setSheets(parsed);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not preview workbook.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [week]);

  if (!week) return null;

  const activeSheet = sheets[activeSheetIdx];

  const handleDownload = () => {
    if (chunks.length === 0) return;
    triggerExcelDownload(chunks, week.fileName, week.mimeType);
    onAfterDownload?.(week);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-500 tabular-nums">
              Week {String(week.weekNumber).padStart(2, '0')} · {week.fileName}
            </div>
            <h2
              id="preview-modal-title"
              className="font-display text-base font-semibold text-slate-900 truncate mt-0.5"
            >
              {week.title}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || chunks.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Workbook
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {sheets.length > 0 && (
          <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2 overflow-x-auto">
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0 mr-1" />
            {sheets.map((sheet, idx) => (
              <button
                key={sheet.name}
                type="button"
                onClick={() => setActiveSheetIdx(idx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  idx === activeSheetIdx
                    ? 'bg-white text-slate-900 border border-slate-300'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                {sheet.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-auto p-6 bg-white">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
              <span className="text-sm">Loading workbook sheets...</span>
            </div>
          ) : error ? (
            <div className="py-16 text-center text-sm text-rose-700">{error}</div>
          ) : activeSheet && activeSheet.rows.length > 0 ? (
            <div className="space-y-3">
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Showing up to {activeSheet.rows.length} of {activeSheet.totalRows} rows ·{' '}
                {activeSheet.totalCols} columns
              </div>
              <div className="border border-slate-200 rounded-lg overflow-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-500 font-mono">
                      <th className="w-10 px-2 py-2 border-b border-r border-slate-200 text-center font-medium">
                        #
                      </th>
                      {activeSheet.rows[0].map((_, colIdx) => (
                        <th
                          key={colIdx}
                          className="px-3 py-2 border-b border-r border-slate-200 text-left font-medium min-w-[110px]"
                        >
                          {getColumnLabel(colIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.rows.map((row, rowIdx) => (
                      <tr
                        key={rowIdx}
                        className={rowIdx === 0 ? 'bg-slate-50 font-semibold text-slate-900' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-2 py-2 border-b border-r border-slate-200 text-center font-mono text-slate-400 tabular-nums bg-slate-50">
                          {rowIdx + 1}
                        </td>
                        {row.map((cell, colIdx) => (
                          <td
                            key={colIdx}
                            className="px-3 py-2 border-b border-r border-slate-200 text-slate-700 font-mono tabular-nums max-w-[260px] truncate"
                            title={cell}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-sm text-slate-500">
              This worksheet contains no tabular cells to preview. Download the workbook to view in Excel.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
