import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsResult } from '../types/qa';

interface AnalyticsChartsGridProps {
  analytics: AnalyticsResult;
  targetRejectPct: number;
  selectedRejectCodes: string[];
  onToggleRejectCodeFilter: (code: string) => void;
  activeDimension: DimensionKey;
  onChangeActiveDimension: (dim: DimensionKey) => void;
}

export type DimensionKey =
  | 'process'
  | 'area'
  | 'productGroup'
  | 'productCode'
  | 'operator'
  | 'period';

export const DIMENSION_TABS: Array<{ key: DimensionKey; label: string }> = [
  { key: 'process', label: 'Proses' },
  { key: 'area', label: 'Area' },
  { key: 'productGroup', label: 'Grup Produk' },
  { key: 'productCode', label: 'Kode Produk' },
  { key: 'operator', label: 'Operator' },
  { key: 'period', label: 'Periode' },
];

function fmt(n: number, decimals = 0): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function truncateLabel(str: string, maxLen = 18): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

export function AnalyticsChartsGrid({
  analytics,
  targetRejectPct,
  selectedRejectCodes,
  onToggleRejectCodeFilter,
  activeDimension,
  onChangeActiveDimension,
}: AnalyticsChartsGridProps) {
  const [dimMetricMode, setDimMetricMode] = useState<'reject' | 'yield'>('reject');

  const paretoDisplay = useMemo(() => analytics.pareto.slice(0, 15), [analytics.pareto]);

  const availableDimensions = useMemo(() => {
    return DIMENSION_TABS.filter((t) => (analytics.byDimension[t.key]?.length ?? 0) > 0);
  }, [analytics.byDimension]);

  const effectiveDimKey: DimensionKey =
    (analytics.byDimension[activeDimension]?.length ?? 0) > 0
      ? activeDimension
      : (availableDimensions[0]?.key ?? 'process');

  const dimensionData = useMemo(() => {
    const raw = analytics.byDimension[effectiveDimKey] ?? [];
    return raw.slice(0, 10).map((item) => ({
      ...item,
      shortName: truncateLabel(item.name, 20),
    }));
  }, [analytics.byDimension, effectiveDimKey]);

  const rawMatColors: Record<string, string> = {
    NO: '#1d4ed8',
    YES: '#d97706',
    UNKNOWN: '#94a3b8',
  };

  if (analytics.filteredRows.length === 0) {
    return null;
  }

  return (
    <section id="visualisasi" aria-label="Visualisasi Grafik Interaktif" className="space-y-6">
      {/* 1. Primary Focal Anchor: Pareto Diagram */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Diagram Pareto Jenis Reject (Prinsip 80/20)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Menampilkan {paretoDisplay.length} jenis reject tertinggi beserta kurva persentase kumulatif. Klik batang grafik untuk memfilter jenis reject tertentu.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" />
              Vital Few (≤80%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" />
              Useful Many
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-red-600" />
              Kumulatif %
            </span>
          </div>
        </div>

        <div id="chart-export-pareto" className="mt-5 h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={paretoDisplay}
              margin={{ top: 14, right: 16, left: 0, bottom: 38 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="code"
                tick={{ fontSize: 11, fill: '#475569' }}
                interval={0}
                angle={-28}
                textAnchor="end"
                height={60}
                tickFormatter={(v: string) => truncateLabel(v, 16)}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: '#475569' }}
                tickLine={false}
                axisLine={false}
                label={{
                  value: 'Reject (pcs)',
                  angle: -90,
                  position: 'insideLeft',
                  style: { fontSize: 11, fill: '#64748b' },
                }}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={(v) => `${v}%`}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const item = payload[0].payload as AnalyticsResult['pareto'][number];
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
                      <div className="font-semibold text-slate-900">{item.code}</div>
                      <div className="mt-1.5 space-y-1 font-mono tabular-nums text-slate-700">
                        <div>Reject Qty: {fmt(item.rejectQty)} pcs ({fmt(item.sharePct, 2)}%)</div>
                        <div>Kumulatif: {fmt(item.cumulativePct, 2)}% ({fmt(item.cumulativeQty)} pcs)</div>
                        <div>Kejadian: {fmt(item.recordCount)} baris · {item.dominantSource}</div>
                        <div className="text-[11px] font-sans text-slate-500">
                          Kategori: {item.isVitalFew ? 'Vital Few (Prioritas 80%)' : 'Useful Many'}
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                yAxisId="right"
                y={80}
                stroke="#dc2626"
                strokeDasharray="4 4"
                label={{
                  value: 'Batas 80%',
                  position: 'insideTopRight',
                  fill: '#dc2626',
                  fontSize: 11,
                }}
              />
              <Bar
                yAxisId="left"
                dataKey="rejectQty"
                name="Reject Qty (pcs)"
                radius={[4, 4, 0, 0]}
                maxBarSize={44}
                cursor="pointer"
                onClick={(barData) => {
                  const payload = (barData as { payload?: { code?: string } })?.payload;
                  if (payload && typeof payload.code === 'string') {
                    onToggleRejectCodeFilter(payload.code);
                  }
                }}
              >
                {paretoDisplay.map((entry) => {
                  const isSelected = selectedRejectCodes.includes(entry.code);
                  const fill = isSelected
                    ? '#1e3a8a'
                    : entry.isVitalFew
                      ? '#1d4ed8'
                      : '#94a3b8';
                  return <Cell key={entry.code} fill={fill} />;
                })}
              </Bar>
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="cumulativePct"
                name="Kumulatif (%)"
                stroke="#dc2626"
                strokeWidth={2}
                dot={{ r: 3.5, fill: '#dc2626', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Dimensional Analysis: Reject % vs Yield % across Process / Area / Group / Product / Operator */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Analisis Komparatif Reject &amp; Yield per Dimensi
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Perbandingan volume reject, rasio Reject %, dan Yield % (Top 10 berdasarkan volume reject).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dimension Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {availableDimensions.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onChangeActiveDimension(tab.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    effectiveDimKey === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Metric Mode Toggle */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setDimMetricMode('reject')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  dimMetricMode === 'reject'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Qty &amp; Reject %
              </button>
              <button
                type="button"
                onClick={() => setDimMetricMode('yield')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  dimMetricMode === 'yield'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Yield % vs Reject %
              </button>
            </div>
          </div>
        </div>

        <div id="chart-export-dimension" className="mt-5 h-[330px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {dimMetricMode === 'reject' ? (
              <ComposedChart
                data={dimensionData}
                margin={{ top: 12, right: 16, left: 0, bottom: 44 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  interval={0}
                  angle={-24}
                  textAnchor="end"
                  height={66}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const d = payload[0].payload as AnalyticsResult['byDimension'][string][number];
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
                        <div className="font-semibold text-slate-900">{d.name}</div>
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums text-slate-700">
                          <div>Reject: {fmt(d.rejectQty)} pcs ({fmt(d.shareOfRejectPct, 1)}% share)</div>
                          <div>PDO Qty: {fmt(d.productionQty)} pcs ({fmt(d.batchCount)} PDO)</div>
                          <div>Reject Rate: {fmt(d.rejectRatePct, 2)}% · Yield: {fmt(d.yieldRatePct, 2)}%</div>
                          <div className="text-slate-500">
                            Proses: {fmt(d.processQty)} · Bahan Baku: {fmt(d.rawMaterialQty)}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  yAxisId="left"
                  dataKey="processQty"
                  stackId="a"
                  name="Proses Internal (pcs)"
                  fill="#1d4ed8"
                  maxBarSize={38}
                />
                <Bar
                  yAxisId="left"
                  dataKey="rawMaterialQty"
                  stackId="a"
                  name="Bahan Baku (pcs)"
                  fill="#d97706"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={38}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="rejectRatePct"
                  name="Reject Rate (%)"
                  stroke="#dc2626"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#dc2626' }}
                />
              </ComposedChart>
            ) : (
              <ComposedChart
                data={dimensionData}
                margin={{ top: 12, right: 16, left: 0, bottom: 44 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  interval={0}
                  angle={-24}
                  textAnchor="end"
                  height={66}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const d = payload[0].payload as AnalyticsResult['byDimension'][string][number];
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
                        <div className="font-semibold text-slate-900">{d.name}</div>
                        <div className="mt-1.5 space-y-1 font-mono tabular-nums text-slate-700">
                          <div className="text-emerald-700">Yield Rate: {fmt(d.yieldRatePct, 2)}%</div>
                          <div className="text-red-700">Reject Rate: {fmt(d.rejectRatePct, 2)}%</div>
                          <div>Good / PDO: {fmt(d.goodQty)} / {fmt(d.productionQty)} pcs</div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <ReferenceLine
                  y={100 - targetRejectPct}
                  stroke="#16a34a"
                  strokeDasharray="4 4"
                  label={{
                    value: `Target Yield ≥ ${fmt(100 - targetRejectPct, 1)}%`,
                    position: 'insideTopRight',
                    fill: '#15803d',
                    fontSize: 11,
                  }}
                />
                <Bar
                  dataKey="yieldRatePct"
                  stackId="pct"
                  name="Yield (%)"
                  fill="#16a34a"
                  maxBarSize={38}
                />
                <Bar
                  dataKey="rejectRatePct"
                  stackId="pct"
                  name="Reject (%)"
                  fill="#dc2626"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={38}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Two-Column Secondary Charts: Trend & Raw Material Split */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Trend Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 xl:col-span-7">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tren Reject &amp; Rasio Reject ({analytics.trendMode === 'date' ? 'Harian' : 'Per Periode'})
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Pemantauan pergerakan volume reject serta persentase terhadap batas target {fmt(targetRejectPct, 1)}%.
            </p>
          </div>

          <div id="chart-export-trend" className="mt-5 h-[280px] w-full">
            {analytics.trend.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Kolom tanggal/periode tidak tersedia pada dataset ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={analytics.trend}
                  margin={{ top: 10, right: 14, left: 0, bottom: 12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v) => `${v}%`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const t = payload[0].payload as AnalyticsResult['trend'][number];
                      return (
                        <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
                          <div className="font-semibold text-slate-900">{t.label}</div>
                          <div className="mt-1 space-y-1 font-mono tabular-nums text-slate-700">
                            <div>Total Reject: {fmt(t.rejectQty)} pcs</div>
                            <div>Proses: {fmt(t.processQty)} · Bahan Baku: {fmt(t.rawMaterialQty)}</div>
                            <div>PDO Qty: {fmt(t.productionQty)} pcs</div>
                            <div>Reject %: {fmt(t.rejectRatePct, 2)}% · Yield %: {fmt(t.yieldRatePct, 2)}%</div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine
                    yAxisId="right"
                    y={targetRejectPct}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="processQty"
                    stackId="t"
                    name="Proses (pcs)"
                    fill="#1d4ed8"
                    maxBarSize={42}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="rawMaterialQty"
                    stackId="t"
                    name="Bahan Baku (pcs)"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={42}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="rejectRatePct"
                    name="Reject Rate (%)"
                    stroke="#dc2626"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#dc2626' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Raw Material vs Process Split */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 xl:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Atribusi Sumber: Bahan Baku vs Proses
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Pemisahan cacat IQC (Raw Material) dan IPQC/FQC (Proses Internal) untuk penentuan tindakan korektif.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div id="chart-export-raw-material" className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.rawMaterialBreakdown}
                    dataKey="qty"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {analytics.rawMaterialBreakdown.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={rawMatColors[entry.key] ?? '#64748b'}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const m = payload[0].payload as AnalyticsResult['rawMaterialBreakdown'][number];
                      return (
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                          <div className="font-semibold text-slate-900">{m.name}</div>
                          <div className="mt-1 font-mono tabular-nums text-slate-700">
                            {fmt(m.qty)} pcs ({fmt(m.sharePct, 1)}%) · {fmt(m.recordCount)} kejadian
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="divide-y divide-slate-100">
              {analytics.rawMaterialBreakdown.map((item) => (
                <div key={item.key} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-800">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: rawMatColors[item.key] ?? '#64748b' }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {fmt(item.sharePct, 1)}%
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                    {fmt(item.qty)} pcs · {fmt(item.recordCount)} kejadian
                  </div>
                  {item.topDefects.length > 0 && (
                    <div className="mt-1 text-[11px] text-slate-500">
                      Dominan:{' '}
                      {item.topDefects.map((d) => `${d.code} (${fmt(d.qty)})`).join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
