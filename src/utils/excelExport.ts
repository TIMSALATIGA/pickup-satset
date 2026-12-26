import type { Cell, Row } from 'write-excel-file/browser';

function cleanXmlString(raw: string): string {
  // Strip invalid XML 1.0 control characters while preserving tab/newline/carriage return
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function sanitizeSheetName(name: string): string {
  const cleaned = cleanXmlString(name).replace(/[\\/*?:\[\]]/g, ' ').trim() || 'Laporan';
  return cleaned.slice(0, 31);
}

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'laporan-return.xlsx';
  return cleaned.endsWith('.xlsx') ? cleaned : `${cleaned}.xlsx`;
}

export interface ExcelExportOptions {
  filename: string;
  sheetName?: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
}

function buildSheetMatrix(options: ExcelExportOptions): {
  sheetData: Row[];
  colWidths: Array<{ width: number }>;
  safeSheetName: string;
} {
  const safeSheetName = sanitizeSheetName(options.sheetName || 'Laporan Return');
  const colCount = options.headers.length;
  const colWidths = options.headers.map((h) => Math.max(10, String(h).length + 4));

  for (const row of options.rows) {
    for (let c = 0; c < colCount; c++) {
      const len = String(row[c] ?? '').length;
      if (len + 4 > colWidths[c]) {
        colWidths[c] = Math.min(48, len + 4);
      }
    }
  }

  const headerRow: Row = options.headers.map(
    (h): Cell => ({
      value: cleanXmlString(String(h ?? '')),
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#E2E8F0',
      textColor: '#0F3D4C',
      borderColor: '#CBD5E1',
      borderStyle: 'thin',
      alignVertical: 'center',
      height: 22,
    })
  );

  const dataRows: Row[] = options.rows.map((row) =>
    options.headers.map((_, cIdx): Cell => {
      const val = row[cIdx];
      if (typeof val === 'number' && Number.isFinite(val)) {
        return {
          value: val,
          type: Number,
          format: '0',
          borderColor: '#CBD5E1',
          borderStyle: 'thin',
          alignVertical: 'center',
        };
      }
      const str = cleanXmlString(String(val ?? ''));
      return {
        value: str,
        type: String,
        format: '@',
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
        alignVertical: 'center',
      };
    })
  );

  return {
    sheetData: [headerRow, ...dataRows],
    colWidths: colWidths.map((width) => ({ width })),
    safeSheetName,
  };
}

export async function buildExcelXlsxBlob(options: ExcelExportOptions): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const { sheetData, colWidths, safeSheetName } = buildSheetMatrix(options);
  return writeXlsxFile(
    sheetData,
    {
      sheet: safeSheetName,
      stickyRowsCount: 1,
      columns: colWidths,
    },
    {
      fontFamily: 'Calibri',
      fontSize: 10,
    }
  ).toBlob();
}

export async function downloadExcelXlsx(options: ExcelExportOptions): Promise<void> {
  const blob = await buildExcelXlsxBlob(options);
  const safeName = sanitizeFilename(options.filename);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
