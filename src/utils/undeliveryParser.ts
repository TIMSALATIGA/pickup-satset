import {
  UNDELIVERY_LIMITS,
  UndeliveryDateOrder,
  UndeliveryStatus,
  detectUndeliveryStatus,
  getJakartaTodayIso,
  isDateLikeToken,
  normalizeUndeliveryStatus,
  sanitizeAwbDocId,
  toIsoDateKey,
} from '../types';

export interface ParsedUndeliveryImportRow {
  awb: string;
  docId: string;
  tglEntry: string; // ISO yyyy-MM-dd or ''
  tglInputWeb: string; // ISO yyyy-MM-dd
  shipper: string;
  consignee: string;
  dest: string;
  service: string;
  statusMonitoring: UndeliveryStatus;
  lastUpdateSistem: string;
  remarkSistem: string;
  lastFollowUp: string;
  tglFollowUpText: string;
  shiftedDateFixed: boolean;
  sourceFormat: 'full_export' | 'tsv_standard';
}

export interface BulkParseResult {
  rows: ParsedUndeliveryImportRow[];
  internalDuplicates: number;
  invalidRows: number;
  shiftedFixedCount: number;
  detectedFormat: 'full_export' | 'tsv_standard' | 'empty';
}

export interface ParsedApexRow {
  awb: string;
  docId: string;
  statusApex: string;
  remarkApex: string;
}

export interface ApexParseResult {
  rows: ParsedApexRow[];
  invalidRows: number;
}

const KNOWN_STATUS_VALUES = new Set([
  'OPEN',
  'IN PROGRESS',
  'SUKSES TERKIRIM',
  'RETURN',
  'CLOSED - KENDALA',
  'UNDELIVERY',
  'ON PROCESS',
]);

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim());
  }

  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 8);
  let tabScore = 0;
  let commaScore = 0;
  let semiScore = 0;
  for (const line of sample) {
    if (line.includes('\t')) tabScore++;
    else {
      if (line.includes(';')) semiScore++;
      if (line.includes(',')) commaScore++;
    }
  }
  if (tabScore > 0) return '\t';
  if (semiScore > commaScore) return ';';
  return ',';
}

function clamp(raw: string, max: number): string {
  return String(raw || '').trim().slice(0, max);
}

function isHeaderAwb(awb: string): boolean {
  const up = awb.trim().toUpperCase();
  return !up || up === 'AWB' || up === 'NO RESI' || up === 'NO_RESI' || up === 'CONNOTE';
}

function isFullExportRow(cols: string[]): boolean {
  if (cols.length < 9) return false;
  const col7 = String(cols[7] || '').trim().toUpperCase();
  const col6 = String(cols[6] || '').trim().toUpperCase();
  return KNOWN_STATUS_VALUES.has(col7) || /^H\+\d+$/.test(col6);
}

/**
 * Supports:
 * 1) Full 12-column export format (Monitoring_Undelivery CSV/TSV), including rows where
 *    an extra date shifted SHIPPER_NAME by 1 column (col 1 = Tgl Masuk Web, col 2 = Tgl Entry AWB).
 * 2) Standard 7-8 column Excel TSV/CSV import from kode.gs:
 *    AWB | [TGL_ENTRY] | SHIPPER | CONSIGNEE | DEST | SERVICE | LAST_UPDATE | REMARK_SISTEM
 */
