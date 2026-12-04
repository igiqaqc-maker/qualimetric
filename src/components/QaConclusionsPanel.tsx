import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { QaConclusionSection } from '../types/qa';

interface QaConclusionsPanelProps {
  conclusions: QaConclusionSection;
}

export function QaConclusionsPanel({ conclusions }: QaConclusionsPanelProps) {
  const { qualityStatus, paretoFindings, rootCauseAttribution, hotspotFindings, capaRecommendations } =
    conclusions;

  const statusTone =
    qualityStatus.level === 'excellent' || qualityStatus.level === 'nominal'
      ? {
          text: 'text-emerald-700',
          icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />,
        }
      : qualityStatus.level === 'warning'
        ? {
            text: 'text-amber-700',
            icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />,
          }
        : {
            text: 'text-red-700',
            icon: <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />,
          };

  const priorityTextClass = (priority: 'Tinggi' | 'Sedang' | 'Pemantauan') => {
    if (priority === 'Tinggi') return 'text-red-700 font-semibold';
    if (priority === 'Sedang') return 'text-amber-700 font-medium';
    return 'text-slate-600';
  };

  return (
    <section
      id="kesimpulan"
      aria-label="Kesimpulan Otomatis QA/QC Management System"
      className="rounded-xl border border-slate-200 bg-white"
    >
      {/* Header & Executive Verdict */}
      <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Kesimpulan Otomatis &amp; Pertimbangan QA/QC Management System
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Evaluasi dinamis berdasarkan kaidah {qualityStatus.isoReference} · Prinsip Pareto 80/20 · Atribusi 4M &amp; CAPA
            </p>
          </div>
          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${statusTone.text}`}>
            {statusTone.icon}
            <span>{qualityStatus.label}</span>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-700">
          {conclusions.executiveSummary}
        </p>
      </div>

      {/* Three-column QMS Diagnostic Breakdown */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* 01. Evaluasi Kapabilitas & Target */}
        <div className="p-5 sm:p-6">
          <h3 className="text-xs font-semibold text-slate-900">
            01. Evaluasi Kapabilitas &amp; Kesesuaian Target
          </h3>
          <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
            {qualityStatus.detail}
          </p>
        </div>

        {/* 02. Analisis Pareto Vital Few */}
        <div className="p-5 sm:p-6">
          <h3 className="text-xs font-semibold text-slate-900">
            02. Prioritas Pareto (Prinsip 80/20)
          </h3>
          <p className="mt-2 text-xs font-medium text-slate-800">{paretoFindings.headline}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {paretoFindings.detail}
          </p>
        </div>

        {/* 03. Atribusi 4M (Material vs Proses) */}
        <div className="p-5 sm:p-6">
          <h3 className="text-xs font-semibold text-slate-900">
            03. Atribusi Akar Masalah (4M)
          </h3>
          <p className="mt-2 text-xs font-medium text-blue-700">
            Faktor Dominan: {rootCauseAttribution.dominantFactor}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {rootCauseAttribution.detail}
          </p>
        </div>
      </div>

      {/* Hotspot Findings */}
      {hotspotFindings.length > 0 && (
        <div className="border-t border-slate-200 px-5 py-5 sm:px-6">
          <h3 className="text-xs font-semibold text-slate-900">
            04. Identifikasi Titik Kritis (Hotspot Area, Proses &amp; Batch PDO)
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
            {hotspotFindings.map((finding, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{finding}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Structured CAPA / PDCA Recommendations Table */}
      {capaRecommendations.length > 0 && (
        <div className="border-t border-slate-200 px-5 py-5 sm:px-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">
              05. Rekomendasi Tindakan Korektif &amp; Preventif (CAPA — Siklus PDCA)
            </h3>
            <span className="text-[11px] text-slate-500">
              ISO 9001:2015 Klausul 10.2
            </span>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pr-4 w-20">Fase</th>
                  <th className="py-2.5 pr-4 w-64">Fokus Tindak Lanjut</th>
                  <th className="py-2.5 pr-4">Langkah Teknis QA/QC</th>
                  <th className="py-2.5 text-right w-24">Prioritas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {capaRecommendations.map((rec, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-blue-700">
                      {rec.phase}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-900">{rec.title}</td>
                    <td className="py-3 pr-4 leading-relaxed text-slate-600">{rec.action}</td>
                    <td className={`py-3 text-right whitespace-nowrap ${priorityTextClass(rec.priority)}`}>
                      {rec.priority}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
