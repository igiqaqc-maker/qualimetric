export type ColumnDataType = 'date' | 'boolean' | 'numeric' | 'categorical';

export type SemanticRole =
  | 'date'
  | 'rejectQty'
  | 'totalQty'
  | 'rejectCode'
  | 'isRawMaterial'
  | 'area'
  | 'process'
  | 'productGroup'
  | 'productCode'
  | 'operator'
  | 'batchId'
  | 'period';

export interface ColumnSchema {
  key: string;
  label: string;
  type: ColumnDataType;
  uniqueCount: number;
  nullCount: number;
  minNumber?: number;
  maxNumber?: number;
  minDate?: string; // ISO YYYY-MM-DD
  maxDate?: string; // ISO YYYY-MM-DD
  options?: string[]; // sorted unique values for categorical/boolean
  optionCounts?: Record<string, number>;
}

export type RawRow = Record<string, string | number | boolean | null>;

export interface ParsedRow {
  __rowIndex: number;
  raw: RawRow;
  /** Normalized typed values per column key */
  values: Record<string, string | number | boolean | null>;
  /** ISO date strings (YYYY-MM-DD) for date columns */
  dates: Record<string, string | null>;
}

export type RoleMapping = Record<SemanticRole, string | null>;

export interface ParsedDataset {
  fileName: string;
  uploadedAt: string;
  rows: ParsedRow[];
  columns: ColumnSchema[];
  roleMapping: RoleMapping;
  hasDuplicateBatches: boolean;
  delimiterDetected?: string;
}

export interface ColumnFilterValue {
  type: ColumnDataType;
  // categorical
  selected?: string[];
  // boolean ('ALL' | 'YES' | 'NO')
  boolValue?: 'ALL' | 'YES' | 'NO';
  // numeric
  min?: number | null;
  max?: number | null;
  // date (ISO YYYY-MM-DD)
  startDate?: string;
  endDate?: string;
}

export type FilterState = Record<string, ColumnFilterValue>;

export type ProductionBasis = 'unique_batch' | 'row_sum';

export interface KpiSummary {
  totalRejectQty: number;
  totalProductionQty: number;
  totalGoodQty: number;
  rejectRatePct: number;
  yieldRatePct: number;
  ppm: number;
  sigmaLevel: number;
  recordCount: number;
  uniqueBatchCount: number;
  uniqueDefectTypes: number;
  rawMaterialRejectQty: number;
  rawMaterialSharePct: number;
  processRejectQty: number;
  processSharePct: number;
  statusLevel: 'excellent' | 'nominal' | 'warning' | 'critical';
  statusLabel: string;
}

export interface DescriptiveStats {
  count: number;
  sum: number;
  mean: number;
  median: number;
  mode: number | null;
  stdDev: number;
  variance: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
  cvPct: number;
  skewness: number;
  pareto80DefectCount: number;
  pareto80DefectRatioPct: number;
  avgRejectPerBatch: number;
  maxBatchRejectRatePct: number;
  highestRiskBatchId: string | null;
}

export interface ParetoItem {
  code: string;
  rejectQty: number;
  sharePct: number;
  cumulativeQty: number;
  cumulativePct: number;
  recordCount: number;
  rawMaterialQty: number;
  processQty: number;
  dominantSource: 'Bahan Baku' | 'Proses' | 'Campuran';
  isVitalFew: boolean;
}

export interface DimensionMetricItem {
  name: string;
  rejectQty: number;
  productionQty: number;
  goodQty: number;
  rejectRatePct: number;
  yieldRatePct: number;
  shareOfRejectPct: number;
  recordCount: number;
  batchCount: number;
  rawMaterialQty: number;
  processQty: number;
}

export interface TrendPoint {
  label: string;
  sortKey: string;
  rejectQty: number;
  productionQty: number;
  rejectRatePct: number;
  yieldRatePct: number;
  rawMaterialQty: number;
  processQty: number;
  recordCount: number;
}

export interface BatchAuditItem {
  batchId: string;
  period: string;
  area: string;
  process: string;
  productCode: string;
  productGroup: string;
  productionQty: number;
  rejectQty: number;
  goodQty: number;
  rejectRatePct: number;
  yieldRatePct: number;
  defectCount: number;
  topDefect: string;
  rawMaterialQty: number;
  processQty: number;
}

export interface RawMaterialBreakdown {
  name: string;
  key: 'YES' | 'NO' | 'UNKNOWN';
  qty: number;
  sharePct: number;
  recordCount: number;
  topDefects: Array<{ code: string; qty: number }>;
}

export interface QaConclusionSection {
  executiveSummary: string;
  qualityStatus: {
    level: 'excellent' | 'nominal' | 'warning' | 'critical';
    label: string;
    detail: string;
    isoReference: string;
  };
  paretoFindings: {
    headline: string;
    vitalFewCodes: string[];
    vitalFewSharePct: number;
    detail: string;
  };
  rootCauseAttribution: {
    dominantFactor: 'Bahan Baku (IQC / Supplier)' | 'Proses Internal (IPQC / Manufaktur)' | 'Seimbang (Material & Proses)';
    detail: string;
  };
  hotspotFindings: string[];
  capaRecommendations: Array<{
    phase: 'Plan' | 'Do' | 'Check' | 'Act';
    title: string;
    action: string;
    priority: 'Tinggi' | 'Sedang' | 'Pemantauan';
  }>;
}

export interface AnalyticsResult {
  filteredRows: ParsedRow[];
  kpi: KpiSummary;
  stats: DescriptiveStats;
  pareto: ParetoItem[];
  byDimension: Record<string, DimensionMetricItem[]>;
  trend: TrendPoint[];
  trendMode: 'date' | 'period';
  batchAudit: BatchAuditItem[];
  rawMaterialBreakdown: RawMaterialBreakdown[];
  conclusions: QaConclusionSection;
}