export function parseBulkUndeliveryInput(
  rawText: string,
  defaultTglEntryIso?: string,
  dateOrder: UndeliveryDateOrder = 'DMY'
): BulkParseResult {
  const normalizedLines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (normalizedLines.length === 0) {
    return {
      rows: [],
      internalDuplicates: 0,
      invalidRows: 0,
      shiftedFixedCount: 0,
      detectedFormat: 'empty',
    };
  }

  const delimiter = detectDelimiter(normalizedLines);
  const firstCols = splitDelimitedLine(normalizedLines[0], delimiter);
  const headerJoined = firstCols.map((c) => c.toUpperCase()).join('|');
  const headerSaysFullExport =
    headerJoined.includes('STATUS_MONITORING') && headerJoined.includes('LAST_UPDATE_SISTEM');

  const fallbackEntryIso = toIsoDateKey(defaultTglEntryIso) || getJakartaTodayIso();
  const todayIso = getJakartaTodayIso();

  const seenDocIds = new Set<string>();
  const rows: ParsedUndeliveryImportRow[] = [];
  let internalDuplicates = 0;
  let invalidRows = 0;
  let shiftedFixedCount = 0;
  let fullExportCount = 0;

  for (let i = 0; i < normalizedLines.length; i++) {
    const cols = splitDelimitedLine(normalizedLines[i], delimiter);
    const awb = clamp(cols[0] || '', UNDELIVERY_LIMITS.awbMax).toUpperCase();
    if (isHeaderAwb(awb)) continue;

    const docId = sanitizeAwbDocId(awb);
    if (docId.length < UNDELIVERY_LIMITS.awbMin) {
      invalidRows++;
      continue;
    }

    if (seenDocIds.has(docId)) {
      internalDuplicates++;
      continue;
    }

    if (headerSaysFullExport || isFullExportRow(cols)) {
      fullExportCount++;
      const col1 = String(cols[1] || '').trim();
      const col2 = String(cols[2] || '').trim();

      let tglEntry = '';
      let tglInputWeb = '';
      let shipper = '';
      let consignee = '';
      let dest = '';
      let service = '';
      let shiftedDateFixed = false;

      // Detect Monitoring_Undelivery shifted date pattern:
      // AWB, 19/12/2026, 15/12/26, SHIPPER, , DEST, H+02, OPEN, UNDEL, REMARK, ,
      if (isDateLikeToken(col1) && isDateLikeToken(col2) && cols.length >= 10) {
        tglInputWeb = toIsoDateKey(col1, dateOrder) || todayIso;
        tglEntry = toIsoDateKey(col2, dateOrder);
        shipper = clamp(cols[3] || '', UNDELIVERY_LIMITS.shipperMax);
        consignee = clamp(cols[4] || '', UNDELIVERY_LIMITS.consigneeMax);
        dest = clamp(cols[5] || '', UNDELIVERY_LIMITS.destMax).toUpperCase();
        service = '';
        shiftedDateFixed = true;
        shiftedFixedCount++;
      } else {
        if (col1.toUpperCase() === '#N/A' || col1 === '' || col1 === '-') {
          tglEntry = '';
        } else {
          tglEntry = toIsoDateKey(col1, dateOrder);
        }
        shipper = clamp(cols[2] || '', UNDELIVERY_LIMITS.shipperMax);
        consignee = clamp(cols[3] || '', UNDELIVERY_LIMITS.consigneeMax);
        dest = clamp(cols[4] || '', UNDELIVERY_LIMITS.destMax).toUpperCase();
        service = clamp(cols[5] || '', UNDELIVERY_LIMITS.serviceMax).toUpperCase();
        tglInputWeb = tglEntry || todayIso;
      }

      const rawStatusMon = String(cols[7] || '').trim().toUpperCase();
      const lastUpdateSistem = clamp(
        cols[8] || 'UNDEL',
        UNDELIVERY_LIMITS.lastUpdateSistemMax
      ).toUpperCase();
      const rawRemark = String(cols[9] || '').trim();
      const remarkSistem =
        rawRemark === '0' ? '' : clamp(rawRemark, UNDELIVERY_LIMITS.remarkSistemMax);
      const lastFollowUp = clamp(cols[10] || '', UNDELIVERY_LIMITS.lastFollowUpMax);
      const tglFollowUpText = clamp(cols[11] || '', UNDELIVERY_LIMITS.tglFollowUpTextMax);

      // If no explicit monitoring status column, infer from system status
      const statusMonitoring = rawStatusMon
        ? normalizeUndeliveryStatus(rawStatusMon, Boolean(lastFollowUp))
        : detectUndeliveryStatus(lastUpdateSistem, 'OPEN');

      // Use parsed follow-up date if available and tglInputWeb wasn't explicitly set from shifted col
      if (!shiftedDateFixed && !tglEntry && tglFollowUpText) {
        const fuIso = toIsoDateKey(tglFollowUpText);
        if (fuIso) tglInputWeb = fuIso;
      }

      seenDocIds.add(docId);
      rows.push({
        awb,
        docId,
        tglEntry,
        tglInputWeb: tglInputWeb || todayIso,
        shipper,
        consignee,
        dest,
        service,
        statusMonitoring,
        lastUpdateSistem: lastUpdateSistem || 'UNDEL',
        remarkSistem,
        lastFollowUp,
        tglFollowUpText,
        shiftedDateFixed,
        sourceFormat: 'full_export',
      });
    } else {
      // Standard kode.gs TSV/CSV import format
      let tglEntry = fallbackEntryIso;
      let offset = 1;
      const col1 = String(cols[1] || '').trim();
      if (col1.toUpperCase() === '#N/A') {
        tglEntry = '';
        offset = 2;
      } else if (isDateLikeToken(col1)) {
        const parsed = toIsoDateKey(col1, dateOrder);
        if (parsed) {
          tglEntry = parsed;
          offset = 2;
        }
      }

      const shipper = clamp(cols[offset] || '', UNDELIVERY_LIMITS.shipperMax);
      const consignee = clamp(cols[offset + 1] || '', UNDELIVERY_LIMITS.consigneeMax);
      const dest = clamp(cols[offset + 2] || '', UNDELIVERY_LIMITS.destMax).toUpperCase();
      const service = clamp(cols[offset + 3] || '', UNDELIVERY_LIMITS.serviceMax).toUpperCase();
      const lastUpdateSistem = clamp(
        cols[offset + 4] || 'UNDEL',
        UNDELIVERY_LIMITS.lastUpdateSistemMax
      ).toUpperCase();
      const rawRemark = String(cols[offset + 5] || '').trim();
      const remarkSistem =
        rawRemark === '0' ? '' : clamp(rawRemark, UNDELIVERY_LIMITS.remarkSistemMax);

      const statusMonitoring = detectUndeliveryStatus(lastUpdateSistem, 'OPEN');

      seenDocIds.add(docId);
      rows.push({
        awb,
        docId,
        tglEntry,
        tglInputWeb: todayIso,
        shipper,
        consignee,
        dest,
        service,
        statusMonitoring,
        lastUpdateSistem: lastUpdateSistem || 'UNDEL',
        remarkSistem,
        lastFollowUp: '',
        tglFollowUpText: '',
        shiftedDateFixed: false,
        sourceFormat: 'tsv_standard',
      });
    }
  }

  return {
    rows,
    internalDuplicates,
    invalidRows,
    shiftedFixedCount,
    detectedFormat: fullExportCount > 0 ? 'full_export' : 'tsv_standard',
  };
}

