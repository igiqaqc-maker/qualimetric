import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import type { AnalyticsResult, ParsedDataset } from '../types/qa';
import { formatIsoDateDisplay } from '../utils/dataParser';

interface DeepStatsAndAuditSectionProps {
  dataset: ParsedDataset;
  analytics: AnalyticsResult;
  targetRejectPct: number;
}

function fmt(n: number, decimals = 0): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

type BatchSortField = 'rejectQty' | 'rejectRatePct' | 'yieldRatePct' | 'productionQty' | 'batchId';

export function DeepStatsAndAuditSection({
  dataset,
  analytics,
  targetRejectPct,
}: DeepStatsAndAuditSectionProps) {
  const [activeTab, setActiveTab] = useState<'batch' | 'raw'>('batch');
  const [batchSortField, setBatchSortField] = useState<BatchSortField>('rejectQty');
  const [batchSortDir, setBatchSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { stats, batchAudit, filteredRows } = analytics;

  const sortedBatchAudit = useMemo(() => {
    const copy = [...batchAudit];
    copy.sort((a, b) => {
      const av = a[batchSortField];
      const bv = b[batchSortField];
      if (typeof av === 'string' && typeof bv === 'string') {
        return batchSortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return batchSortDir === 'asc'
        ? Number(av) - Number(bv)
        : Number(bv) - Number(av);
    });
    return copy;
  }, [batchAudit, batchSortField, batchSortDir]);

  const totalItems = activeTab === 'batch' ? sortedBatchAudit.length : filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedBatches = useMemo(
    () => sortedBatchAudit.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sortedBatchAudit, safePage]
  );

  const pagedRawRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, safePage]
  );

  const toggleBatchSort = (field: BatchSortField) => {
    if (batchSortField === field) {
      setBatchSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setBatchSortField(field);
      setBatchSortDir('desc');
    }
    setPage(1);
  };

  const renderSortIcon = (field: BatchSortField) => {
    if (batchSortField !== field) return null;
    return batchSortDir === 'asc' ? (
      <ArrowUp className="inline h-3 w-3 ml-1" />
    ) : (
      <ArrowDown className="inline h-3 w-3 ml-1" />
    );
  };

  if (filteredRows.length === 0) return null;

  return (
    <section id="statistik" aria-label="Statistik Deskriptif & Audit Data" className="space-y-6">
      {/* Deep Descriptive Statistics */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-900">
            Ringkasan Statistik Deskriptif Mendalam
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Distribusi kuantitas reject per kejadian inspeksi, variabilitas SPC, dan indeks konsentrasi Pareto.
          </p>
        </div>

        <div className="grid grid-cols-2 divide-y divide-slate-100 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 lg:divide-x lg:divide-slate-200">
          {[
            { label: 'Rata-rata (Mean)', value: `${fmt(stats.mean, 2)} pcs`, sub: `Dari ${fmt(stats.count)} kejadian` },
            { label: 'Median (Q2)', value: `${fmt(stats.median, 2)} pcs`, sub: `Modus: ${stats.mode !== null ? `${fmt(stats.mode)} pcs` : 'Tidak tunggal'}` },
            { label: 'Std. Deviasi (SD)', value: `${fmt(stats.stdDev, 2)} pcs`, sub: `Variansi: ${fmt(stats.variance, 1)}` },
            { label: 'Rentang (Min–Maks)', value: `${fmt(stats.min)} – ${fmt(stats.max)}`, sub: `Q1: ${fmt(stats.q1, 1)} · Q3: ${fmt(stats.q3, 1)} (IQR ${fmt(stats.iqr, 1)})` },
            { label: 'Koef. Variasi (CV)', value: `${fmt(stats.cvPct, 1)}%`, sub: `Skewness: ${fmt(stats.skewness, 2)}` },
            { label: 'Konsentrasi Pareto 80%', value: `${stats.pareto80DefectCount} jenis`, sub: `${fmt(stats.pareto80DefectRatioPct, 1)}% jenis cacat · Rata² ${fmt(stats.avgRejectPerBatch, 1)}/PDO` },
          ].map((stat, idx) => (
            <div key={idx} className="p-4 sm:p-5">
              <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
              <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {stat.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{stat.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive High-Density Data Grid */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tabel Audit Batch PDO &amp; Eksplorasi Data
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Menampilkan {fmt(totalItems)} {activeTab === 'batch' ? 'batch/PDO unik' : 'baris data terfilter'} dengan perataan numerik tabular.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('batch');
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'batch'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Audit Yield per PDO ({fmt(batchAudit.length)})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('raw');
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'raw'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Data Mentah ({fmt(filteredRows.length)})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'batch' ? (
            <table className="w-full min-w-[880px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleBatchSort('batchId')}
                      className="hover:text-slate-900 whitespace-nowrap"
                    >
                      No. PDO / Batch {renderSortIcon('batchId')}
                    </button>
                  </th>
                  <th className="px-3 py-3">Area / Proses</th>
                  <th className="px-3 py-3">Kode &amp; Grup Produk</th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleBatchSort('productionQty')}
                      className="hover:text-slate-900 whitespace-nowrap"
                    >
                      PDO Qty {renderSortIcon('productionQty')}
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleBatchSort('rejectQty')}
                      className="hover:text-slate-900 whitespace-nowrap"
                    >
                      Reject Qty {renderSortIcon('rejectQty')}
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleBatchSort('rejectRatePct')}
                      className="hover:text-slate-900 whitespace-nowrap"
                    >
                      Reject % {renderSortIcon('rejectRatePct')}
                    </button>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleBatchSort('yieldRatePct')}
                      className="hover:text-slate-900 whitespace-nowrap"
                    >
                      Yield % {renderSortIcon('yieldRatePct')}
                    </button>
                  </th>
                  <th className="px-4 py-3">Cacat Dominan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedBatches.map((b) => {
                  const isCritical = b.rejectRatePct > targetRejectPct * 2;
                  const isWarning = !isCritical && b.rejectRatePct > targetRejectPct;
                  const rateClass = isCritical
                    ? 'text-red-700 font-semibold'
                    : isWarning
                      ? 'text-amber-700 font-medium'
                      : 'text-emerald-700';

                  return (
                    <tr key={b.batchId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {b.batchId}
                        {b.period !== '-' && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                            · {b.period}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <span className="font-medium text-slate-900">{b.area}</span>
                        <span className="text-slate-400"> / </span>
                        <span>{b.process}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <div className="font-mono text-[11px] text-slate-900">{b.productCode}</div>
                        <div className="text-[11px] text-slate-500">{b.productGroup}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {b.productionQty > 0 ? fmt(b.productionQty) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {fmt(b.rejectQty)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono tabular-nums ${rateClass}`}>
                        {b.productionQty > 0 ? `${fmt(b.rejectRatePct, 2)}%` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {b.productionQty > 0 ? `${fmt(b.yieldRatePct, 2)}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        <span className="font-medium text-slate-900">{b.topDefect}</span>
                        <span className="text-[11px] text-slate-400">
                          {' '}
                          ({b.defectCount} baris)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[960px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-3 font-mono text-slate-400 w-10">#</th>
                  {dataset.columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-3 py-3 whitespace-nowrap ${
                        col.type === 'numeric' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedRawRows.map((row) => (
                  <tr key={row.__rowIndex} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-400">
                      {row.__rowIndex}
                    </td>
                    {dataset.columns.map((col) => {
                      const val = row.values[col.key];
                      const display =
                        col.type === 'date'
                          ? formatIsoDateDisplay(row.dates[col.key])
                          : typeof val === 'number'
                            ? fmt(val)
                            : val === null || val === undefined
                              ? '—'
                              : String(val);

                      return (
                        <td
                          key={col.key}
                          className={`px-3 py-2.5 whitespace-nowrap ${
                            col.type === 'numeric'
                              ? 'text-right font-mono tabular-nums text-slate-900'
                              : col.type === 'date'
                                ? 'font-mono text-[11px] tabular-nums text-slate-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {display}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500 sm:px-6">
          <div className="font-mono tabular-nums">
            Halaman {safePage} dari {totalPages} · Total {fmt(totalItems)} entri
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Sebelumnya</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <span>Berikutnya</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
