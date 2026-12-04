import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AnalyticsResult,
  FilterState,
  ParsedDataset,
  ProductionBasis,
} from '../types/qa';

function fmtNum(n: number, decimals = 0): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function summarizeActiveFilters(filters: FilterState, globalSearch: string): string[] {
  const lines: string[] = [];
  if (globalSearch.trim()) {
    lines.push(`Pencarian Global: "${globalSearch.trim()}"`);
  }
  for (const [key, f] of Object.entries(filters)) {
    if (f.type === 'date' && (f.startDate || f.endDate)) {
      lines.push(`${key}: ${f.startDate || '...'} s/d ${f.endDate || '...'}`);
    } else if (f.type === 'boolean' && f.boolValue && f.boolValue !== 'ALL') {
      lines.push(`${key}: ${f.boolValue}`);
    } else if (f.type === 'numeric' && (f.min !== null || f.max !== null)) {
      lines.push(`${key}: ${f.min ?? 'min'} – ${f.max ?? 'max'}`);
    } else if (f.type === 'categorical' && f.selected && f.selected.length > 0) {
      const preview =
        f.selected.length <= 4
          ? f.selected.join(', ')
          : `${f.selected.slice(0, 3).join(', ')} (+${f.selected.length - 3} lainnya)`;
      lines.push(`${key}: ${preview}`);
    }
  }
  return lines.length > 0 ? lines : ['Semua Data (Tanpa Filter Khusus)'];
}

/**
 * Rasterizes an inline Recharts SVG container cleanly to a high-DPI PNG data URL
 * without relying on html2canvas (avoiding Tailwind v4 oklch() parsing errors).
 */
