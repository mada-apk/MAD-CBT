import React, { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { CheckCircle2, Clock, Flag, ArrowLeft, ArrowRight, RotateCcw, AlertCircle, Send, BookOpen, RefreshCw } from 'lucide-react';
import { apiFetch, typesetMath } from '../../lib/api.ts';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type DeliveryMode,
  type DifficultyLevel,
  type PracticeMode,
  type QuestionBankRecord,
  type QuestionType,
  type QuestionTypesByMode,
  type SafeQuestionForStudent,
  type WallpaperPreset,
} from '../../types/cbt.ts';
import { useToast } from '../Toast.tsx';
import { QuestionImageViewer } from '../QuestionImageViewer.tsx';
import { QuestionRenderer } from './QuestionRenderer.tsx';

const PRACTICE_TYPE_LABELS: Record<QuestionType, string> = {
  pg: 'PG Biasa (A–D)',
  pg_kompleks: 'PG Kompleks',
  menjodohkan: 'PG Menghubungkan',
  benar_salah: 'Benar / Salah',
  isian_singkat: 'Isian Singkat',
  uraian: 'Uraian',
};

export interface ReviewedQuestionItem {
  questionId: string;
  materialId: string;
  subjectId: string;
  classId: string;
  chapter: string;
  subchapter: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl?: string;
  imageCaption?: string;
  options: Array<{ label: string; text: string; matchTarget?: string; matchTargets?: string[] }>;
  studentAnswer: string;
  isCorrect: boolean | null;
  correctAnswer: string;
  explanation: QuestionBankRecord['explanation'];
  sourceMode: string;
  answeredAt: string;
}

export interface StudentWorkspaceData {
  settings: {
    schoolName: string;
    academicYear: string;
    semester: string;
    wallpaperPreset?: WallpaperPreset;
    wallpaperImageUrl?: string;
    wallpaperOpacity?: number;
    questionTypesByMode?: QuestionTypesByMode;
  };
  classes: Array<{ id: string; name: string; educationLevel?: string; gradeLevel?: number }>;
  subjects: Array<{ id: string; code: string; name: string; colorHex: string }>;
  competencies?: Array<{
    id: string;
    subjectId: string;
    classId: string;
    code: string;
    title: string;
    chapter: string;
    subchapter: string;
    learningObjective?: string;
    indicator?: string;
    indicators?: string[];
  }>;
  materials: Array<{
    id: string;
    subjectId: string;
    classId: string;
    chapter: string;
    subchapter: string;
    orderIndex: number;
    title: string;
    competencyIds?: string[];
    learningObjectives: string[];
    kidFriendlySections: string[];
    dailyLifeExamples: string[];
    illustrationUrl?: string;
    illustrationCaption?: string;
    comparisonTable?: { headers: string[]; rows: string[][] };
    formulas: Array<{ formula: string; usage: string }>;
    workedExamples: Array<{ problem: string; steps: string[]; answer: string }>;
    commonMistakes: string[];
    summary: string;
  }>;
  learningProgress: Array<{
    id: string;
    materialId: string;
    status: 'not_started' | 'in_progress' | 'completed';
    isBookmarked: boolean;
    repeatCount: number;
  }>;
  exams: Array<{
    id: string;
    title: string;
    subjectId: string;
    classId: string;
    questionCount: number;
    durationMinutes: number;
    passingGrade: number;
    maxAttempts: number;
    showResultToStudent: boolean;
    accessCode?: string;
    examMode?: DeliveryMode;
    allowedQuestionTypes?: QuestionType[];
  }>;
  inactiveExams?: Array<{
    id: string;
    title: string;
    subjectId: string;
    classId: string;
    questionCount: number;
    durationMinutes: number;
    examMode?: DeliveryMode;
  }>;
  examTitlesById?: Record<string, string>;
  examSessions: Array<{
    id: string;
    examId: string;
    status: string;
    attemptNumber: number;
  }>;
  results: Array<{
    id: string;
    examId: string;
    correctCount: number;
    wrongCount: number;
    blankCount: number;
    pendingEssayCount: number;
    finalScore: number;
    passed: boolean;
    submittedAt: string;
  }>;
  analytics: Array<{
    id: string;
    competencyId: string;
    materialId: string;
    totalAttempts: number;
    accuracyPercent: number;
    masteryCategory: string;
    recommendationText: string;
    teacherFollowUpNote?: string;
  }>;
  questionCountByMaterial: Record<string, number>;
  reviewedQuestions?: ReviewedQuestionItem[];
}

