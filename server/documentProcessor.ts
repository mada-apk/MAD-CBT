import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type DeliveryMode,
  type DifficultyLevel,
  type DocumentRecord,
  type QuestionType,
} from '../src/types/cbt.ts';

export type QuestionMixPreset = 'mixed' | 'pg' | 'hots' | 'pg_bs_isian' | 'cbt_mix' | 'pg_kompleks' | 'menjodohkan';
export type DifficultyPreset = 'mixed' | DifficultyLevel;

export interface DocumentGenerationOptions {
  questionCount?: number;
  questionTypes?: QuestionMixPreset;
  difficultyMix?: DifficultyPreset;
  deliveryMode?: DeliveryMode;
  allowedTypes?: QuestionType[];
}

export type CandidateQuestion = DocumentRecord['extractedPayload']['candidateQuestions'][0];

export function getGeminiClient(): GoogleGenAI | null {
  const rawKey = process.env.GEMINI_API_KEY;
  const apiKey = rawKey ? rawKey.trim().replace(/^["']|["']$/g, '') : '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 10) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

function formatGeminiErrorMessage(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const cleanMsg = rawMsg.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED]');
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|403|400/i.test(cleanMsg)) {
    return 'API key Gemini tidak valid atau ditolak. Periksa GEMINI_API_KEY di Settings > Secrets atau file .env.';
  }
  if (/503|UNAVAILABLE|high demand/i.test(cleanMsg)) {
    return 'Server model Gemini AI sedang mengalami lonjakan permintaan sementara (503). Silakan coba sesaat lagi.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(cleanMsg)) {
    return 'Kuota permintaan API Gemini AI telah mencapai batas (429). Periksa kuota atau tunggu beberapa saat.';
  }
  return cleanMsg.slice(0, 180);
}

export async function testGeminiConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  model: string;
  mode: 'gemini-ai' | 'local-parser';
  latencyMs?: number;
  detail: string;
}> {
  const gemini = getGeminiClient();
  if (!gemini) {
    return {
      configured: false,
      connected: false,
      model: PRIMARY_GEMINI_MODEL,
      mode: 'local-parser',
      detail:
        'GEMINI_API_KEY belum tersedia di environment server (Settings > Secrets atau file .env). Saat ini ekstraksi berjalan menggunakan parser lokal.',
    };
  }

  const startedAt = Date.now();
  let lastError: unknown;
  for (const candidateModel of [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]) {
    try {
      const response = await Promise.race([
        gemini.models.generateContent({
          model: candidateModel,
          contents: 'Balas tepat satu kata: OK',
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout menghubungi layanan Gemini AI (>15 detik).')), 15000),
        ),
      ]);
      const latencyMs = Date.now() - startedAt;
      const reply = (response.text ?? '').trim();
      if (reply) {
        return {
          configured: true,
          connected: true,
          model: candidateModel,
          mode: 'gemini-ai',
          latencyMs,
          detail: `API Gemini AI (${candidateModel}) aktif dan terhubung (${latencyMs} ms). Ekstraksi dokumen & buat soal otomatis siap digunakan.`,
        };
      }
      lastError = new Error('Server Gemini AI merespons dengan payload kosong.');
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|timeout|fetch failed|high demand/i.test(msg);
      if (!isTransient) break;
    }
  }

  const latencyMs = Date.now() - startedAt;
  return {
    configured: true,
    connected: false,
    model: PRIMARY_GEMINI_MODEL,
    mode: 'local-parser',
    latencyMs,
    detail: `Gagal terhubung ke API Gemini AI: ${formatGeminiErrorMessage(lastError)}`,
  };
}

function clampQuestionCount(raw?: number): number {
  const n = Number(raw ?? 10);
  if (!Number.isFinite(n)) return 10;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function extractReadableStringsFromBuffer(buf: Buffer): string {
  const text = buf.toString('latin1');
  const matches = text.match(/[A-Za-z0-9À-ÿ.,;:!?()/\-+=\s]{6,}/g) || [];
  const filtered = matches
    .map((m) => m.replace(/\s+/g, ' ').trim())
    .filter((m) => m.length >= 8 && !/^(obj|endobj|stream|endstream|xref|trailer)$/i.test(m));
  return filtered.slice(0, 600).join('\n');
}

export async function extractTextLocally(
  filePath: string,
  ext: string,
): Promise<{ text: string; unreadablePages: string[]; note: string }> {
  const buf = fs.readFileSync(filePath);

  if (ext === '.txt' || ext === '.csv') {
    return { text: buf.toString('utf8').replace(/^\uFEFF/, ''), unreadablePages: [], note: 'Teks dokumen dibaca langsung.' };
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer: buf });
    return {
      text: result.value || '',
      unreadablePages: [],
      note: 'Dokumen DOCX diekstrak dengan mammoth.',
    };
  }

  if (ext === '.xlsx') {
    const wb = XLSX.read(buf, { type: 'buffer' });
    const chunks: string[] = [];
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      chunks.push(`=== Sheet: ${sheetName} ===`);
      chunks.push(XLSX.utils.sheet_to_csv(sheet));
    }
    return {
      text: chunks.join('\n'),
      unreadablePages: [],
      note: 'Workbook XLSX diekstrak per lembar.',
    };
  }

  if (ext === '.pptx') {
    const zip = await JSZip.loadAsync(buf);
    const slideFiles = Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = Number(a.match(/\d+/)?.[0] || 0);
        const nb = Number(b.match(/\d+/)?.[0] || 0);
        return na - nb;
      });
    const slideTexts: string[] = [];
    const unreadablePages: string[] = [];
    for (const sf of slideFiles) {
      const xml = await zip.files[sf]?.async('text');
      if (!xml) {
        unreadablePages.push(sf);
        continue;
      }
      const tokens = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
        m[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim(),
      );
      const slideNum = sf.match(/\d+/)?.[0] || sf;
      if (tokens.length === 0) {
        unreadablePages.push(`Slide ${slideNum} (hanya gambar/kosong)`);
      } else {
        slideTexts.push(`[Slide ${slideNum}]\n${tokens.join(' ')}`);
      }
    }
    return {
      text: slideTexts.join('\n\n'),
      unreadablePages,
      note: 'Slide PPTX diekstrak dari XML presentasi.',
    };
  }

  if (ext === '.pdf') {
    const raw = buf.toString('latin1');
    const textChunks: string[] = [];
    const parenMatches = raw.match(/\(([^()\\]{3,200})\)\s*Tj/g) || [];
    for (const pm of parenMatches) {
      const inner = pm.replace(/^\(/, '').replace(/\)\s*Tj$/, '');
      if (/[A-Za-z0-9]/.test(inner)) textChunks.push(inner);
    }
    const fallback = textChunks.join(' ').trim() || extractReadableStringsFromBuffer(buf);
    return {
      text: fallback,
      unreadablePages: fallback.length < 40 ? ['Sebagian halaman PDF mungkin berupa scan gambar'] : [],
      note: 'Ekstraksi teks PDF lokal (aktifkan GEMINI_API_KEY untuk pembacaan PDF penuh/scan).',
    };
  }

  if (ext === '.doc') {
    const extracted = extractReadableStringsFromBuffer(buf);
    return {
      text: extracted,
      unreadablePages: extracted.length < 40 ? ['Format .doc biner lama perlu verifikasi guru'] : [],
      note: 'Ekstraksi string dokumen .doc.',
    };
  }

  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
    return {
      text: '',
      unreadablePages: ['File gambar memerlukan OCR/Gemini Vision untuk membaca teks di dalamnya'],
      note: 'File gambar siap diproses Gemini Vision apabila API key aktif.',
    };
  }

  return { text: '', unreadablePages: ['Format file tidak dikenali'], note: 'Format tidak didukung.' };
}

