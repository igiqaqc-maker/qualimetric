import { useRef, useState } from 'react';
import { FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react';
import type { ColumnSchema, RoleMapping, SemanticRole } from '../types/qa';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onFileSelected: (file: File) => Promise<void>;
  onLoadSample: () => void;
  currentFileName: string;
}

export function UploadDataModal({
  open,
  onClose,
  onFileSelected,
  onLoadSample,
  currentFileName,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      await onFileSelected(file);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file data.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Upload Data QA/QC</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Mendukung file Excel (.xlsx, .xls) maupun CSV (pemisah koma, titik koma, atau tab).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragging
                ? 'border-blue-600 bg-blue-50/50'
                : 'border-slate-300 bg-slate-50/70 hover:border-blue-500 hover:bg-slate-50'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xls,.xlsx,.tsv,.txt"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <Upload className="mx-auto h-7 w-7 text-blue-700" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              {loading ? 'Memproses dan menganalisis skema kolom...' : 'Klik untuk memilih file atau seret ke area ini'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Sistem otomatis mendeteksi tipe data tanggal, numerik, boolean, dan kategori untuk filter dinamis.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate">Aktif: {currentFileName}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onLoadSample();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Muat Data Contoh (CSV)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ColumnMappingModalProps {
  open: boolean;
  onClose: () => void;
  columns: ColumnSchema[];
  roleMapping: RoleMapping;
  onSaveMapping: (next: RoleMapping) => void;
}

const ROLE_DESCRIPTIONS: Array<{
  role: SemanticRole;
  label: string;
  helper: string;
}> = [
  { role: 'rejectQty', label: 'Jumlah Reject (Reject Qty)', helper: 'Kolom numerik jumlah unit cacat' },
  { role: 'totalQty', label: 'Jumlah Produksi (PDO Qty)', helper: 'Total produksi/batch untuk hitung Reject % & Yield %' },
  { role: 'rejectCode', label: 'Jenis / Kode Reject', helper: 'Digunakan untuk Diagram Pareto 80/20' },
  { role: 'isRawMaterial', label: 'Indikator Bahan Baku (YES/NO)', helper: 'Memisahkan cacat Raw Material (IQC) vs Proses' },
  { role: 'date', label: 'Tanggal Inspeksi / Produksi', helper: 'Digunakan untuk filter rentang tanggal & tren harian' },
  { role: 'batchId', label: 'Nomor Batch / PDO / WO', helper: 'Deduplikasi PDO Qty dan tabel Audit per Batch' },
  { role: 'area', label: 'Area / Departemen', helper: 'Dimensi analisis area produksi' },
  { role: 'process', label: 'Proses / Mesin / Stasiun', helper: 'Dimensi analisis proses manufaktur' },
  { role: 'productGroup', label: 'Grup / Kategori Produk', helper: 'Dimensi analisis kelompok produk' },
  { role: 'productCode', label: 'Kode Produk / Item', helper: 'Dimensi analisis SKU/item produk' },
  { role: 'operator', label: 'Operator / Inspector', helper: 'Dimensi analisis karyawan/PIC' },
  { role: 'period', label: 'Periode / Bulan PDO', helper: 'Dimensi tren periode (mis. XII/20)' },
];

export function ColumnMappingModal({
  open,
  onClose,
  columns,
  roleMapping,
  onSaveMapping,
}: ColumnMappingModalProps) {
  const [draft, setDraft] = useState<RoleMapping>(roleMapping);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Pemetaan Kolom QA/QC</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Sesuaikan kolom dari file CSV/Excel Anda agar kalkulasi Reject %, Yield %, dan Pareto selalu akurat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup dialog pemetaan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-6 py-2">
          {ROLE_DESCRIPTIONS.map(({ role, label, helper }) => (
            <div
              key={role}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 pr-4">
                <div className="text-xs font-medium text-slate-900">{label}</div>
                <div className="text-[11px] text-slate-500">{helper}</div>
              </div>
              <select
                value={draft[role] ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    [role]: e.target.value === '' ? null : e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none sm:w-56 shrink-0"
              >
                <option value="">— Tidak Dipetakan —</option>
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label} ({c.type})
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveMapping(draft);
              onClose();
            }}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            Terapkan Pemetaan
          </button>
        </div>
      </div>
    </div>
  );
}
