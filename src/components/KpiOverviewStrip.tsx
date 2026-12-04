import type { KpiSummary, ProductionBasis } from '../types/qa';

interface KpiOverviewStripProps {
  kpi: KpiSummary;
  targetRejectPct: number;
  productionBasis: ProductionBasis;
}

function fmt(n: number, decimals = 0): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function KpiOverviewStrip({
  kpi,
  targetRejectPct,
  productionBasis,
}: KpiOverviewStripProps) {
  const hasProd = kpi.totalProductionQty > 0;

  const statusColorClass =
    kpi.statusLevel === 'excellent' || kpi.statusLevel === 'nominal'
      ? 'text-emerald-700'
      : kpi.statusLevel === 'warning'
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <section
      id="ringkasan"
      aria-label="Ringkasan KPI Kualitas"
      className="rounded-xl border border-slate-200 bg-white"
    >
      <div className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
        {/* 1. Total Reject */}
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Reject</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {fmt(kpi.totalRejectQty)}
            </span>
            <span className="text-xs text-slate-500">pcs</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {fmt(kpi.recordCount)} kejadian · {fmt(kpi.uniqueDefectTypes)} jenis cacat
          </div>
        </div>

        {/* 2. Reject Rate % */}
        <div className="p-5 sm:border-l sm:border-slate-200 lg:border-l-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Reject Rate</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              Target ≤ {fmt(targetRejectPct, 1)}%
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                hasProd ? statusColorClass : 'text-slate-900'
              }`}
            >
              {hasProd ? `${fmt(kpi.rejectRatePct, 2)}%` : '—'}
            </span>
          </div>
          <div className={`mt-2 text-xs font-medium ${statusColorClass}`}>
            {kpi.statusLabel}
          </div>
        </div>

        {/* 3. Yield Rate % */}
        <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Yield Rate</span>
            {hasProd && (
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {fmt(kpi.sigmaLevel, 2)}σ
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {hasProd ? `${fmt(kpi.yieldRatePct, 2)}%` : '—'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {hasProd
              ? `Good ${fmt(kpi.totalGoodQty)} pcs · ${fmt(kpi.ppm)} PPM`
              : 'Kolom Qty Produksi belum dipetakan'}
          </div>
        </div>

        {/* 4. Total Produksi */}
        <div className="p-5 sm:border-l sm:border-t sm:border-slate-200 lg:border-l-0 lg:border-t-0">
          <div className="text-xs font-medium text-slate-500">Total Produksi (PDO Qty)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {hasProd ? fmt(kpi.totalProductionQty) : '—'}
            </span>
            {hasProd && <span className="text-xs text-slate-500">pcs</span>}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {fmt(kpi.uniqueBatchCount)} PDO ·{' '}
            {productionBasis === 'unique_batch' ? 'Unik PDO' : 'Sum Baris'}
          </div>
        </div>

        {/* 5. Sumber Reject (Proses vs Bahan Baku) */}
        <div className="p-5 sm:col-span-2 sm:border-t sm:border-slate-200 lg:col-span-1 lg:border-t-0">
          <div className="text-xs font-medium text-slate-500">Sumber Reject (4M)</div>
          <div className="mt-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
            <span className="text-slate-900">
              Proses <strong>{fmt(kpi.processSharePct, 1)}%</strong>
            </span>
            <span className="text-amber-700">
              Material <strong>{fmt(kpi.rawMaterialSharePct, 1)}%</strong>
            </span>
          </div>
          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-blue-700 transition-all duration-300"
              style={{ width: `${Math.min(100, kpi.processSharePct)}%` }}
            />
            <div
              className="bg-amber-500 transition-all duration-300"
              style={{ width: `${Math.min(100, kpi.rawMaterialSharePct)}%` }}
            />
          </div>
          <div className="mt-2 font-mono text-[11px] tabular-nums text-slate-500">
            {fmt(kpi.processRejectQty)} vs {fmt(kpi.rawMaterialRejectQty)} pcs
          </div>
        </div>
      </div>
    </section>
  );
}