function parseExplicitQuestionsFromText(rawText: string): CandidateQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const questions: CandidateQuestion[] = [];
  let current: {
    explicitType?: QuestionType;
    promptLines: string[];
    options: Array<{ label: string; text: string }>;
    answer: string;
    explanation: string;
  } | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const prompt = current.promptLines.join(' ').replace(/\s+/g, ' ').trim();
    if (prompt.length < 6) {
      current = null;
      return;
    }
    const opts = current.options.map((o) => o.text);
    const hasOptions = opts.length >= 2;
    const cleanAnswer = current.answer.trim();
    let type: QuestionType = current.explicitType || (hasOptions ? 'pg' : 'uraian');
    let correctAnswer = cleanAnswer;

    if (!current.explicitType) {
      if (hasOptions) {
        if (cleanAnswer.includes(',')) {
          type = 'pg_kompleks';
        } else if (!cleanAnswer && current.options[0]) {
          correctAnswer = current.options[0].label;
        } else {
          const letterMatch = cleanAnswer.match(/^([A-E])\b/i);
          if (letterMatch) correctAnswer = letterMatch[1]!.toUpperCase();
        }
      } else if (/^(benar|salah)$/i.test(cleanAnswer)) {
        type = 'benar_salah';
        correctAnswer = cleanAnswer.toLowerCase() === 'benar' ? 'Benar' : 'Salah';
      } else if (cleanAnswer.includes('|') && cleanAnswer.includes(':')) {
        type = 'menjodohkan';
      } else if (cleanAnswer && cleanAnswer.length <= 45 && !cleanAnswer.includes(' ')) {
        type = 'isian_singkat';
      } else if (!correctAnswer) {
        correctAnswer = 'Sesuai pembahasan pada dokumen sumber.';
      }
    } else if ((type === 'pg' || type === 'pg_kompleks') && hasOptions && !correctAnswer) {
      correctAnswer = current.options[0]?.label || 'A';
    } else if (type === 'benar_salah') {
      correctAnswer = /^salah$/i.test(cleanAnswer) ? 'Salah' : 'Benar';
    } else if (!correctAnswer) {
      correctAnswer = 'Sesuai pembahasan pada dokumen sumber.';
    }

    questions.push({
      type,
      difficulty: 'sedang',
      prompt,
      options: type === 'benar_salah' ? ['Benar', 'Salah'] : opts,
      correctAnswer,
      explanation: current.explanation || 'Diambil langsung dari butir soal dalam dokumen yang diunggah.',
      reasonCorrect: current.explanation || `Jawaban merujuk pada naskah dokumen (${correctAnswer}).`,
      steps: current.explanation
        ? [current.explanation]
        : ['Baca ulang pertanyaan pada dokumen sumber.', `Cocokkan dengan konsep utama yang mengarah ke jawaban ${correctAnswer}.`],
      easyTip: 'Perhatikan kata kunci pada kalimat soal dan cocokkan dengan materi.',
    });
    current = null;
  };

  const tagTypeMap: Record<string, QuestionType> = {
    PG: 'pg',
    PG_KOMPLEKS: 'pg_kompleks',
    BENAR_SALAH: 'benar_salah',
    MENJODOHKAN: 'menjodohkan',
    ISIAN_SINGKAT: 'isian_singkat',
    URAIAN: 'uraian',
  };

  for (const line of lines) {
    const qStart = line.match(/^(?:soal\s*)?(\d{1,3})[.)]\s+(?:\[(PG|PG_KOMPLEKS|BENAR_SALAH|MENJODOHKAN|ISIAN_SINGKAT|URAIAN)\]\s*)?(.+)$/i);
    const optMatch = line.match(/^([A-Ea-e])[.)]\s+(.+)$/);
    const itemMatch = line.match(/^Item\s+([A-Ea-e])\s*[:\-]\s*(.+?)\s*->\s*(.+)$/i);
    const ansMatch = line.match(/^(?:kunci(?:\s+jawaban)?|jawaban)\s*[:=\-]\s*(.+)$/i);
    const expMatch = line.match(/^(?:pembahasan|penjelasan)\s*[:=\-]\s*(.+)$/i);

    if (qStart) {
      flushCurrent();
      const rawTag = (qStart[2] || '').toUpperCase();
      current = {
        explicitType: tagTypeMap[rawTag],
        promptLines: [qStart[3]!.trim()],
        options: [],
        answer: '',
        explanation: '',
      };
    } else if (current && optMatch) {
      current.options.push({ label: optMatch[1]!.toUpperCase(), text: optMatch[2]!.trim() });
    } else if (current && itemMatch) {
      current.options.push({ label: itemMatch[1]!.toUpperCase(), text: `${itemMatch[2]!.trim()} :: ${itemMatch[3]!.trim()}` });
    } else if (current && ansMatch) {
      current.answer = ansMatch[1]!.trim();
    } else if (current && expMatch) {
      current.explanation = expMatch[1]!.trim();
    } else if (current && current.options.length === 0 && !current.answer && !/^\[[A-Z0-9_]+\]$/.test(line) && line.length > 3) {
      current.promptLines.push(line);
    }
  }
  flushCurrent();

  return questions;
}

function splitSentences(rawText: string): string[] {
  return rawText
    .replace(/\r?\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 28 && s.length <= 260 && /[A-Za-zÀ-ÿ]/.test(s));
}

export function allowedTypesForPreset(
  preset: QuestionMixPreset,
  deliveryMode?: DeliveryMode,
  explicitAllowed?: QuestionType[],
): QuestionType[] {
  if (deliveryMode === 'cbt') {
    if (explicitAllowed && explicitAllowed.length > 0) {
      return sanitizeCbtQuestionTypes(explicitAllowed);
    }
    if (preset === 'pg') return ['pg'];
    if (preset === 'pg_kompleks') return ['pg_kompleks'];
    if (preset === 'menjodohkan') return ['menjodohkan'];
    if (preset === 'hots') return ['pg_kompleks', 'menjodohkan'];
    if (preset === 'pg_bs_isian') return ['pg'];
    return [...CBT_ALLOWED_QUESTION_TYPES];
  }
  if (explicitAllowed && explicitAllowed.length > 0) {
    return sanitizeNonCbtQuestionTypes(explicitAllowed);
  }
  if (preset === 'pg') return ['pg'];
  if (preset === 'pg_kompleks') return ['pg_kompleks'];
  if (preset === 'menjodohkan') return ['menjodohkan'];
  if (preset === 'cbt_mix') return [...CBT_ALLOWED_QUESTION_TYPES];
  if (preset === 'hots') return ['pg_kompleks', 'uraian', 'isian_singkat'];
  if (preset === 'pg_bs_isian') return ['pg', 'benar_salah', 'isian_singkat'];
  return [...NON_CBT_ALLOWED_QUESTION_TYPES];
}

function difficultyForIndex(idx: number, preset: DifficultyPreset): DifficultyLevel {
  if (preset !== 'mixed') return preset;
  const cycle: DifficultyLevel[] = ['mudah', 'sedang', 'sulit'];
  return cycle[idx % cycle.length]!;
}

