import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Laptop,
  Share2,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const DEV_APP_URL =
  'https://ais-dev-ba5wibnxyy6jiw6xye46xc-911605922230.asia-southeast1.run.app';

export function resolveShareableUrl(): string {
  if (typeof window === 'undefined') return DEV_APP_URL;
  return `${window.location.origin}/`;
}

export function isDevPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.origin.includes('ais-dev-');
}

export function PWAInstallButton({
  onInstalled,
}: {
  onInstalled?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={async () => {
          const accepted = await install();
          if (accepted) onInstalled?.();
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Laptop className="h-3.5 w-3.5" />
        <span>Install di Komputer</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Laptop className="h-3.5 w-3.5 text-slate-500" />
          <span>Install di iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
            <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
              <h3 className="text-base font-semibold text-slate-900">
                Install di iPhone / iPad
              </h3>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 list-decimal pl-4">
                <li>
                  Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah Safari.
                </li>
                <li>
                  Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                </li>
                <li>
                  Ketuk <strong>Tambah</strong> untuk menjalankan QualiMetric seperti aplikasi mandiri.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-slate-900 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

interface ShareAndInstallModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function ShareAndInstallModal({
  open,
  onClose,
  onNotify,
}: ShareAndInstallModalProps) {
  const { isInstallable, isInstalled, isIOS, isEmbedded, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const shareUrl = resolveShareableUrl();
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('Link aplikasi berhasil disalin ke clipboard.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan salin link secara manual dari kotak URL.');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: 'QualiMetric — QA/QC Reject & Yield Analytics',
        text: 'Dashboard analisis QA/QC untuk data reject, yield, statistik, dan laporan PDF/Excel.',
        url: shareUrl,
      });
    } catch {
      // User cancelled share dialog
    }
  };

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted) {
      onNotify('QualiMetric berhasil di-install sebagai aplikasi di perangkat Anda.');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bagikan Link &amp; Install di Komputer
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Bagikan tautan ke tim QA/QC atau pasang sebagai aplikasi desktop (PWA) yang bekerja cepat dan mendukung mode offline.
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

        <div className="divide-y divide-slate-200">
          {/* Section 1: Shareable URL */}
          <div className="space-y-3 px-6 py-5">
            <div className="text-xs font-semibold text-slate-900">
              01. Link Aplikasi untuk Dibagikan
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin Link'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                <span>Buka di Tab Baru</span>
              </a>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="h-3.5 w-3.5 text-slate-500" />
                  <span>Bagikan via Sistem</span>
                </button>
              )}
            </div>

            {isDevPreviewHost() && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-900">
                <strong>Penting untuk berbagi ke komputer lain:</strong> Alamat <span className="font-mono">ais-dev-...</span> bersifat privat untuk akun Google AI Studio Anda saja. Agar bisa dibuka dan di-install di komputer rekan tim, klik tombol <strong>Deploy App</strong> (Cloud Run) atau <strong>Share</strong> di pojok kanan atas Google AI Studio lalu bagikan URL publik yang dihasilkan.
              </div>
            )}
          </div>

          {/* Section 2: Desktop / Computer PWA Installation */}
          <div className="space-y-3 px-6 py-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                02. Install sebagai Aplikasi di Komputer (Windows / macOS / Linux)
              </div>
              {isInstalled && (
                <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                  Sudah Ter-install
                </span>
              )}
            </div>

            {isInstalled ? (
              <p className="text-xs leading-relaxed text-slate-600">
                QualiMetric saat ini sudah berjalan dalam mode aplikasi desktop mandiri (standalone) dan aset utamanya telah tersimpan untuk akses offline.
              </p>
            ) : isInstallable ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600">
                  Peramban Anda mendukung pemasangan satu klik. Aplikasi akan muncul di Start Menu / Desktop / Launchpad seperti software native.
                </p>
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Laptop className="h-4 w-4" />
                  <span>Install Sekarang ke Komputer</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed text-slate-600">
                {isEmbedded && (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-700">
                    Saat ini aplikasi terbuka di dalam bingkai pratinjau. Klik{' '}
                    <strong>Buka di Tab Baru</strong> di atas pada Google Chrome atau Microsoft Edge agar opsi pemasangan desktop aktif.
                  </p>
                )}

                {isIOS ? (
                  <ol className="space-y-1.5 list-decimal pl-4">
                    <li>Buka link di atas menggunakan <strong>Safari</strong>.</li>
                    <li>Ketuk tombol <strong>Bagikan (Share)</strong> lalu pilih <strong>Tambah ke Layar Utama</strong>.</li>
                  </ol>
                ) : (
                  <ol className="space-y-1.5 list-decimal pl-4">
                    <li>
                      Buka link publik aplikasi menggunakan <strong>Google Chrome</strong> atau{' '}
                      <strong>Microsoft Edge</strong> di komputer tujuan.
                    </li>
                    <li>
                      Klik tombol <strong>Install di Komputer</strong> di toolbar aplikasi atau ikon{' '}
                      <strong>Install</strong> di ujung kanan bilah alamat browser.
                    </li>
                    <li>
                      Jika ikon install tidak muncul otomatis: di Chrome buka menu{' '}
                      <strong>⋮ → Cast, save, and share → Install page as app…</strong>; di Edge buka menu{' '}
                      <strong>⋯ → Apps → Install this site as an app</strong>.
                    </li>
                  </ol>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-200 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
      <span>Mode Offline — Analisis CSV/Excel &amp; ekspor tetap berjalan lokal di perangkat Anda.</span>
    </div>
  );
}
