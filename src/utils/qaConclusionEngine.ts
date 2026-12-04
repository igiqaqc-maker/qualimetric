import type {
  BatchAuditItem,
  DescriptiveStats,
  DimensionMetricItem,
  KpiSummary,
  ParetoItem,
  QaConclusionSection,
  RawMaterialBreakdown,
} from '../types/qa';

function fmtNum(n: number, decimals = 0): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function generateQaConclusions(params: {
  kpi: KpiSummary;
  stats: DescriptiveStats;
  pareto: ParetoItem[];
  byDimension: Record<string, DimensionMetricItem[]>;
  batchAudit: BatchAuditItem[];
  rawMaterialBreakdown: RawMaterialBreakdown[];
  targetRejectPct: number;
  hasProductionQty: boolean;
}): QaConclusionSection {
  const {
    kpi,
    stats,
    pareto,
    byDimension,
    batchAudit,
    targetRejectPct,
    hasProductionQty,
  } = params;

  if (kpi.recordCount === 0 || kpi.totalRejectQty === 0) {
    return {
      executiveSummary:
        'Tidak ditemukan data reject yang memenuhi kriteria filter saat ini. Sesuaikan filter atau muat ulang data untuk menjalankan evaluasi QA/QC.',
      qualityStatus: {
        level: 'excellent',
        label: 'Nihil Reject pada Filter Aktif',
        detail: 'Belum terdapat catatan ketidaksesuaian pada irisan data yang dipilih.',
        isoReference: 'ISO 9001:2015 Klausul 9.1.3 (Analisis dan Evaluasi)',
      },
      paretoFindings: {
        headline: 'Belum ada distribusi jenis reject.',
        vitalFewCodes: [],
        vitalFewSharePct: 0,
        detail: 'Tambahkan cakupan filter untuk memetakan distribusi Pareto 80/20.',
      },
      rootCauseAttribution: {
        dominantFactor: 'Seimbang (Material & Proses)',
        detail: 'Tidak ada data atribusi bahan baku maupun proses pada irisan filter aktif.',
      },
      hotspotFindings: [],
      capaRecommendations: [],
    };
  }

  // 1. Quality status & capability assessment
  let qualityDetail = '';
  let isoRef = 'ISO 9001:2015 Klausul 9.1.3 & 10.2 (Ketidaksesuaian & Tindakan Korektif)';

  if (!hasProductionQty) {
    qualityDetail = `Tercatat total ${fmtNum(kpi.totalRejectQty)} pcs reject dari ${fmtNum(kpi.recordCount)} kejadian inspeksi. Kolom jumlah produksi (PDO Qty) tidak terpetakan sehingga rasio Reject % dan Yield % tidak dapat dikalkulasi terhadap output batch.`;
  } else if (kpi.rejectRatePct <= targetRejectPct * 0.5) {
    qualityDetail = `Tingkat reject berada di ${fmtNum(kpi.rejectRatePct, 2)}% (Yield ${fmtNum(kpi.yieldRatePct, 2)}%, Sigma ${fmtNum(kpi.sigmaLevel, 2)}σ / ${fmtNum(kpi.ppm, 0)} PPM), jauh lebih baik dibandingkan batas target toleransi sebesar ${fmtNum(targetRejectPct, 2)}%. Proses berjalan stabil dan terkendali secara statistik.`;
    isoRef = 'ISO 9001:2015 Klausul 9.1.1 (Pemantauan & Pengukuran Kinerja)';
  } else if (kpi.rejectRatePct <= targetRejectPct) {
    qualityDetail = `Tingkat reject sebesar ${fmtNum(kpi.rejectRatePct, 2)}% (Yield ${fmtNum(kpi.yieldRatePct, 2)}%, estimasi ${fmtNum(kpi.sigmaLevel, 2)}σ) masih berada di dalam batas target maksimal ${fmtNum(targetRejectPct, 2)}%. Namun margin pengaman relatif tipis sehingga pengendalian preventif tetap diperlukan.`;
    isoRef = 'ISO 9001:2015 Klausul 9.1.3 (Analisis Tren & Pemeliharaan Stabilitas)';
  } else if (kpi.rejectRatePct <= targetRejectPct * 2) {
    qualityDetail = `Tingkat reject sebesar ${fmtNum(kpi.rejectRatePct, 2)}% (Yield ${fmtNum(kpi.yieldRatePct, 2)}%, ${fmtNum(kpi.ppm, 0)} PPM / ${fmtNum(kpi.sigmaLevel, 2)}σ) telah MELAMPAUI batas target toleransi ${fmtNum(targetRejectPct, 2)}% sebesar +${fmtNum(kpi.rejectRatePct - targetRejectPct, 2)} poin persentase. Diperlukan investigasi akar masalah (RCA) segera.`;
  } else {
    qualityDetail = `KONDISI KRITIS: Tingkat reject mencapai ${fmtNum(kpi.rejectRatePct, 2)}% (Yield ${fmtNum(kpi.yieldRatePct, 2)}%, ${fmtNum(kpi.ppm, 0)} PPM / ${fmtNum(kpi.sigmaLevel, 2)}σ), lebih dari 2× batas toleransi target (${fmtNum(targetRejectPct, 2)}%). Sesuai prosedur QMS, wajib dilakukan Containment Action, segregasi lot terdampak, dan penerbitan NCR/CAPA prioritas tinggi.`;
    isoRef = 'ISO 9001:2015 Klausul 8.7 (Pengendalian Output Tidak Sesuai) & Klausul 10.2 (CAPA)';
  }

  // 2. Pareto 80/20 Vital Few analysis
  const vitalFewItems = pareto.filter((p) => p.isVitalFew);
  const topPareto = pareto[0];
  const vitalFewCodes = vitalFewItems.map((p) => p.code);
  const vitalFewQty = vitalFewItems.reduce((acc, p) => acc + p.rejectQty, 0);
  const vitalFewShare = kpi.totalRejectQty > 0 ? (vitalFewQty / kpi.totalRejectQty) * 100 : 0;

  const paretoHeadline =
    vitalFewItems.length > 0
      ? `${vitalFewItems.length} dari ${pareto.length} jenis reject (${fmtNum((vitalFewItems.length / Math.max(1, pareto.length)) * 100, 1)}%) menyumbang ${fmtNum(vitalFewShare, 1)}% total reject.`
      : 'Distribusi jenis reject teridentifikasi.';

  const topThreeList = pareto
    .slice(0, 3)
    .map((p) => `${p.code} (${fmtNum(p.rejectQty)} pcs / ${fmtNum(p.sharePct, 1)}%)`)
    .join(', ');

  const paretoDetail = topPareto
    ? `Berdasarkan Prinsip Pareto (80/20), prioritas perbaikan harus difokuskan pada kategori Vital Few: ${topThreeList}. Penyelesaian akar masalah pada ${Math.min(3, pareto.length)} jenis cacat teratas berpotensi menekan hingga ${fmtNum(pareto.slice(0, 3).reduce((a, b) => a + b.sharePct, 0), 1)}% dari keseluruhan volume reject.`
    : 'Belum ada klasifikasi kode reject yang tersedia.';

  // 3. Root Cause Attribution (4M — Raw Material vs Internal Process)
  let dominantFactor: QaConclusionSection['rootCauseAttribution']['dominantFactor'] =
    'Seimbang (Material & Proses)';
  let attributionDetail = '';

  const hasMaterialSplit = kpi.rawMaterialRejectQty > 0 || kpi.processRejectQty > 0;
  if (!hasMaterialSplit) {
    attributionDetail =
      'Kolom klasifikasi Bahan Baku (IS RAW MTRL) belum terpetakan atau tidak memiliki nilai YES/NO, sehingga pemisahan kontribusi IQC vs Proses Internal belum dapat dikalkulasi.';
  } else if (kpi.rawMaterialSharePct >= 60) {
    dominantFactor = 'Bahan Baku (IQC / Supplier)';
    attributionDetail = `Mayoritas reject (${fmtNum(kpi.rawMaterialSharePct, 1)}% atau ${fmtNum(kpi.rawMaterialRejectQty)} pcs) berasal dari ketidaksesuaian Bahan Baku (Raw Material), sementara faktor proses internal menyumbang ${fmtNum(kpi.processSharePct, 1)}% (${fmtNum(kpi.processRejectQty)} pcs). Fokus utama QMS diarahkan pada pengetatan Incoming Quality Control (IQC), verifikasi Certificate of Analysis (CoA), dan penerbitan Supplier Corrective Action Request (SCAR).`;
  } else if (kpi.processSharePct >= 60) {
    dominantFactor = 'Proses Internal (IPQC / Manufaktur)';
    attributionDetail = `Sebesar ${fmtNum(kpi.processSharePct, 1)}% (${fmtNum(kpi.processRejectQty)} pcs) reject disebabkan oleh faktor Proses Internal (Man, Machine, Method, Measurement), sedangkan kontribusi Bahan Baku sebesar ${fmtNum(kpi.rawMaterialSharePct, 1)}% (${fmtNum(kpi.rawMaterialRejectQty)} pcs). Penanganan utama perlu difokuskan pada stabilisasi parameter mesin, kepatuhan SOP kerja, kalibrasi jig/tooling, serta penguatan In-Process Quality Control (IPQC).`;
  } else {
    dominantFactor = 'Seimbang (Material & Proses)';
    attributionDetail = `Kontribusi reject terbagi cukup berimbang antara Proses Internal sebesar ${fmtNum(kpi.processSharePct, 1)}% (${fmtNum(kpi.processRejectQty)} pcs) dan Bahan Baku sebesar ${fmtNum(kpi.rawMaterialSharePct, 1)}% (${fmtNum(kpi.rawMaterialRejectQty)} pcs). Diperlukan pendekatan paralel: evaluasi vendor/IQC untuk cacat material sekaligus audit parameter operasional di lini produksi.`;
  }

  // 4. Hotspot Findings (Process, Area, Product Group, Batch Outliers)
  const hotspotFindings: string[] = [];

  const processList = byDimension.process ?? [];
  if (processList.length > 0) {
    const topProc = processList[0];
    hotspotFindings.push(
      `Proses Kritis: "${topProc.name}" mencatat volume reject tertinggi sebesar ${fmtNum(topProc.rejectQty)} pcs (${fmtNum(topProc.shareOfRejectPct, 1)}% dari total reject${hasProductionQty && topProc.productionQty > 0 ? `, Reject Rate ${fmtNum(topProc.rejectRatePct, 2)}%` : ''}).`
    );
  }

  const areaList = byDimension.area ?? [];
  if (areaList.length > 0) {
    const topArea = areaList[0];
    const highestRateArea = [...areaList]
      .filter((a) => a.productionQty >= 10)
      .sort((a, b) => b.rejectRatePct - a.rejectRatePct)[0];
    hotspotFindings.push(
      `Area Dominan: Area "${topArea.name}" menyumbang ${fmtNum(topArea.rejectQty)} pcs (${fmtNum(topArea.shareOfRejectPct, 1)}%).${
        highestRateArea && highestRateArea.name !== topArea.name && hasProductionQty
          ? ` Sementara rasio reject tertinggi terjadi di Area "${highestRateArea.name}" (${fmtNum(highestRateArea.rejectRatePct, 2)}%).`
          : ''
      }`
    );
  }

  const groupList = byDimension.productGroup ?? [];
  if (groupList.length > 0) {
    const topGroup = groupList[0];
    hotspotFindings.push(
      `Grup Produk Paling Terdampak: "${topGroup.name}" mencatat ${fmtNum(topGroup.rejectQty)} pcs reject (${fmtNum(topGroup.shareOfRejectPct, 1)}% kontribusi${hasProductionQty && topGroup.productionQty > 0 ? `, Yield ${fmtNum(topGroup.yieldRatePct, 2)}%` : ''}).`
    );
  }

  if (batchAudit.length > 0 && hasProductionQty) {
    const highRiskBatches = batchAudit.filter((b) => b.rejectRatePct > targetRejectPct);
    const worstBatch = [...batchAudit].sort((a, b) => b.rejectRatePct - a.rejectRatePct)[0];
    if (worstBatch) {
      hotspotFindings.push(
        `Anomali Batch/PDO: Terdapat ${fmtNum(highRiskBatches.length)} dari ${fmtNum(batchAudit.length)} PDO yang melampaui target reject ${fmtNum(targetRejectPct, 2)}%. Rasio tertinggi terjadi pada PDO ${worstBatch.batchId} (${worstBatch.productCode}) sebesar ${fmtNum(worstBatch.rejectRatePct, 2)}% (${fmtNum(worstBatch.rejectQty)}/${fmtNum(worstBatch.productionQty)} pcs, dominan cacat ${worstBatch.topDefect}).`
      );
    }
  }

  if (stats.cvPct >= 100 && stats.count >= 5) {
    hotspotFindings.push(
      `Variabilitas Tinggi (SPC Alert): Koefisien Variasi (CV) sebesar ${fmtNum(stats.cvPct, 1)}% (Std. Dev ${fmtNum(stats.stdDev, 2)} vs Rata-rata ${fmtNum(stats.mean, 2)} pcs/kejadian) menunjukkan adanya lonjakan sporadis (special-cause variation) yang perlu ditelusuri per shift/lot.`
    );
  }

  // 5. Structured PDCA / CAPA Recommendations
  const capaRecommendations: QaConclusionSection['capaRecommendations'] = [];

  // PLAN
  capaRecommendations.push({
    phase: 'Plan',
    title: `Investigasi 5-Why & Fishbone pada Cacat "${topPareto?.code ?? 'Dominan'}"`,
    action: `Lakukan Root Cause Analysis terfokus pada ${vitalFewCodes.slice(0, 3).join(', ') || 'cacat utama'}${
      processList[0] ? ` di proses ${processList[0].name}` : ''
    } dengan memetakan faktor 4M+1E (Man, Machine, Material, Method, Environment) untuk menyusun rencana tindakan korektif terukur.`,
    priority: kpi.rejectRatePct > targetRejectPct ? 'Tinggi' : 'Sedang',
  });

  // DO
  if (kpi.rawMaterialSharePct >= 30) {
    capaRecommendations.push({
      phase: 'Do',
      title: 'Karantina Lot Material & Penerbitan SCAR ke Supplier',
      action: `Karena cacat bahan baku menyumbang ${fmtNum(kpi.rawMaterialSharePct, 1)}% (${fmtNum(kpi.rawMaterialRejectQty)} pcs), terapkan inspeksi sampling AQL lebih ketat di gerbang IQC, tahan lot bahan baku bermasalah, dan kirimkan bukti cacat (SCAR) kepada pemasok terkait.`,
      priority: kpi.rawMaterialSharePct >= 50 ? 'Tinggi' : 'Sedang',
    });
  } else {
    capaRecommendations.push({
      phase: 'Do',
      title: 'Penyetelan Parameter Proses, Tooling & Refreshment SOP',
      action: `Lakukan verifikasi setting mesin, kondisi jig/grinding/molding, dan audit kepatuhan instruksi kerja pada lini ${
        processList[0]?.name ?? 'prioritas'
      } untuk mengeliminasi cacat proses internal (${fmtNum(kpi.processSharePct, 1)}% dari total reject).`,
      priority: kpi.rejectRatePct > targetRejectPct ? 'Tinggi' : 'Sedang',
    });
  }

  // CHECK
  capaRecommendations.push({
    phase: 'Check',
    title: 'Verifikasi Efektivitas & Pemantauan Control Chart (SPC)',
    action: `Pantau tren Reject % harian dan per batch PDO selama 2–4 siklus produksi berikutnya dengan batas kendali target maksimal ${fmtNum(targetRejectPct, 2)}% (target Yield ≥ ${fmtNum(100 - targetRejectPct, 2)}%) guna memastikan tidak terjadi pengulangan cacat.`,
    priority: 'Sedang',
  });

  // ACT
  capaRecommendations.push({
    phase: 'Act',
    title: 'Standardisasi FMEA, Control Plan & Preventive Action',
    action: `Setelah efektivitas perbaikan terkonfirmasi, perbarui dokumen PFMEA, Quality Control Plan, dan checklist inspeksi visual (${
      groupList[0]?.name ?? 'seluruh grup produk terkait'
    }) sesuai ISO 9001:2015 Klausul 10.2 agar penurunan reject bersifat permanen.`,
    priority: kpi.rejectRatePct > targetRejectPct * 2 ? 'Tinggi' : 'Pemantauan',
  });

  // Executive Summary Paragraph
  const executiveSummary = hasProductionQty
    ? `Dari ${fmtNum(kpi.uniqueBatchCount)} batch/PDO (total produksi ${fmtNum(kpi.totalProductionQty)} pcs, ${fmtNum(kpi.recordCount)} catatan cacat), tercatat total reject sebesar ${fmtNum(kpi.totalRejectQty)} pcs dengan Reject Rate ${fmtNum(kpi.rejectRatePct, 2)}% dan Yield ${fmtNum(kpi.yieldRatePct, 2)}% (${fmtNum(kpi.sigmaLevel, 2)}σ). Jenis cacat paling dominan adalah "${topPareto?.code ?? '-'}" (${fmtNum(topPareto?.sharePct ?? 0, 1)}%), dengan sumber utama berasal dari ${dominantFactor.toLowerCase()}.`
    : `Dari ${fmtNum(kpi.recordCount)} catatan inspeksi, tercatat total reject sebesar ${fmtNum(kpi.totalRejectQty)} pcs lintas ${fmtNum(kpi.uniqueDefectTypes)} jenis cacat. Jenis cacat paling dominan adalah "${topPareto?.code ?? '-'}" (${fmtNum(topPareto?.sharePct ?? 0, 1)}%), dengan sumber dominan pada ${dominantFactor.toLowerCase()}.`;

  return {
    executiveSummary,
    qualityStatus: {
      level: kpi.statusLevel,
      label: kpi.statusLabel,
      detail: qualityDetail,
      isoReference: isoRef,
    },
    paretoFindings: {
      headline: paretoHeadline,
      vitalFewCodes,
      vitalFewSharePct: vitalFewShare,
      detail: paretoDetail,
    },
    rootCauseAttribution: {
      dominantFactor,
      detail: attributionDetail,
    },
    hotspotFindings,
    capaRecommendations,
  };
}