function extractKeywordsFromSentence(sentence: string): string[] {
  const stopWords = new Set([
    'yang', 'dan', 'atau', 'dengan', 'untuk', 'pada', 'dari', 'dalam', 'adalah', 'merupakan', 'yaitu', 'ialah',
    'adalah', 'karena', 'sehingga', 'bahwa', 'dapat', 'akan', 'harus', 'bisa', 'oleh', 'atau', 'sebagai',
    'antara', 'setiap', 'suatu', 'tersebut', 'berikut', 'materi', 'tidak', 'bukan', 'jika', 'maka', 'agar',
  ]);
  return sentence
    .replace(/[^A-Za-zÀ-ÿ0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 5 && !stopWords.has(w.toLowerCase()) && !/^\d+$/.test(w));
}

export function generateGroundedLocalQuestions(params: {
  sourceText: string;
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  questionCount: number;
  questionTypes: QuestionMixPreset;
  difficultyMix: DifficultyPreset;
  deliveryMode?: DeliveryMode;
  allowedTypes?: QuestionType[];
  excludePrompts?: string[];
}): CandidateQuestion[] {
  const {
    sourceText,
    subjectName,
    chapter,
    subchapter,
    questionCount,
    questionTypes,
    difficultyMix,
    deliveryMode,
    allowedTypes,
    excludePrompts,
  } = params;
  if (questionCount <= 0) return [];

  const typePool = allowedTypesForPreset(questionTypes, deliveryMode, allowedTypes);
  const typePoolSet = new Set<QuestionType>(typePool);
  const usedPrompts = new Set((excludePrompts || []).map((p) => p.toLowerCase().trim()));

  // 1. Collect any explicit questions written directly in the document that match allowed mode/types
  const explicit = parseExplicitQuestionsFromText(sourceText).filter((q) => {
    if (!typePoolSet.has(q.type)) return false;
    const key = q.prompt.toLowerCase().trim();
    if (usedPrompts.has(key)) return false;
    usedPrompts.add(key);
    return true;
  });
  const out: CandidateQuestion[] = explicit.slice(0, questionCount);
  if (out.length >= questionCount) return out;

  // 2. Extract grounded definition / concept sentences & formulas to generate comprehension questions
  const sentences = splitSentences(sourceText);
  const definitions: Array<{ term: string; predicate: string; sentence: string }> = [];
  for (const s of sentences) {
    const defMatch = s.match(/^([A-Za-zÀ-ÿ0-9\s\-/()]{3,50})\s+(adalah|merupakan|yaitu|ialah|berarti)\s+(.{15,180})$/i);
    if (defMatch) {
      definitions.push({
        term: defMatch[1]!.trim(),
        predicate: defMatch[3]!.replace(/[.!?]+$/, '').trim(),
        sentence: s,
      });
    }
  }

  const lines = sourceText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const formulaLines = lines.filter((l) => /[=+\-×÷/]/.test(l) && l.length >= 5 && l.length <= 120);
  const rawFacts = sentences.filter(
    (s) => !/^(?:bab|subbab|daftar isi|halaman)\b/i.test(s) && s.split(/\s+/).length >= 5,
  );
  // Fallback to non-empty lines if document uses bullet points without sentence punctuation
  const factSentences =
    rawFacts.length > 0
      ? rawFacts
      : lines.filter((l) => l.length >= 22 && !/^[A-Ea-e][.)]\s+/.test(l) && !/^(kunci|jawaban|pembahasan)\s*[:=]/i.test(l));

  const topicTitle = subchapter || chapter || subjectName;
  let genIdx = 0;
  let guard = 0;
  const maxGuard = Math.max(500, questionCount * 8);

  while (out.length < questionCount && guard < maxGuard && (definitions.length > 0 || factSentences.length > 0 || formulaLines.length > 0)) {
    guard++;
    const targetType = typePool[genIdx % typePool.length]!;
    const targetDiff = difficultyForIndex(out.length, difficultyMix);
    const variantCycle = Math.floor(genIdx / Math.max(1, typePool.length));
    genIdx++;

    if (targetType === 'pg' && definitions.length > 0 && variantCycle % 3 === 0) {
      const def = definitions[(genIdx - 1) % definitions.length]!;
      const stemTemplates = [
        `Berdasarkan materi "${topicTitle}", apa yang dimaksud dengan ${def.term}?`,
        `Pengertian yang tepat mengenai ${def.term} pada pokok bahasan ${subjectName} adalah ...`,
        `Manakah penjelasan yang benar tentang ${def.term} sesuai materi ${topicTitle}?`,
      ];
      const prompt = stemTemplates[variantCycle % stemTemplates.length]!;
      if (!usedPrompts.has(prompt.toLowerCase())) {
        usedPrompts.add(prompt.toLowerCase());
        const distractors = definitions
          .filter((d) => d.term !== def.term)
          .map((d) => `${d.predicate.charAt(0).toUpperCase()}${d.predicate.slice(1)}`);
        const fallbackDistractors = [
          `Konsep yang tidak tercantum pada pembahasan ${def.term} dalam dokumen ${subjectName}`,
          `Kebalikan dari prinsip utama ${def.term}`,
          `Istilah pelengkap yang berbeda fungsi dari ${def.term}`,
        ];
        const wrongOpts = [...distractors, ...fallbackDistractors].slice(0, 3);
        const correctText = `${def.predicate.charAt(0).toUpperCase()}${def.predicate.slice(1)}`;
        const letters = ['A', 'B', 'C', 'D'];
        const correctIdx = out.length % 4;
        const options = [...wrongOpts];
        options.splice(correctIdx, 0, correctText);
        const correctLetter = letters[correctIdx]!;

        out.push({
          type: 'pg',
          difficulty: targetDiff,
          prompt,
          options: options.slice(0, 4),
          correctAnswer: correctLetter,
          explanation: `Sesuai dokumen sumber: "${def.sentence}"`,
          reasonCorrect: `Pilihan ${correctLetter} sesuai langsung dengan definisi pada dokumen: "${def.sentence}".`,
          steps: [
            `Identifikasi istilah "${def.term}" pada materi ${topicTitle}.`,
            `Cocokkan dengan kalimat sumber: "${def.sentence}".`,
          ],
          easyTip: `Cari kata kunci "${def.term}" beserta kata penghubung "adalah/merupakan" di materi.`,
          wrongOptionsReason: 'Pilihan lain merujuk pada definisi konsep yang berbeda atau tidak sesuai kalimat sumber.',
        });
        continue;
      }
    }

    if (targetType === 'pg' && factSentences.length > 0) {
      const fact = factSentences[(genIdx - 1) % factSentences.length]!;
      const words = fact.split(/\s+/);
      const focusSnippet = words.slice(0, Math.min(6, words.length)).join(' ');
      const stemVariants = [
        `Manakah pernyataan yang sesuai dengan isi materi ${subjectName} (${topicTitle})?\n(Fokus: ${focusSnippet}...)`,
        `Berdasarkan uraian "${topicTitle}" tentang ${focusSnippet}..., pernyataan manakah yang tepat?`,
        `Pada pembahasan ${subjectName}, informasi mana yang benar mengenai ${focusSnippet}...?`,
        `Butir #${out.length + 1} (${topicTitle}): Pilihlah pernyataan yang selaras dengan materi terkait "${focusSnippet}..."!`,
      ];
      const prompt = stemVariants[variantCycle % stemVariants.length]!;
      if (!usedPrompts.has(prompt.toLowerCase())) {
        usedPrompts.add(prompt.toLowerCase());
        const otherFacts = factSentences.filter((f) => f !== fact);
        const wrongOpts = [
          `Materi ${topicTitle} menyatakan bahwa konsep "${focusSnippet}" tidak memiliki keterkaitan.`,
          otherFacts[0] ? `Kebalikan dari ketentuan: "${otherFacts[0].slice(0, 85)}"` : `Pernyataan tersebut tidak berlaku pada ${subjectName}.`,
          `Ketentuan "${focusSnippet}" hanya berlaku jika seluruh aturan materi diabaikan.`,
        ];
        const letters = ['A', 'B', 'C', 'D'];
        const correctIdx = out.length % 4;
        const options = [...wrongOpts];
        options.splice(correctIdx, 0, fact);
        const correctLetter = letters[correctIdx]!;
        out.push({
          type: 'pg',
          difficulty: targetDiff,
          prompt,
          options: options.slice(0, 4),
          correctAnswer: correctLetter,
          explanation: `Pernyataan yang benar diambil langsung dari dokumen: "${fact}"`,
          reasonCorrect: `Pilihan ${correctLetter} mengutip tepat informasi yang tertulis dalam materi.`,
          steps: [
            'Baca setiap pilihan jawaban dengan teliti.',
            `Bandingkan dengan uraian materi: "${fact}".`,
          ],
          easyTip: 'Pilih pernyataan yang paling selaras dengan konsep utama pada materi yang baru dipelajari.',
        });
        continue;
      }
    }

    if (targetType === 'pg_kompleks' && factSentences.length >= 2) {
      const f1 = factSentences[(genIdx - 1) % factSentences.length]!;
      const f2 = factSentences[genIdx % factSentences.length]!;
      if (f1 !== f2) {
        const prompt = `Pilihlah DUA pernyataan yang benar sesuai materi "${topicTitle}" (Paket #${out.length + 1}):`;
        if (!usedPrompts.has(prompt.toLowerCase())) {
          usedPrompts.add(prompt.toLowerCase());
          const options = [
            f1,
            `Tidak benar bahwa ${f1.charAt(0).toLowerCase()}${f1.slice(1)}`,
            f2,
            `Materi ${topicTitle} melarang penerapan konsep pada ${subjectName}.`,
          ];
          out.push({
            type: 'pg_kompleks',
            difficulty: targetDiff,
            prompt,
            options,
            correctAnswer: 'A,C',
            explanation: `Pernyataan A dan C sesuai langsung dengan isi dokumen sumber.`,
            reasonCorrect: `Opsi A ("${f1}") dan Opsi C ("${f2}") keduanya tertulis benar dalam materi.`,
            steps: [
              'Periksa kebenaran tiap pernyataan terhadap materi.',
              'Singkirkan pernyataan yang mengandung pengingkaran atau bertentangan dengan teks.',
            ],
            easyTip: 'Pilih lebih dari satu jawaban yang benar-benar didukung oleh uraian materi.',
          });
          continue;
        }
      }
    }

    if (targetType === 'benar_salah' && factSentences.length > 0) {
      const fact = factSentences[(genIdx - 1) % factSentences.length]!;
      const isTrueStmt = out.length % 2 === 0;
      const statement = isTrueStmt
        ? fact
        : `Tidak benar bahwa ${fact.charAt(0).toLowerCase()}${fact.slice(1)}`;
      const prompt = `Pernyataan #${out.length + 1} (${topicTitle}) — Tentukan Benar atau Salah:\n"${statement}"`;
      if (!usedPrompts.has(prompt.toLowerCase())) {
        usedPrompts.add(prompt.toLowerCase());
        out.push({
          type: 'benar_salah',
          difficulty: targetDiff,
          prompt,
          options: ['Benar', 'Salah'],
          correctAnswer: isTrueStmt ? 'Benar' : 'Salah',
          explanation: `Berdasarkan dokumen: "${fact}"`,
          reasonCorrect: isTrueStmt
            ? `Pernyataan tersebut BENAR karena tertulis langsung pada materi: "${fact}".`
            : `Pernyataan tersebut SALAH karena mengingkari fakta dalam materi: "${fact}".`,
          steps: [
            'Cermati kata kunci atau negasi pada pernyataan.',
            `Cocokkan dengan kalimat asli pada materi: "${fact}".`,
          ],
          easyTip: 'Perhatikan apakah ada kata "tidak/bukan" yang membalikkan fakta materi.',
        });
        continue;
      }
    }

    if (targetType === 'isian_singkat') {
      if (definitions.length > 0 && variantCycle % 2 === 0) {
        const def = definitions[(genIdx - 1) % definitions.length]!;
        const prompt = `Isian #${out.length + 1} (${subjectName}): Lengkapilah istilah yang tepat — "________ merupakan ${def.predicate}."`;
        if (!usedPrompts.has(prompt.toLowerCase())) {
          usedPrompts.add(prompt.toLowerCase());
          out.push({
            type: 'isian_singkat',
            difficulty: targetDiff,
            prompt,
            options: [],
            correctAnswer: def.term,
            explanation: `Istilah yang dimaksud adalah "${def.term}" sesuai kalimat: "${def.sentence}"`,
            reasonCorrect: `Jawaban "${def.term}" tepat melengkapi definisi pada dokumen sumber.`,
            steps: [
              'Pahami pengertian yang disebutkan pada soal.',
              `Ingat kembali istilah pasangannya pada materi: "${def.term}".`,
            ],
            easyTip: 'Tuliskan nama istilah inti secara singkat dan tepat ejaannya.',
          });
          continue;
        }
      }

      if (factSentences.length > 0) {
        const fact = factSentences[(genIdx - 1) % factSentences.length]!;
        const keywords = extractKeywordsFromSentence(fact);
        const targetWord = keywords[variantCycle % Math.max(1, keywords.length)];
        if (targetWord) {
          const masked = fact.replace(new RegExp(`\\b${targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '________');
          const prompt = `Isian #${out.length + 1} (${topicTitle}): Lengkapi kata yang hilang sesuai materi:\n"${masked}"`;
          if (!usedPrompts.has(prompt.toLowerCase())) {
            usedPrompts.add(prompt.toLowerCase());
            out.push({
              type: 'isian_singkat',
              difficulty: targetDiff,
              prompt,
              options: [],
              correctAnswer: targetWord,
              explanation: `Kata kunci yang melengkapi kalimat tersebut adalah "${targetWord}".`,
              reasonCorrect: `Kalimat lengkap pada materi berbunyi: "${fact}".`,
              steps: [
                'Baca konteks kalimat rumpang dengan cermat.',
                `Temukan kata kunci "${targetWord}" dari bacaan materi ${topicTitle}.`,
              ],
              easyTip: 'Perhatikan konteks kata sebelum dan sesudah bagian yang kosong.',
            });
            continue;
          }
        }
      }
    }

    if (targetType === 'menjodohkan') {
      const pairPool =
        definitions.length >= 2
          ? definitions.map((d) => ({ left: d.term, right: d.predicate.slice(0, 90) }))
          : factSentences.slice(0, 6).map((f, fIdx) => {
              const words = f.split(/\s+/);
              const left = words.slice(0, Math.min(4, words.length)).join(' ');
              const right = words.slice(Math.min(4, words.length)).join(' ') || f;
              return { left: left || `Pernyataan ${fIdx + 1}`, right: right.slice(0, 90) };
            });

      if (pairPool.length >= 2) {
        const sliceStart = variantCycle % pairPool.length;
        const pickedPairs = Array.from({ length: Math.min(3, pairPool.length) }, (_, pIdx) => pairPool[(sliceStart + pIdx) % pairPool.length]!);
        const prompt = `Pasangkan pernyataan kolom kiri tentang "${topicTitle}" dengan pasangan yang tepat di kolom kanan (Butir #${out.length + 1}):`;
        if (!usedPrompts.has(prompt.toLowerCase())) {
          usedPrompts.add(prompt.toLowerCase());
          const letters = ['A', 'B', 'C', 'D'];
          const options = pickedPairs.map((p, i) => `${p.left}::${p.right}`);
          const correctAnswer = pickedPairs.map((p, i) => `${letters[i]}:${p.right}`).join('|');
          out.push({
            type: 'menjodohkan',
            difficulty: targetDiff,
            prompt,
            options,
            correctAnswer,
            explanation: `Setiap pasangan dihubungkan sesuai konsep pada materi ${topicTitle}.`,
            reasonCorrect: `Pasangan tepat: ${pickedPairs.map((p) => `${p.left} -> ${p.right}`).join('; ')}.`,
            steps: [
              'Cermati istilah/pernyataan di kolom kiri.',
              'Hubungkan dengan keterangan yang tepat di kolom kanan berdasarkan materi.',
            ],
            easyTip: 'Mulai memasangkan dari konsep yang paling mudah dikenali terlebih dahulu.',
          });
          continue;
        }
      }
    }

    if (targetType === 'uraian' && formulaLines.length > 0 && typePoolSet.has('uraian')) {
      const formula = formulaLines[(genIdx - 1) % formulaLines.length]!;
      const prompt = `Soal #${out.length + 1} (${topicTitle}): Tuliskan dan jelaskan maksud dari rumus/persamaan berikut: "${formula}"`;
      if (!usedPrompts.has(prompt.toLowerCase())) {
        usedPrompts.add(prompt.toLowerCase());
        out.push({
          type: 'uraian',
          difficulty: targetDiff,
          prompt,
          options: [],
          correctAnswer: formula,
          explanation: `Rumus/persamaan tercatat pada dokumen sumber: ${formula}`,
          reasonCorrect: `Peserta didik mampu menuliskan dan menjelaskan makna rumus "${formula}" sesuai materi.`,
          steps: [
            `Tuliskan kembali rumus inti: ${formula}.`,
            'Jelaskan arti setiap simbol atau besaran yang digunakan pada materi.',
          ],
          formulaUsed: formula,
          easyTip: 'Pahami fungsi setiap komponen dalam rumus sebelum menghafalnya.',
        });
        continue;
      }
    }

    if (targetType === 'uraian' && factSentences.length > 0 && typePoolSet.has('uraian')) {
      const fact = factSentences[(genIdx - 1) % factSentences.length]!;
      const uraianStems = [
        `Uraian #${out.length + 1} (${topicTitle}): Jelaskan dengan bahasamu sendiri maksud dari konsep berikut: "${fact}"`,
        `Uraian #${out.length + 1} (${subjectName}): Berikan contoh penerapan atau penjelasan singkat mengenai: "${fact}"`,
        `Uraian #${out.length + 1} (${topicTitle}): Mengapa konsep berikut penting dipahami dalam ${subjectName}? ("${fact}")`,
      ];
      const prompt = uraianStems[variantCycle % uraianStems.length]!;
      if (!usedPrompts.has(prompt.toLowerCase())) {
        usedPrompts.add(prompt.toLowerCase());
        out.push({
          type: 'uraian',
          difficulty: targetDiff,
          prompt,
          options: [],
          correctAnswer: fact,
          explanation: `Inti jawaban harus memuat konsep dari dokumen: "${fact}"`,
          reasonCorrect: `Penjelasan dinilai tepat apabila mencakup inti gagasan: "${fact}".`,
          steps: [
            'Identifikasi gagasan utama kalimat pada materi.',
            'Uraikan kembali secara runtut dengan menyebutkan kata kunci pentingnya.',
          ],
          easyTip: 'Gunakan kata kunci utama dari materi agar penjelasanmu lengkap.',
        });
      }
    }
  }

  return out.filter((q) => typePoolSet.has(q.type)).slice(0, questionCount);
}

function parseStructuredTemplateSections(rawText: string): Record<string, string[]> {
  const sections: Record<string, string[]> = {};
  let currentTag = '';
  for (const rawLine of rawText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    const tagMatch = trimmed.match(/^\[([A-Z0-9_]+)\]$/);
    if (tagMatch) {
      currentTag = tagMatch[1]!.toUpperCase();
      if (!sections[currentTag]) sections[currentTag] = [];
      continue;
    }
    if (currentTag && trimmed) {
      sections[currentTag]!.push(trimmed);
    }
  }
  return sections;
}

function buildDeterministicPayloadFromText(
  rawText: string,
  subjectHint: string,
  classHint: string,
  fileName: string,
  unreadablePages: string[],
  genOptions: NormalizedGenOptions,
): {
  extractedPayload: DocumentRecord['extractedPayload'];
  extractionReport: DocumentRecord['extractionReport'];
} {
  const sections = parseStructuredTemplateSections(rawText);
  const hasTemplateTags = Boolean(sections.BAB || sections.SUBBAB || sections.PENJELASAN_MATERI);

  const cleanListLine = (s: string) => s.replace(/^[-•*]\s*/, '').trim();

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\[[A-Z0-9_]+\]$/.test(l) && !/^=+$/.test(l));

  const cleanBaseName = path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, ' ').trim();
  const chapterLine = sections.BAB?.[0] || lines.find((l) => /^(bab|unit|tema|chapter|modul)\b/i.test(l)) || '';
  const subchapterLine = sections.SUBBAB?.[0] || lines.find((l) => /^(subbab|sub\s*bab|\d+\.\d+)\b/i.test(l)) || '';

  const objectives =
    sections.TUJUAN_PEMBELAJARAN?.map(cleanListLine).filter(Boolean) ||
    lines.filter((l) => /(tujuan|mampu|dapat memahami|kompetensi|indikator)/i.test(l)).slice(0, 5);

  const parsedCompetencies =
    sections.KOMPETENSI?.map(cleanListLine)
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split('|').map((p) => p.trim());
        return {
          code: parts[0] || `KD.${i + 1}`,
          title: parts[1] || parts[0] || subchapterLine || 'Kompetensi Dasar',
          indicator: parts[2] || parts[1] || line,
        };
      }) || [];

  const parsedFormulas =
    sections.RUMUS?.map(cleanListLine)
      .filter((l) => l && l !== '-')
      .map((line) => {
        const [formula, usage] = line.split('|').map((p) => p.trim());
        return {
          formula: formula || line,
          usage: usage || 'Gunakan sesuai langkah pada materi.',
        };
      }) ||
    lines
      .filter((l) => /[=+\-×÷/]/.test(l) && l.length >= 5 && l.length < 140)
      .slice(0, 6)
      .map((f) => ({
        formula: f,
        usage: 'Diekstrak langsung dari dokumen sumber — mohon verifikasi penjelasan penggunaannya.',
      }));

  const exampleLines =
    sections.CONTOH_SEHARI_HARI?.map(cleanListLine).filter(Boolean) ||
    lines.filter((l) => /(contoh|misalnya|penerapan|sehari-hari)/i.test(l)).slice(0, 6);

  const bodyParagraphs =
    sections.PENJELASAN_MATERI?.filter(Boolean) ||
    lines.filter((l) => l.length > 25 && !/^[A-Ea-e][.)]\s+/.test(l)).slice(0, 14);

  const parsedMistakes = sections.KESALAHAN_UMUM?.map(cleanListLine).filter(Boolean) || [];
  const parsedKeyConcepts =
    sections.KONSEP_UTAMA?.map(cleanListLine).filter(Boolean) ||
    bodyParagraphs.slice(0, 5).map((p) => p.slice(0, 140));
  const parsedSummary = sections.RANGKUMAN?.join(' ').trim() || '';

  let stepExamplesFromTemplate: Array<{ problem: string; steps: string[]; answer: string }> = [];
  if (sections.CONTOH_PENYELESAIAN && sections.CONTOH_PENYELESAIAN.length > 0) {
    const prob = sections.CONTOH_PENYELESAIAN.find((l) => /^soal\s*contoh\s*:/i.test(l))?.replace(/^soal\s*contoh\s*:/i, '').trim() || sections.CONTOH_PENYELESAIAN[0]!;
    const steps = sections.CONTOH_PENYELESAIAN.filter((l) => /^langkah\s*\d*\s*:/i.test(l)).map((l) => l.replace(/^langkah\s*\d*\s*:/i, '').trim());
    const ans = sections.CONTOH_PENYELESAIAN.find((l) => /^jawaban\s*akhir\s*:/i.test(l))?.replace(/^jawaban\s*akhir\s*:/i, '').trim() || '';
    if (prob) {
      stepExamplesFromTemplate = [{ problem: prob, steps, answer: ans || 'Sesuai langkah di atas.' }];
    }
  }

  const chapter = chapterLine || `Bab: ${cleanBaseName || subjectHint}`;
  const subchapter = subchapterLine || cleanBaseName || `Materi ${subjectHint}`;

  const questionSourceText = sections.SOAL_LATIHAN && sections.SOAL_LATIHAN.length > 0
    ? `${sections.SOAL_LATIHAN.join('\n')}\n\n${rawText}`
    : rawText;

  const candidateQuestions = generateGroundedLocalQuestions({
    sourceText: questionSourceText,
    subjectName: sections.MATA_PELAJARAN?.[0] || subjectHint,
    classLevel: sections.KELAS_JENJANG?.[0] || classHint,
    chapter,
    subchapter,
    questionCount: genOptions.questionCount,
    questionTypes: genOptions.questionTypes,
    difficultyMix: genOptions.difficultyMix,
    deliveryMode: genOptions.deliveryMode,
    allowedTypes: genOptions.allowedTypes,
  });

  const foundParts: string[] = [];
  const missingParts: string[] = [];
  const needsInfo: string[] = [];

  if (hasTemplateTags) foundParts.push('Format Template Terstruktur MAD CBT dikenali otomatis');
  if (bodyParagraphs.length > 0) foundParts.push(`Teks materi (${bodyParagraphs.length} paragraf)`);
  else missingParts.push('Paragraf penjelasan materi utama');

  if (chapterLine) foundParts.push(`Identifikasi Bab: ${chapterLine}`);
  else {
    missingParts.push('Judul Bab menggunakan nama berkas karena tidak tertulis eksplisit');
    needsInfo.push('Periksa atau sesuaikan nama Bab materi bila perlu.');
  }

  if (subchapterLine) foundParts.push(`Identifikasi Subbab: ${subchapterLine}`);
  if (objectives.length > 0) foundParts.push(`Tujuan pembelajaran (${objectives.length} butir)`);
  else {
    missingParts.push('Tujuan pembelajaran belum ditemukan eksplisit');
    needsInfo.push('Lengkapi tujuan pembelajaran jika diperlukan.');
  }

  if (parsedFormulas.length > 0) foundParts.push(`Rumus/ekspresi (${parsedFormulas.length} baris)`);
  if (exampleLines.length > 0) foundParts.push(`Contoh dalam dokumen (${exampleLines.length} baris)`);
  if (candidateQuestions.length > 0) {
    foundParts.push(`Auto-generate soal & pembahasan (${candidateQuestions.length} butir)`);
  } else {
    missingParts.push('Teks dokumen terlalu singkat untuk membuat soal otomatis');
    needsInfo.push('Tambahkan isi teks yang lebih lengkap atau buat soal secara manual.');
  }

  return {
    extractedPayload: {
      subjectName: sections.MATA_PELAJARAN?.[0] || subjectHint,
      classLevel: sections.KELAS_JENJANG?.[0] || classHint,
      chapter,
      subchapter,
      learningObjectives:
        objectives.length > 0
          ? objectives
          : bodyParagraphs.length > 0
            ? [`Peserta didik memahami konsep utama dalam materi ${subchapter}.`]
            : [],
      competencies:
        parsedCompetencies.length > 0
          ? parsedCompetencies
          : (objectives.length > 0 ? objectives : [subchapter]).map((obj, i) => ({
              code: `KD.${i + 1}`,
              title: obj.slice(0, 90),
              indicator: obj,
            })),
      keyConcepts: parsedKeyConcepts,
      formulas: parsedFormulas,
      simpleExplanation: bodyParagraphs,
      dailyExamples: exampleLines,
      stepByStepExamples:
        stepExamplesFromTemplate.length > 0
          ? stepExamplesFromTemplate
          : candidateQuestions
              .filter((q) => q.steps.length > 0)
              .slice(0, 2)
              .map((q) => ({
                problem: q.prompt,
                steps: q.steps,
                answer: q.correctAnswer,
              })),
      commonMistakes: parsedMistakes,
      summary:
        parsedSummary ||
        bodyParagraphs.slice(0, 2).join(' ') ||
        'Ringkasan belum tersedia karena teks dokumen tidak terbaca penuh.',
      candidateQuestions,
    },
    extractionReport: {
      foundParts,
      missingParts,
      needsInfo,
      unreadablePages,
      needsTeacherVerification: true,
      extractionMethod: 'local-parser',
      confidenceNote: hasTemplateTags
        ? 'Dokumen menggunakan Template Terstruktur MAD CBT dan berhasil diparse rapi sesuai bagian materi & soal.'
        : 'Materi dan soal diekstrak langsung menggunakan parser lokal dari isi dokumen sumber (tanpa mengarang fakta luar).',
    },
  };
}

