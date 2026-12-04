import * as XLSX from 'xlsx';
import type {
  ColumnDataType,
  ColumnSchema,
  FilterState,
  ParsedDataset,
  ParsedRow,
  RawRow,
  RoleMapping,
  SemanticRole,
} from '../types/qa';

const YES_TOKENS = new Set(['YES', 'YA', 'Y', 'TRUE', '1']);
const NO_TOKENS = new Set(['NO', 'TIDAK', 'N', 'FALSE', '0']);

function normalizeWhitespace(val: string): string {
  return val.replace(/\s+/g, ' ').trim();
}

export function normalizeBooleanToken(val: unknown): 'YES' | 'NO' | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'boolean') return val ? 'YES' : 'NO';
  const s = String(val).trim().toUpperCase();
  if (YES_TOKENS.has(s)) return 'YES';
  if (NO_TOKENS.has(s)) return 'NO';
  return null;
}

export function parseNumericValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const str = String(val).trim();
  if (!str) return null;
  // Reject strings that look like dates or slash codes
  if (/[a-zA-Z/]/.test(str)) return null;
  // Handle thousand separators / decimal commas carefully
  let cleaned = str.replace(/\s+/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses common date formats into ISO YYYY-MM-DD:
 * - DD/MM/YYYY, DD-MM-YYYY (Indonesian/European standard)
 * - YYYY-MM-DD, YYYY/MM/DD
 * - Excel serial dates (when coming from XLSX as Date object or serial number)
 */
export function parseDateToIso(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (defaulting to DD/MM/YYYY for Indonesian industrial datasets)
  const dmyMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s.*)?$/.exec(str);
  if (dmyMatch) {
    let first = Number(dmyMatch[1]);
    let second = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }
    // If second > 12, assume MM/DD/YYYY
    if (second > 12 && first <= 12) {
      const tmp = first;
      first = second;
      second = tmp;
    }
    if (year >= 1900 && year <= 2100 && second >= 1 && second <= 12 && first >= 1 && first <= 31) {
      return `${year}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
    }
  }

  return null;
}

export function detectCsvDelimiter(csvText: string): string {
  const firstLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (firstLines.length === 0) return ',';

  const candidates = [';', ',', '\t', '|'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = firstLines.map((line) => {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      return count;
    });
    const minC = Math.min(...counts);
    const maxC = Math.max(...counts);
    if (minC > 0) {
      // Reward consistent column counts across lines
      const consistencyBonus = minC === maxC ? 10 : 0;
      const score = minC + consistencyBonus;
      if (score > bestScore) {
        bestScore = score;
        bestDelim = delim;
      }
    }
  }
  return bestDelim;
}

function parseCsvLines(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function inferRoleMapping(columns: ColumnSchema[]): RoleMapping {
  const mapping: RoleMapping = {
    date: null,
    rejectQty: null,
    totalQty: null,
    rejectCode: null,
    isRawMaterial: null,
    area: null,
    process: null,
    productGroup: null,
    productCode: null,
    operator: null,
    batchId: null,
    period: null,
  };

  const matchers: Array<{
    role: SemanticRole;
    preferredTypes?: ColumnDataType[];
    patterns: RegExp[];
  }> = [
    {
      role: 'date',
      preferredTypes: ['date'],
      patterns: [/^date$/i, /tanggal/i, /tgl/i, /inspect.*date/i, /prod.*date/i, /date/i],
    },
    {
      role: 'rejectQty',
      preferredTypes: ['numeric'],
      patterns: [
        /^reject\s*qty$/i,
        /qty\s*reject/i,
        /jumlah\s*reject/i,
        /defect\s*qty/i,
        /ng\s*qty/i,
        /reject.*jumlah/i,
        /reject/i,
        /defect/i,
        /ng/i,
      ],
    },
    {
      role: 'totalQty',
      preferredTypes: ['numeric'],
      patterns: [
        /^pdo\s*qty$/i,
        /total\s*qty/i,
        /prod.*qty/i,
        /order\s*qty/i,
        /batch\s*qty/i,
        /lot\s*(size|qty)/i,
        /output/i,
        /inspected/i,
        /qty/i,
      ],
    },
    {
      role: 'rejectCode',
      preferredTypes: ['categorical'],
      patterns: [
        /^reject\s*code$/i,
        /jenis\s*reject/i,
        /defect\s*(code|type|name)/i,
        /ng\s*(code|type|reason)/i,
        /failure\s*mode/i,
        /reason/i,
        /penyebab/i,
      ],
    },
    {
      role: 'isRawMaterial',
      preferredTypes: ['boolean', 'categorical'],
      patterns: [/is\s*raw\s*mtrl/i, /raw\s*mat/i, /bahan\s*baku/i, /mtrl/i, /material/i],
    },
    {
      role: 'area',
      preferredTypes: ['categorical'],
      patterns: [/^area$/i, /depart/i, /dept/i, /line/i, /plant/i, /section/i, /divisi/i],
    },
    {
      role: 'process',
      preferredTypes: ['categorical'],
      patterns: [/^process$/i, /proses/i, /station/i, /machine/i, /mesin/i, /stage/i, /work\s*center/i],
    },
    {
      role: 'productGroup',
      preferredTypes: ['categorical'],
      patterns: [/^group$/i, /product\s*group/i, /kategori/i, /category/i, /family/i, /grup/i],
    },
    {
      role: 'productCode',
      preferredTypes: ['categorical'],
      patterns: [/^product\s*code$/i, /part\s*(no|number|code)/i, /item\s*code/i, /sku/i, /kode\s*produk/i, /produk/i],
    },
    {
      role: 'operator',
      preferredTypes: ['categorical'],
      patterns: [/^employee$/i, /operator/i, /inspector/i, /pic/i, /karyawan/i, /nama/i, /staff/i],
    },
    {
      role: 'batchId',
      preferredTypes: ['categorical'],
      patterns: [/^pdo$/i, /^wo$/i, /work\s*order/i, /batch/i, /lot\s*(no|id)/i, /order\s*no/i],
    },
    {
      role: 'period',
      preferredTypes: ['categorical'],
      patterns: [/^pdo\s*sum$/i, /period/i, /periode/i, /bulan/i, /month/i, /week/i],
    },
  ];

  const assignedKeys = new Set<string>();

  for (const { role, preferredTypes, patterns } of matchers) {
    let found: string | null = null;
    for (const pattern of patterns) {
      const candidate = columns.find(
        (c) =>
          !assignedKeys.has(c.key) &&
          pattern.test(c.key) &&
          (!preferredTypes || preferredTypes.includes(c.type))
      );
      if (candidate) {
        found = candidate.key;
        break;
      }
    }
    if (!found) {
      for (const pattern of patterns) {
        const candidate = columns.find((c) => !assignedKeys.has(c.key) && pattern.test(c.key));
        if (candidate) {
          found = candidate.key;
          break;
        }
      }
    }
    if (found) {
      mapping[role] = found;
      assignedKeys.add(found);
    }
  }

  // Fallbacks if numeric columns weren't matched by name
  const numericCols = columns.filter((c) => c.type === 'numeric');
  if (!mapping.rejectQty && numericCols.length >= 1) {
    mapping.rejectQty = numericCols[0].key;
  }
  if (!mapping.totalQty && numericCols.length >= 2) {
    const other = numericCols.find((c) => c.key !== mapping.rejectQty);
    if (other) mapping.totalQty = other.key;
  }

  return mapping;
}

function buildDatasetFromRawMatrix(
  headersRaw: string[],
  dataRows: unknown[][],
  fileName: string,
  delimiterDetected?: string
): ParsedDataset {
  // Deduplicate and clean headers
  const seenHeaders = new Map<string, number>();
  const headers = headersRaw.map((h, idx) => {
    const base = normalizeWhitespace(String(h ?? '')) || `KOLOM_${idx + 1}`;
    const count = seenHeaders.get(base) ?? 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  // First pass: collect non-empty raw values per column to infer data types
  const colRawSamples: unknown[][] = headers.map(() => []);
  const rawObjects: RawRow[] = [];

  for (const r of dataRows) {
    const obj: RawRow = {};
    let hasAnyValue = false;
    for (let c = 0; c < headers.length; c++) {
      const rawCell = r[c];
      let cleaned: string | number | boolean | null = null;
      if (rawCell instanceof Date && !Number.isNaN(rawCell.getTime())) {
        cleaned = parseDateToIso(rawCell);
      } else if (typeof rawCell === 'number' && Number.isFinite(rawCell)) {
        cleaned = rawCell;
      } else if (typeof rawCell === 'boolean') {
        cleaned = rawCell;
      } else if (rawCell !== null && rawCell !== undefined) {
        const s = normalizeWhitespace(String(rawCell));
        cleaned = s === '' ? null : s;
      }
      if (cleaned !== null) {
        hasAnyValue = true;
        colRawSamples[c].push(cleaned);
      }
      obj[headers[c]] = cleaned;
    }
    if (hasAnyValue) {
      rawObjects.push(obj);
    }
  }

  // Infer column types
  const colTypes: Record<string, ColumnDataType> = {};
  for (let c = 0; c < headers.length; c++) {
    const key = headers[c];
    const samples = colRawSamples[c];
    if (samples.length === 0) {
      colTypes[key] = 'categorical';
      continue;
    }

    let dateValid = 0;
    let boolValid = 0;
    let numValid = 0;

    for (const v of samples) {
      if (parseDateToIso(v) !== null) dateValid++;
      if (normalizeBooleanToken(v) !== null) boolValid++;
      if (parseNumericValue(v) !== null) numValid++;
    }

    const total = samples.length;
    const isDateHeader = /date|tanggal|tgl/i.test(key);
    const isCodeOrIdHeader = /code|id|pdo|lot|batch|no\b|sku/i.test(key) && !/qty|jumlah|total|count/i.test(key);

    if (dateValid / total >= 0.8 || (isDateHeader && dateValid / total >= 0.5)) {
      colTypes[key] = 'date';
    } else if (boolValid / total >= 0.9 && !/qty|jumlah|total|count/i.test(key)) {
      colTypes[key] = 'boolean';
    } else if (numValid / total >= 0.85 && !isCodeOrIdHeader) {
      colTypes[key] = 'numeric';
    } else {
      colTypes[key] = 'categorical';
    }
  }

  // Second pass: construct normalized ParsedRows and compute ColumnSchemas
  const parsedRows: ParsedRow[] = [];
  const optionCountMaps: Record<string, Record<string, number>> = {};
  const minNums: Record<string, number> = {};
  const maxNums: Record<string, number> = {};
  const minDates: Record<string, string> = {};
  const maxDates: Record<string, string> = {};
  const nullCounts: Record<string, number> = {};

  for (const key of headers) {
    optionCountMaps[key] = {};
    nullCounts[key] = 0;
  }

  rawObjects.forEach((raw, idx) => {
    const values: Record<string, string | number | boolean | null> = {};
    const dates: Record<string, string | null> = {};

    for (const key of headers) {
      const cell = raw[key];
      const type = colTypes[key];

      if (cell === null || cell === undefined || cell === '') {
        values[key] = null;
        dates[key] = null;
        nullCounts[key]++;
        continue;
      }

      if (type === 'date') {
        const iso = parseDateToIso(cell);
        values[key] = iso ?? String(cell);
        dates[key] = iso;
        if (iso) {
          if (!minDates[key] || iso < minDates[key]) minDates[key] = iso;
          if (!maxDates[key] || iso > maxDates[key]) maxDates[key] = iso;
        }
      } else if (type === 'boolean') {
        const b = normalizeBooleanToken(cell);
        const label = b ?? String(cell).toUpperCase();
        values[key] = label;
        dates[key] = null;
        optionCountMaps[key][label] = (optionCountMaps[key][label] ?? 0) + 1;
      } else if (type === 'numeric') {
        const num = parseNumericValue(cell);
        values[key] = num;
        dates[key] = null;
        if (num !== null) {
          if (minNums[key] === undefined || num < minNums[key]) minNums[key] = num;
          if (maxNums[key] === undefined || num > maxNums[key]) maxNums[key] = num;
        } else {
          nullCounts[key]++;
        }
      } else {
        const str = normalizeWhitespace(String(cell));
        values[key] = str;
        dates[key] = null;
        optionCountMaps[key][str] = (optionCountMaps[key][str] ?? 0) + 1;
      }
    }

    parsedRows.push({ __rowIndex: idx + 1, raw, values, dates });
  });

  const columns: ColumnSchema[] = headers.map((key) => {
    const type = colTypes[key];
    const counts = optionCountMaps[key];
    const options =
      type === 'categorical' || type === 'boolean'
        ? Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0) || a.localeCompare(b))
        : undefined;

    const uniqueCount =
      options !== undefined
        ? options.length
        : new Set(parsedRows.map((r) => r.values[key]).filter((v) => v !== null)).size;

    return {
      key,
      label: key,
      type,
      uniqueCount,
      nullCount: nullCounts[key],
      minNumber: minNums[key],
      maxNumber: maxNums[key],
      minDate: minDates[key],
      maxDate: maxDates[key],
      options,
      optionCounts: options !== undefined ? counts : undefined,
    };
  });

  const roleMapping = inferRoleMapping(columns);

  // Detect whether batchId has duplicate entries (e.g. multiple reject lines sharing the same PDO)
  let hasDuplicateBatches = false;
  if (roleMapping.batchId) {
    const batchKey = roleMapping.batchId;
    const seen = new Set<string>();
    for (const row of parsedRows) {
      const val = row.values[batchKey];
      if (val !== null && val !== undefined) {
        const s = String(val);
        if (seen.has(s)) {
          hasDuplicateBatches = true;
          break;
        }
        seen.add(s);
      }
    }
  }

  return {
    fileName,
    uploadedAt: new Date().toISOString(),
    rows: parsedRows,
    columns,
    roleMapping,
    hasDuplicateBatches,
    delimiterDetected,
  };
}

export function parseCsvString(csvText: string, fileName: string): ParsedDataset {
  const cleanedText = csvText.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(cleanedText);
  const matrix = parseCsvLines(cleanedText, delimiter);
  if (matrix.length < 2) {
    throw new Error('File CSV kosong atau tidak memiliki baris data di bawah header.');
  }
  const [headers, ...body] = matrix;
  return buildDatasetFromRawMatrix(headers, body, fileName, delimiter);
}

export async function parseUploadedFile(file: File): Promise<ParsedDataset> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') {
    const text = await file.text();
    return parseCsvString(text, file.name);
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('Workbook Excel tidak memiliki worksheet.');
    }
    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: null,
      raw: true,
    });
    const nonEmptyRows = matrix.filter(
      (r) => Array.isArray(r) && r.some((cell) => cell !== null && String(cell).trim() !== '')
    );
    if (nonEmptyRows.length < 2) {
      throw new Error('Sheet pertama pada file Excel tidak memiliki data yang valid.');
    }
    const headers = (nonEmptyRows[0] as unknown[]).map((h) => String(h ?? ''));
    const body = nonEmptyRows.slice(1) as unknown[][];
    return buildDatasetFromRawMatrix(headers, body, file.name);
  }

  throw new Error('Format file tidak didukung. Gunakan file .CSV, .XLS, atau .XLSX.');
}

export function createInitialFilterState(columns: ColumnSchema[]): FilterState {
  const state: FilterState = {};
  for (const col of columns) {
    if (col.type === 'date') {
      state[col.key] = {
        type: 'date',
        startDate: col.minDate ?? '',
        endDate: col.maxDate ?? '',
      };
    } else if (col.type === 'boolean') {
      state[col.key] = {
        type: 'boolean',
        boolValue: 'ALL',
      };
    } else if (col.type === 'numeric') {
      state[col.key] = {
        type: 'numeric',
        min: null,
        max: null,
      };
    } else {
      state[col.key] = {
        type: 'categorical',
        selected: [],
      };
    }
  }
  return state;
}

export function formatIsoDateDisplay(iso: string | null | undefined): string {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
