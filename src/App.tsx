import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  AnalyticsChartsGrid,
  DIMENSION_TABS,
  type DimensionKey,
} from './components/AnalyticsChartsGrid';
import { DeepStatsAndAuditSection } from './components/DeepStatsAndAuditSection';
import { DynamicFilterSidebar } from './components/DynamicFilterSidebar';
import { KpiOverviewStrip } from './components/KpiOverviewStrip';
import { QaConclusionsPanel } from './components/QaConclusionsPanel';
import {
  OfflineBanner,
  PWAInstallButton,
  ShareAndInstallModal,
} from './components/PWAInstallAndShare';
import { ColumnMappingModal, UploadDataModal } from './components/UploadAndMappingModals';
import {
  EMBEDDED_SAMPLE_CSV,
  SAMPLE_DATASET_FILENAME,
  SAMPLE_DATASET_URL,
} from './data/sampleDataset';
import type { FilterState, ParsedDataset, ProductionBasis, RoleMapping } from './types/qa';
import { computeAnalytics } from './utils/analyticsEngine';
import {
  createInitialFilterState,
  parseCsvString,
  parseUploadedFile,
} from './utils/dataParser';
import { exportQaReportExcel, exportQaReportPdf } from './utils/exportEngine';

export default function App() {
  const [dataset, setDataset] = useState<ParsedDataset>(() =>
    parseCsvString(EMBEDDED_SAMPLE_CSV, SAMPLE_DATASET_FILENAME)
  );
  const [filters, setFilters] = useState<FilterState>(() =>
    createInitialFilterState(parseCsvString(EMBEDDED_SAMPLE_CSV, SAMPLE_DATASET_FILENAME).columns)
  );
  const [globalSearch, setGlobalSearch] = useState('');
  const [productionBasis, setProductionBasis] = useState<ProductionBasis>('unique_batch');
  const [targetRejectPct, setTargetRejectPct] = useState<number>(5);
  const [activeDimension, setActiveDimension] = useState<DimensionKey>('process');

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [mappingModalOpen, setMappingModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const applyDataset = useCallback((nextDataset: ParsedDataset) => {
    setDataset(nextDataset);
    setFilters(createInitialFilterState(nextDataset.columns));
    setGlobalSearch('');
    setProductionBasis(nextDataset.hasDuplicateBatches ? 'unique_batch' : 'row_sum');
  }, []);

  // Attempt to fetch the full attached CSV asset at runtime if hosted in /assets/aistudio/
  useEffect(() => {
    let cancelled = false;
    fetch(SAMPLE_DATASET_URL)
      .then((res) => {
        if (!res.ok) throw new Error('Not hosted');
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('text/html')) throw new Error('HTML fallback');
        return res.text();
      })
      .then((text) => {
        if (cancelled) return;
        if (text && text.includes(';')) {
          const parsed = parseCsvString(text, SAMPLE_DATASET_FILENAME);
          if (parsed.rows.length > 0) {
            applyDataset(parsed);
          }
        }
      })
      .catch(() => {
        // Silently keep embedded sample CSV dataset
      });
    return () => {
      cancelled = true;
    };
  }, [applyDataset]);

  // Support PWA File Handling API (opening .csv/.xls/.xlsx directly with installed desktop app)
  useEffect(() => {
    const win = window as unknown as {
      launchQueue?: {
        setConsumer: (
          cb: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void
        ) => void;
      };
    };
    if (!win.launchQueue) return;

    win.launchQueue.setConsumer((launchParams) => {
      const fileHandle = launchParams.files?.[0];
      if (!fileHandle) return;
      fileHandle
        .getFile()
        .then((file) => parseUploadedFile(file))
        .then((parsed) => {
          applyDataset(parsed);
          showToast(
            `File desktop "${parsed.fileName}" berhasil dibuka (${parsed.rows.length.toLocaleString('id-ID')} baris).`
          );
        })
        .catch(() => {
          showToast('Gagal membuka file yang dipilih dari komputer.');
        });
    });
  }, [applyDataset, showToast]);

  const handleFileUpload = async (file: File) => {
    const parsed = await parseUploadedFile(file);
    applyDataset(parsed);
    showToast(
      `Berhasil memuat "${parsed.fileName}" (${parsed.rows.length.toLocaleString('id-ID')} baris, ${parsed.columns.length} kolom).`
    );
  };

  const handleLoadSample = () => {
    const parsed = parseCsvString(EMBEDDED_SAMPLE_CSV, SAMPLE_DATASET_FILENAME);
    applyDataset(parsed);
    showToast(`Data contoh "${SAMPLE_DATASET_FILENAME}" berhasil dimuat ulang.`);
  };

  const handleFilterChange = (colKey: string, next: FilterState[string]) => {
    setFilters((prev) => ({ ...prev, [colKey]: next }));
  };

  const handleResetFilters = () => {
    setFilters(createInitialFilterState(dataset.columns));
    setGlobalSearch('');
  };

  const handleToggleRejectCodeFilter = (code: string) => {
    const rejectCodeCol = dataset.roleMapping.rejectCode;
    if (!rejectCodeCol) return;
    setFilters((prev) => {
      const curr = prev[rejectCodeCol];
      if (!curr || curr.type !== 'categorical') return prev;
      const selected = curr.selected ?? [];
      const nextSelected = selected.includes(code)
        ? selected.filter((c) => c !== code)
        : [...selected, code];
      return {
        ...prev,
        [rejectCodeCol]: { ...curr, selected: nextSelected },
      };
    });
  };

  const handleSaveRoleMapping = (nextMapping: RoleMapping) => {
    setDataset((prev) => ({ ...prev, roleMapping: nextMapping }));
    showToast('Pemetaan kolom QA/QC diperbarui.');
  };

  const activeFilterCount = useMemo(() => {
    let count = globalSearch.trim() ? 1 : 0;
    for (const col of dataset.columns) {
      const f = filters[col.key];
      if (!f) continue;
      if (f.type === 'date') {
        if (
          (f.startDate && f.startDate !== col.minDate) ||
          (f.endDate && f.endDate !== col.maxDate)
        ) {
          count++;
        }
      } else if (f.type === 'boolean') {
        if (f.boolValue && f.boolValue !== 'ALL') count++;
      } else if (f.type === 'numeric') {
        if (f.min !== null || f.max !== null) count++;
      } else if (f.type === 'categorical') {
        if (f.selected && f.selected.length > 0) count++;
      }
    }
    return count;
  }, [dataset.columns, filters, globalSearch]);

  const analytics = useMemo(
    () =>
      computeAnalytics({
        dataset,
        filters,
        globalSearch,
        productionBasis,
        targetRejectPct,
      }),
    [dataset, filters, globalSearch, productionBasis, targetRejectPct]
  );

  const selectedRejectCodes = useMemo(() => {
    const colKey = dataset.roleMapping.rejectCode;
    if (!colKey) return [];
    const f = filters[colKey];
    return f?.type === 'categorical' ? (f.selected ?? []) : [];
  }, [dataset.roleMapping.rejectCode, filters]);

  const activeDimensionLabel =
    DIMENSION_TABS.find((t) => t.key === activeDimension)?.label ?? 'Proses';

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportQaReportPdf({
        dataset,
        analytics,
        filters,
        globalSearch,
        productionBasis,
        targetRejectPct,
        activeDimensionLabel,
      });
      showToast('Laporan PDF lengkap beserta grafik & kesimpulan QA/QC berhasil diunduh.');
    } catch {
      showToast('Terjadi kendala saat membuat laporan PDF. Silakan coba kembali.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    try {
      exportQaReportExcel({
        dataset,
        analytics,
        filters,
        globalSearch,
        productionBasis,
        targetRejectPct,
      });
      showToast('File Excel (.xlsx) beserta data grafik & kesimpulan QA/QC berhasil diunduh.');
    } catch {
      showToast('Gagal mengekspor file Excel.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="flex h-14 items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#ringkasan"
            className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/IGI_Logo_9f4228e1.png"
              alt="Logo IGI"
              referrerPolicy="no-referrer"
              className="h-8 w-auto shrink-0 object-contain"
            />
            <span>QualiMetric</span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#ringkasan"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Ringkasan
            </a>
            <a
              href="#visualisasi"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Visualisasi
            </a>
            <a
              href="#kesimpulan"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Kesimpulan QA/QC
            </a>
            <a
              href="#statistik"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Statistik &amp; Audit
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Data</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Layout: Auto-Adapting Filter Sidebar + Analytics Viewport */}
      <div className="flex min-h-[calc(100vh-57px)]">
        <DynamicFilterSidebar
          key={dataset.fileName + dataset.uploadedAt}
          columns={dataset.columns}
          filters={filters}
          globalSearch={globalSearch}
          productionBasis={productionBasis}
          hasDuplicateBatches={dataset.hasDuplicateBatches}
          targetRejectPct={targetRejectPct}
          activeFilterCount={activeFilterCount}
          onChangeFilter={handleFilterChange}
          onChangeGlobalSearch={setGlobalSearch}
          onChangeProductionBasis={setProductionBasis}
          onChangeTargetRejectPct={setTargetRejectPct}
          onResetFilters={handleResetFilters}
          mobileOpen={mobileFilterOpen}
          onCloseMobile={() => setMobileFilterOpen(false)}
        />

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1280px] space-y-6">
            {/* Workspace Header & Action Toolbar */}
            <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 xl:flex-row xl:items-end xl:justify-between">
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  Dashboard Analisis Reject &amp; Yield QA/QC
                </h1>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="font-medium text-slate-700 truncate max-w-[260px]">
                    {dataset.fileName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {analytics.filteredRows.length.toLocaleString('id-ID')} /{' '}
                    {dataset.rows.length.toLocaleString('id-ID')} baris aktif
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {dataset.columns.length} kolom terdeteksi
                  </span>
                  {activeFilterCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset {activeFilterCount} filter</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Export & Utility Toolbar */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>
                    Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="h-3.5 w-3.5 text-slate-500" />
                  <span>Bagikan &amp; Install</span>
                </button>

                <PWAInstallButton
                  onInstalled={() =>
                    showToast('QualiMetric berhasil di-install di perangkat Anda.')
                  }
                />

                <button
                  type="button"
                  onClick={() => setMappingModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Columns3 className="h-3.5 w-3.5 text-slate-500" />
                  <span>Pemetaan Kolom</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={analytics.filteredRows.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Unduh Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf || analytics.filteredRows.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {exportingPdf ? (
                    <Download className="h-3.5 w-3.5 animate-bounce" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span>{exportingPdf ? 'Menyusun PDF...' : 'Unduh Laporan PDF'}</span>
                </button>
              </div>
            </div>

            {/* Toast Notification */}
            {toastMsg && (
              <div
                role="status"
                className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900"
              >
                {toastMsg}
              </div>
            )}

            {/* Empty State when filters match 0 rows */}
            {analytics.filteredRows.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
                <h2 className="text-base font-semibold text-slate-900">
                  Tidak ada data yang cocok dengan filter saat ini
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500">
                  Kombinasi filter yang dipilih menghasilkan 0 baris data. Reset filter untuk menampilkan kembali seluruh analisis reject dan yield.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Semua Filter</span>
                </button>
              </div>
            ) : (
              <>
                {/* 1. KPI Overview Strip */}
                <KpiOverviewStrip
                  kpi={analytics.kpi}
                  targetRejectPct={targetRejectPct}
                  productionBasis={productionBasis}
                />

                {/* 2. Interactive Visual Analytics Charts */}
                <AnalyticsChartsGrid
                  analytics={analytics}
                  targetRejectPct={targetRejectPct}
                  selectedRejectCodes={selectedRejectCodes}
                  onToggleRejectCodeFilter={handleToggleRejectCodeFilter}
                  activeDimension={activeDimension}
                  onChangeActiveDimension={setActiveDimension}
                />

                {/* 3. Automated QA/QC Management System Conclusions (Directly Below Charts) */}
                <QaConclusionsPanel conclusions={analytics.conclusions} />

                {/* 4. Deep Descriptive Statistics & PDO Audit / Raw Data Tables */}
                <DeepStatsAndAuditSection
                  dataset={dataset}
                  analytics={analytics}
                  targetRejectPct={targetRejectPct}
                />
              </>
            )}

            {/* Clean Minimal Footer */}
            <footer className="border-t border-slate-200 pt-5 pb-4 text-xs text-slate-400 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span>QualiMetric Develop by TeBe — Sistem Analisis Kualitas QA/QC (ISO 9001 &amp; Six Sigma)</span>
              <span>Kompatibel lintas peramban · Pemrosesan lokal 100% di browser Anda</span>
            </footer>
          </div>
        </main>
      </div>

      {/* Upload & Column Mapping Modals */}
      <UploadDataModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onFileSelected={handleFileUpload}
        onLoadSample={handleLoadSample}
        currentFileName={dataset.fileName}
      />

      <ColumnMappingModal
        key={JSON.stringify(dataset.roleMapping) + String(mappingModalOpen)}
        open={mappingModalOpen}
        onClose={() => setMappingModalOpen(false)}
        columns={dataset.columns}
        roleMapping={dataset.roleMapping}
        onSaveMapping={handleSaveRoleMapping}
      />

      <ShareAndInstallModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        onNotify={showToast}
      />

      <OfflineBanner />
    </div>
  );
}