type NormalizedGenOptions = {
  questionCount: number;
  questionTypes: QuestionMixPreset;
  difficultyMix: DifficultyPreset;
  deliveryMode?: DeliveryMode;
  allowedTypes?: QuestionType[];
};

function normalizeGenerationOptions(opts?: DocumentGenerationOptions): NormalizedGenOptions {
  const deliveryMode: DeliveryMode | undefined =
    opts?.deliveryMode === 'cbt' || opts?.deliveryMode === 'non_cbt' ? opts.deliveryMode : undefined;
  const allowedTypes = opts?.allowedTypes
    ? deliveryMode === 'cbt'
      ? sanitizeCbtQuestionTypes(opts.allowedTypes)
      : sanitizeNonCbtQuestionTypes(opts.allowedTypes)
    : undefined;
  return {
    questionCount: clampQuestionCount(opts?.questionCount ?? 8),
    questionTypes: opts?.questionTypes || (deliveryMode === 'cbt' ? 'cbt_mix' : 'mixed'),
    difficultyMix: opts?.difficultyMix || 'mixed',
    deliveryMode,
    allowedTypes,
  };
}

function buildQuestionTypePromptInstruction(opts: NormalizedGenOptions): string {
  const resolved = allowedTypesForPreset(opts.questionTypes, opts.deliveryMode, opts.allowedTypes);
  const labelMap: Record<QuestionType, string> = {
    pg: '"pg" (Pilihan Ganda Biasa 4 opsi A-D)',
    pg_kompleks: '"pg_kompleks" (Pilihan Ganda Kompleks >1 jawaban benar)',
    menjodohkan: '"menjodohkan" (Pilihan Ganda Menghubungkan/pasangan)',
    benar_salah: '"benar_salah" (Benar/Salah)',
    isian_singkat: '"isian_singkat" (Isian Singkat)',
    uraian: '"uraian" (Uraian bebas)',
  };
  const allowedText = resolved.map((t) => labelMap[t]).join(', ');
  if (opts.deliveryMode === 'cbt') {
    return `MODE CBT KETAT: HANYA gunakan tipe soal berikut: ${allowedText}. DILARANG KERAS membuat tipe "isian_singkat", "uraian", atau "benar_salah".`;
  }
  return `Gunakan HANYA kombinasi tipe soal berikut: ${allowedText}.`;
}

