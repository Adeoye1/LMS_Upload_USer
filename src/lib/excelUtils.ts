import * as XLSX from 'xlsx';
import {
  BLUEPRINT_LIMITS,
  type FileChunk,
  type ParsedExcelPayload,
  type SheetPreviewData,
} from '../types';

const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.xlsm', '.xlsb', '.csv'];

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export async function parseExcelFile(file: File): Promise<ParsedExcelPayload> {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt) {
    throw new Error('Please upload a valid Excel or CSV workbook (.xlsx, .xls, .xlsm, .csv).');
  }
  if (file.size <= 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > BLUEPRINT_LIMITS.MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File exceeds the ${formatFileSize(BLUEPRINT_LIMITS.MAX_FILE_SIZE_BYTES)} maximum size limit.`
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  let sheetNames: string[] = ['Sheet1'];
  try {
    const workbook = XLSX.read(bytes, { type: 'array', bookSheets: true });
    if (workbook.SheetNames && workbook.SheetNames.length > 0) {
      sheetNames = workbook.SheetNames.slice(0, BLUEPRINT_LIMITS.MAX_SHEETS).map((s) =>
        (s.trim() || 'Sheet').slice(0, BLUEPRINT_LIMITS.MAX_SHEET_NAME_LENGTH)
      );
    }
  } catch {
    throw new Error('Unable to read spreadsheet structure. Verify the file is not corrupted or password-locked.');
  }

  const base64 = uint8ToBase64(bytes);
  const chunks: string[] = [];
  for (let offset = 0; offset < base64.length; offset += BLUEPRINT_LIMITS.MAX_CHUNK_DATA_CHARS) {
    chunks.push(base64.slice(offset, offset + BLUEPRINT_LIMITS.MAX_CHUNK_DATA_CHARS));
  }

  if (chunks.length === 0 || chunks.length > BLUEPRINT_LIMITS.MAX_CHUNKS) {
    throw new Error('File exceeds the maximum allowed storage chunks.');
  }

  const safeName = file.name.trim().slice(0, BLUEPRINT_LIMITS.MAX_FILE_NAME_LENGTH);
  const mimeType =
    (file.type && file.type.slice(0, BLUEPRINT_LIMITS.MAX_MIME_TYPE_LENGTH)) ||
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  return {
    fileName: safeName,
    fileSize: file.size,
    mimeType,
    sheetNames,
    chunks,
  };
}

export function assembleBytesFromChunks(chunks: FileChunk[]): Uint8Array {
  const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  const fullBase64 = sorted.map((c) => c.data).join('');
  return base64ToUint8(fullBase64);
}

export function triggerExcelDownload(
  chunks: FileChunk[],
  fileName: string,
  mimeType: string
): void {
  const bytes = assembleBytesFromChunks(chunks);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function previewExcelFromChunks(chunks: FileChunk[]): SheetPreviewData[] {
  const bytes = assembleBytesFromChunks(chunks);
  const workbook = XLSX.read(bytes, { type: 'array' });
  return workbook.SheetNames.slice(0, BLUEPRINT_LIMITS.MAX_SHEETS).map((name) => {
    const sheet = workbook.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    const totalRows = matrix.length;
    const totalCols = matrix.reduce((max, row) => Math.max(max, row.length), 0);
    const rows = matrix.slice(0, 30).map((row) =>
      Array.from({ length: Math.min(Math.max(totalCols, 1), 10) }, (_, colIdx) => {
        const val = row[colIdx];
        return val === undefined || val === null ? '' : String(val);
      })
    );
    return {
      name,
      rows,
      totalRows,
      totalCols,
    };
  });
}

export type SampleTemplatePreset = 'three_statement' | 'saas_unit_economics' | 'cash_flow_13week';

export function buildSampleExcelFile(preset: SampleTemplatePreset): {
  file: File;
  suggestedTitle: string;
  suggestedDescription: string;
  suggestedNote: string;
} {
  const wb = XLSX.utils.book_new();

  if (preset === 'three_statement') {
    const assumptions = [
      ['Business Spreadsheet Lab — Week 01 Template', '', '', ''],
      ['Model: 3-Statement Operating Forecast', '', '', ''],
      ['', '', '', ''],
      ['Key Driver', '2026 Base', '2027 Proj', 'Notes'],
      ['Annual Revenue Growth', '18.0%', '22.0%', 'Top-line expansion assumption'],
      ['Gross Margin Target', '64.0%', '66.5%', 'Direct COGS leverage'],
      ['Operating Expense Ratio', '38.0%', '35.0%', 'SG&A + R&D'],
      ['Corporate Tax Rate', '21.0%', '21.0%', 'Statutory baseline'],
    ];
    const income = [
      ['Income Statement ($000s)', 'FY25 Actual', 'FY26 Est', 'FY27 Est'],
      ['Revenue', 12400, { f: 'B2*(1+0.18)' }, { f: 'C2*(1+0.22)' }],
      ['Cost of Goods Sold', { f: 'B2*0.36' }, { f: 'C2*0.36' }, { f: 'D2*0.335' }],
      ['Gross Profit', { f: 'B2-B3' }, { f: 'C2-C3' }, { f: 'D2-D3' }],
      ['Operating Expenses', { f: 'B2*0.40' }, { f: 'C2*0.38' }, { f: 'D2*0.35' }],
      ['Operating Income (EBIT)', { f: 'B4-B5' }, { f: 'C4-C5' }, { f: 'D4-D5' }],
      ['Taxes (21%)', { f: 'B6*0.21' }, { f: 'C6*0.21' }, { f: 'D6*0.21' }],
      ['Net Income', { f: 'B6-B7' }, { f: 'C6-C7' }, { f: 'D6-D7' }],
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(assumptions);
    const ws2 = XLSX.utils.aoa_to_sheet(income);
    ws1['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 30 }];
    ws2['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Assumptions');
    XLSX.utils.book_append_sheet(wb, ws2, 'Income Statement');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const file = new File([out], 'Week_01_Three_Statement_Forecast.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    return {
      file,
      suggestedTitle: 'Three-Statement Operating Forecast',
      suggestedDescription:
        'Build a linked annual Income Statement driven by revenue growth, gross margin, and OpEx ratio assumptions.',
      suggestedNote:
        'Focus on separating blue-font hardcoded drivers on the Assumptions tab from formula cells on the Income Statement tab. Check that Net Income scales dynamically when you adjust Gross Margin Target.',
    };
  }

  if (preset === 'saas_unit_economics') {
    const cohorts = [
      ['SaaS Unit Economics & LTV/CAC Lab', '', '', ''],
      ['Metric', 'SMB Tier', 'Mid-Market', 'Enterprise'],
      ['Monthly ARPA ($)', 149, 890, 3200],
      ['Gross Margin (%)', 0.78, 0.81, 0.84],
      ['Monthly Logo Churn (%)', 0.042, 0.021, 0.009],
      ['Customer Acquisition Cost ($)', 1150, 7400, 28500],
      ['Implied Lifetime (Months)', { f: '1/B5' }, { f: '1/C5' }, { f: '1/D5' }],
      ['Gross Profit LTV ($)', { f: 'B3*B4*B7' }, { f: 'C3*C4*C7' }, { f: 'D3*D4*D7' }],
      ['LTV : CAC Ratio', { f: 'B8/B6' }, { f: 'C8/C6' }, { f: 'D8/D6' }],
      ['CAC Payback (Months)', { f: 'B6/(B3*B4)' }, { f: 'C6/(C3*C4)' }, { f: 'D6/(D3*D4)' }],
    ];
    const ws = XLSX.utils.aoa_to_sheet(cohorts);
    ws['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Unit Economics');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const file = new File([out], 'Week_02_SaaS_Unit_Economics.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    return {
      file,
      suggestedTitle: 'SaaS Unit Economics & Payback Matrix',
      suggestedDescription:
        'Calculate Gross-Margin-adjusted LTV, LTV:CAC ratios, and CAC payback months across three B2B customer segments.',
      suggestedNote:
        'Notice how small shifts in monthly churn dramatically change Enterprise LTV. Always compute LTV using gross margin dollars rather than top-line ARPA.',
    };
  }

  const cashFlow = [
    ['13-Week Rolling Cash Flow Tracker ($000s)', 'Week 1', 'Week 2', 'Week 3', 'Week 4'],
    ['Beginning Cash Balance', 480, { f: 'B7' }, { f: 'C7' }, { f: 'D7' }],
    ['Customer Collections', 142, 158, 136, 174],
    ['Payroll & Benefits', -85, -18, -85, -18],
    ['Vendor & Inventory Payments', -44, -62, -51, -68],
    ['Net Weekly Cash Flow', { f: 'SUM(B3:B5)' }, { f: 'SUM(C3:C5)' }, { f: 'SUM(D3:D5)' }, { f: 'SUM(E3:E5)' }],
    ['Ending Cash Balance', { f: 'B2+B6' }, { f: 'C2+C6' }, { f: 'D2+D6' }, { f: 'E2+E6' }],
  ];
  const ws = XLSX.utils.aoa_to_sheet(cashFlow);
  ws['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, '13-Week Cash Flow');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const file = new File([out], 'Week_03_13_Week_Cash_Flow.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return {
    file,
    suggestedTitle: '13-Week Treasury Cash Flow Model',
    suggestedDescription:
      'Track bi-weekly payroll spikes, receivables timing, and minimum liquidity thresholds in a rolling weekly cash ledger.',
    suggestedNote:
      'Pay attention to bi-weekly payroll cadence in Weeks 1 and 3. Never link Ending Cash directly to an arbitrary target—roll Beginning Cash forward strictly from prior Ending Cash.',
  };
}
