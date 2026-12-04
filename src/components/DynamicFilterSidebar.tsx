import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  ColumnDataType,
  ColumnSchema,
  FilterState,
  ProductionBasis,
} from '../types/qa';

interface DynamicFilterSidebarProps {
  columns: ColumnSchema[];
  filters: FilterState;
  globalSearch: string;
  productionBasis: ProductionBasis;
  hasDuplicateBatches: boolean;
  targetRejectPct: number;
  activeFilterCount: number;
  onChangeFilter: (colKey: string, next: FilterState[string]) => void;
  onChangeGlobalSearch: (q: string) => void;
  onChangeProductionBasis: (basis: ProductionBasis) => void;
  onChangeTargetRejectPct: (pct: number) => void;
  onResetFilters: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const TYPE_LABELS: Record<ColumnDataType, string> = {
  date: 'Tanggal',
  boolean: 'Ya / Tidak',
  numeric: 'Numerik',
  categorical: 'Kategori',
};

function CategoricalFilterControl({
  col,
  selected,
  onChange,
}: {
  col: ColumnSchema;
  selected: string[];
  onChange: (nextSelected: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const options = col.options ?? [];
  const filteredOptions = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  const toggleOption = (opt: string) => {
    if (selected.includes(opt)) {
      onChange(selected.filter((s) => s !== opt));
    } else {
      onChange([...selected, opt]);
    }
  };

  return (
    <div className="space-y-2 pt-1">
      {options.length > 6 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Cari ${col.label.toLowerCase()}...`}
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>{selected.length} dipilih</span>
          <button
            type="button"
            onClick={() => onChange([])}
            className="font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            Hapus pilihan
          </button>
        </div>
      )}

      <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1">
        {filteredOptions.length === 0 ? (
          <p className="py-2 text-xs text-slate-400">Tidak ada nilai yang cocok.</p>
        ) : (
          filteredOptions.slice(0, 80).map((opt) => {
            const checked = selected.includes(opt);
            const count = col.optionCounts?.[opt] ?? 0;
            return (
              <label
                key={opt}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-xs transition-colors ${
                  checked ? 'bg-blue-50 text-blue-900 font-medium' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOption(opt)}
                    className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="truncate" title={opt}>
                    {opt}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                  {count}
                </span>
              </label>
            );
          })
        )}
        {filteredOptions.length > 80 && (
          <p className="pt-1 text-[11px] text-slate-400">
            Menampilkan 80 dari {filteredOptions.length} nilai. Gunakan pencarian di atas.
          </p>
        )}
      </div>
    </div>
  );
}

export function DynamicFilterSidebar({
  columns,
  filters,
  globalSearch,
  productionBasis,
  hasDuplicateBatches,
  targetRejectPct,
  activeFilterCount,
  onChangeFilter,
  onChangeGlobalSearch,
  onChangeProductionBasis,
  onChangeTargetRejectPct,
  onResetFilters,
  mobileOpen,
  onCloseMobile,
}: DynamicFilterSidebarProps) {
  // Expand key columns by default (date, boolean, first 4 categoricals)
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    let catOpened = 0;
    for (const c of columns) {
      if (c.type === 'date' || c.type === 'boolean') {
        init[c.key] = true;
      } else if (c.type === 'categorical' && catOpened < 3 && c.uniqueCount <= 40) {
        init[c.key] = true;
        catOpened++;
      }
    }
    return init;
  });

  const toggleExpand = (key: string) => {
    setExpandedCols((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isFilterActive = (col: ColumnSchema): boolean => {
    const f = filters[col.key];
    if (!f) return false;
    if (f.type === 'date') {
      return Boolean(
        (f.startDate && f.startDate !== col.minDate) || (f.endDate && f.endDate !== col.maxDate)
      );
    }
    if (f.type === 'boolean') return Boolean(f.boolValue && f.boolValue !== 'ALL');
    if (f.type === 'numeric') return f.min !== null || f.max !== null;
    return Boolean(f.selected && f.selected.length > 0);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Sidebar Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-slate-600" />
          <h2 className="text-sm font-semibold text-slate-900">Filter Otomatis</h2>
          {activeFilterCount > 0 && (
            <span className="font-mono text-xs tabular-nums text-blue-700">
              · {activeFilterCount} aktif
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
              title="Reset semua filter"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Tutup panel filter"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Filter Body */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* Global Search */}
        <div>
          <label htmlFor="global-search-input" className="mb-1.5 block text-xs font-medium text-slate-700">
            Pencarian Cepat Semua Kolom
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              id="global-search-input"
              type="text"
              value={globalSearch}
              onChange={(e) => onChangeGlobalSearch(e.target.value)}
              placeholder="Cari PDO, produk, operator..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => onChangeGlobalSearch('')}
                className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                aria-label="Bersihkan pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* QA/QC Analysis Settings */}
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="text-xs font-semibold text-slate-900">Parameter Evaluasi QA/QC</div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
              <label htmlFor="target-reject-input">Target Maks. Reject (%)</label>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                ≤ {targetRejectPct}%
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="target-reject-input"
                type="number"
                min={0.1}
                max={50}
                step={0.5}
                value={targetRejectPct}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val) && val > 0 && val <= 100) {
                    onChangeTargetRejectPct(val);
                  }
                }}
                className="w-20 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <div className="flex flex-1 items-center gap-1 rounded-md bg-slate-100 p-0.5">
                {[2, 5, 10].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeTargetRejectPct(preset)}
                    className={`flex-1 rounded py-1 font-mono text-[11px] tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                      targetRejectPct === preset
                        ? 'bg-white font-semibold text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-600">Basis Total Produksi (PDO Qty)</div>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => onChangeProductionBasis('unique_batch')}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  productionBasis === 'unique_batch'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unik per PDO
              </button>
              <button
                type="button"
                onClick={() => onChangeProductionBasis('row_sum')}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  productionBasis === 'row_sum'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sum Baris
              </button>
            </div>
            {hasDuplicateBatches && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                Terdeteksi PDO berulang pada beberapa baris cacat. Mode <strong>Unik per PDO</strong> mencegah penggandaan qty produksi.
              </p>
            )}
          </div>
        </div>

        {/* Auto-Adapted Column Filters */}
        <div className="space-y-1 border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Filter Kolom Data</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {columns.length} kolom
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {columns.map((col) => {
              const f = filters[col.key];
              if (!f) return null;
              const isOpen = Boolean(expandedCols[col.key]);
              const active = isFilterActive(col);

              return (
                <div key={col.key} className="py-2">
                  <button
                    type="button"
                    onClick={() => toggleExpand(col.key)}
                    className="flex w-full items-center justify-between gap-2 text-left py-1 hover:text-blue-700 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`truncate text-xs font-medium ${
                            active ? 'text-blue-700' : 'text-slate-800'
                          }`}
                          title={col.label}
                        >
                          {col.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {TYPE_LABELS[col.type]} · {col.uniqueCount} unik
                        {active && <span className="text-blue-700 font-medium"> · Terfilter</span>}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="mt-2 pb-1">
                      {col.type === 'date' && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-500">Mulai</label>
                            <input
                              type="date"
                              value={f.startDate ?? ''}
                              min={col.minDate}
                              max={col.maxDate}
                              onChange={(e) =>
                                onChangeFilter(col.key, { ...f, startDate: e.target.value })
                              }
                              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] text-slate-500">Sampai</label>
                            <input
                              type="date"
                              value={f.endDate ?? ''}
                              min={col.minDate}
                              max={col.maxDate}
                              onChange={(e) =>
                                onChangeFilter(col.key, { ...f, endDate: e.target.value })
                              }
                              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {col.type === 'boolean' && (
                        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                          {(
                            [
                              { val: 'ALL', label: 'Semua' },
                              { val: 'YES', label: 'Ya (YES)' },
                              { val: 'NO', label: 'Tidak (NO)' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() =>
                                onChangeFilter(col.key, { ...f, boolValue: opt.val })
                              }
                              className={`rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                (f.boolValue ?? 'ALL') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {col.type === 'numeric' && (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-[11px] text-slate-500">
                                Min ({col.minNumber ?? 0})
                              </label>
                              <input
                                type="number"
                                value={f.min ?? ''}
                                placeholder={String(col.minNumber ?? '')}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  onChangeFilter(col.key, {
                                    ...f,
                                    min: raw === '' ? null : Number(raw),
                                  });
                                }}
                                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] text-slate-500">
                                Maks ({col.maxNumber ?? 0})
                              </label>
                              <input
                                type="number"
                                value={f.max ?? ''}
                                placeholder={String(col.maxNumber ?? '')}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  onChangeFilter(col.key, {
                                    ...f,
                                    max: raw === '' ? null : Number(raw),
                                  });
                                }}
                                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {col.type === 'categorical' && (
                        <CategoricalFilterControl
                          col={col}
                          selected={f.selected ?? []}
                          onChange={(nextSelected) =>
                            onChangeFilter(col.key, { ...f, selected: nextSelected })
                          }
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden w-[276px] shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-[57px] h-[calc(100vh-57px)]">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full w-80 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