export async function callGeminiWithRetry<T>(fn: (modelName: string) => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  const modelsToTry = [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL];
  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
    const modelName = modelsToTry[mIdx]!;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn(modelName);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|timeout|fetch failed|high demand/i.test(msg);
        if (!isTransient) throw err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        }
      }
    }
  }
  throw lastErr;
}

export async function generateQuestionsWithGeminiOrLocal(params: {
  sourceText: string;
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  options?: DocumentGenerationOptions;
  excludePrompts?: string[];
}): Promise<{ questions: CandidateQuestion[]; method: 'gemini-ai' | 'local-parser'; note: string }> {
  const genOpts = normalizeGenerationOptions(params.options);
  if (genOpts.questionCount <= 0) {
    return { questions: [], method: 'local-parser', note: 'Jumlah soal diminta 0.' };
  }

  const collected: CandidateQuestion[] = [];
  const seenPrompts = new Set<string>((params.excludePrompts || []).map((p) => p.toLowerCase().trim()));
  let geminiFailureNote = '';
  let geminiSuccessCount = 0;

  const gemini = getGeminiClient();
  if (gemini && params.sourceText.trim().length >= 20) {
    const diffInstruction =
      genOpts.difficultyMix === 'mixed'
        ? 'Variasikan tingkat kesulitan secara proporsional antara "mudah", "sedang", dan "sulit".'
        : `Semua soal memiliki tingkat kesulitan "${genOpts.difficultyMix}".`;

    const BATCH_SIZE = 20;
    const maxBatches = Math.ceil(genOpts.questionCount / BATCH_SIZE);

    for (let batchIdx = 0; batchIdx < maxBatches && collected.length < genOpts.questionCount; batchIdx++) {
      const remaining = genOpts.questionCount - collected.length;
      const batchTarget = Math.min(BATCH_SIZE, remaining);
      const avoidSnippets = collected
        .slice(-25)
        .map((q, idx) => `${idx + 1}. ${q.prompt.slice(0, 80)}`)
        .join('\n');

      const allowedTypeList = allowedTypesForPreset(genOpts.questionTypes, genOpts.deliveryMode, genOpts.allowedTypes);
      const allowedTypeSet = new Set<QuestionType>(allowedTypeList);

      try {
        const response = await callGeminiWithRetry((modelName) =>
          gemini.models.generateContent({
            model: modelName,
            contents: `Buatlah TEPAT ${batchTarget} soal latihan baru dan pembahasan lengkap (gelombang ${batchIdx + 1}/${maxBatches}) untuk mata pelajaran "${params.subjectName}" tingkat "${params.classLevel}" pada materi "${params.chapter} - ${params.subchapter}".
${buildQuestionTypePromptInstruction(genOpts)}
${diffInstruction}

SUMBER MATERI WAJIB (hanya gunakan fakta/konsep/angka yang didukung materi ini):
---
${params.sourceText.slice(0, 26000)}
---
${avoidSnippets ? `\nHINDARI mengulang atau membuat soal yang identik dengan soal sebelumnya:\n${avoidSnippets}\n` : ''}
Ketentuan per butir soal:
- Untuk tipe "pg": isi 4 opsi di array "options" (tanpa huruf A/B/C/D di awal teks opsi), "correctAnswer" berisi huruf tepat ("A", "B", "C", atau "D").
- Untuk tipe "pg_kompleks": isi 4 opsi di "options", "correctAnswer" berisi kombinasi huruf dipisah koma, misal "A,C".
- Untuk tipe "menjodohkan": isi array "options" dengan format "Pernyataan kiri::Pasangan kanan" dan "correctAnswer" dengan format "A:Pasangan 1|B:Pasangan 2|C:Pasangan 3".
- Untuk tipe "benar_salah": isi "options": ["Benar", "Salah"], "correctAnswer" berisi "Benar" atau "Salah".
- Untuk tipe "isian_singkat" atau "uraian": "options": [], "correctAnswer" berisi jawaban singkat/rubrik tepat.
- Setiap soal WAJIB memiliki: "reasonCorrect" (alasan jawaban benar), "steps" (langkah penyelesaian runtut), "easyTip" (tips mudah memahami soal), dan "wrongOptionsReason" jika pilihan ganda.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'Anda adalah penyusun soal CBT profesional dan guru berpengalaman. Buat soal yang akurat, ramah peserta didik, jelas pembahasannya, dan 100% berlandaskan materi sumber yang diberikan. Selalu isi array candidateQuestions sesuai jumlah soal yang diminta.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['candidateQuestions'],
                properties: {
                  candidateQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['type', 'difficulty', 'prompt', 'options', 'correctAnswer', 'reasonCorrect', 'steps', 'easyTip'],
                      properties: {
                        type: { type: Type.STRING },
                        difficulty: { type: Type.STRING },
                        prompt: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctAnswer: { type: Type.STRING },
                        explanation: { type: Type.STRING },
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

        const parsed = JSON.parse((response.text ?? '{}').trim()) as { candidateQuestions?: Array<Record<string, unknown>> };
        const validDiffs = new Set(['mudah', 'sedang', 'sulit']);
        const raw = Array.isArray(parsed.candidateQuestions) ? parsed.candidateQuestions : [];

        let addedThisBatch = 0;
        for (const q of raw) {
          if (collected.length >= genOpts.questionCount) break;
          const qTypeStr = String(q.type || '') as QuestionType;
          if (!allowedTypeSet.has(qTypeStr)) continue;
          const promptText = String(q.prompt || '').trim();
          const promptKey = promptText.toLowerCase();
          if (!promptText || seenPrompts.has(promptKey)) continue;
          seenPrompts.add(promptKey);
          collected.push({
            type: qTypeStr,
            difficulty: (validDiffs.has(String(q.difficulty)) ? String(q.difficulty) : 'sedang') as DifficultyLevel,
            prompt: promptText,
            options: Array.isArray(q.options) ? q.options.map(String) : [],
            correctAnswer: String(q.correctAnswer || '').trim(),
            explanation: String(q.explanation || q.reasonCorrect || '').trim(),
            reasonCorrect: String(q.reasonCorrect || q.explanation || '').trim(),
            steps: Array.isArray(q.steps) ? q.steps.map(String) : [],
            formulaUsed: q.formulaUsed ? String(q.formulaUsed) : undefined,
            easyTip: String(q.easyTip || '').trim(),
            wrongOptionsReason: q.wrongOptionsReason ? String(q.wrongOptionsReason) : undefined,
            similarExample: q.similarExample ? String(q.similarExample) : undefined,
          });
          addedThisBatch++;
          geminiSuccessCount++;
        }

        if (addedThisBatch === 0) {
          geminiFailureNote = 'Gemini AI mengembalikan 0 butir soal tambahan; ';
          break;
        }
      } catch (err) {
        geminiFailureNote = `Gemini AI belum merespons penuh (${err instanceof Error ? err.message : 'error'}); `;
        break;
      }
    }
  }

  if (collected.length < genOpts.questionCount) {
    const remainingNeeded = genOpts.questionCount - collected.length;
    const localFiller = generateGroundedLocalQuestions({
      sourceText: params.sourceText,
      subjectName: params.subjectName,
      classLevel: params.classLevel,
      chapter: params.chapter,
      subchapter: params.subchapter,
      questionCount: remainingNeeded,
      questionTypes: genOpts.questionTypes,
      difficultyMix: genOpts.difficultyMix,
      deliveryMode: genOpts.deliveryMode,
      allowedTypes: genOpts.allowedTypes,
      excludePrompts: Array.from(seenPrompts),
    });
    collected.push(...localFiller);
  }

  const finalTypeGuard = new Set<QuestionType>(allowedTypesForPreset(genOpts.questionTypes, genOpts.deliveryMode, genOpts.allowedTypes));
  const finalQuestions = collected.filter((q) => finalTypeGuard.has(q.type)).slice(0, genOpts.questionCount);
  if (geminiSuccessCount > 0 && geminiSuccessCount === finalQuestions.length) {
    return {
      questions: finalQuestions,
      method: 'gemini-ai',
      note: `${finalQuestions.length} soal dan pembahasan berhasil dibuat otomatis dengan Gemini AI.`,
    };
  }
  if (geminiSuccessCount > 0) {
    return {
      questions: finalQuestions,
      method: 'gemini-ai',
      note: `${geminiSuccessCount} soal dibuat Gemini AI + ${finalQuestions.length - geminiSuccessCount} soal dilengkapi parser lokal (total ${finalQuestions.length} butir).`,
    };
  }

  return {
    questions: finalQuestions,
    method: 'local-parser',
    note: `${geminiFailureNote}${finalQuestions.length} soal diekstrak/dibentuk otomatis menggunakan parser lokal dari materi sumber.`,
  };
}

export async function processUploadedDocument(params: {
  filePath: string;
  fileName: string;
  mimeType: string;
  subjectName: string;
  classLevel: string;
  generationOptions?: DocumentGenerationOptions;
}): Promise<{
  rawTextPreview: string;
  extractedPayload: DocumentRecord['extractedPayload'];
  extractionReport: DocumentRecord['extractionReport'];
}> {
  const ext = path.extname(params.fileName).toLowerCase();
  const local = await extractTextLocally(params.filePath, ext);
  const gemini = getGeminiClient();
  const genOpts = normalizeGenerationOptions(params.generationOptions);
  const initialGeminiQTarget = Math.min(20, genOpts.questionCount);

  const canSendBinaryToGemini = ext === '.pdf' || ext === '.jpg' || ext === '.jpeg' || ext === '.png';
  if (gemini && (local.text.trim().length >= 20 || canSendBinaryToGemini)) {
    try {
      const systemInstruction = `Anda adalah asisten ekstraksi kurikulum & penyusun bank soal untuk seluruh jenjang pendidikan (PAUD/TK, SD/MI, SMP/MTs, SMA/MA/SMK, dan Umum) pada sistem MAD CBT.
ATURAN KERAS:
1. Susun materi pembelajaran lengkap (judul bab/subbab, tujuan pembelajaran, kompetensi, konsep utama, rumus, penjelasan bertahap yang mudah dipahami jenjang "${params.classLevel}", contoh sehari-hari, contoh penyelesaian langkah demi langkah, kesalahan umum, dan rangkuman) yang 100% DIDUKUNG LANGUNG oleh dokumen yang diberikan.
2. ${initialGeminiQTarget > 0 ? `Ekstrak soal yang ada di dokumen DAN/ATAU buat otomatis hingga TEPAT ${initialGeminiQTarget} soal latihan ("candidateQuestions") beserta pembahasan lengkap langsung dari isi dokumen! ${buildQuestionTypePromptInstruction(genOpts)}` : 'Ekstrak hanya soal yang memang tertulis di dokumen jika ada.'}
3. JANGAN PERNAH mengarang fakta atau materi di luar konteks dokumen sumber!
4. Jika suatu bagian tidak ada dalam dokumen, cantumkan pada missingParts dan needsInfo. Selalu tandai needsTeacherVerification = true.`;

      const promptText = `Ekstrak materi dan buat ${initialGeminiQTarget} soal otomatis dari dokumen berikut untuk mata pelajaran "${params.subjectName}" tingkat "${params.classLevel}".
Nama file: ${params.fileName}.
${local.text ? `Teks hasil baca lokal:\n---\n${local.text.slice(0, 28000)}\n---` : 'Dokumen berupa berkas PDF/gambar, silakan baca seluruh halamannya dengan cermat.'}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (canSendBinaryToGemini) {
        const b64 = fs.readFileSync(params.filePath).toString('base64');
        const resolvedMime =
          ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : 'image/jpeg';
        parts.push({ inlineData: { mimeType: resolvedMime, data: b64 } });
      }
      parts.push({ text: promptText });

      const response = await callGeminiWithRetry((modelName) =>
        gemini.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['chapter', 'subchapter', 'simpleExplanation', 'summary', 'candidateQuestions'],
              properties: {
                chapter: { type: Type.STRING },
              subchapter: { type: Type.STRING },
              learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              competencies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    code: { type: Type.STRING },
                    title: { type: Type.STRING },
                    indicator: { type: Type.STRING },
                  },
                },
              },
              keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              formulas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    formula: { type: Type.STRING },
                    usage: { type: Type.STRING },
                  },
                },
              },
              simpleExplanation: { type: Type.ARRAY, items: { type: Type.STRING } },
              dailyExamples: { type: Type.ARRAY, items: { type: Type.STRING } },
              stepByStepExamples: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    problem: { type: Type.STRING },
                    steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                    answer: { type: Type.STRING },
                  },
                },
              },
              commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
              summary: { type: Type.STRING },
              candidateQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['type', 'difficulty', 'prompt', 'options', 'correctAnswer', 'reasonCorrect', 'steps', 'easyTip'],
                  properties: {
                    type: { type: Type.STRING },
                    difficulty: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctAnswer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    reasonCorrect: { type: Type.STRING },
                    steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                    formulaUsed: { type: Type.STRING },
                    easyTip: { type: Type.STRING },
                    wrongOptionsReason: { type: Type.STRING },
                    similarExample: { type: Type.STRING },
                  },
                },
              },
              foundParts: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingParts: { type: Type.ARRAY, items: { type: Type.STRING } },
              needsInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
              unreadablePages: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
          },
        }),
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      const allowedTypeGuard = new Set<QuestionType>(
        allowedTypesForPreset(genOpts.questionTypes, genOpts.deliveryMode, genOpts.allowedTypes),
      );
      const validDiffs = new Set(['mudah', 'sedang', 'sulit']);
      const rawCandidates = Array.isArray(parsed.candidateQuestions) ? parsed.candidateQuestions : [];
      const candidateQuestions: CandidateQuestion[] = rawCandidates
        .filter((q: Record<string, unknown>) => allowedTypeGuard.has(String(q.type) as QuestionType))
        .map((q: Record<string, unknown>) => ({
          type: String(q.type) as QuestionType,
          difficulty: (validDiffs.has(String(q.difficulty)) ? String(q.difficulty) : 'sedang') as DifficultyLevel,
          prompt: String(q.prompt || ''),
          options: Array.isArray(q.options) ? q.options.map(String) : [],
          correctAnswer: String(q.correctAnswer || ''),
          explanation: String(q.explanation || ''),
          reasonCorrect: String(q.reasonCorrect || q.explanation || ''),
          steps: Array.isArray(q.steps) ? q.steps.map(String) : [],
          formulaUsed: q.formulaUsed ? String(q.formulaUsed) : undefined,
          easyTip: String(q.easyTip || ''),
          wrongOptionsReason: q.wrongOptionsReason ? String(q.wrongOptionsReason) : undefined,
          similarExample: q.similarExample ? String(q.similarExample) : undefined,
        }));

      const chapterVal = String(parsed.chapter || `Bab: ${path.basename(params.fileName, ext)}`);
      const subchapterVal = String(parsed.subchapter || path.basename(params.fileName, ext));
      const simpleExplanationVal = Array.isArray(parsed.simpleExplanation) ? parsed.simpleExplanation.map(String) : [];
      const summaryVal = String(parsed.summary || 'Belum tersedia di dokumen.');

      // If teacher requested more than initial batch (e.g. 25..100 questions), generate the remainder cleanly
      if (genOpts.questionCount > candidateQuestions.length) {
        const remainingCount = genOpts.questionCount - candidateQuestions.length;
        const combinedText = [local.text, ...simpleExplanationVal, summaryVal].filter(Boolean).join('\n\n');
        const extra = await generateQuestionsWithGeminiOrLocal({
          sourceText: combinedText,
          subjectName: params.subjectName,
          classLevel: params.classLevel,
          chapter: chapterVal,
          subchapter: subchapterVal,
          options: {
            questionCount: remainingCount,
            questionTypes: genOpts.questionTypes,
            difficultyMix: genOpts.difficultyMix,
            deliveryMode: genOpts.deliveryMode,
            allowedTypes: genOpts.allowedTypes,
          },
          excludePrompts: candidateQuestions.map((q) => q.prompt),
        });
        candidateQuestions.push(...extra.questions);
      }

      return {
        rawTextPreview: (local.text || `[Dokumen biner ${params.fileName} diproses melalui Gemini Vision/Document]`).slice(0, 6000),
        extractedPayload: {
          subjectName: params.subjectName,
          classLevel: params.classLevel,
          chapter: chapterVal,
          subchapter: subchapterVal,
          learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives.map(String) : [],
          competencies: Array.isArray(parsed.competencies)
            ? (parsed.competencies as Array<{ code?: string; title?: string; indicator?: string }>).map((c, idx) => ({
                code: String(c.code || `KD.${idx + 1}`),
                title: String(c.title || ''),
                indicator: String(c.indicator || ''),
              }))
            : [],
          keyConcepts: Array.isArray(parsed.keyConcepts) ? parsed.keyConcepts.map(String) : [],
          formulas: Array.isArray(parsed.formulas)
            ? (parsed.formulas as Array<{ formula?: string; usage?: string }>).map((f) => ({
                formula: String(f.formula || ''),
                usage: String(f.usage || ''),
              }))
            : [],
          simpleExplanation: simpleExplanationVal,
          dailyExamples: Array.isArray(parsed.dailyExamples) ? parsed.dailyExamples.map(String) : [],
          stepByStepExamples: Array.isArray(parsed.stepByStepExamples)
            ? (parsed.stepByStepExamples as Array<{ problem?: string; steps?: string[]; answer?: string }>).map((ex) => ({
                problem: String(ex.problem || ''),
                steps: Array.isArray(ex.steps) ? ex.steps.map(String) : [],
                answer: String(ex.answer || ''),
              }))
            : [],
          commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes.map(String) : [],
          summary: summaryVal,
          candidateQuestions: candidateQuestions.slice(0, genOpts.questionCount || undefined),
        },
        extractionReport: {
          foundParts: Array.isArray(parsed.foundParts) ? parsed.foundParts.map(String) : [],
          missingParts: Array.isArray(parsed.missingParts) ? parsed.missingParts.map(String) : [],
          needsInfo: Array.isArray(parsed.needsInfo) ? parsed.needsInfo.map(String) : [],
          unreadablePages: Array.isArray(parsed.unreadablePages)
            ? parsed.unreadablePages.map(String)
            : local.unreadablePages,
          needsTeacherVerification: true,
          extractionMethod: 'gemini-ai',
          confidenceNote:
            'Materi dan soal diekstrak & disusun oleh Gemini AI secara ketat dari isi dokumen sumber. Guru dapat memeriksa dan menyunting hasil kapan saja.',
        },
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'AI error';
      const fallback = buildDeterministicPayloadFromText(
        local.text,
        params.subjectName,
        params.classLevel,
        params.fileName,
        [...local.unreadablePages, `Gemini AI gagal diakses (${errMsg}); beralih ke parser lokal.`],
        genOpts,
      );
      return {
        rawTextPreview: local.text.slice(0, 6000),
        ...fallback,
      };
    }
  }

  const deterministic = buildDeterministicPayloadFromText(
    local.text,
    params.subjectName,
    params.classLevel,
    params.fileName,
    local.unreadablePages,
    genOpts,
  );
  return {
    rawTextPreview: (local.text || local.note).slice(0, 6000),
    ...deterministic,
  };
}