async function captureChartSvgToPng(
  containerId: string
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const svg = container.querySelector('svg.recharts-surface') as SVGSVGElement | null;
  if (!svg) return null;

  const rect = svg.getBoundingClientRect();
  const width = Math.max(rect.width, 600);
  const height = Math.max(rect.height, 260);
  const scale = 2;

  const cloned = svg.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));
  cloned.style.backgroundColor = '#ffffff';

  // Inline basic font styles for crisp PDF rendering
  const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  styleEl.textContent = `
    text { font-family: "Public Sans", Arial, sans-serif; }
  `;
  cloned.insertBefore(styleEl, cloned.firstChild);

  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(cloned);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL('image/png', 0.95),
      aspectRatio: height / width,
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportQaReportPdf(params: {
  dataset: ParsedDataset;
  analytics: AnalyticsResult;
  filters: FilterState;
  globalSearch: string;
  productionBasis: ProductionBasis;
  targetRejectPct: number;
  activeDimensionLabel: string;
}): Promise<void> {
  const {
    dataset,
    analytics,
    filters,
    globalSearch,
    productionBasis,
    targetRejectPct,
    activeDimensionLabel,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('LAPORAN ANALISIS KUALITAS QA/QC', margin, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const nowStr = new Date().toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
  doc.text(
    `Sumber Data: ${dataset.fileName}  |  Dicetak: ${nowStr}  |  Basis: ${
      productionBasis === 'unique_batch' ? 'Unik per PDO' : 'Jumlah Baris'
    }`,
    margin,
    19
  );
  doc.text(
    `Target Toleransi Reject: <= ${fmtNum(targetRejectPct, 2)}%  |  Baris Terfilter: ${fmtNum(
      analytics.filteredRows.length
    )} dari ${fmtNum(dataset.rows.length)}`,
    margin,
    24
  );

  y = 35;

  // Active Filters
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. Parameter Filter Aktif', margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const filterSummary = summarizeActiveFilters(filters, globalSearch).join('   |   ');
  const wrappedFilters = doc.splitTextToSize(filterSummary, contentWidth);
  doc.text(wrappedFilters, margin, y);
  y += wrappedFilters.length * 4 + 4;

  // KPI Summary Table
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('2. Ringkasan Indikator Kinerja Kualitas (KPI)', margin, y);
  y += 3;

  const { kpi, stats } = analytics;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    head: [['Indikator QA/QC', 'Nilai', 'Indikator Tambahan', 'Nilai']],
    body: [
      [
        'Total Reject (pcs)',
        fmtNum(kpi.totalRejectQty),
        'Total Produksi / PDO Qty (pcs)',
        kpi.totalProductionQty > 0 ? fmtNum(kpi.totalProductionQty) : '-',
      ],
      [
        'Reject Rate (%)',
        kpi.totalProductionQty > 0 ? `${fmtNum(kpi.rejectRatePct, 2)}%` : '-',
        'Yield Rate (%)',
        kpi.totalProductionQty > 0 ? `${fmtNum(kpi.yieldRatePct, 2)}%` : '-',
      ],
      [
        'Estimasi DPMO / PPM',
        kpi.totalProductionQty > 0 ? `${fmtNum(kpi.ppm)} PPM` : '-',
        'Estimasi Sigma Level',
        kpi.totalProductionQty > 0 ? `${fmtNum(kpi.sigmaLevel, 2)} σ` : '-',
      ],
      [
        'Reject Bahan Baku (YES)',
        `${fmtNum(kpi.rawMaterialRejectQty)} pcs (${fmtNum(kpi.rawMaterialSharePct, 1)}%)`,
        'Reject Proses Internal (NO)',
        `${fmtNum(kpi.processRejectQty)} pcs (${fmtNum(kpi.processSharePct, 1)}%)`,
      ],
      [
        'Jumlah Batch / PDO',
        fmtNum(kpi.uniqueBatchCount),
        'Status Evaluasi QMS',
        kpi.statusLabel,
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 8;

  // Capture & Embed Charts
  const chartSpecs = [
    { id: 'chart-export-pareto', title: '3. Visualisasi Diagram Pareto Jenis Reject (Prinsip 80/20)' },
    {
      id: 'chart-export-dimension',
      title: `4. Analisis Reject & Yield per ${activeDimensionLabel}`,
    },
    { id: 'chart-export-trend', title: '5. Tren Reject & Yield Menurut Waktu / Periode' },
    {
      id: 'chart-export-raw-material',
      title: '6. Proporsi Sumber Reject: Bahan Baku vs Proses Internal',
    },
  ];

  for (const spec of chartSpecs) {
    const img = await captureChartSvgToPng(spec.id);
    if (!img) continue;
    const imgW = contentWidth;
    const imgH = Math.min(82, imgW * img.aspectRatio);
    ensureSpace(imgH + 14);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(spec.title, margin, y);
    y += 3;

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, imgW, imgH);
    doc.addImage(img.dataUrl, 'PNG', margin + 0.5, y + 0.5, imgW - 1, imgH - 1);
    y += imgH + 7;
  }

  // Deep Descriptive Statistics Table
  ensureSpace(55);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('7. Ringkasan Statistik Deskriptif Reject', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] },
    head: [['Metrik Statistik', 'Nilai', 'Metrik Sebaran & Konsentrasi', 'Nilai']],
    body: [
      ['Jumlah Kejadian (n)', fmtNum(stats.count), 'Kuartil 1 (Q1) / Kuartil 3 (Q3)', `${fmtNum(stats.q1, 2)} / ${fmtNum(stats.q3, 2)}`],
      ['Rata-rata (Mean)', `${fmtNum(stats.mean, 2)} pcs`, 'Rentang Interkuartil (IQR)', `${fmtNum(stats.iqr, 2)} pcs`],
      ['Nilai Tengah (Median)', `${fmtNum(stats.median, 2)} pcs`, 'Koefisien Variasi (CV)', `${fmtNum(stats.cvPct, 1)}%`],
      ['Standar Deviasi (SD)', `${fmtNum(stats.stdDev, 2)} pcs`, 'Kemencengan (Skewness)', fmtNum(stats.skewness, 2)],
      ['Minimum / Maksimum', `${fmtNum(stats.min)} / ${fmtNum(stats.max)} pcs`, 'Konsentrasi Pareto 80%', `${stats.pareto80DefectCount} jenis (${fmtNum(stats.pareto80DefectRatioPct, 1)}%)`],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 8;

  // Top Pareto Data Table
  if (analytics.pareto.length > 0) {
    ensureSpace(45);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('8. Data Tabel Pareto Jenis Reject (Top 15)', margin, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
      head: [['No', 'Jenis Reject', 'Qty (pcs)', 'Kontribusi %', 'Kumulatif %', 'Sumber Dominan', 'Kategori']],
      body: analytics.pareto.slice(0, 15).map((p, idx) => [
        String(idx + 1),
        p.code,
        fmtNum(p.rejectQty),
        `${fmtNum(p.sharePct, 2)}%`,
        `${fmtNum(p.cumulativePct, 2)}%`,
        p.dominantSource,
        p.isVitalFew ? 'Vital Few (80%)' : 'Useful Many',
      ]),
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 8;
  }

  // Automated QA/QC Management System Conclusions
  ensureSpace(65);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('9. Kesimpulan & Rekomendasi Otomatis Sistem Manajemen QA/QC', margin, y);
  y += 6;

  const { conclusions } = analytics;
  const writeParagraph = (heading: string, body: string) => {
    const lines = doc.splitTextToSize(body, contentWidth);
    ensureSpace(lines.length * 4.2 + 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(29, 78, 216);
    doc.text(heading, margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(lines, margin, y);
    y += lines.length * 4 + 3.5;
  };

  writeParagraph('Ringkasan Eksekutif', conclusions.executiveSummary);
  writeParagraph(
    `Evaluasi Status Kualitas — ${conclusions.qualityStatus.label} (${conclusions.qualityStatus.isoReference})`,
    conclusions.qualityStatus.detail
  );
  writeParagraph('Analisis Pareto (Prinsip 80/20)', `${conclusions.paretoFindings.headline} ${conclusions.paretoFindings.detail}`);
  writeParagraph(
    `Atribusi Akar Masalah (4M): ${conclusions.rootCauseAttribution.dominantFactor}`,
    conclusions.rootCauseAttribution.detail
  );

  if (conclusions.hotspotFindings.length > 0) {
    writeParagraph('Identifikasi Titik Kritis (Hotspot)', conclusions.hotspotFindings.map((h) => `• ${h}`).join('\n'));
  }

  if (conclusions.capaRecommendations.length > 0) {
    ensureSpace(35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Rencana Tindak Lanjut CAPA (Siklus PDCA)', margin, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 16, fontStyle: 'bold' },
        1: { cellWidth: 42, fontStyle: 'bold' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 22 },
      },
      head: [['PDCA', 'Program Tindak Lanjut', 'Langkah Teknis QA/QC', 'Prioritas']],
      body: conclusions.capaRecommendations.map((c) => [c.phase, c.title, c.action, c.priority]),
    });
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QualiMetric QA/QC Analytics  —  Halaman ${p} dari ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`Laporan_Analisis_QAQC_${stamp}.pdf`);
}

function autoFitColumns(rows: Array<Record<string, unknown>>): Array<{ wch: number }> {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length;
    for (const r of rows.slice(0, 200)) {
      const val = r[key];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 10), 48) };
  });
}

