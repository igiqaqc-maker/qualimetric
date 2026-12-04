import type {
  AnalyticsResult,
  BatchAuditItem,
  DescriptiveStats,
  DimensionMetricItem,
  FilterState,
  KpiSummary,
  ParetoItem,
  ParsedDataset,
  ParsedRow,
  ProductionBasis,
  RawMaterialBreakdown,
  RoleMapping,
  TrendPoint,
} from '../types/qa';
import { formatIsoDateDisplay, normalizeBooleanToken } from './dataParser';
import { generateQaConclusions } from './qaConclusionEngine';

/**
 * Standard normal inverse CDF (Acklam's approximation) used to estimate Six Sigma level
 * with standard 1.5 sigma long-term shift.
 */
function inverseNormalCdf(p: number): number {
  const clamped = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  let q: number;
  let r: number;
  if (clamped < pLow) {
    q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (clamped <= pHigh) {
    q = clamped - 0.5;
    r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}

function estimateSigmaLevel(yieldRatio: number): number {
  if (yieldRatio >= 0.9999966) return 6.0;
  if (yieldRatio <= 0.0001) return 0;
  const z = inverseNormalCdf(yieldRatio) + 1.5;
  return Math.max(0, Math.min(6, z));
}

function getNumeric(row: ParsedRow, key: string | null): number {
  if (!key) return 0;
  const v = row.values[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function getString(row: ParsedRow, key: string | null, fallback = 'Tidak Tercatat'): string {
  if (!key) return fallback;
  const v = row.values[key];
  if (v === null || v === undefined || v === '') return fallback;
  return String(v);
}

function getRawMaterialFlag(row: ParsedRow, key: string | null): 'YES' | 'NO' | 'UNKNOWN' {
  if (!key) return 'UNKNOWN';
  const v = row.values[key];
  const norm = normalizeBooleanToken(v);
  return norm ?? 'UNKNOWN';
}

export function applyFilters(
  rows: ParsedRow[],
  filters: FilterState,
  globalSearch: string
): ParsedRow[] {
  const searchLower = globalSearch.trim().toLowerCase();

  return rows.filter((row) => {
    for (const [colKey, f] of Object.entries(filters)) {
      if (f.type === 'date') {
        const iso = row.dates[colKey];
        if (f.startDate && iso && iso < f.startDate) return false;
        if (f.endDate && iso && iso > f.endDate) return false;
        if ((f.startDate || f.endDate) && !iso) return false;
      } else if (f.type === 'boolean') {
        if (f.boolValue && f.boolValue !== 'ALL') {
          const v = normalizeBooleanToken(row.values[colKey]);
          if (v !== f.boolValue) return false;
        }
      } else if (f.type === 'numeric') {
        const v = row.values[colKey];
        const hasMin = f.min !== null && f.min !== undefined && !Number.isNaN(f.min);
        const hasMax = f.max !== null && f.max !== undefined && !Number.isNaN(f.max);
        if (hasMin || hasMax) {
          if (typeof v !== 'number') return false;
          if (hasMin && v < (f.min as number)) return false;
          if (hasMax && v > (f.max as number)) return false;
        }
      } else if (f.type === 'categorical') {
        if (f.selected && f.selected.length > 0) {
          const valStr = row.values[colKey] === null || row.values[colKey] === undefined ? '' : String(row.values[colKey]);
          if (!f.selected.includes(valStr)) return false;
        }
      }
    }

    if (searchLower) {
      const matched = Object.values(row.values).some(
        (v) => v !== null && v !== undefined && String(v).toLowerCase().includes(searchLower)
      );
      if (!matched) return false;
    }

    return true;
  });
}

function computeProductionQtyForSubset(
  rows: ParsedRow[],
  roleMapping: RoleMapping,
  basis: ProductionBasis
): { productionQty: number; uniqueBatchCount: number } {
  const totalKey = roleMapping.totalQty;
  const batchKey = roleMapping.batchId;

  if (!totalKey) {
    const batchCount = batchKey
      ? new Set(rows.map((r) => getString(r, batchKey, `__row_${r.__rowIndex}`))).size
      : rows.length;
    return { productionQty: 0, uniqueBatchCount: batchCount };
  }

  if (basis === 'unique_batch' && batchKey) {
    const batchMap = new Map<string, number>();
    for (const r of rows) {
      const batchId = getString(r, batchKey, `__row_${r.__rowIndex}`);
      const qty = getNumeric(r, totalKey);
      const prev = batchMap.get(batchId) ?? 0;
      if (qty > prev) {
        batchMap.set(batchId, qty);
      }
    }
    let sum = 0;
    batchMap.forEach((v) => {
      sum += v;
    });
    return { productionQty: sum, uniqueBatchCount: batchMap.size };
  }

  let sum = 0;
  const batchSet = new Set<string>();
  for (const r of rows) {
    sum += getNumeric(r, totalKey);
    batchSet.add(batchKey ? getString(r, batchKey, `__row_${r.__rowIndex}`) : `__row_${r.__rowIndex}`);
  }
  return { productionQty: sum, uniqueBatchCount: batchSet.size };
}

function computeQuartile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function computeDescriptiveStats(
  values: number[],
  pareto: ParetoItem[],
  batchAudit: BatchAuditItem[]
): DescriptiveStats {
  const n = values.length;
  if (n === 0) {
    return {
      count: 0,
      sum: 0,
      mean: 0,
      median: 0,
      mode: null,
      stdDev: 0,
      variance: 0,
      min: 0,
      max: 0,
      q1: 0,
      q3: 0,
      iqr: 0,
      cvPct: 0,
      skewness: 0,
      pareto80DefectCount: 0,
      pareto80DefectRatioPct: 0,
      avgRejectPerBatch: 0,
      maxBatchRejectRatePct: 0,
      highestRiskBatchId: null,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = computeQuartile(sorted, 0.5);
  const q1 = computeQuartile(sorted, 0.25);
  const q3 = computeQuartile(sorted, 0.75);
  const iqr = q3 - q1;

  // Mode
  const freq = new Map<number, number>();
  let maxFreq = 0;
  let modeVal: number | null = null;
  for (const v of sorted) {
    const f = (freq.get(v) ?? 0) + 1;
    freq.set(v, f);
    if (f > maxFreq) {
      maxFreq = f;
      modeVal = v;
    }
  }
  if (maxFreq <= 1) modeVal = null;

  const variance =
    n > 1 ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const cvPct = mean > 0 ? (stdDev / mean) * 100 : 0;

  let skewness = 0;
  if (n > 2 && stdDev > 0) {
    const m3 = sorted.reduce((acc, v) => acc + ((v - mean) / stdDev) ** 3, 0);
    skewness = (n / ((n - 1) * (n - 2))) * m3;
  }

  const vitalFewCount = pareto.filter((p) => p.isVitalFew).length;
  const paretoRatio = pareto.length > 0 ? (vitalFewCount / pareto.length) * 100 : 0;

  const avgRejectPerBatch = batchAudit.length > 0 ? sum / batchAudit.length : 0;
  const worstBatch = [...batchAudit].sort((a, b) => b.rejectRatePct - a.rejectRatePct)[0];

  return {
    count: n,
    sum,
    mean,
    median,
    mode: modeVal,
    stdDev,
    variance,
    min: sorted[0],
    max: sorted[n - 1],
    q1,
    q3,
    iqr,
    cvPct,
    skewness,
    pareto80DefectCount: vitalFewCount,
    pareto80DefectRatioPct: paretoRatio,
    avgRejectPerBatch,
    maxBatchRejectRatePct: worstBatch?.rejectRatePct ?? 0,
    highestRiskBatchId: worstBatch?.batchId ?? null,
  };
}

function romanPeriodSortKey(period: string): string {
  const romans: Record<string, number> = {
    I: 1,
    II: 2,
    III: 3,
    IV: 4,
    V: 5,
    VI: 6,
    VII: 7,
    VIII: 8,
    IX: 9,
    X: 10,
    XI: 11,
    XII: 12,
  };
  const m = /^([IVX]+)\s*[/\-]\s*(\d{2,4})$/i.exec(period.trim());
  if (m) {
    const month = romans[m[1].toUpperCase()] ?? 0;
    let year = Number(m[2]);
    if (year < 100) year += 2000;
    return `${year}-${String(month).padStart(2, '0')}`;
  }
  return period;
}

function buildDimensionBreakdown(
  rows: ParsedRow[],
  dimKey: string | null,
  roleMapping: RoleMapping,
  basis: ProductionBasis,
  grandTotalReject: number
): DimensionMetricItem[] {
  if (!dimKey) return [];
  const groups = new Map<string, ParsedRow[]>();
  for (const r of rows) {
    const name = getString(r, dimKey, 'Tidak Tercatat');
    const list = groups.get(name);
    if (list) list.push(r);
    else groups.set(name, [r]);
  }

  const items: DimensionMetricItem[] = [];
  groups.forEach((subset, name) => {
    let rejectQty = 0;
    let rawMaterialQty = 0;
    let processQty = 0;
    for (const r of subset) {
      const rq = getNumeric(r, roleMapping.rejectQty);
      rejectQty += rq;
      const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
      if (flag === 'YES') rawMaterialQty += rq;
      else if (flag === 'NO') processQty += rq;
    }

    const { productionQty, uniqueBatchCount } = computeProductionQtyForSubset(
      subset,
      roleMapping,
      basis
    );
    const rejectRatePct = productionQty > 0 ? Math.min(100, (rejectQty / productionQty) * 100) : 0;
    const yieldRatePct = productionQty > 0 ? Math.max(0, 100 - rejectRatePct) : 0;
    const goodQty = Math.max(0, productionQty - rejectQty);
    const shareOfRejectPct = grandTotalReject > 0 ? (rejectQty / grandTotalReject) * 100 : 0;

    items.push({
      name,
      rejectQty,
      productionQty,
      goodQty,
      rejectRatePct,
      yieldRatePct,
      shareOfRejectPct,
      recordCount: subset.length,
      batchCount: uniqueBatchCount,
      rawMaterialQty,
      processQty,
    });
  });

  return items.sort((a, b) => b.rejectQty - a.rejectQty);
}

export function computeAnalytics(params: {
  dataset: ParsedDataset;
  filters: FilterState;
  globalSearch: string;
  productionBasis: ProductionBasis;
  targetRejectPct: number;
}): AnalyticsResult {
  const { dataset, filters, globalSearch, productionBasis, targetRejectPct } = params;
  const { roleMapping } = dataset;

  const filteredRows = applyFilters(dataset.rows, filters, globalSearch);

  let totalRejectQty = 0;
  let rawMaterialRejectQty = 0;
  let processRejectQty = 0;
  const rejectValues: number[] = [];

  for (const r of filteredRows) {
    const rq = getNumeric(r, roleMapping.rejectQty);
    totalRejectQty += rq;
    rejectValues.push(rq);
    const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
    if (flag === 'YES') rawMaterialRejectQty += rq;
    else if (flag === 'NO') processRejectQty += rq;
  }

  const { productionQty: totalProductionQty, uniqueBatchCount } = computeProductionQtyForSubset(
    filteredRows,
    roleMapping,
    productionBasis
  );

  const hasProductionQty = Boolean(roleMapping.totalQty && totalProductionQty > 0);
  const rawRejectRatio = hasProductionQty ? totalRejectQty / totalProductionQty : 0;
  const rejectRatePct = hasProductionQty ? Math.min(100, rawRejectRatio * 100) : 0;
  const yieldRatePct = hasProductionQty ? Math.max(0, 100 - rejectRatePct) : 0;
  const totalGoodQty = hasProductionQty ? Math.max(0, totalProductionQty - totalRejectQty) : 0;
  const ppm = hasProductionQty ? Math.round(Math.min(1, rawRejectRatio) * 1_000_000) : 0;
  const sigmaLevel = hasProductionQty ? estimateSigmaLevel(yieldRatePct / 100) : 0;

  const classifiedTotal = rawMaterialRejectQty + processRejectQty;
  const rawMaterialSharePct = classifiedTotal > 0 ? (rawMaterialRejectQty / classifiedTotal) * 100 : 0;
  const processSharePct = classifiedTotal > 0 ? (processRejectQty / classifiedTotal) * 100 : 0;

  // Pareto by reject code
  const defectMap = new Map<
    string,
    { qty: number; count: number; rawQty: number; procQty: number }
  >();
  for (const r of filteredRows) {
    const code = getString(r, roleMapping.rejectCode, 'Tidak Terklasifikasi');
    const rq = getNumeric(r, roleMapping.rejectQty);
    const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
    const entry = defectMap.get(code) ?? { qty: 0, count: 0, rawQty: 0, procQty: 0 };
    entry.qty += rq;
    entry.count += 1;
    if (flag === 'YES') entry.rawQty += rq;
    else if (flag === 'NO') entry.procQty += rq;
    defectMap.set(code, entry);
  }

  const sortedDefects = Array.from(defectMap.entries()).sort((a, b) => b[1].qty - a[1].qty);
  let cumulativeQty = 0;
  let passed80Threshold = false;

  const pareto: ParetoItem[] = sortedDefects.map(([code, data], idx) => {
    cumulativeQty += data.qty;
    const sharePct = totalRejectQty > 0 ? (data.qty / totalRejectQty) * 100 : 0;
    const cumulativePct = totalRejectQty > 0 ? (cumulativeQty / totalRejectQty) * 100 : 0;
    const isVitalFew = idx === 0 || !passed80Threshold;
    if (cumulativePct >= 80) {
      passed80Threshold = true;
    }

    let dominantSource: ParetoItem['dominantSource'] = 'Proses';
    if (data.rawQty > 0 && data.procQty > 0) {
      dominantSource =
        data.rawQty / (data.rawQty + data.procQty) >= 0.7
          ? 'Bahan Baku'
          : data.procQty / (data.rawQty + data.procQty) >= 0.7
            ? 'Proses'
            : 'Campuran';
    } else if (data.rawQty > 0) {
      dominantSource = 'Bahan Baku';
    }

    return {
      code,
      rejectQty: data.qty,
      sharePct,
      cumulativeQty,
      cumulativePct,
      recordCount: data.count,
      rawMaterialQty: data.rawQty,
      processQty: data.procQty,
      dominantSource,
      isVitalFew,
    };
  });

  // Status evaluation
  let statusLevel: KpiSummary['statusLevel'] = 'nominal';
  let statusLabel = 'Terkendali (Sesuai Target)';
  if (!hasProductionQty) {
    statusLevel = 'nominal';
    statusLabel = 'Volume Reject Terpantau';
  } else if (rejectRatePct <= targetRejectPct * 0.5) {
    statusLevel = 'excellent';
    statusLabel = 'Sangat Baik (Optimal)';
  } else if (rejectRatePct <= targetRejectPct) {
    statusLevel = 'nominal';
    statusLabel = 'Dalam Target Toleransi';
  } else if (rejectRatePct <= targetRejectPct * 2) {
    statusLevel = 'warning';
    statusLabel = 'Waspada (Melebihi Target)';
  } else {
    statusLevel = 'critical';
    statusLabel = 'Kritis (Perlu CAPA Segera)';
  }

  const kpi: KpiSummary = {
    totalRejectQty,
    totalProductionQty,
    totalGoodQty,
    rejectRatePct,
    yieldRatePct,
    ppm,
    sigmaLevel,
    recordCount: filteredRows.length,
    uniqueBatchCount,
    uniqueDefectTypes: pareto.length,
    rawMaterialRejectQty,
    rawMaterialSharePct,
    processRejectQty,
    processSharePct,
    statusLevel,
    statusLabel,
  };

  // Multi-dimensional breakdowns
  const byDimension: Record<string, DimensionMetricItem[]> = {
    process: buildDimensionBreakdown(
      filteredRows,
      roleMapping.process,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
    area: buildDimensionBreakdown(
      filteredRows,
      roleMapping.area,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
    productGroup: buildDimensionBreakdown(
      filteredRows,
      roleMapping.productGroup,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
    productCode: buildDimensionBreakdown(
      filteredRows,
      roleMapping.productCode,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
    operator: buildDimensionBreakdown(
      filteredRows,
      roleMapping.operator,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
    period: buildDimensionBreakdown(
      filteredRows,
      roleMapping.period,
      roleMapping,
      productionBasis,
      totalRejectQty
    ),
  };

  // Trend analysis: prefer date if >= 2 distinct dates, else period if available
  const dateGroups = new Map<string, ParsedRow[]>();
  if (roleMapping.date) {
    for (const r of filteredRows) {
      const iso = r.dates[roleMapping.date];
      if (iso) {
        const list = dateGroups.get(iso);
        if (list) list.push(r);
        else dateGroups.set(iso, [r]);
      }
    }
  }

  const periodGroups = new Map<string, ParsedRow[]>();
  if (roleMapping.period) {
    for (const r of filteredRows) {
      const p = getString(r, roleMapping.period, '');
      if (p) {
        const list = periodGroups.get(p);
        if (list) list.push(r);
        else periodGroups.set(p, [r]);
      }
    }
  }

  const usePeriodTrend =
    dateGroups.size < 2 && periodGroups.size >= 2
      ? true
      : dateGroups.size === 0 && periodGroups.size > 0;
  const trendMode: 'date' | 'period' = usePeriodTrend ? 'period' : 'date';
  const activeTrendMap = usePeriodTrend ? periodGroups : dateGroups;

  const trend: TrendPoint[] = Array.from(activeTrendMap.entries())
    .map(([key, subset]) => {
      let rq = 0;
      let rawQ = 0;
      let procQ = 0;
      for (const r of subset) {
        const val = getNumeric(r, roleMapping.rejectQty);
        rq += val;
        const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
        if (flag === 'YES') rawQ += val;
        else if (flag === 'NO') procQ += val;
      }
      const { productionQty } = computeProductionQtyForSubset(subset, roleMapping, productionBasis);
      const rr = productionQty > 0 ? Math.min(100, (rq / productionQty) * 100) : 0;
      const yr = productionQty > 0 ? Math.max(0, 100 - rr) : 0;
      return {
        label: usePeriodTrend ? key : formatIsoDateDisplay(key),
        sortKey: usePeriodTrend ? romanPeriodSortKey(key) : key,
        rejectQty: rq,
        productionQty,
        rejectRatePct: rr,
        yieldRatePct: yr,
        rawMaterialQty: rawQ,
        processQty: procQ,
        recordCount: subset.length,
      };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  // Batch / PDO Audit Table
  const batchGroups = new Map<string, ParsedRow[]>();
  for (const r of filteredRows) {
    const batchId = roleMapping.batchId
      ? getString(r, roleMapping.batchId, `Baris #${r.__rowIndex}`)
      : `Baris #${r.__rowIndex}`;
    const list = batchGroups.get(batchId);
    if (list) list.push(r);
    else batchGroups.set(batchId, [r]);
  }

  const batchAudit: BatchAuditItem[] = Array.from(batchGroups.entries())
    .map(([batchId, subset]) => {
      let rejectQty = 0;
      let rawMaterialQty = 0;
      let processQty = 0;
      const defCounts = new Map<string, number>();

      for (const r of subset) {
        const rq = getNumeric(r, roleMapping.rejectQty);
        rejectQty += rq;
        const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
        if (flag === 'YES') rawMaterialQty += rq;
        else if (flag === 'NO') processQty += rq;
        const dc = getString(r, roleMapping.rejectCode, '-');
        defCounts.set(dc, (defCounts.get(dc) ?? 0) + rq);
      }

      const { productionQty } = computeProductionQtyForSubset(
        subset,
        roleMapping,
        productionBasis
      );
      const rejectRatePct = productionQty > 0 ? Math.min(100, (rejectQty / productionQty) * 100) : 0;
      const yieldRatePct = productionQty > 0 ? Math.max(0, 100 - rejectRatePct) : 0;
      const topDefect =
        Array.from(defCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-';

      const first = subset[0];
      return {
        batchId,
        period: getString(first, roleMapping.period, '-'),
        area: getString(first, roleMapping.area, '-'),
        process: getString(first, roleMapping.process, '-'),
        productCode: getString(first, roleMapping.productCode, '-'),
        productGroup: getString(first, roleMapping.productGroup, '-'),
        productionQty,
        rejectQty,
        goodQty: Math.max(0, productionQty - rejectQty),
        rejectRatePct,
        yieldRatePct,
        defectCount: subset.length,
        topDefect,
        rawMaterialQty,
        processQty,
      };
    })
    .sort((a, b) => b.rejectQty - a.rejectQty);

  // Raw Material vs Internal Process Breakdown
  const rmBuckets: Record<
    'YES' | 'NO' | 'UNKNOWN',
    { qty: number; count: number; defects: Map<string, number> }
  > = {
    YES: { qty: 0, count: 0, defects: new Map() },
    NO: { qty: 0, count: 0, defects: new Map() },
    UNKNOWN: { qty: 0, count: 0, defects: new Map() },
  };

  for (const r of filteredRows) {
    const flag = getRawMaterialFlag(r, roleMapping.isRawMaterial);
    const rq = getNumeric(r, roleMapping.rejectQty);
    const code = getString(r, roleMapping.rejectCode, 'Lainnya');
    rmBuckets[flag].qty += rq;
    rmBuckets[flag].count += 1;
    rmBuckets[flag].defects.set(code, (rmBuckets[flag].defects.get(code) ?? 0) + rq);
  }

  const rawMaterialBreakdown: RawMaterialBreakdown[] = (
    [
      { key: 'NO' as const, name: 'Proses Internal (Manufaktur)' },
      { key: 'YES' as const, name: 'Bahan Baku (Raw Material)' },
      { key: 'UNKNOWN' as const, name: 'Tidak Terklasifikasi' },
    ] as const
  )
    .filter((item) => rmBuckets[item.key].qty > 0)
    .map((item) => {
      const b = rmBuckets[item.key];
      const topDefects = Array.from(b.defects.entries())
        .sort((aEntry, bEntry) => bEntry[1] - aEntry[1])
        .slice(0, 4)
        .map(([code, qty]) => ({ code, qty }));
      return {
        key: item.key,
        name: item.name,
        qty: b.qty,
        sharePct: totalRejectQty > 0 ? (b.qty / totalRejectQty) * 100 : 0,
        recordCount: b.count,
        topDefects,
      };
    });

  const stats = computeDescriptiveStats(rejectValues, pareto, batchAudit);

  const conclusions = generateQaConclusions({
    kpi,
    stats,
    pareto,
    byDimension,
    batchAudit,
    rawMaterialBreakdown,
    targetRejectPct,
    hasProductionQty,
  });

  return {
    filteredRows,
    kpi,
    stats,
    pareto,
    byDimension,
    trend,
    trendMode,
    batchAudit,
    rawMaterialBreakdown,
    conclusions,
  };
}