export interface ParsedBulkMaterialItem {
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  title: string;
  learningObjectives: string[];
  kidFriendlySections: string[];
  dailyLifeExamples: string[];
  formulas: Array<{ formula: string; usage: string }>;
  commonMistakes: string[];
  summary: string;
}

function deterministicParseBulkMaterials(
  rawText: string,
  defaultSubjectName: string,
  defaultClassLevel: string,
): ParsedBulkMaterialItem[] {
  const items: ParsedBulkMaterialItem[] = [];
  let curSubject = defaultSubjectName || 'Umum';
  let curClass = defaultClassLevel || 'Semua Jenjang';
  let curChapter = 'Bab 1';
  let current: ParsedBulkMaterialItem | null = null;

  const flush = () => {
    if (!current) return;
    if (!current.title) current.title = current.subchapter || current.chapter;
    if (!current.summary) {
      current.summary = current.kidFriendlySections[0] || `Ringkasan materi ${current.title}.`;
    }
    if (current.kidFriendlySections.length === 0 && current.summary) {
      current.kidFriendlySections.push(current.summary);
    }
    items.push(current);
    current = null;
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const mapelHeader = line.match(/^===\s*MAPEL\s*:\s*([^|=]+?)(?:\s*\|\s*KELAS\s*:\s*([^=]+?))?\s*===$/i);
    if (mapelHeader) {
      flush();
      curSubject = mapelHeader[1]!.trim();
      if (mapelHeader[2]) curClass = mapelHeader[2]!.trim();
      continue;
    }

    const babHeader = line.match(/^(?:#+\s*)?(?:BAB|UNIT|TEMA)\s*[:\-]\s*(.+)$/i);
    if (babHeader) {
      flush();
      curChapter = babHeader[1]!.trim();
      continue;
    }

    const subHeader = line.match(/^(?:##+\s*)?(?:SUBBAB|SUB\s*BAB|TOPIK|MATERI)\s*[:\-]\s*(.+)$/i);
    if (subHeader) {
      flush();
      const subTitle = subHeader[1]!.trim();
      current = {
        subjectName: curSubject,
        classLevel: curClass,
        chapter: curChapter,
        subchapter: subTitle,
        title: subTitle,
        learningObjectives: [],
        kidFriendlySections: [],
        dailyLifeExamples: [],
        formulas: [],
        commonMistakes: [],
        summary: '',
      };
      continue;
    }

    if (!current) {
      current = {
        subjectName: curSubject,
        classLevel: curClass,
        chapter: curChapter,
        subchapter: line.slice(0, 100),
        title: line.slice(0, 100),
        learningObjectives: [],
        kidFriendlySections: [],
        dailyLifeExamples: [],
        formulas: [],
        commonMistakes: [],
        summary: '',
      };
    }

    if (/^tujuan\s*[:\-]/i.test(line)) {
      current.learningObjectives.push(line.replace(/^tujuan\s*[:\-]\s*/i, '').trim());
    } else if (/^rumus\s*[:\-]/i.test(line)) {
      const body = line.replace(/^rumus\s*[:\-]\s*/i, '').trim();
      const [formula, usage] = body.split('|').map((p) => p.trim());
      current.formulas.push({ formula: formula || body, usage: usage || 'Rumus inti materi.' });
    } else if (/^contoh\s*[:\-]/i.test(line)) {
      current.dailyLifeExamples.push(line.replace(/^contoh\s*[:\-]\s*/i, '').trim());
    } else if (/^kesalahan\s*umum\s*[:\-]/i.test(line)) {
      current.commonMistakes.push(line.replace(/^kesalahan\s*umum\s*[:\-]\s*/i, '').trim());
    } else if (/^rangkuman\s*[:\-]/i.test(line)) {
      current.summary = line.replace(/^rangkuman\s*[:\-]\s*/i, '').trim();
    } else if (/^penjelasan\s*[:\-]/i.test(line)) {
      current.kidFriendlySections.push(line.replace(/^penjelasan\s*[:\-]\s*/i, '').trim());
    } else if (!/^=+$/.test(line)) {
      current.kidFriendlySections.push(line);
    }
  }
  flush();

  return items;
}

export async function parseBulkMaterialsWithAiOrLocal(params: {
  rawText: string;
  defaultSubjectName: string;
  defaultClassLevel: string;
}): Promise<{ items: ParsedBulkMaterialItem[]; method: 'gemini-ai' | 'local-parser' }> {
  const cleanText = params.rawText.trim();
  if (!cleanText) return { items: [], method: 'local-parser' };

  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const response = await callGeminiWithRetry((modelName) =>
        gemini.models.generateContent({
          model: modelName,
          contents: `Pilah dan ekstrak teks input massal berikut menjadi daftar terstruktur per Mata Pelajaran -> Bab -> Subbab -> Rincian Materi.
Jika ada beberapa mata pelajaran, bab, atau subbab dalam teks, pisahkan masing-masing sebagai item terpisah agar tersimpan sesuai kategorinya.
Default Mata Pelajaran jika tidak disebutkan: "${params.defaultSubjectName}".
Default Kelas/Jenjang jika tidak disebutkan: "${params.defaultClassLevel}".

TEKS INPUT MASSAL:
---
${cleanText.slice(0, 28000)}
---`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'Anda adalah asisten pengelola kurikulum MAD CBT. Pilah banyak materi sekaligus menjadi array items yang rapi per mata pelajaran, bab, subbab, tujuan pembelajaran, penjelasan, contoh sehari-hari, rumus, kesalahan umum, dan rangkuman.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['items'],
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['subjectName', 'chapter', 'subchapter', 'title', 'kidFriendlySections', 'summary'],
                    properties: {
                      subjectName: { type: Type.STRING },
                      classLevel: { type: Type.STRING },
                      chapter: { type: Type.STRING },
                      subchapter: { type: Type.STRING },
                      title: { type: Type.STRING },
                      learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
                      kidFriendlySections: { type: Type.ARRAY, items: { type: Type.STRING } },
                      dailyLifeExamples: { type: Type.ARRAY, items: { type: Type.STRING } },
                      formulas: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            formula: { type: Type.STRING },
                            usage: { type: Type.STRING },
                          },
                        },
                      },
                      commonMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
                      summary: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        }),
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as { items?: ParsedBulkMaterialItem[] };
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        return {
          method: 'gemini-ai',
          items: parsed.items.map((it) => ({
            subjectName: String(it.subjectName || params.defaultSubjectName || 'Umum').trim(),
            classLevel: String(it.classLevel || params.defaultClassLevel || 'Semua Jenjang').trim(),
            chapter: String(it.chapter || 'Bab 1').trim(),
            subchapter: String(it.subchapter || it.title || 'Subbab 1').trim(),
            title: String(it.title || it.subchapter || 'Materi').trim(),
            learningObjectives: Array.isArray(it.learningObjectives) ? it.learningObjectives.map(String).filter(Boolean) : [],
            kidFriendlySections: Array.isArray(it.kidFriendlySections) ? it.kidFriendlySections.map(String).filter(Boolean) : [],
            dailyLifeExamples: Array.isArray(it.dailyLifeExamples) ? it.dailyLifeExamples.map(String).filter(Boolean) : [],
            formulas: Array.isArray(it.formulas)
              ? it.formulas.map((f) => ({ formula: String(f.formula || ''), usage: String(f.usage || '') })).filter((f) => f.formula)
              : [],
            commonMistakes: Array.isArray(it.commonMistakes) ? it.commonMistakes.map(String).filter(Boolean) : [],
            summary: String(it.summary || '').trim(),
          })),
        };
      }
    } catch {
      // Fallback to deterministic parser
    }
  }

  return {
    method: 'local-parser',
    items: deterministicParseBulkMaterials(cleanText, params.defaultSubjectName, params.defaultClassLevel),
  };
}