export function ExplanationCard({
  isCorrect,
  correctAnswer,
  explanation,
}: {
  isCorrect: boolean | null;
  correctAnswer: string;
  explanation: QuestionBankRecord['explanation'];
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    typesetMath(cardRef.current);
  }, [correctAnswer, explanation]);

  return (
    <div
      ref={cardRef}
      className={`rounded-xl border p-4 space-y-3 text-sm ${
        isCorrect === true
          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20'
          : isCorrect === null
            ? 'border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20'
            : 'border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-slate-900 dark:text-white">
          {isCorrect === true ? 'Hebat! Jawabanmu Benar' : isCorrect === null ? 'Jawaban Uraian Tersimpan' : 'Pembahasan Lengkap'}
        </p>
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Kunci Jawaban: {explanation.correctAnswerLabel || correctAnswer}
        </span>
      </div>

      <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        {explanation.reasonCorrect && (
          <p><strong>Mengapa benar:</strong> {explanation.reasonCorrect}</p>
        )}
        {explanation.steps && explanation.steps.length > 0 && (
          <div>
            <p className="font-semibold">Langkah penyelesaian:</p>
            <ol className="list-decimal pl-5 space-y-1 mt-1">
              {explanation.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          </div>
        )}
        {explanation.formulaUsed && <p><strong>Rumus yang digunakan:</strong> {explanation.formulaUsed}</p>}
        {explanation.easyTip && <p><strong>Cara mudah memahami:</strong> {explanation.easyTip}</p>}
        {explanation.wrongOptionsReason && <p><strong>Mengapa pilihan lain kurang tepat:</strong> {explanation.wrongOptionsReason}</p>}
        {explanation.similarExample && <p><strong>Contoh soal serupa:</strong> {explanation.similarExample}</p>}
      </div>
    </div>
  );
}

export function PracticeRunner({
  data,
  initialMode,
  initialMaterialId,
  onDone,
}: {
  data: StudentWorkspaceData;
  initialMode?: PracticeMode;
  initialMaterialId?: string;
  onDone: () => void;
}) {
  const { pushToast } = useToast();
  const [mode, setMode] = useState<PracticeMode>(initialMode || 'belajar');
  const [simDeliveryMode, setSimDeliveryMode] = useState<DeliveryMode>('cbt');
  const [cbtSimTypes, setCbtSimTypes] = useState<QuestionType[]>(() =>
    sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt),
  );
  const [nonCbtPracticeTypes, setNonCbtPracticeTypes] = useState<QuestionType[]>(() =>
    sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt),
  );
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [materialId, setMaterialId] = useState(initialMaterialId || '');
  const [difficulty, setDifficulty] = useState('');
  const [count, setCount] = useState(5);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);

  const [sessionId, setSessionId] = useState('');
  const [questions, setQuestions] = useState<SafeQuestionForStudent[]>([]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedItems, setCheckedItems] = useState<
    Record<string, { isCorrect: boolean | null; correctAnswer: string; explanation: QuestionBankRecord['explanation'] }>
  >({});
  const [finalSummary, setFinalSummary] = useState<{
    scorePercent: number;
    correctCount: number;
    totalCount: number;
    details: Array<{
      questionId: string;
      studentAnswer: string;
      isCorrect: boolean | null;
      correctAnswer: string;
      explanation: QuestionBankRecord['explanation'];
    }>;
  } | null>(null);
  const runnerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCbtSimTypes(sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt));
    setNonCbtPracticeTypes(sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt));
  }, [data.settings.questionTypesByMode]);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialMaterialId !== undefined) setMaterialId(initialMaterialId);
  }, [initialMaterialId]);

  useEffect(() => {
    typesetMath(runnerRef.current);
  }, [idx, questions, finalSummary, checkedItems]);

  const activeDeliveryMode: DeliveryMode = mode === 'simulasi' ? simDeliveryMode : 'non_cbt';

  function togglePracticeType(targetMode: DeliveryMode, qType: QuestionType) {
    if (targetMode === 'cbt') {
      setCbtSimTypes((prev) => {
        if (prev.includes(qType)) {
          if (prev.length <= 1) {
            pushToast('Minimal 1 jenis soal harus dipilih pada Mode CBT.', 'info');
            return prev;
          }
          return prev.filter((t) => t !== qType);
        }
        return sanitizeCbtQuestionTypes([...prev, qType]);
      });
      return;
    }
    setNonCbtPracticeTypes((prev) => {
      if (prev.includes(qType)) {
        if (prev.length <= 1) {
          pushToast('Minimal 1 jenis soal harus dipilih pada Mode Non-CBT.', 'info');
          return prev;
        }
        return prev.filter((t) => t !== qType);
      }
      return sanitizeNonCbtQuestionTypes([...prev, qType]);
    });
  }

  async function startSession(customQuestions?: SafeQuestionForStudent[]) {
    if (customQuestions) {
      setQuestions(customQuestions);
      setIdx(0);
      setAnswers({});
      setCheckedItems({});
      setFinalSummary(null);
      return;
    }
    try {
      const deliveryMode: DeliveryMode = mode === 'simulasi' ? simDeliveryMode : 'non_cbt';
      const allowedTypes =
        deliveryMode === 'cbt'
          ? sanitizeCbtQuestionTypes(cbtSimTypes)
          : sanitizeNonCbtQuestionTypes(nonCbtPracticeTypes);
      const res = await apiFetch<{ practiceSessionId: string; questions: SafeQuestionForStudent[] }>('/api/practice/start', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          deliveryMode,
          allowedTypes,
          classId,
          subjectId,
          materialId,
          difficulty,
          count,
          shuffleQuestions,
          shuffleOptions,
        }),
      });
      if (res.questions.length === 0) {
        pushToast('Belum ada soal tersedia untuk filter dan mode yang dipilih.', 'info');
        return;
      }
      setSessionId(res.practiceSessionId);
      setQuestions(res.questions);
      setIdx(0);
      setAnswers({});
      setCheckedItems({});
      setFinalSummary(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memulai latihan.', 'error');
    }
  }

  async function checkSingleItem(q: SafeQuestionForStudent, allowRevealWithoutAnswer = false) {
    const val = (answers[q.id] || '').trim();
    if (!val && !allowRevealWithoutAnswer) {
      pushToast('Pilih atau isi jawabanmu dulu, atau klik Lihat Pembahasan!', 'info');
      return;
    }
    try {
      const submittedAnswer = val || '(melihat pembahasan)';
      const res = await apiFetch<{
        isCorrect: boolean | null;
        correctAnswer: string;
        explanation: QuestionBankRecord['explanation'];
      }>('/api/practice/check-item', {
        method: 'POST',
        body: JSON.stringify({ practiceSessionId: sessionId, questionId: q.id, studentAnswer: submittedAnswer }),
      });
      setCheckedItems((prev) => ({ ...prev, [q.id]: res }));
      if (res.isCorrect === true) {
        confetti({ particleCount: 35, spread: 50, origin: { y: 0.7 } });
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memeriksa jawaban.', 'error');
    }
  }

  async function finishPractice() {
    if (mode === 'belajar') {
      const checkedList = Object.entries(checkedItems);
      const correctCount = checkedList.filter(([, v]) => v.isCorrect === true).length;
      confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
      setFinalSummary({
        scorePercent: questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0,
        correctCount,
        totalCount: questions.length,
        details: questions.map((q) => ({
          questionId: q.id,
          studentAnswer: answers[q.id] || '',
          isCorrect: checkedItems[q.id]?.isCorrect ?? false,
          correctAnswer: checkedItems[q.id]?.correctAnswer || '',
          explanation: checkedItems[q.id]?.explanation || { correctAnswerLabel: '', reasonCorrect: '', steps: [], easyTip: '' },
        })),
      });
      onDone();
      return;
    }

    try {
      const payload = questions.map((q) => ({ questionId: q.id, studentAnswer: answers[q.id] || '' }));
      const res = await apiFetch<NonNullable<typeof finalSummary>>('/api/practice/finish', {
        method: 'POST',
        body: JSON.stringify({ practiceSessionId: sessionId, answers: payload }),
      });
      confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
      setFinalSummary(res);
      onDone();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyelesaikan latihan.', 'error');
    }
  }

  if (finalSummary) {
    const wrongQuestions = questions.filter((q) => {
      const det = finalSummary.details.find((d) => d.questionId === q.id);
      return det && det.isCorrect === false;
    });

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-blue-600">Latihan Selesai!</p>
          <h3 className="text-3xl font-bold font-mono-nums text-slate-900 dark:text-white">{finalSummary.scorePercent}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Benar {finalSummary.correctCount} dari {finalSummary.totalCount} soal
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {wrongQuestions.length > 0 && (
              <button
                onClick={() => startSession(wrongQuestions)}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Ulangi Soal yang Salah ({wrongQuestions.length})</span>
              </button>
            )}
            <button
              onClick={() => {
                setQuestions([]);
                setFinalSummary(null);
              }}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              Latihan Topik Lain
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {finalSummary.details.map((det, i) => {
            const q = questions.find((item) => item.id === det.questionId);
            if (!q) return null;
            return (
              <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <p className="text-xs text-slate-500">Soal #{i + 1} · Jawabanmu: {det.studentAnswer || '(kosong)'}</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{q.prompt}</p>
                <QuestionImageViewer
                  imageUrl={q.imageUrl}
                  imageCaption={q.imageCaption}
                  alt={`Ilustrasi soal ${i + 1}`}
                  compact
                />
                <ExplanationCard isCorrect={det.isCorrect} correctAnswer={det.correctAnswer} explanation={det.explanation} />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const filteredMaterials = data.materials.filter(
    (m) => (!classId || m.classId === classId) && (!subjectId || m.subjectId === subjectId),
  );

  if (questions.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Latihan Soal & Pembahasan Lengkap</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Berlatih bertahap lengkap dengan pembahasan langkah demi langkah, rumus, tips mudah, dan contoh serupa.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {([
            { k: 'belajar', title: 'Mode Belajar', desc: 'Jawaban dan pembahasan lengkap langsung muncul setiap selesai menjawab.' },
            { k: 'simulasi', title: 'Mode Simulasi', desc: 'Uji diri dulu, lalu pembahasan lengkap semua soal muncul di akhir.' },
            { k: 'remedial', title: 'Mode Remedial', desc: 'Fokus pada materi yang masih perlu dikuatkan beserta pembahasannya.' },
          ] as const).map((m) => (
            <button
              key={m.k}
              onClick={() => setMode(m.k)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                mode === m.k
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
              }`}
            >
              <p className="text-sm font-bold text-slate-900 dark:text-white">{m.title}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{m.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select value={classId} onChange={(e) => { setClassId(e.target.value); setMaterialId(''); }} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
            <option value="">Semua Kelas / Jenjang</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}{c.educationLevel ? ` (${c.educationLevel})` : ''}</option>)}
          </select>
          <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setMaterialId(''); }} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
            <option value="">Semua Mata Pelajaran</option>
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
            <option value="">Seluruh Materi</option>
            {filteredMaterials.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
            <option value="">Semua Kesulitan</option>
            <option value="mudah">Mudah</option>
            <option value="sedang">Sedang</option>
            <option value="sulit">Sulit</option>
          </select>
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm">
            <option value={5}>5 Soal</option>
            <option value={10}>10 Soal</option>
            <option value={15}>15 Soal</option>
            <option value={20}>20 Soal</option>
          </select>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {mode === 'simulasi'
                  ? (simDeliveryMode === 'cbt'
                      ? 'Simulasi Mode CBT (Hanya PG Biasa, PG Kompleks & Menjodohkan)'
                      : 'Simulasi Mode Non-CBT (Semua Jenis Soal termasuk Isian & Uraian)')
                  : 'Jenis Soal Latihan Non-CBT (Seluruh Jenis Soal Tersedia)'}
              </p>
              <p className="text-[11px] text-slate-500">
                {activeDeliveryMode === 'cbt'
                  ? 'Pada Mode CBT, soal Isian dan Uraian tidak ditampilkan dan tidak digunakan.'
                  : 'Di luar Mode CBT, seluruh jenis soal termasuk Isian Singkat dan Uraian dapat dilatih.'}
              </p>
            </div>
            {mode === 'simulasi' && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSimDeliveryMode('cbt')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    simDeliveryMode === 'cbt'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Simulasi CBT
                </button>
                <button
                  type="button"
                  onClick={() => setSimDeliveryMode('non_cbt')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    simDeliveryMode === 'non_cbt'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Simulasi Non-CBT
                </button>
              </div>
            )}
          </div>

          {activeDeliveryMode === 'cbt' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {CBT_ALLOWED_QUESTION_TYPES.map((qType) => {
                const checked = cbtSimTypes.includes(qType);
                return (
                  <label
                    key={qType}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePracticeType('cbt', qType)}
                    />
                    <span>{PRACTICE_TYPE_LABELS[qType]}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {NON_CBT_ALLOWED_QUESTION_TYPES.map((qType) => {
                const checked = nonCbtPracticeTypes.includes(qType);
                return (
                  <label
                    key={qType}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePracticeType('non_cbt', qType)}
                    />
                    <span>{PRACTICE_TYPE_LABELS[qType]}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
            <span>Acak urutan soal</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
            <span>Acak pilihan jawaban</span>
          </label>
        </div>

        <button
          onClick={() => startSession()}
          className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          Mulai Latihan Sekarang
        </button>
      </div>
    );
  }

  const currentQ = questions[idx]!;
  const checked = checkedItems[currentQ.id];
  const progressPct = Math.round(((idx + 1) / questions.length) * 100);

  return (
    <div ref={runnerRef} className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <span>
            Mode {mode.toUpperCase()} ({activeDeliveryMode === 'cbt' ? 'Mode CBT' : 'Mode Non-CBT'}) · Soal {idx + 1} dari {questions.length}
          </span>
          <span className="font-mono-nums font-semibold">{progressPct}%</span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full bg-blue-600 rounded-full transition-all duration-300" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            {currentQ.subchapter} · Tingkat {currentQ.difficulty}
          </p>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-relaxed">{currentQ.prompt}</h3>
          <QuestionImageViewer
            imageUrl={currentQ.imageUrl}
            imageCaption={currentQ.imageCaption}
            alt="Ilustrasi soal latihan"
          />
        </div>

        <QuestionRenderer
          question={currentQ}
          value={answers[currentQ.id] || ''}
          onChange={(val) => setAnswers((prev) => ({ ...prev, [currentQ.id]: val }))}
          disabled={Boolean(checked)}
        />

        {mode === 'belajar' && !checked && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => checkSingleItem(currentQ, false)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Periksa Jawaban
            </button>
            <button
              onClick={() => checkSingleItem(currentQ, true)}
              className="px-4 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Lihat Pembahasan Lengkap</span>
            </button>
          </div>
        )}

        {checked && (
          <ExplanationCard
            isCorrect={checked.isCorrect}
            correctAnswer={checked.correctAnswer}
            explanation={checked.explanation}
          />
        )}

        <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Sebelumnya</span>
          </button>

          {idx < questions.length - 1 ? (
            <button
              onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Berikutnya</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={finishPractice}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Selesaikan Latihan</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface ActiveExamBundle {
  exam: {
    id: string;
    title: string;
    durationMinutes: number;
    passingGrade: number;
    showResultToStudent: boolean;
    examMode?: DeliveryMode;
    allowedQuestionTypes?: QuestionType[];
  };
  session: { id: string; startedAt: string; serverDeadlineAt: string | null; flaggedQuestionIds: string[]; submissionToken: string };
  serverNow: string;
  questions: SafeQuestionForStudent[];
  savedAnswers: Record<string, string>;
}

export function CbtExamRunner({
  data,
  onFinished,
  onRefresh,
}: {
  data: StudentWorkspaceData;
  onFinished: () => void;
  onRefresh?: () => void;
}) {
  const { pushToast } = useToast();
  const [activeBundle, setActiveBundle] = useState<ActiveExamBundle | null>(null);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [examResultView, setExamResultView] = useState<{
    showResult: boolean;
    result?: { finalScore: number; correctCount: number; wrongCount: number; blankCount: number; passed: boolean; pendingEssayCount: number } | null;
  } | null>(null);
  const [accessCodes, setAccessCodes] = useState<Record<string, string>>({});
  const autoSubmittedRef = useRef(false);

  async function startOrResumeExam(examId: string) {
    try {
      const res = await apiFetch<ActiveExamBundle>(`/api/exams/${examId}/start`, {
        method: 'POST',
        body: JSON.stringify({ accessCode: accessCodes[examId] || '' }),
      });
      setActiveBundle(res);
      setAnswers(res.savedAnswers || {});
      setFlagged(res.session.flaggedQuestionIds || []);
      setIdx(0);
      autoSubmittedRef.current = false;
      if (res.session.serverDeadlineAt) {
        const diff = Math.max(0, Math.round((new Date(res.session.serverDeadlineAt).getTime() - new Date(res.serverNow).getTime()) / 1000));
        setRemainingSec(diff);
      } else {
        setRemainingSec(null);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memulai ujian.', 'error');
    }
  }

  const handleSubmitExam = useCallback(async () => {
    if (!activeBundle || submitting) return;
    setSubmitting(true);
    try {
      // Flush all current answers before final submit
      await apiFetch(`/api/exam-sessions/${activeBundle.session.id}/autosave`, {
        method: 'POST',
        body: JSON.stringify({
          flaggedQuestionIds: flagged,
          answers: activeBundle.questions.map((q) => ({ questionId: q.id, studentAnswer: answers[q.id] || '' })),
        }),
      }).catch(() => {});

      const res = await apiFetch<{
        showResultToStudent?: boolean;
        result?: { finalScore: number; correctCount: number; wrongCount: number; blankCount: number; passed: boolean; pendingEssayCount: number } | null;
      }>(`/api/exam-sessions/${activeBundle.session.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ submissionToken: activeBundle.session.submissionToken }),
      });
      setActiveBundle(null);
      setConfirmSubmit(false);
      setExamResultView({ showResult: Boolean(res.showResultToStudent), result: res.result });
      pushToast('Ujian berhasil dikumpulkan!', 'success');
      onFinished();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengumpulkan ujian.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [activeBundle, submitting, flagged, answers, pushToast, onFinished]);

  // Countdown tick + auto-submit on timeout
  useEffect(() => {
    if (!activeBundle || remainingSec === null) return;
    if (remainingSec <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleSubmitExam();
      }
      return;
    }
    const t = setInterval(() => {
      setRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearInterval(t);
  }, [activeBundle, remainingSec, handleSubmitExam]);

  // Periodic autosave every 12 seconds
  useEffect(() => {
    if (!activeBundle) return;
    const interval = setInterval(() => {
      apiFetch(`/api/exam-sessions/${activeBundle.session.id}/autosave`, {
        method: 'POST',
        body: JSON.stringify({
          flaggedQuestionIds: flagged,
          answers: activeBundle.questions.map((q) => ({ questionId: q.id, studentAnswer: answers[q.id] || '' })),
        }),
      }).catch(() => {});
    }, 12000);
    return () => clearInterval(interval);
  }, [activeBundle, answers, flagged]);

  if (examResultView) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h3 className="text-xl font-bold text-slate-900 dark:text-white">Ujian Telah Dikumpulkan</h3>
        {examResultView.showResult && examResultView.result ? (
          <div className="space-y-2">
            <p className="text-4xl font-bold font-mono-nums text-blue-600">{examResultView.result.finalScore}</p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Benar {examResultView.result.correctCount} · Salah {examResultView.result.wrongCount} · Kosong {examResultView.result.blankCount}
              {examResultView.result.pendingEssayCount > 0 && ` · ${examResultView.result.pendingEssayCount} uraian menunggu koreksi guru`}
            </p>
            <p className={`text-sm font-bold ${examResultView.result.passed ? 'text-emerald-600' : 'text-amber-600'}`}>
              {examResultView.result.passed ? 'Tuntas (Melampaui KKM)' : 'Perlu Penguatan Remedial'}
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Jawabanmu telah tersimpan aman di server. Nilai akan diumumkan oleh guru sesuai jadwal.
          </p>
        )}
        <button
          onClick={() => setExamResultView(null)}
          className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold"
        >
          Kembali ke Daftar Ujian
        </button>
      </div>
    );
  }

  if (!activeBundle) {
    const inactiveList = data.inactiveExams || [];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Daftar Ujian &amp; Asesmen Tersedia</h3>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Muat Ulang Daftar Ujian</span>
            </button>
          )}
        </div>
        {data.exams.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Belum ada ujian aktif untuk kelasmu saat ini.
            </p>
            {inactiveList.length > 0 && (
              <div className="max-w-lg mx-auto rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 text-left text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <p className="font-semibold">
                  Ada {inactiveList.length} jadwal ujian kelasmu yang masih berstatus Nonaktif (belum dibuka guru):
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {inactiveList.map((ex) => (
                    <li key={ex.id}>
                      {ex.title} ({ex.questionCount} soal)
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] pt-1">
                  Silakan minta guru menekan tombol &ldquo;Aktifkan untuk Siswa&rdquo; pada menu Jadwal Ujian, lalu klik Muat Ulang.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.exams.map((ex) => {
              const subj = data.subjects.find((s) => s.id === ex.subjectId);
              const attemptsUsed = data.examSessions.filter((s) => s.examId === ex.id).length;
              const inProgress = data.examSessions.some((s) => s.examId === ex.id && s.status === 'in_progress');
              const examModeLabel = ex.examMode === 'non_cbt' ? 'Mode Non-CBT' : 'Mode CBT';
              const resolvedAllowed =
                ex.examMode === 'non_cbt'
                  ? sanitizeNonCbtQuestionTypes(ex.allowedQuestionTypes)
                  : sanitizeCbtQuestionTypes(ex.allowedQuestionTypes);
              return (
                <div key={ex.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className={ex.examMode === 'non_cbt' ? 'font-semibold text-amber-700 dark:text-amber-400' : 'font-semibold text-blue-700 dark:text-blue-400'}>
                        {examModeLabel}
                      </span>
                      {' · '}
                      {subj?.name || '-'} · {ex.questionCount} soal · {ex.durationMinutes === 0 ? 'Tanpa timer' : `${ex.durationMinutes} menit`}
                    </p>
                    <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{ex.title}</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Jenis soal: {resolvedAllowed.map((t) => PRACTICE_TYPE_LABELS[t]).join(' · ')}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 font-mono-nums">
                      Percobaan: {attemptsUsed} / {ex.maxAttempts} · KKM: {ex.passingGrade}
                    </p>
                  </div>
                  {ex.accessCode && !inProgress && (
                    <input
                      type="text"
                      placeholder="Masukkan kode akses ujian"
                      value={accessCodes[ex.id] || ''}
                      onChange={(e) => setAccessCodes({ ...accessCodes, [ex.id]: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                    />
                  )}
                  <button
                    onClick={() => startOrResumeExam(ex.id)}
                    disabled={!inProgress && attemptsUsed >= ex.maxAttempts}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40"
                  >
                    {inProgress ? 'Lanjutkan Ujian' : attemptsUsed >= ex.maxAttempts ? 'Batas Percobaan Tercapai' : 'Mulai Kerjakan Ujian'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const currentQ = activeBundle.questions[idx]!;
  const answeredCount = activeBundle.questions.filter((q) => (answers[q.id] || '').trim().length > 0).length;
  const progressPct = Math.round((answeredCount / activeBundle.questions.length) * 100);
  const isFlagged = flagged.includes(currentQ.id);

  const saveSingleAnswerNow = (qId: string, val: string) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
    apiFetch(`/api/exam-sessions/${activeBundle.session.id}/autosave`, {
      method: 'POST',
      body: JSON.stringify({ questionId: qId, studentAnswer: val, flaggedQuestionIds: flagged }),
    }).catch(() => {});
  };

  return (
    <div className="space-y-5">
      {/* Header status ujian */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {activeBundle.exam.title} · {activeBundle.exam.examMode === 'non_cbt' ? 'Mode Non-CBT' : 'Mode CBT'}
          </h3>
          <p className="text-xs text-slate-500 font-mono-nums">
            Terjawab {answeredCount} dari {activeBundle.questions.length} soal ({progressPct}%) · Tersimpan otomatis
          </p>
        </div>

        <div className="flex items-center gap-3">
          {remainingSec !== null && (
            <div
              className={`px-3.5 py-2 rounded-xl border font-mono-nums text-sm font-bold flex items-center gap-2 ${
                remainingSec <= 120
                  ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400'
                  : 'border-blue-200 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>
                {String(Math.floor(remainingSec / 60)).padStart(2, '0')}:{String(remainingSec % 60).padStart(2, '0')}
              </span>
            </div>
          )}
          <button
            onClick={() => setConfirmSubmit(true)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Kumpulkan</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Area Soal */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-blue-600">Soal Nomor {idx + 1}</span>
            <button
              type="button"
              onClick={() =>
                setFlagged((prev) =>
                  prev.includes(currentQ.id) ? prev.filter((id) => id !== currentQ.id) : [...prev, currentQ.id],
                )
              }
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                isFlagged
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{isFlagged ? 'Ditandai Ragu' : 'Tandai Ragu-ragu'}</span>
            </button>
          </div>

          <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-relaxed">{currentQ.prompt}</h4>

          <QuestionImageViewer
            imageUrl={currentQ.imageUrl}
            imageCaption={currentQ.imageCaption}
            alt="Ilustrasi soal ujian"
          />

          <QuestionRenderer
            question={currentQ}
            value={answers[currentQ.id] || ''}
            onChange={(val) => saveSingleAnswerNow(currentQ.id, val)}
          />

          <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Sebelumnya</span>
            </button>
            <button
              disabled={idx >= activeBundle.questions.length - 1}
              onClick={() => setIdx((i) => Math.min(activeBundle.questions.length - 1, i + 1))}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
            >
              <span>Berikutnya</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigasi Nomor Soal */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">Navigasi Nomor Soal</h4>
          <div className="grid grid-cols-5 gap-2">
            {activeBundle.questions.map((q, qIdx) => {
              const hasAns = (answers[q.id] || '').trim().length > 0;
              const ragu = flagged.includes(q.id);
              const isCurrent = qIdx === idx;
              return (
                <button
                  key={q.id}
                  onClick={() => setIdx(qIdx)}
                  className={`h-11 rounded-xl font-mono-nums text-xs font-bold border transition-colors ${
                    isCurrent ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900' : ''
                  } ${
                    ragu
                      ? 'bg-amber-500 text-white border-amber-500'
                      : hasAns
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {qIdx + 1}
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5 pt-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-emerald-600" /> <span>Sudah dijawab</span></div>
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-amber-500" /> <span>Ragu-ragu</span></div>
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded border border-slate-300 bg-slate-50 dark:bg-slate-950" /> <span>Belum dijawab</span></div>
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi Pengumpulan */}
      {confirmSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-600">
              <AlertCircle className="w-5 h-5" />
              <h4 className="text-base font-bold text-slate-900 dark:text-white">Kumpulkan Ujian Sekarang?</h4>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Kamu telah menjawab <strong>{answeredCount}</strong> dari <strong>{activeBundle.questions.length}</strong> soal. Setelah dikumpulkan, jawaban tidak dapat diubah lagi.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmSubmit(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Periksa Lagi
              </button>
              <button
                onClick={handleSubmitExam}
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {submitting ? 'Mengumpulkan...' : 'Ya, Kumpulkan Ujian'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
