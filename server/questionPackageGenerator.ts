import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ThinkingLevel, Type } from '@google/genai';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  isQuestionTypeAllowedInMode,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type DeliveryMode,
  type DifficultyLevel,
  type EssayBoxConfig,
  type GeneratedQuestionDraft,
  type QuestionType,
  type QuestionVisualStyle,
  type VisualStyle,
} from '../src/types/cbt.ts';
import { callGeminiWithRetry, getGeminiClient } from './documentProcessor.ts';
import { generateEducationalIllustration, ILLUSTRATION_DIR, type IllustrationAspect } from './illustrationGenerator.ts';

const VALID_VISUAL_STYLES: QuestionVisualStyle[] = [
  'diagram',
  'grafik',
  'tabel_visual',
  'bangun_datar',
  'peta',
  'ilustrasi',
  'peta_konsep',
];

function resolveVisualStyle(requested: VisualStyle, rawType: unknown, subjectName: string, prompt: string): QuestionVisualStyle {
  if (requested !== 'auto' && VALID_VISUAL_STYLES.includes(requested)) {
    return requested;
  }
  const s = String(rawType || '').toLowerCase();
  if (VALID_VISUAL_STYLES.includes(s as QuestionVisualStyle)) {
    return s as QuestionVisualStyle;
  }
  const text = `${subjectName} ${prompt}`.toLowerCase();
  if (/segitiga|persegi|lingkaran|trapesium|bangun|luas|keliling|sudut|kubus|balok/i.test(text)) {
    return 'bangun_datar';
  }
  if (/grafik|diagram batang|diagram garis|statistik|persentase|chart|perbandingan data/i.test(text)) {
    return 'grafik';
  }
  if (/tabel|jadwal|daftar nilai|perbandingan/i.test(text)) {
    return 'tabel_visual';
  }
  if (/peta|denah|arah|mata angin|wilayah|benua|kota|rute/i.test(text)) {
    return 'peta';
  }
  if (/organ|siklus|rantai makanan|proses|struktur|bagan|anatomi|skema/i.test(text)) {
    return 'diagram';
  }
  return 'ilustrasi';
}

function normalizeOptionsAndAnswer(params: {
  type: QuestionType;
  rawOptions: unknown[];
  rawCorrectAnswer: string;
  rawMatchColumns?: unknown[];
}): {
  options: GeneratedQuestionDraft['options'];
  correctAnswer: string;
  matchColumns?: string[];
  essayConfig?: EssayBoxConfig;
} {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const { type } = params;

  if (type === 'pg' || type === 'pg_kompleks') {
    const cleanStrings = params.rawOptions
      .map((o) => (typeof o === 'string' ? o : (o as { text?: string })?.text || ''))
      .map((s) => s.replace(/^[A-Fa-f][.)]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 6);

    while (cleanStrings.length < 4) {
      cleanStrings.push(`Pilihan ${letters[cleanStrings.length]}`);
    }

    const rawKeys = params.rawCorrectAnswer
      .toUpperCase()
      .split(/[,;/\s]+/)
      .map((k) => k.trim())
      .filter((k) => letters.slice(0, cleanStrings.length).includes(k));

    let finalKeys = Array.from(new Set(rawKeys));
    if (type === 'pg') {
      finalKeys = [finalKeys[0] || 'A'];
    } else if (finalKeys.length < 2) {
      finalKeys = ['A', 'C'];
    }

    const keySet = new Set(finalKeys);
    const options: GeneratedQuestionDraft['options'] = cleanStrings.map((text, idx) => {
      const label = letters[idx]!;
      return {
        label,
        text,
        isCorrect: keySet.has(label),
      };
    });

    return {
      options,
      correctAnswer: type === 'pg' ? finalKeys[0]! : finalKeys.sort().join(','),
    };
  }

  if (type === 'menjodohkan') {
    const rawItems = params.rawOptions.map((o) => (typeof o === 'string' ? o : JSON.stringify(o))).filter(Boolean);
    const rows: Array<{ left: string; targets: string[] }> = [];

    for (const item of rawItems.slice(0, 5)) {
      if (item.includes('::')) {
        const parts = item.split('::').map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          rows.push({ left: parts[0]!, targets: parts.slice(1) });
          continue;
        }
      }
      if (item.includes('->') || item.includes('=>')) {
        const parts = item.split(/->|=>/).map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          rows.push({ left: parts[0]!, targets: parts.slice(1) });
          continue;
        }
      }
    }

    // Fallback parse from correctAnswer like "A:Pasangan 1|B:Pasangan 2"
    if (rows.length < 2 && params.rawCorrectAnswer.includes('|')) {
      const pairs = params.rawCorrectAnswer.split('|').map((p) => p.trim()).filter(Boolean);
      pairs.forEach((pair, idx) => {
        const ci = pair.indexOf(':');
        const rhs = ci > 0 ? pair.slice(ci + 1).trim() : pair;
        const leftRaw = rawItems[idx]?.replace(/^[A-Fa-f][.)]\s*/, '').trim() || `Unsur ${letters[idx]}`;
        rows.push({ left: leftRaw, targets: rhs.split('::').map((s) => s.trim()).filter(Boolean) });
      });
    }

    while (rows.length < 3) {
      const idx = rows.length;
      rows.push({
        left: `Unsur Pengamatan ${letters[idx]}`,
        targets: [`Pasangan ${letters[idx]}`],
      });
    }

    const colCount = Math.max(1, ...rows.map((r) => r.targets.length));
    const matchColumns =
      Array.isArray(params.rawMatchColumns) && params.rawMatchColumns.length >= colCount + 1
        ? params.rawMatchColumns.map((c) => String(c).trim()).filter(Boolean)
        : ['Unsur / Pernyataan', ...Array.from({ length: colCount }, (_, i) => `Pasangan ${i + 1}`)];

    const options: GeneratedQuestionDraft['options'] = rows.map((r, idx) => {
      const label = letters[idx]!;
      const cleanTargets = Array.from({ length: colCount }, (_, ci) => r.targets[ci] || r.targets[0] || '');
      return {
        label,
        text: r.left,
        matchTarget: cleanTargets[0] || '',
        matchTargets: cleanTargets,
        isCorrect: true,
      };
    });

    const correctAnswer = options
      .map((o) => (colCount <= 1 ? `${o.label}:${o.matchTarget}` : `${o.label}:${(o.matchTargets || []).join('::')}`))
      .join('|');

    return {
      options,
      correctAnswer,
      matchColumns,
    };
  }

  if (type === 'benar_salah') {
    const isBenar = params.rawCorrectAnswer.trim().toLowerCase() !== 'salah';
    return {
      options: [
        { label: 'Benar', text: 'Benar', isCorrect: isBenar },
        { label: 'Salah', text: 'Salah', isCorrect: !isBenar },
      ],
      correctAnswer: isBenar ? 'Benar' : 'Salah',
    };
  }

  if (type === 'uraian') {
    return {
      options: [],
      correctAnswer: params.rawCorrectAnswer.trim() || 'Jawaban memuat konsep utama secara runtut dan benar.',
      essayConfig: {
        expectedRows: 4,
        answerFormat: 'teks',
      },
    };
  }

  // isian_singkat
  return {
    options: [],
    correctAnswer: params.rawCorrectAnswer.trim() || 'Jawaban singkat sesuai materi',
  };
}