export async function generateSingleQuestionWithAiOrLocal(params: {
  sourceText: string;
  subjectName: string;
  classLevel: string;
  chapter: string;
  subchapter: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  matchingColumnsCount?: number;
}): Promise<{
  prompt: string;
  options: Array<{ label: string; text: string; matchTarget?: string; matchTargets?: string[]; isCorrect: boolean }>;
  matchColumns?: string[];
  correctAnswer: string;
  reasonCorrect: string;
  steps: string[];
  easyTip: string;
  method: 'gemini-ai' | 'local-parser';
}> {
  const colsCount = Math.max(2, Math.min(4, params.matchingColumnsCount || 2));
  const gemini = getGeminiClient();
  if (gemini && params.sourceText.trim().length >= 15) {
    try {
      const typeGuide =
        params.questionType === 'pg'
          ? 'Buat tepat 1 soal Pilihan Ganda Biasa dengan 4 opsi (A, B, C, D) dan 1 kunci huruf tepat.'
          : params.questionType === 'pg_kompleks'
            ? 'Buat tepat 1 soal Pilihan Ganda Kompleks dengan 4 opsi (A, B, C, D) yang memiliki tepat 2 jawaban benar (format correctAnswer misal "A,C").'
            : params.questionType === 'menjodohkan'
              ? `Buat tepat 1 soal Menjodohkan (${colsCount} kolom: 1 kolom pernyataan kiri dan ${colsCount - 1} kolom pasangan di kanan). Berikan 3 atau 4 baris pasangan dalam array matchingRows.`
              : params.questionType === 'benar_salah'
                ? 'Buat tepat 1 soal Benar/Salah dengan correctAnswer "Benar" atau "Salah".'
                : params.questionType === 'isian_singkat'
                  ? 'Buat tepat 1 soal Isian Singkat dengan correctAnswer singkat dan tepat.'
                  : 'Buat tepat 1 soal Uraian (jawaban bebas terstruktur) beserta rubrik kunci jawabannya.';

      const response = await callGeminiWithRetry((modelName) =>
        gemini.models.generateContent({
          model: modelName,
          contents: `Buat 1 butir soal berkualitas tinggi bertipe "${params.questionType}" tingkat kesulitan "${params.difficulty}" untuk "${params.subjectName}" (${params.classLevel}) pada materi "${params.chapter} - ${params.subchapter}".
${typeGuide}

MATERI ACUAN:
${params.sourceText.slice(0, 12000)}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: 'Buat 1 soal CBT siap pakai beserta pembahasan lengkap sesuai tipe yang diminta.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['prompt', 'correctAnswer', 'reasonCorrect', 'steps', 'easyTip'],
              properties: {
                prompt: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                matchColumns: { type: Type.ARRAY, items: { type: Type.STRING } },
                matchingRows: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      leftText: { type: Type.STRING },
                      rightTargets: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                },
                correctAnswer: { type: Type.STRING },
                reasonCorrect: { type: Type.STRING },
                steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                easyTip: { type: Type.STRING },
              },
            },
          },
        }),
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        prompt?: string;
        options?: string[];
        matchColumns?: string[];
        matchingRows?: Array<{ leftText?: string; rightTargets?: string[] }>;
        correctAnswer?: string;
        reasonCorrect?: string;
        steps?: string[];
        easyTip?: string;
      };

      if (parsed.prompt) {
        if (params.questionType === 'menjodohkan' && Array.isArray(parsed.matchingRows) && parsed.matchingRows.length > 0) {
          const rows = parsed.matchingRows.slice(0, 5);
          const builtOpts = rows.map((r, i) => {
            const targets = (r.rightTargets || []).slice(0, colsCount - 1).map(String);
            return {
              label: String.fromCharCode(65 + i),
              text: String(r.leftText || `Item ${i + 1}`),
              matchTarget: targets[0] || '',
              matchTargets: targets,
              isCorrect: true,
            };
          });
          const keyStr = builtOpts
            .map((o) => `${o.label}:${(o.matchTargets && o.matchTargets.length > 0 ? o.matchTargets : [o.matchTarget || '']).join('::')}`)
            .join('|');
          return {
            prompt: String(parsed.prompt),
            options: builtOpts,
            matchColumns:
              Array.isArray(parsed.matchColumns) && parsed.matchColumns.length >= 2
                ? parsed.matchColumns.slice(0, colsCount).map(String)
                : Array.from({ length: colsCount }, (_, idx) => (idx === 0 ? 'Pernyataan / Istilah' : `Pasangan Kolom ${idx + 1}`)),
            correctAnswer: keyStr,
            reasonCorrect: String(parsed.reasonCorrect || ''),
            steps: Array.isArray(parsed.steps) ? parsed.steps.map(String) : [],
            easyTip: String(parsed.easyTip || ''),
            method: 'gemini-ai',
          };
        }

        const letters = ['A', 'B', 'C', 'D', 'E'];
        const ansStr = String(parsed.correctAnswer || 'A').trim();
        const ansSet = new Set(ansStr.toUpperCase().split(',').map((s) => s.trim()));
        const builtOptions =
          params.questionType === 'pg' || params.questionType === 'pg_kompleks'
            ? (parsed.options || []).slice(0, 5).map((txt, i) => {
                const lbl = letters[i] || String(i + 1);
                return { label: lbl, text: String(txt), isCorrect: ansSet.has(lbl) };
              })
            : params.questionType === 'benar_salah'
              ? [
                  { label: 'Benar', text: 'Benar', isCorrect: ansStr.toLowerCase() === 'benar' },
                  { label: 'Salah', text: 'Salah', isCorrect: ansStr.toLowerCase() === 'salah' },
                ]
              : [];

        return {
          prompt: String(parsed.prompt),
          options: builtOptions,
          correctAnswer: ansStr,
          reasonCorrect: String(parsed.reasonCorrect || ''),
          steps: Array.isArray(parsed.steps) ? parsed.steps.map(String) : [],
          easyTip: String(parsed.easyTip || ''),
          method: 'gemini-ai',
        };
      }
    } catch {
      // Fallback below
    }
  }

  // Deterministic fallback for requested type
  const fallbackPool = generateGroundedLocalQuestions({
    sourceText: params.sourceText,
    subjectName: params.subjectName,
    classLevel: params.classLevel,
    chapter: params.chapter,
    subchapter: params.subchapter,
    questionCount: 4,
    questionTypes: params.questionType === 'pg' ? 'pg' : params.questionType === 'pg_kompleks' ? 'hots' : 'mixed',
    difficultyMix: params.difficulty,
    allowedTypes: [params.questionType],
  });
  const picked = fallbackPool[0];
  if (params.questionType === 'menjodohkan') {
    const sampleOpts = Array.from({ length: 3 }, (_, idx) => {
      const targets = Array.from({ length: colsCount - 1 }, (__, cIdx) => `Pasangan ${cIdx + 1}.${idx + 1}`);
      return {
        label: String.fromCharCode(65 + idx),
        text: `Konsep ${idx + 1} (${params.subchapter})`,
        matchTarget: targets[0],
        matchTargets: targets,
        isCorrect: true,
      };
    });
    return {
      prompt: `Pasangkan konsep pada materi "${params.subchapter}" di kolom kiri dengan pasangan yang tepat di kolom kanan:`,
      options: sampleOpts,
      matchColumns: Array.from({ length: colsCount }, (_, idx) => (idx === 0 ? 'Konsep Utama' : `Pasangan ${idx}`)),
      correctAnswer: sampleOpts.map((o) => `${o.label}:${o.matchTargets.join('::')}`).join('|'),
      reasonCorrect: `Setiap pasangan dihubungkan sesuai konsep pada ${params.subchapter}.`,
      steps: ['Cermati setiap item pada kolom kiri.', 'Pasangkan dengan keterangan yang relevan pada setiap kolom kanan.'],
      easyTip: 'Mulai dari istilah yang paling dikenal terlebih dahulu.',
      method: 'local-parser',
    };
  }

  if (picked) {
    const letters = ['A', 'B', 'C', 'D'];
    const ansSet = new Set(picked.correctAnswer.toUpperCase().split(',').map((s) => s.trim()));
    return {
      prompt: picked.prompt,
      options:
        params.questionType === 'pg' || params.questionType === 'pg_kompleks'
          ? (picked.options.length > 0 ? picked.options : ['Pilihan A', 'Pilihan B', 'Pilihan C', 'Pilihan D']).map((t, i) => ({
              label: letters[i] || String(i + 1),
              text: t,
              isCorrect: ansSet.has(letters[i] || ''),
            }))
          : [],
      correctAnswer: picked.correctAnswer,
      reasonCorrect: picked.reasonCorrect,
      steps: picked.steps,
      easyTip: picked.easyTip,
      method: 'local-parser',
    };
  }

  return {
    prompt: `Jelaskan konsep inti dari materi "${params.subchapter}"!`,
    options: [],
    correctAnswer: 'Penjelasan memuat definisi dan contoh konsep pada materi.',
    reasonCorrect: 'Sesuai materi pembelajaran.',
    steps: ['Sebutkan definisi inti.', 'Berikan satu contoh sederhana.'],
    easyTip: 'Gunakan kata kunci utama materi.',
    method: 'local-parser',
  };
}