export function exportQaReportExcel(params: {
  dataset: ParsedDataset;
  analytics: AnalyticsResult;
  filters: FilterState;
  globalSearch: string;
  productionBasis: ProductionBasis;
  targetRejectPct: number;
}): void {
  const { dataset, analytics, filters, globalSearch, productionBasis, targetRejectPct } = params;
  const wb = XLSX.utils.book_new();
  const { kpi, stats, pareto, byDimension, trend, batchAudit, rawMaterialBreakdown, conclusions } =
    analytics;

  // Sheet 1: Ringkasan KPI & Statistik
  const summaryRows = [
    { Kategori: 'Metadata', Metrik: 'Nama File Sumber', Nilai: dataset.fileName },
    {
      Kategori: 'Metadata',
      Metrik: 'Tanggal Ekspor',
      Nilai: new Date().toLocaleString('id-ID'),
    },
    {
      Kategori: 'Metadata',
      Metrik: 'Basis Perhitungan Produksi',
      Nilai: productionBasis === 'unique_batch' ? 'Unik per PDO (Deduplikasi)' : 'Jumlah Baris (Sum)',
    },
    {
      Kategori: 'Metadata',
      Metrik: 'Target Toleransi Reject (%)',
      Nilai: `${targetRejectPct}%`,
    },
    {
      Kategori: 'Metadata',
      Metrik: 'Filter Aktif',
      Nilai: summarizeActiveFilters(filters, globalSearch).join(' | '),
    },
    { Kategori: 'KPI Utama', Metrik: 'Total Reject (pcs)', Nilai: kpi.totalRejectQty },
    { Kategori: 'KPI Utama', Metrik: 'Total Produksi / PDO Qty (pcs)', Nilai: kpi.totalProductionQty },
    { Kategori: 'KPI Utama', Metrik: 'Total Good Output (pcs)', Nilai: kpi.totalGoodQty },
    { Kategori: 'KPI Utama', Metrik: 'Reject Rate (%)', Nilai: Number(kpi.rejectRatePct.toFixed(2)) },
    { Kategori: 'KPI Utama', Metrik: 'Yield Rate (%)', Nilai: Number(kpi.yieldRatePct.toFixed(2)) },
    { Kategori: 'KPI Utama', Metrik: 'PPM / DPMO', Nilai: kpi.ppm },
    { Kategori: 'KPI Utama', Metrik: 'Estimasi Sigma Level', Nilai: Number(kpi.sigmaLevel.toFixed(2)) },
    { Kategori: 'KPI Utama', Metrik: 'Status Kualitas', Nilai: kpi.statusLabel },
    { Kategori: 'Sumber Reject', Metrik: 'Reject Bahan Baku (pcs)', Nilai: kpi.rawMaterialRejectQty },
    { Kategori: 'Sumber Reject', Metrik: 'Kontribusi Bahan Baku (%)', Nilai: Number(kpi.rawMaterialSharePct.toFixed(2)) },
    { Kategori: 'Sumber Reject', Metrik: 'Reject Proses Internal (pcs)', Nilai: kpi.processRejectQty },
    { Kategori: 'Sumber Reject', Metrik: 'Kontribusi Proses Internal (%)', Nilai: Number(kpi.processSharePct.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Jumlah Kejadian (n)', Nilai: stats.count },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Rata-rata Reject/Kejadian (Mean)', Nilai: Number(stats.mean.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Median', Nilai: Number(stats.median.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Modus', Nilai: stats.mode ?? '-' },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Standar Deviasi (SD)', Nilai: Number(stats.stdDev.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Variansi', Nilai: Number(stats.variance.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Minimum / Maksimum (pcs)', Nilai: `${stats.min} / ${stats.max}` },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Q1 / Q3 / IQR', Nilai: `${stats.q1.toFixed(2)} / ${stats.q3.toFixed(2)} / ${stats.iqr.toFixed(2)}` },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Koefisien Variasi (CV %)', Nilai: Number(stats.cvPct.toFixed(2)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Kemencengan (Skewness)', Nilai: Number(stats.skewness.toFixed(3)) },
    { Kategori: 'Statistik Deskriptif', Metrik: 'Jumlah Jenis Cacat Pareto 80%', Nilai: stats.pareto80DefectCount },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = autoFitColumns(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan KPI & Statistik');

  // Sheet 2: Kesimpulan QA/QC & CAPA
  const conclusionRows: Array<Record<string, string>> = [
    { Bagian: 'Ringkasan Eksekutif', Prioritas: '-', Uraian: conclusions.executiveSummary },
    {
      Bagian: `Status Kualitas (${conclusions.qualityStatus.label})`,
      Prioritas: conclusions.qualityStatus.isoReference,
      Uraian: conclusions.qualityStatus.detail,
    },
    {
      Bagian: 'Temuan Pareto 80/20',
      Prioritas: `${conclusions.paretoFindings.vitalFewCodes.length} Vital Few`,
      Uraian: `${conclusions.paretoFindings.headline} ${conclusions.paretoFindings.detail}`,
    },
    {
      Bagian: `Atribusi 4M (${conclusions.rootCauseAttribution.dominantFactor})`,
      Prioritas: '-',
      Uraian: conclusions.rootCauseAttribution.detail,
    },
    ...conclusions.hotspotFindings.map((h, i) => ({
      Bagian: `Hotspot #${i + 1}`,
      Prioritas: 'Perhatian',
      Uraian: h,
    })),
    ...conclusions.capaRecommendations.map((c) => ({
      Bagian: `CAPA [${c.phase}] - ${c.title}`,
      Prioritas: c.priority,
      Uraian: c.action,
    })),
  ];
  const wsConclusion = XLSX.utils.json_to_sheet(conclusionRows);
  wsConclusion['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, wsConclusion, 'Kesimpulan QA-QC');

  // Sheet 3: Data Grafik Pareto
  const paretoRows = pareto.map((p, idx) => ({
    Peringkat: idx + 1,
    'Jenis Reject': p.code,
    'Reject Qty (pcs)': p.rejectQty,
    'Kontribusi (%)': Number(p.sharePct.toFixed(2)),
    'Kumulatif Qty (pcs)': p.cumulativeQty,
    'Kumulatif (%)': Number(p.cumulativePct.toFixed(2)),
    'Jumlah Kejadian': p.recordCount,
    'Bahan Baku (pcs)': p.rawMaterialQty,
    'Proses Internal (pcs)': p.processQty,
    'Sumber Dominan': p.dominantSource,
    'Klasifikasi Pareto': p.isVitalFew ? 'Vital Few (80%)' : 'Useful Many',
  }));
  const wsPareto = XLSX.utils.json_to_sheet(paretoRows);
  wsPareto['!cols'] = autoFitColumns(paretoRows);
  XLSX.utils.book_append_sheet(wb, wsPareto, 'Data Grafik Pareto');

  // Sheet 4: Data Grafik Proses & Area
  const dimLabels: Record<string, string> = {
    process: 'Proses',
    area: 'Area',
    productGroup: 'Grup Produk',
    productCode: 'Kode Produk',
    operator: 'Operator',
  };
  const dimRows: Array<Record<string, unknown>> = [];
  for (const [dimKey, label] of Object.entries(dimLabels)) {
    for (const item of byDimension[dimKey] ?? []) {
      dimRows.push({
        Dimensi: label,
        Nama: item.name,
        'Reject Qty (pcs)': item.rejectQty,
        'PDO Qty (pcs)': item.productionQty,
        'Good Qty (pcs)': item.goodQty,
        'Reject (%)': Number(item.rejectRatePct.toFixed(2)),
        'Yield (%)': Number(item.yieldRatePct.toFixed(2)),
        'Share Reject (%)': Number(item.shareOfRejectPct.toFixed(2)),
        'Jumlah Batch': item.batchCount,
        'Bahan Baku (pcs)': item.rawMaterialQty,
        'Proses Internal (pcs)': item.processQty,
      });
    }
  }
  if (dimRows.length > 0) {
    const wsDim = XLSX.utils.json_to_sheet(dimRows);
    wsDim['!cols'] = autoFitColumns(dimRows);
    XLSX.utils.book_append_sheet(wb, wsDim, 'Data Grafik Dimensi');
  }

  // Sheet 5: Data Grafik Tren & Material
  const trendRows = trend.map((t) => ({
    'Tanggal / Periode': t.label,
    'Reject Qty (pcs)': t.rejectQty,
    'PDO Qty (pcs)': t.productionQty,
    'Reject (%)': Number(t.rejectRatePct.toFixed(2)),
    'Yield (%)': Number(t.yieldRatePct.toFixed(2)),
    'Bahan Baku (pcs)': t.rawMaterialQty,
    'Proses Internal (pcs)': t.processQty,
    'Jumlah Kejadian': t.recordCount,
  }));
  const materialRows = rawMaterialBreakdown.map((m) => ({
    'Sumber Reject': m.name,
    'Reject Qty (pcs)': m.qty,
    'Proporsi (%)': Number(m.sharePct.toFixed(2)),
    'Jumlah Kejadian': m.recordCount,
    'Cacat Teratas': m.topDefects.map((d) => `${d.code} (${d.qty})`).join(', '),
  }));
  const wsTrend = XLSX.utils.json_to_sheet(trendRows.length > 0 ? trendRows : materialRows);
  wsTrend['!cols'] = autoFitColumns(trendRows.length > 0 ? trendRows : materialRows);
  XLSX.utils.book_append_sheet(wb, wsTrend, 'Data Grafik Tren');

  if (materialRows.length > 0) {
    const wsMaterial = XLSX.utils.json_to_sheet(materialRows);
    wsMaterial['!cols'] = autoFitColumns(materialRows);
    XLSX.utils.book_append_sheet(wb, wsMaterial, 'Data Grafik Material');
  }

  // Sheet 6: Audit per PDO
  if (batchAudit.length > 0) {
    const pdoRows = batchAudit.map((b) => ({
      'No. PDO / Batch': b.batchId,
      Periode: b.period,
      Area: b.area,
      Proses: b.process,
      'Kode Produk': b.productCode,
      'Grup Produk': b.productGroup,
      'PDO Qty (pcs)': b.productionQty,
      'Reject Qty (pcs)': b.rejectQty,
      'Good Qty (pcs)': b.goodQty,
      'Reject (%)': Number(b.rejectRatePct.toFixed(2)),
      'Yield (%)': Number(b.yieldRatePct.toFixed(2)),
      'Cacat Dominan': b.topDefect,
      'Kejadian Defect': b.defectCount,
    }));
    const wsPdo = XLSX.utils.json_to_sheet(pdoRows);
    wsPdo['!cols'] = autoFitColumns(pdoRows);
    XLSX.utils.book_append_sheet(wb, wsPdo, 'Audit per PDO');
  }

  // Sheet 7: Data Mentah Terfilter
  const rawExportRows = analytics.filteredRows.map((r) => {
    const out: Record<string, unknown> = {};
    for (const col of dataset.columns) {
      out[col.key] = r.values[col.key] ?? '';
    }
    return out;
  });
  if (rawExportRows.length > 0) {
    const wsRaw = XLSX.utils.json_to_sheet(rawExportRows);
    wsRaw['!cols'] = autoFitColumns(rawExportRows);
    XLSX.utils.book_append_sheet(wb, wsRaw, 'Data Terfilter');
  }

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Analisis_QAQC_Lengkap_${stamp}.xlsx`);
}