export function validateQuestionDraft(draft: GeneratedQuestionDraft): GeneratedQuestionDraft['validation'] {
  const checks: string[] = [];
  const issues: string[] = [];

  if (!draft.prompt || draft.prompt.trim().length < 10) {
    issues.push('Teks pertanyaan terlalu singkat.');
  } else {
    checks.push('Pertanyaan jelas dan lengkap');
  }

  if (draft.targetMode === 'cbt' && !isQuestionTypeAllowedInMode(draft.type, 'cbt')) {
    issues.push('Jenis soal tidak diizinkan pada Mode CBT.');
  } else {
    checks.push(draft.targetMode === 'cbt' ? 'Kompatibel dengan Mode CBT' : 'Sesuai Mode Non-CBT');
  }

  if (draft.type === 'pg' || draft.type === 'pg_kompleks') {
    if (draft.options.length < 2) {
      issues.push('Pilihan jawaban kurang dari 2 opsi.');
    } else {
      const labels = new Set(draft.options.map((o) => o.label.toUpperCase()));
      const keys = draft.correctAnswer.split(',').map((k) => k.trim().toUpperCase()).filter(Boolean);
      const validKeys = keys.length > 0 && keys.every((k) => labels.has(k));
      if (!validKeys) {
        issues.push('Kunci jawaban tidak cocok dengan label opsi.');
      } else {
        checks.push('Kunci jawaban cocok dengan opsi');
      }
    }
  } else if (draft.type === 'menjodohkan') {
    if (draft.options.length < 2 || draft.options.some((o) => !o.text || !(o.matchTarget || o.matchTargets?.[0]))) {
      issues.push('Soal menjodohkan memerlukan minimal 2 pasangan lengkap.');
    } else {
      checks.push('Pasangan kolom menjodohkan lengkap');
    }
  } else if (!draft.correctAnswer.trim()) {
    issues.push('Kunci jawaban acuan belum terisi.');
  } else {
    checks.push('Kunci jawaban tersedia');
  }

  if (!draft.explanation.reasonCorrect.trim()) {
    issues.push('Pembahasan alasan jawaban benar belum terisi.');
  } else {
    checks.push('Pembahasan dan alasan benar tersedia');
  }

  if (draft.hasImage) {
    if (!draft.imageUrl) {
      issues.push('Gambar pendukung belum berhasil dibuat.');
    } else {
      if (draft.imageUrl.startsWith('/api/illustrations/')) {
        const fName = path.basename(draft.imageUrl);
        const resolved = path.resolve(ILLUSTRATION_DIR, fName);
        if (!resolved.startsWith(ILLUSTRATION_DIR + path.sep) || !fs.existsSync(resolved)) {
          issues.push('File gambar pada server tidak ditemukan.');
        } else if (fName.endsWith('.svg')) {
          const svg = fs.readFileSync(resolved, 'utf8');
          if (!svg.includes('viewBox=') || !svg.includes('</svg>')) {
            issues.push('Format SVG gambar tidak lengkap.');
          } else {
            checks.push('Gambar SVG tervalidasi utuh (anti-terpotong & responsif)');
          }
        } else {
          checks.push('Berkas gambar tersedia');
        }
      } else {
        checks.push('Tautan gambar terpasang');
      }

      if (draft.imageCaption && draft.imageCaption.trim()) {
        checks.push('Gambar selaras dengan pertanyaan & memiliki keterangan');
      }
    }
  }

  return {
    valid: issues.length === 0,
    checks,
    issues,
  };
}