export function parseSyncApexInput(rawText: string): ApexParseResult {
  const normalizedLines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (normalizedLines.length === 0) {
    return { rows: [], invalidRows: 0 };
  }

  const delimiter = detectDelimiter(normalizedLines);
  const byDocId = new Map<string, ParsedApexRow>();
  let invalidRows = 0;

  for (const line of normalizedLines) {
    const cols = splitDelimitedLine(line, delimiter);
    const awb = clamp(cols[0] || '', UNDELIVERY_LIMITS.awbMax).toUpperCase();
    if (isHeaderAwb(awb)) continue;
    const docId = sanitizeAwbDocId(awb);
    const statusApex = clamp(
      cols[1] || '',
      UNDELIVERY_LIMITS.lastUpdateSistemMax
    ).toUpperCase();
    const remarkApex = clamp(cols[2] || '', UNDELIVERY_LIMITS.remarkSistemMax);

    if (docId.length < UNDELIVERY_LIMITS.awbMin || !statusApex) {
      invalidRows++;
      continue;
    }

    byDocId.set(docId, {
      awb,
      docId,
      statusApex,
      remarkApex,
    });
  }

  return {
    rows: Array.from(byDocId.values()),
    invalidRows,
  };
}

export interface ParsedLogHistoryRow {
  awb: string;
  docId: string;
  timestampText: string;
  statusMonitoring: UndeliveryStatus;
  lastUpdateSistem: string;
  catatan: string;
}

export interface LogHistoryParseResult {
  rows: ParsedLogHistoryRow[];
  invalidRows: number;
}

/**
 * Parses Google Sheets Log_History export matching kode.gs HEADERS_LOG:
 * TIMESTAMP | AWB | STATUS_MONITORING | LAST_UPDATE_SISTEM | CATATAN_FOLLOW_UP
 */
export function parseLogHistoryInput(rawText: string): LogHistoryParseResult {
  const normalizedLines = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');

  if (normalizedLines.length === 0) {
    return { rows: [], invalidRows: 0 };
  }

  const delimiter = detectDelimiter(normalizedLines);
  const rows: ParsedLogHistoryRow[] = [];
  let invalidRows = 0;

  for (const line of normalizedLines) {
    const cols = splitDelimitedLine(line, delimiter);
    const col0 = String(cols[0] || '').trim();
    const col1 = String(cols[1] || '').trim();
    const col0Up = col0.toUpperCase();
    const col1Up = col1.toUpperCase();

    // Skip header row
    if (
      col0Up === 'TIMESTAMP' ||
      col0Up === 'TANGGAL' ||
      col0Up === 'WAKTU' ||
      isHeaderAwb(col1)
    ) {
      if (col0Up === 'TIMESTAMP' || col0Up === 'TANGGAL' || col0Up === 'WAKTU' || col1Up === 'AWB' || col1Up === 'NO RESI' || col1Up === 'NO_RESI' || col1Up === 'CONNOTE') {
        continue;
      }
      invalidRows++;
      continue;
    }

    const awb = clamp(col1, UNDELIVERY_LIMITS.awbMax).toUpperCase();
    const docId = sanitizeAwbDocId(awb);
    if (docId.length < UNDELIVERY_LIMITS.awbMin) {
      invalidRows++;
      continue;
    }

    const timestampText = clamp(col0, UNDELIVERY_LIMITS.tglFollowUpTextMax);
    const rawStatus = String(cols[2] || '').trim();
    const lastUpdateSistem = clamp(
      cols[3] || 'UNDEL',
      UNDELIVERY_LIMITS.lastUpdateSistemMax
    ).toUpperCase();
    const rawCatatan = clamp(cols[4] || '', UNDELIVERY_LIMITS.logNoteMax);
    const statusMonitoring = rawStatus
      ? normalizeUndeliveryStatus(rawStatus, Boolean(rawCatatan))
      : detectUndeliveryStatus(lastUpdateSistem, 'IN PROGRESS');

    rows.push({
      awb,
      docId,
      timestampText,
      statusMonitoring,
      lastUpdateSistem: lastUpdateSistem || 'UNDEL',
      catatan: rawCatatan || `(Riwayat status: ${statusMonitoring})`,
    });
  }

  return { rows, invalidRows };
}