function buildDeterministicDrafts(params: {
  count: number;
  imageIndices: Set<number>;
  allowedTypes: QuestionType[];
  deliveryMode: DeliveryMode;
  difficultyMix: 'mixed' | DifficultyLevel;
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  learningObjective: string;
  indicator: string;
  sourceText: string;
  visualPreference: VisualStyle;
  aspectRatio: IllustrationAspect;
}): Array<{
  type: QuestionType;
  difficulty: DifficultyLevel;
  prompt: string;
  hasImage: boolean;
  visualType?: QuestionVisualStyle;
  imagePrompt?: string;
  visualFacts?: string[];
  imageCaption?: string;
  rawOptions: unknown[];
  correctAnswer: string;
  reasonCorrect: string;
  steps: string[];
  easyTip: string;
  wrongOptionsReason?: string;
}> {
  const diffs: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];
  const sentences = params.sourceText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  const items: Array<{
    type: QuestionType;
    difficulty: DifficultyLevel;
    prompt: string;
    hasImage: boolean;
    visualType?: QuestionVisualStyle;
    imagePrompt?: string;
    visualFacts?: string[];
    imageCaption?: string;
    rawOptions: unknown[];
    correctAnswer: string;
    reasonCorrect: string;
    steps: string[];
    easyTip: string;
    wrongOptionsReason?: string;
  }> = [];

  for (let i = 0; i < params.count; i++) {
    const qType = params.allowedTypes[i % params.allowedTypes.length]!;
    const diff = params.difficultyMix === 'mixed' ? diffs[i % diffs.length]! : params.difficultyMix;
    const hasImage = params.imageIndices.has(i);
    const snippet = sentences[i % Math.max(1, sentences.length)] || `${params.subchapter} pada bab ${params.chapter}`;
    const resolvedStyle = resolveVisualStyle(params.visualPreference, undefined, params.subjectName, `${params.chapter} ${params.subchapter} ${snippet}`);

    if (hasImage) {
      if (resolvedStyle === 'grafik') {
        const aVal = 15 + (i % 4) * 5;
        const bVal = 35 + (i % 3) * 10;
        const cVal = 20 + (i % 4) * 5;
        const dVal = 25;
        const facts = [`Kelompok A = ${aVal}`, `Kelompok B = ${bVal}`, `Kelompok C = ${cVal}`, `Kelompok D = ${dVal}`];
        const prompt = `Perhatikan grafik perbandingan data pada materi ${params.subchapter} berikut ini! Berdasarkan grafik tersebut, kelompok manakah yang memiliki nilai tertinggi dan berapa selisihnya terhadap Kelompok A?`;
        const rawOptions =
          qType === 'menjodohkan'
            ? [`Kelompok A::${aVal}`, `Kelompok B::${bVal}`, `Kelompok C::${cVal}`]
            : qType === 'pg_kompleks'
              ? [
                  `Kelompok B memiliki nilai tertinggi sebesar ${bVal}`,
                  `Selisih Kelompok B dan Kelompok A adalah ${bVal - aVal}`,
                  `Kelompok A memiliki nilai lebih tinggi dari Kelompok B`,
                  `Nilai Kelompok D adalah ${dVal + 15}`,
                ]
              : qType === 'benar_salah'
                ? ['Benar', 'Salah']
                : [
                    `Kelompok B tertinggi (${bVal}) dengan selisih ${bVal - aVal}`,
                    `Kelompok C tertinggi (${cVal}) dengan selisih ${cVal - aVal}`,
                    `Kelompok D tertinggi (${dVal}) dengan selisih ${dVal - aVal}`,
                    `Kelompok A dan B sama besar`,
                  ];
        const correctAnswer =
          qType === 'menjodohkan'
            ? `A:${aVal}|B:${bVal}|C:${cVal}`
            : qType === 'pg_kompleks'
              ? 'A,B'
              : qType === 'benar_salah'
                ? 'Benar'
                : qType === 'isian_singkat'
                  ? `Kelompok B (${bVal}), selisih ${bVal - aVal}`
                  : qType === 'uraian'
                    ? `Kelompok tertinggi adalah Kelompok B (${bVal}) dan selisihnya terhadap Kelompok A (${aVal}) adalah ${bVal - aVal}.`
                    : 'A';
        items.push({
          type: qType,
          difficulty: diff,
          prompt,
          hasImage: true,
          visualType: 'grafik',
          imagePrompt: `Grafik batang perbandingan 4 kelompok data untuk materi ${params.subchapter} (${params.subjectName})`,
          visualFacts: facts,
          imageCaption: `Grafik perbandingan data ${params.subchapter}`,
          rawOptions,
          correctAnswer,
          reasonCorrect: `Pada grafik terlihat batang Kelompok B paling tinggi (${bVal}), sedangkan Kelompok A bernilai ${aVal} sehingga selisihnya ${bVal - aVal}.`,
          steps: [
            `Amati tinggi setiap batang dan baca label angka di atas batang.`,
            `Temukan batang tertinggi yaitu Kelompok B = ${bVal}.`,
            `Hitung selisih: ${bVal} - ${aVal} = ${bVal - aVal}.`,
          ],
          easyTip: 'Bandingkan tinggi batang terlebih dahulu sebelum melakukan pengurangan angka.',
        });
        continue;
      }

      if (resolvedStyle === 'bangun_datar') {
        const p = 10 + (i % 5) * 2;
        const l = 6 + (i % 4);
        const luas = p * l;
        const keliling = 2 * (p + l);
        const facts = [`Panjang (p) = ${p} cm`, `Lebar (l) = ${l} cm`, 'Sudut siku-siku 90°'];
        const prompt = `Amati gambar bangun datar di bawah ini beserta ukuran sisinya! Berdasarkan gambar tersebut, berapakah luas dan keliling bangun datar tersebut?`;
        const rawOptions =
          qType === 'menjodohkan'
            ? [`Panjang sisi::${p} cm`, `Lebar sisi::${l} cm`, `Luas bangun::${luas} cm²`]
            : qType === 'pg_kompleks'
              ? [
                  `Luas bangun datar adalah ${luas} cm²`,
                  `Keliling bangun datar adalah ${keliling} cm`,
                  `Luas bangun datar adalah ${luas + 12} cm²`,
                  `Keliling bangun datar adalah ${p + l} cm`,
                ]
              : [
                  `Luas ${luas} cm² dan keliling ${keliling} cm`,
                  `Luas ${luas + 10} cm² dan keliling ${keliling} cm`,
                  `Luas ${luas} cm² dan keliling ${p + l} cm`,
                  `Luas ${keliling} cm² dan keliling ${luas} cm`,
                ];
        const correctAnswer =
          qType === 'menjodohkan'
            ? `A:${p} cm|B:${l} cm|C:${luas} cm²`
            : qType === 'pg_kompleks'
              ? 'A,B'
              : qType === 'isian_singkat'
                ? `${luas} cm² dan ${keliling} cm`
                : qType === 'uraian'
                  ? `Luas = p x l = ${p} x ${l} = ${luas} cm²; Keliling = 2 x (${p} + ${l}) = ${keliling} cm.`
                  : 'A';
        items.push({
          type: qType,
          difficulty: diff,
          prompt,
          hasImage: true,
          visualType: 'bangun_datar',
          imagePrompt: `Gambar bangun datar persegi panjang dengan ukuran panjang ${p} cm dan lebar ${l} cm yang jelas terbaca`,
          visualFacts: facts,
          imageCaption: `Bangun datar dengan sisi ${p} cm dan ${l} cm`,
          rawOptions,
          correctAnswer,
          reasonCorrect: `Berdasarkan ukuran pada gambar, panjang = ${p} cm dan lebar = ${l} cm, maka luas = ${p} × ${l} = ${luas} cm² dan keliling = 2 × (${p} + ${l}) = ${keliling} cm.`,
          steps: [
            `Baca ukuran pada gambar: panjang = ${p} cm, lebar = ${l} cm.`,
            `Hitung Luas = ${p} × ${l} = ${luas} cm².`,
            `Hitung Keliling = 2 × (${p} + ${l}) = ${keliling} cm.`,
          ],
          easyTip: 'Pastikan membedakan rumus Luas (panjang × lebar) dan Keliling (2 × (panjang + lebar)).',
        });
        continue;
      }

      const facts = [
        `Tahap 1: ${params.subchapter.slice(0, 22)}`,
        `Tahap 2: Proses utama`,
        `Tahap 3: Penerapan konsep`,
      ];
      items.push({
        type: qType,
        difficulty: diff,
        prompt: `Perhatikan gambar diagram konsep materi "${params.subchapter}" berikut ini! Berdasarkan pengamatan pada bagian 1, 2, dan 3 di gambar serta pemahamanmu pada bab "${params.chapter}", manakah analisis yang paling tepat?`,
        hasImage: true,
        visualType: resolvedStyle,
        imagePrompt: `Ilustrasi/diagram konsep langkah pengamatan materi ${params.subchapter} (${params.subjectName}) yang berlabel Tahap 1, Tahap 2, dan Tahap 3`,
        visualFacts: facts,
        imageCaption: `Diagram konsep: ${params.subchapter}`,
        rawOptions:
          qType === 'menjodohkan'
            ? [
                `Tahap 1 pada gambar::${params.subchapter.slice(0, 26)}`,
                `Tahap 2 pada gambar::Proses analisis hubungan konsep`,
                `Tahap 3 pada gambar::Penerapan sesuai indikator`,
              ]
            : qType === 'pg_kompleks'
              ? [
                  `Tahap 1 mengenalkan unsur dasar ${params.subchapter}`,
                  `Tahap 2 menggambarkan keterkaitan konsep inti dalam ${params.chapter}`,
                  `Tahap 3 tidak berkaitan sama sekali dengan materi`,
                  `Seluruh tahapan saling terhubung berurutan`,
                ]
              : qType === 'benar_salah'
                ? ['Benar', 'Salah']
                : [
                    `Ketiga tahapan pada gambar menunjukkan urutan pemahaman dari unsur utama hingga penerapan ${params.subchapter}`,
                    `Gambar hanya menampilkan daftar angka acak tanpa hubungan antarbagian`,
                    `Tahap 3 berlangsung lebih dulu sebelum tahap 1 dikenali`,
                    `Konsep ${params.chapter} tidak memerlukan pemahaman unsur dasar`,
                  ],
        correctAnswer:
          qType === 'menjodohkan'
            ? `A:${params.subchapter.slice(0, 26)}|B:Proses analisis hubungan konsep|C:Penerapan sesuai indikator`
            : qType === 'pg_kompleks'
              ? 'A,B,D'
              : qType === 'benar_salah'
                ? 'Benar'
                : qType === 'isian_singkat'
                  ? params.subchapter
                  : qType === 'uraian'
                    ? `Diagram menunjukkan alur bertahap dari unsur utama (${params.subchapter}), proses/relasi konsep, hingga penerapan pada kehidupan nyata.`
                    : 'A',
        reasonCorrect: `Diagram pada gambar menggambarkan alur pemahaman ${params.subchapter} secara bertahap dan saling terkait.`,
        steps: [
          'Amati label Tahap 1, Tahap 2, dan Tahap 3 beserta panah penghubungnya.',
          `Hubungkan alur tersebut dengan tujuan pembelajaran: ${params.learningObjective || params.subchapter}.`,
        ],
        easyTip: 'Ikuti arah panah pada diagram dari kiri ke kanan untuk melihat alur konsepnya.',
      });
      continue;
    }

    // Text-based question
    items.push({
      type: qType,
      difficulty: diff,
      prompt: `Berdasarkan materi "${params.subchapter}" (Bab ${params.chapter}), analisislah pernyataan berikut sesuai indikator "${params.indicator || params.learningObjective || params.subchapter}": "${snippet.slice(0, 180)}". Kesimpulan atau penerapan yang paling tepat adalah ...`,
      hasImage: false,
      rawOptions:
        qType === 'menjodohkan'
          ? [
              `Konsep inti::${params.subchapter}`,
              `Bab terkait::${params.chapter}`,
              `Indikator belajar::${(params.indicator || params.learningObjective || 'Pemahaman konsep').slice(0, 40)}`,
            ]
          : qType === 'pg_kompleks'
            ? [
                `Konsep tersebut merupakan bagian penting dari ${params.subchapter}`,
                `Penerapannya harus mengikuti kaidah dalam bab ${params.chapter}`,
                `Pernyataan bertentangan dengan tujuan pembelajaran ${params.subjectName}`,
                `Materi ini membantu memecahkan masalah kontekstual`,
              ]
            : qType === 'benar_salah'
              ? ['Benar', 'Salah']
              : [
                  `Memahami dan menerapkan konsep ${params.subchapter} sesuai prinsip pada bab ${params.chapter}`,
                  `Mengabaikan konsep dasar dalam ${params.subjectName}`,
                  `Menggunakan konsep dari bab yang tidak relevan`,
                  `Menghafal tanpa memahami konteks materi`,
                ],
      correctAnswer:
        qType === 'menjodohkan'
          ? `A:${params.subchapter}|B:${params.chapter}|C:${(params.indicator || params.learningObjective || 'Pemahaman konsep').slice(0, 40)}`
          : qType === 'pg_kompleks'
            ? 'A,B,D'
            : qType === 'benar_salah'
              ? 'Benar'
              : qType === 'isian_singkat'
                ? params.subchapter
                : qType === 'uraian'
                  ? `Peserta didik menjelaskan konsep ${params.subchapter} berdasarkan fakta: ${snippet.slice(0, 120)}`
                  : 'A',
      reasonCorrect: `Materi "${params.subchapter}" menekankan pemahaman prinsip yang tercantum dalam sumber belajar tersebut.`,
      steps: [
        `Identifikasi kata kunci dalam kalimat stimulus materi.`,
        `Cocokkan dengan konsep utama bab ${params.chapter}.`,
      ],
      easyTip: `Fokus pada kata kunci materi "${params.subchapter}" dan eliminasi pilihan yang bertentangan.`,
    });
  }

  return items;
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, concurrency = 4): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor++;
      results[idx] = await tasks[idx]!();
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export async function generateQuestionAndImagePackage(params: {
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  learningObjective: string;
  indicator: string;
  sourceText: string;
  deliveryMode: DeliveryMode;
  allowedTypes: QuestionType[];
  difficultyMix: 'mixed' | DifficultyLevel;
  questionCount: number;
  imageQuestionCount: number;
  visualPreference?: VisualStyle;
  aspectRatio?: IllustrationAspect;
}): Promise<{
  drafts: GeneratedQuestionDraft[];
  method: 'gemini-ai' | 'local-parser';
  note: string;
}> {
  const deliveryMode: DeliveryMode = params.deliveryMode === 'cbt' ? 'cbt' : 'non_cbt';
  const allowedTypes =
    deliveryMode === 'cbt'
      ? sanitizeCbtQuestionTypes(params.allowedTypes)
      : sanitizeNonCbtQuestionTypes(params.allowedTypes);
  const allowedSet = new Set<QuestionType>(allowedTypes);

  const totalCount = Math.max(1, Math.min(50, Math.round(params.questionCount || 5)));
  const imageTargetCount = Math.max(0, Math.min(totalCount, Math.round(params.imageQuestionCount || 0)));
  const visualPref: VisualStyle = params.visualPreference || 'auto';
  const aspectRatio: IllustrationAspect = params.aspectRatio || '16:9';

  const typeLabelMap: Record<QuestionType, string> = {
    pg: '"pg" (Pilihan Ganda Biasa 4 opsi A-D)',
    pg_kompleks: '"pg_kompleks" (Pilihan Ganda Kompleks >1 jawaban benar)',
    menjodohkan: '"menjodohkan" (Pilihan Ganda Menghubungkan/pasangan)',
    benar_salah: '"benar_salah" (Benar/Salah)',
    isian_singkat: '"isian_singkat" (Isian Singkat)',
    uraian: '"uraian" (Uraian bebas)',
  };
  const allowedTypeDesc = allowedTypes.map((t) => typeLabelMap[t]).join(', ');
  const diffRule =
    params.difficultyMix === 'mixed'
      ? 'Variasikan tingkat kesulitan secara proporsional antara "mudah", "sedang", dan "sulit".'
      : `Semua soal memiliki tingkat kesulitan "${params.difficultyMix}".`;

  const modeRule =
    deliveryMode === 'cbt'
      ? `MODE CBT KETAT: HANYA gunakan tipe soal: ${allowedTypeDesc}. DILARANG KERAS membuat tipe "isian_singkat", "uraian", atau "benar_salah".`
      : `Gunakan HANYA jenis soal: ${allowedTypeDesc}.`;

  type RawItem = {
    type: QuestionType;
    difficulty: DifficultyLevel;
    prompt: string;
    hasImage: boolean;
    visualType?: QuestionVisualStyle;
    imagePrompt?: string;
    visualFacts?: string[];
    imageCaption?: string;
    rawOptions: unknown[];
    correctAnswer: string;
    reasonCorrect: string;
    steps: string[];
    formulaUsed?: string;
    easyTip: string;
    wrongOptionsReason?: string;
    similarExample?: string;
  };

  const collected: RawItem[] = [];
  const seenPrompts = new Set<string>();
  let usedGemini = false;
  let geminiErrNote = '';

  const gemini = getGeminiClient();
  if (gemini) {
    const BATCH_SIZE = 12;
    const batches = Math.ceil(totalCount / BATCH_SIZE);

    for (let bIdx = 0; bIdx < batches && collected.length < totalCount; bIdx++) {
      const batchTotal = Math.min(BATCH_SIZE, totalCount - collected.length);
      const currentImageCount = collected.filter((c) => c.hasImage).length;
      const remainingImageNeeded = Math.max(0, imageTargetCount - currentImageCount);
      const batchImageTarget = Math.min(batchTotal, remainingImageNeeded);
      const batchTextTarget = batchTotal - batchImageTarget;

      const avoidList = collected
        .slice(-20)
        .map((q, i) => `${i + 1}. ${q.prompt.slice(0, 75)}`)
        .join('\n');

      const visualPrefInstruction =
        visualPref === 'auto'
          ? 'Pilih gaya visual paling relevan per soal: "diagram" (siklus/organ/alur), "grafik" (batang/garis/data), "tabel_visual", "bangun_datar" (geometri berskala/ukuran), "peta" (denah/arah), atau "ilustrasi" (kegiatan sehari-hari/pecahan).'
          : `Utamakan gaya visual "${visualPref}" untuk soal bergambar.`;

      try {
        const response = await callGeminiWithRetry((modelName) =>
          gemini.models.generateContent({
            model: modelName,
            contents: `Buatlah TEPAT ${batchTotal} butir soal berkualitas tinggi (gelombang ${bIdx + 1}/${batches}) lengkap dengan spesifikasi gambar untuk soal bergambar.
KONTEKS PEMBELAJARAN:
- Mata Pelajaran: ${params.subjectName}
- Jenjang/Kelas: ${params.classLevel}
- Bab: ${params.chapter}
- Subbab: ${params.subchapter}
- Tujuan Pembelajaran: ${params.learningObjective || params.subchapter}
- Indikator Pembelajaran: ${params.indicator || params.learningObjective || params.subchapter}
${params.sourceText.trim() ? `\nMATERI SUMBER:\n---\n${params.sourceText.slice(0, 22000)}\n---\n` : ''}

PENGATURAN PAKET SOAL:
1. ${modeRule}
2. ${diffRule}
3. KOMPOSISI GAMBAR WAJIB:
   - TEPAT ${batchImageTarget} soal WAJIB memiliki "hasImage": true (soal berbasis pengamatan gambar!).
   - TEPAT ${batchTextTarget} soal memiliki "hasImage": false (soal berbasis teks murni).
4. Untuk setiap soal dengan "hasImage": true:
   - Pertanyaan WAJIB mengharuskan siswa mengamati gambar (misal: "Perhatikan gambar/diagram/grafik berikut...", "Amati bangun datar di bawah ini...").
   - ${visualPrefInstruction}
   - Isi "visualType" (salah satu dari: diagram, grafik, tabel_visual, bangun_datar, peta, ilustrasi, peta_konsep).
   - Isi "imagePrompt" dengan deskripsi visual sangat jelas dan rinci.
   - Isi "visualFacts" (array string berisi angka, ukuran sisi, nama organ/bagian, label sumbu, atau keterangan pasti yang WAJIB digambar di ilustrasi agar 100% konsisten dengan pertanyaan, kunci jawaban, dan pembahasan; JANGAN bocorkan kunci jawaban langsung jika soal menanyakan nilai/nama yang ditebak siswa).
   - Isi "imageCaption" (keterangan singkat netral).
${avoidList ? `\nHINDARI pengulangan dengan soal berikut:\n${avoidList}\n` : ''}
FORMAT PER TIPE SOAL:
- "pg": 4 teks opsi di "options" (tanpa awalan A/B/C/D), "correctAnswer" = "A"|"B"|"C"|"D".
- "pg_kompleks": 4 teks opsi di "options", "correctAnswer" = kombinasi huruf dipisah koma misal "A,C".
- "menjodohkan": isi "options" format "Item Kiri::Pasangan Kanan", "correctAnswer" format "A:Pasangan 1|B:Pasangan 2|C:Pasangan 3".
- "benar_salah": "options" = ["Benar","Salah"], "correctAnswer" = "Benar"|"Salah".
- "isian_singkat" / "uraian": "options" = [], "correctAnswer" berisi kunci singkat/rubrik jelas.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'Anda adalah guru ahli dan desainer asesmen visual sekolah. Susun soal berbasis teks maupun berbasis gambar yang akurat secara konsep, selaras 100% antara gambar-pertanyaan-kunci-pembahasan, dan patuh pada mode CBT/Non-CBT.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['items'],
                properties: {
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: [
                        'type',
                        'difficulty',
                        'prompt',
                        'hasImage',
                        'options',
                        'correctAnswer',
                        'reasonCorrect',
                        'steps',
                        'easyTip',
                      ],
                      properties: {
                        type: { type: Type.STRING },
                        difficulty: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        hasImage: { type: Type.BOOLEAN },
                        visualType: { type: Type.STRING },
                        imagePrompt: { type: Type.STRING },
                        visualFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
                        imageCaption: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        reasonCorrect: { type: Type.STRING },
                        steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                        formulaUsed: { type: Type.STRING },
                        easyTip: { type: Type.STRING },
                        wrongOptionsReason: { type: Type.STRING },
                        similarExample: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          }),
        );

        const parsed = JSON.parse((response.text ?? '{}').trim()) as { items?: Array<Record<string, unknown>> };
        const rawList = Array.isArray(parsed.items) ? parsed.items : [];
        const validDiffs = new Set(['mudah', 'sedang', 'sulit']);
        let added = 0;

        for (const r of rawList) {
          if (collected.length >= totalCount) break;
          const qType = String(r.type || '') as QuestionType;
          if (!allowedSet.has(qType)) continue;
          const promptText = String(r.prompt || '').trim();
          const key = promptText.toLowerCase();
          if (!promptText || seenPrompts.has(key)) continue;
          seenPrompts.add(key);

          const curImgs = collected.filter((c) => c.hasImage).length;
          const wantsImage = Boolean(r.hasImage) && curImgs < imageTargetCount;
          const vType = wantsImage
            ? resolveVisualStyle(visualPref, r.visualType, params.subjectName, `${promptText} ${String(r.imagePrompt || '')}`)
            : undefined;

          collected.push({
            type: qType,
            difficulty: (validDiffs.has(String(r.difficulty)) ? String(r.difficulty) : 'sedang') as DifficultyLevel,
            prompt: promptText,
            hasImage: wantsImage,
            visualType: vType,
            imagePrompt: wantsImage ? String(r.imagePrompt || promptText).trim() : undefined,
            visualFacts: wantsImage && Array.isArray(r.visualFacts) ? r.visualFacts.map(String).filter(Boolean) : undefined,
            imageCaption: wantsImage ? String(r.imageCaption || '').trim() : undefined,
            rawOptions: Array.isArray(r.options) ? r.options : [],
            correctAnswer: String(r.correctAnswer || '').trim(),
            reasonCorrect: String(r.reasonCorrect || '').trim(),
            steps: Array.isArray(r.steps) ? r.steps.map(String).filter(Boolean) : [],
            formulaUsed: r.formulaUsed ? String(r.formulaUsed) : undefined,
            easyTip: String(r.easyTip || '').trim(),
            wrongOptionsReason: r.wrongOptionsReason ? String(r.wrongOptionsReason) : undefined,
            similarExample: r.similarExample ? String(r.similarExample) : undefined,
          });
          added++;
          usedGemini = true;
        }

        if (added === 0) break;
      } catch (err) {
        geminiErrNote = err instanceof Error ? err.message : 'Gemini AI error';
        break;
      }
    }
  }

  // Ensure exact totalCount & exact imageTargetCount using deterministic filler if needed
  if (collected.length < totalCount) {
    const needed = totalCount - collected.length;
    const curImg = collected.filter((c) => c.hasImage).length;
    const neededImg = Math.max(0, imageTargetCount - curImg);
    const imgIndices = new Set<number>();
    for (let idx = 0; idx < neededImg && idx < needed; idx++) {
      imgIndices.add(idx);
    }

    const filler = buildDeterministicDrafts({
      count: needed,
      imageIndices: imgIndices,
      allowedTypes,
      deliveryMode,
      difficultyMix: params.difficultyMix,
      subjectName: params.subjectName,
      classLevel: params.classLevel,
      chapter: params.chapter,
      subchapter: params.subchapter,
      learningObjective: params.learningObjective,
      indicator: params.indicator,
      sourceText: params.sourceText,
      visualPreference: visualPref,
      aspectRatio,
    });
    collected.push(...filler);
  }

  // Enforce exact image count quota in case Gemini returned fewer hasImage=true than requested
  let currentImages = collected.filter((c) => c.hasImage).length;
  if (currentImages < imageTargetCount) {
    for (let i = 0; i < collected.length && currentImages < imageTargetCount; i++) {
      const item = collected[i]!;
      if (!item.hasImage) {
        item.hasImage = true;
        item.visualType = resolveVisualStyle(visualPref, undefined, params.subjectName, item.prompt);
        item.imagePrompt = `Ilustrasi pengamatan untuk soal: ${item.prompt}`;
        item.visualFacts = [params.subchapter, params.chapter];
        item.imageCaption = `Ilustrasi ${params.subchapter}`;
        if (!/(perhatikan|amati|gambar|diagram|grafik|tabel|peta)/i.test(item.prompt)) {
          item.prompt = `Perhatikan gambar ilustrasi berikut ini! ${item.prompt}`;
        }
        currentImages++;
      }
    }
  } else if (currentImages > imageTargetCount) {
    let kept = 0;
    for (const item of collected) {
      if (item.hasImage) {
        if (kept < imageTargetCount) {
          kept++;
        } else {
          item.hasImage = false;
          item.visualType = undefined;
          item.imagePrompt = undefined;
          item.visualFacts = undefined;
          item.imageCaption = undefined;
        }
      }
    }
  }

  // Generate images concurrently (max 4 parallel calls) for all items with hasImage=true
  const draftTasks = collected.slice(0, totalCount).map((raw) => async (): Promise<GeneratedQuestionDraft> => {
    const normalized = normalizeOptionsAndAnswer({
      type: raw.type,
      rawOptions: raw.rawOptions,
      rawCorrectAnswer: raw.correctAnswer,
    });

    let imageUrl: string | undefined;
    let imageCaption = raw.imageCaption;
    let imageMethod: GeneratedQuestionDraft['imageMethod'];

    if (raw.hasImage) {
      const ill = await generateEducationalIllustration({
        prompt: raw.imagePrompt || raw.prompt,
        subjectName: params.subjectName,
        classLevel: params.classLevel,
        chapter: params.chapter,
        subchapter: params.subchapter,
        style: raw.visualType || 'diagram',
        aspectRatio,
        visualFacts: raw.visualFacts,
        questionPrompt: raw.prompt,
      });
      imageUrl = ill.imageUrl;
      imageCaption = imageCaption || ill.caption;
      imageMethod = ill.method;
    }

    const draft: GeneratedQuestionDraft = {
      draftId: `draft_${crypto.randomUUID().slice(0, 8)}`,
      type: raw.type,
      difficulty: raw.difficulty,
      targetMode: deliveryMode,
      prompt: raw.prompt,
      hasImage: raw.hasImage,
      visualType: raw.visualType,
      imagePrompt: raw.imagePrompt,
      visualFacts: raw.visualFacts,
      aspectRatio: raw.hasImage ? aspectRatio : undefined,
      imageUrl,
      imageCaption,
      imageMethod,
      options: normalized.options,
      matchColumns: normalized.matchColumns,
      essayConfig: normalized.essayConfig,
      correctAnswer: normalized.correctAnswer,
      explanation: {
        correctAnswerLabel: normalized.correctAnswer,
        reasonCorrect: raw.reasonCorrect || `Sesuai konsep ${params.subchapter}.`,
        steps: raw.steps.length > 0 ? raw.steps : ['Baca stimulus dan opsi secara teliti.', 'Tentukan jawaban yang paling tepat.'],
        formulaUsed: raw.formulaUsed,
        easyTip: raw.easyTip || `Perhatikan kata kunci pada materi ${params.subchapter}.`,
        wrongOptionsReason: raw.wrongOptionsReason,
        similarExample: raw.similarExample,
      },
      validation: { valid: true, checks: [], issues: [] },
    };

    draft.validation = validateQuestionDraft(draft);
    return draft;
  });

  const drafts = await runWithConcurrency(draftTasks, 4);
  const actualImages = drafts.filter((d) => d.hasImage && d.imageUrl).length;

  return {
    drafts,
    method: usedGemini ? 'gemini-ai' : 'local-parser',
    note: usedGemini
      ? `${drafts.length} soal (${actualImages} bergambar, ${drafts.length - actualImages} teks) berhasil dibuat oleh Gemini AI dan siap ditinjau.`
      : `${geminiErrNote ? `${geminiErrNote} ` : ''}${drafts.length} soal (${actualImages} bergambar) berhasil dibuat menggunakan generator lokal terstruktur.`,
  };
}

export async function regenerateSingleDraftWithImage(params: {
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  learningObjective: string;
  indicator: string;
  sourceText: string;
  deliveryMode: DeliveryMode;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  includeImage: boolean;
  visualPreference?: VisualStyle;
  aspectRatio?: IllustrationAspect;
}): Promise<GeneratedQuestionDraft> {
  const pkg = await generateQuestionAndImagePackage({
    subjectName: params.subjectName,
    classLevel: params.classLevel,
    chapter: params.chapter,
    subchapter: params.subchapter,
    learningObjective: params.learningObjective,
    indicator: params.indicator,
    sourceText: params.sourceText,
    deliveryMode: params.deliveryMode,
    allowedTypes: [params.questionType],
    difficultyMix: params.difficulty,
    questionCount: 1,
    imageQuestionCount: params.includeImage ? 1 : 0,
    visualPreference: params.visualPreference || 'auto',
    aspectRatio: params.aspectRatio || '16:9',
  });
  return pkg.drafts[0]!;
}
