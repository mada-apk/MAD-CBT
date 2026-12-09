import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type DeliveryMode,
  type DifficultyLevel,
  type GeneratedQuestionDraft,
  type QuestionType,
  type QuestionVisualStyle,
  type VisualStyle,
} from '../../types/cbt.ts';
import { QuestionImageViewer } from '../QuestionImageViewer.tsx';
import { useToast } from '../Toast.tsx';
import type { TeacherWorkspaceData } from './TeacherDataModules.tsx';

const TYPE_OPTIONS_META: Array<{ key: QuestionType; title: string; cbtSupported: boolean }> = [
  { key: 'pg', title: 'PG Biasa (A, B, C, D)', cbtSupported: true },
  { key: 'pg_kompleks', title: 'PG Kompleks (Multi Jawaban)', cbtSupported: true },
  { key: 'menjodohkan', title: 'PG Menghubungkan (Menjodohkan)', cbtSupported: true },
  { key: 'benar_salah', title: 'Benar / Salah', cbtSupported: false },
  { key: 'isian_singkat', title: 'Isian Singkat', cbtSupported: false },
  { key: 'uraian', title: 'Uraian', cbtSupported: false },
];

const VISUAL_STYLE_LABELS: Array<{ value: VisualStyle; label: string }> = [
  { value: 'auto', label: 'Otomatis sesuai konteks soal' },
  { value: 'diagram', label: 'Diagram / Siklus / Anatomi' },
  { value: 'bangun_datar', label: 'Bangun Datar / Geometri' },
  { value: 'grafik', label: 'Grafik Batang / Data Visual' },
  { value: 'tabel_visual', label: 'Tabel Visual / Perbandingan' },
  { value: 'peta', label: 'Peta / Denah / Arah' },
  { value: 'ilustrasi', label: 'Ilustrasi Kontekstual' },
  { value: 'peta_konsep', label: 'Peta Konsep' },
];

const QUESTION_COUNT_PRESETS = [3, 5, 6, 10, 15, 20, 30, 50];

interface GeneratedContextMeta {
  subjectId: string;
  classId: string;
  materialId: string;
  competencyId: string;
  chapter: string;
  subchapter: string;
  learningObjective: string;
  indicator: string;
  deliveryMode: DeliveryMode;
}

function buildMatchingAnswerString(
  options: GeneratedQuestionDraft['options'],
): string {
  return options
    .map((o) => {
      const targets =
        o.matchTargets && o.matchTargets.length > 0
          ? o.matchTargets
          : o.matchTarget
            ? [o.matchTarget]
            : [''];
      return targets.length > 1 ? `${o.label}:${targets.join('::')}` : `${o.label}:${targets[0] || ''}`;
    })
    .join('|');
}

function convertDraftType(draft: GeneratedQuestionDraft, nextType: QuestionType): GeneratedQuestionDraft {
  if (draft.type === nextType) return draft;
  if (nextType === 'pg') {
    const opts =
      draft.options.length >= 4 && draft.type === 'pg_kompleks'
        ? draft.options.slice(0, 4).map((o, idx) => ({ ...o, isCorrect: idx === 0 }))
        : [
            { label: 'A', text: draft.options[0]?.text || 'Pilihan A (sesuai konsep)', isCorrect: true },
            { label: 'B', text: draft.options[1]?.text || 'Pilihan B', isCorrect: false },
            { label: 'C', text: draft.options[2]?.text || 'Pilihan C', isCorrect: false },
            { label: 'D', text: draft.options[3]?.text || 'Pilihan D', isCorrect: false },
          ];
    return { ...draft, type: nextType, options: opts, correctAnswer: 'A', matchColumns: undefined, essayConfig: undefined };
  }
  if (nextType === 'pg_kompleks') {
    const opts =
      draft.options.length >= 4 && draft.type === 'pg'
        ? draft.options.map((o, idx) => ({ ...o, isCorrect: idx < 2 }))
        : [
            { label: 'A', text: draft.options[0]?.text || 'Pernyataan 1 (benar)', isCorrect: true },
            { label: 'B', text: draft.options[1]?.text || 'Pernyataan 2 (benar)', isCorrect: true },
            { label: 'C', text: draft.options[2]?.text || 'Pernyataan 3 (keliru)', isCorrect: false },
            { label: 'D', text: draft.options[3]?.text || 'Pernyataan 4 (keliru)', isCorrect: false },
          ];
    return { ...draft, type: nextType, options: opts, correctAnswer: 'A,B', matchColumns: undefined, essayConfig: undefined };
  }
  if (nextType === 'menjodohkan') {
    const opts = [
      { label: 'A', text: 'Konsep 1', matchTarget: 'Pasangan 1', matchTargets: ['Pasangan 1'], isCorrect: true },
      { label: 'B', text: 'Konsep 2', matchTarget: 'Pasangan 2', matchTargets: ['Pasangan 2'], isCorrect: true },
      { label: 'C', text: 'Konsep 3', matchTarget: 'Pasangan 3', matchTargets: ['Pasangan 3'], isCorrect: true },
    ];
    return {
      ...draft,
      type: nextType,
      matchColumns: ['Pernyataan / Istilah', 'Pasangan Tepat'],
      options: opts,
      correctAnswer: buildMatchingAnswerString(opts),
      essayConfig: undefined,
    };
  }
  if (nextType === 'benar_salah') {
    const opts = [
      { label: 'Benar', text: 'Pernyataan benar sesuai konsep/gambar', isCorrect: true },
      { label: 'Salah', text: 'Pernyataan tidak sesuai konsep/gambar', isCorrect: false },
    ];
    return { ...draft, type: nextType, options: opts, correctAnswer: 'Benar', matchColumns: undefined, essayConfig: undefined };
  }
  if (nextType === 'isian_singkat') {
    return {
      ...draft,
      type: nextType,
      options: [],
      correctAnswer: draft.correctAnswer && !['A', 'B', 'C', 'D', 'A,B'].includes(draft.correctAnswer) ? draft.correctAnswer : 'Jawaban singkat',
      matchColumns: undefined,
      essayConfig: undefined,
    };
  }
  return {
    ...draft,
    type: 'uraian',
    options: [],
    correctAnswer: draft.explanation.reasonCorrect || draft.correctAnswer || 'Jawaban uraian lengkap sesuai konsep.',
    matchColumns: undefined,
    essayConfig: { expectedRows: 4, answerFormat: 'langkah' },
  };
}

export function AiQuestionPackagePanel({
  data,
  onRefresh,
}: {
  data: TeacherWorkspaceData;
  onRefresh: () => void;
}) {
  const { pushToast } = useToast();
  const initialMat = data.materials[0];
  const initialComp = initialMat?.competencyIds[0]
    ? data.competencies.find((c) => c.id === initialMat.competencyIds[0])
    : undefined;
  const initialClass = data.classes.find((c) => c.id === (initialMat?.classId || data.classes[0]?.id));

  // Mode & Type settings (strictly separated per Mode CBT vs Mode Non-CBT)
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('cbt');
  const [cbtTypes, setCbtTypes] = useState<QuestionType[]>(() =>
    sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt),
  );
  const [nonCbtTypes, setNonCbtTypes] = useState<QuestionType[]>(() =>
    sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt),
  );

  // Curriculum & Context settings
  const [materialId, setMaterialId] = useState<string>(initialMat?.id || '');
  const [subjectId, setSubjectId] = useState<string>(initialMat?.subjectId || data.subjects[0]?.id || '');
  const [classId, setClassId] = useState<string>(initialMat?.classId || data.classes[0]?.id || '');
  const [classLevel, setClassLevel] = useState<string>(
    initialClass ? `${initialClass.educationLevel || ''} ${initialClass.name}`.trim() : 'Umum',
  );
  const [chapter, setChapter] = useState<string>(initialMat?.chapter || '');
  const [subchapter, setSubchapter] = useState<string>(initialMat?.subchapter || initialMat?.title || '');
  const [learningObjective, setLearningObjective] = useState<string>(
    initialMat?.learningObjectives?.[0] || initialComp?.learningObjective || '',
  );
  const [indicator, setIndicator] = useState<string>(initialComp?.indicator || initialMat?.title || '');
  const [extraMaterialNotes, setExtraMaterialNotes] = useState<string>('');

  // Generation parameters
  const [questionCount, setQuestionCount] = useState<number>(6);
  const [imageQuestionCount, setImageQuestionCount] = useState<number>(3);
  const [difficultyMix, setDifficultyMix] = useState<'mixed' | DifficultyLevel>('mixed');
  const [visualPreference, setVisualPreference] = useState<VisualStyle>('auto');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '1:1'>('16:9');
  const [showAdvancedNotes, setShowAdvancedNotes] = useState(false);
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);

  // Generation & Review Draft Queue
  const [generatingPackage, setGeneratingPackage] = useState(false);
  const [drafts, setDrafts] = useState<GeneratedQuestionDraft[]>([]);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [generatedContext, setGeneratedContext] = useState<GeneratedContextMeta | null>(null);
  const [generationBanner, setGenerationBanner] = useState<string>('');
  const [savingBulk, setSavingBulk] = useState(false);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);
  const [expandedExplanationIds, setExpandedExplanationIds] = useState<Record<string, boolean>>({});
  const uploadInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const selectedMaterial = useMemo(
    () => data.materials.find((m) => m.id === materialId),
    [data.materials, materialId],
  );

  const visibleTypeChoices = useMemo(
    () => (deliveryMode === 'cbt' ? TYPE_OPTIONS_META.filter((t) => t.cbtSupported) : TYPE_OPTIONS_META),
    [deliveryMode],
  );
  const activeSelectedTypes = deliveryMode === 'cbt' ? cbtTypes : nonCbtTypes;

  function handleSelectMaterial(nextMatId: string) {
    setMaterialId(nextMatId);
    const mat = data.materials.find((m) => m.id === nextMatId);
    if (!mat) return;
    setSubjectId(mat.subjectId);
    setClassId(mat.classId);
    const cls = data.classes.find((c) => c.id === mat.classId);
    if (cls) {
      setClassLevel(`${cls.educationLevel || ''} ${cls.name}`.trim());
    }
    setChapter(mat.chapter || '');
    setSubchapter(mat.subchapter || mat.title || '');
    const comp = mat.competencyIds[0]
      ? data.competencies.find((c) => c.id === mat.competencyIds[0])
      : undefined;
    setLearningObjective(mat.learningObjectives?.[0] || comp?.learningObjective || '');
    setIndicator(comp?.indicator || mat.title || '');
  }

  function handleSelectClass(nextClassId: string) {
    setClassId(nextClassId);
    const cls = data.classes.find((c) => c.id === nextClassId);
    if (cls) {
      setClassLevel(`${cls.educationLevel || ''} ${cls.name}`.trim());
    }
  }

  function toggleType(qType: QuestionType) {
    if (deliveryMode === 'cbt') {
      if (!CBT_ALLOWED_QUESTION_TYPES.includes(qType)) return;
      setCbtTypes((prev) => {
        if (prev.includes(qType)) {
          return prev.length > 1 ? prev.filter((item) => item !== qType) : prev;
        }
        return [...prev, qType];
      });
    } else {
      setNonCbtTypes((prev) => {
        if (prev.includes(qType)) {
          return prev.length > 1 ? prev.filter((item) => item !== qType) : prev;
        }
        return [...prev, qType];
      });
    }
  }

  function handleQuestionCountChange(nextCount: number) {
    const clamped = Math.max(1, Math.min(50, Math.round(nextCount || 1)));
    setQuestionCount(clamped);
    setImageQuestionCount((prev) => Math.min(prev, clamped));
  }

  async function handleGeneratePackage(e: React.FormEvent) {
    e.preventDefault();
    if (activeSelectedTypes.length === 0) {
      pushToast('Pilih minimal satu jenis soal terlebih dahulu.', 'error');
      return;
    }
    if (!chapter.trim() && !subchapter.trim() && !materialId) {
      pushToast('Pilih materi atau isi Bab/Subbab topik soal.', 'error');
      return;
    }
    setGeneratingPackage(true);
    try {
      const res = await apiFetch<{
        drafts: GeneratedQuestionDraft[];
        method: 'gemini-ai' | 'local-generator';
        note: string;
        context: GeneratedContextMeta;
      }>('/api/questions/generate-package', {
        method: 'POST',
        body: JSON.stringify({
          deliveryMode,
          allowedTypes: activeSelectedTypes,
          materialId: materialId || undefined,
          subjectId,
          classId,
          classLevel,
          chapter: chapter.trim() || 'Umum',
          subchapter: subchapter.trim() || chapter.trim() || 'Topik Pembelajaran',
          learningObjective: learningObjective.trim(),
          indicator: indicator.trim(),
          extraMaterialNotes: extraMaterialNotes.trim(),
          questionCount,
          imageQuestionCount: Math.min(imageQuestionCount, questionCount),
          difficultyMix,
          visualPreference,
          aspectRatio,
        }),
      });
      setDrafts(res.drafts);
      setSelectedDraftIds(res.drafts.map((d) => d.draftId));
      setGeneratedContext(res.context);
      setGenerationBanner(res.note);
      setSettingsCollapsed(true);
      const imgTotal = res.drafts.filter((d) => d.hasImage && d.imageUrl).length;
      pushToast(
        `${res.drafts.length} draf soal (${imgTotal} soal bergambar) berhasil dibuat untuk ditinjau.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat paket soal & gambar AI.', 'error');
    } finally {
      setGeneratingPackage(false);
    }
  }

  function updateDraft(draftId: string, updater: (prev: GeneratedQuestionDraft) => GeneratedQuestionDraft) {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? updater(d) : d)));
  }

  async function handleRegenerateDraftImage(draft: GeneratedQuestionDraft) {
    setBusyDraftId(draft.draftId);
    try {
      const subjName = data.subjects.find((s) => s.id === (generatedContext?.subjectId || subjectId))?.name || '';
      const res = await apiFetch<{ imageUrl: string; caption?: string; method?: string }>(
        '/api/ai/generate-illustration',
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: draft.imagePrompt || draft.prompt,
            questionPrompt: draft.prompt,
            subjectName: subjName,
            classLevel,
            chapter: generatedContext?.chapter || chapter,
            subchapter: generatedContext?.subchapter || subchapter,
            style: (draft.visualType || (visualPreference === 'auto' ? 'diagram' : visualPreference)) as QuestionVisualStyle,
            aspectRatio: draft.aspectRatio || aspectRatio,
            visualFacts: draft.visualFacts || [],
          }),
        },
      );
      updateDraft(draft.draftId, (prev) => ({
        ...prev,
        hasImage: true,
        imageUrl: res.imageUrl,
        imageCaption: prev.imageCaption || res.caption || `Ilustrasi pengamatan soal (${prev.visualType || 'diagram'})`,
        imageMethod: res.method === 'gemini-ai' ? 'gemini-ai' : 'local-diagram',
        validation: {
          ...prev.validation,
          issues: prev.validation.issues.filter((i) => !i.toLowerCase().includes('gambar')),
          valid: prev.validation.issues.filter((i) => !i.toLowerCase().includes('gambar')).length === 0,
        },
      }));
      pushToast('Gambar soal berhasil dibuat ulang.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat ulang gambar soal.', 'error');
    } finally {
      setBusyDraftId(null);
    }
  }

  async function handleUploadDraftImage(draft: GeneratedQuestionDraft, file: File | undefined) {
    if (!file) return;
    setBusyDraftId(draft.draftId);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ imageUrl: string; caption?: string }>('/api/illustrations/upload', {
        method: 'POST',
        body: form,
      });
      updateDraft(draft.draftId, (prev) => ({
        ...prev,
        hasImage: true,
        imageUrl: res.imageUrl,
        imageCaption: prev.imageCaption || res.caption || file.name.replace(/\.[^.]+$/, ''),
        imageMethod: 'uploaded',
        validation: {
          ...prev.validation,
          issues: prev.validation.issues.filter((i) => !i.toLowerCase().includes('gambar')),
          valid: prev.validation.issues.filter((i) => !i.toLowerCase().includes('gambar')).length === 0,
        },
      }));
      pushToast('Gambar berhasil diunggah ke draf soal.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', 'error');
    } finally {
      setBusyDraftId(null);
      const ref = uploadInputRefs.current[draft.draftId];
      if (ref) ref.value = '';
    }
  }

  async function handleRegenerateSingleDraft(draft: GeneratedQuestionDraft, forceIncludeImage?: boolean) {
    setBusyDraftId(draft.draftId);
    try {
      const ctx = generatedContext;
      const res = await apiFetch<{ draft: GeneratedQuestionDraft }>('/api/questions/regenerate-draft', {
        method: 'POST',
        body: JSON.stringify({
          deliveryMode: draft.targetMode,
          type: draft.type,
          difficulty: draft.difficulty,
          includeImage: forceIncludeImage !== undefined ? forceIncludeImage : draft.hasImage,
          visualPreference: draft.visualType || visualPreference,
          aspectRatio: draft.aspectRatio || aspectRatio,
          materialId: ctx?.materialId || materialId || undefined,
          subjectId: ctx?.subjectId || subjectId,
          classId: ctx?.classId || classId,
          chapter: ctx?.chapter || chapter,
          subchapter: ctx?.subchapter || subchapter,
          learningObjective: ctx?.learningObjective || learningObjective,
          indicator: ctx?.indicator || indicator,
          extraMaterialNotes,
        }),
      });
      setDrafts((prev) =>
        prev.map((item) => (item.draftId === draft.draftId ? res.draft : item)),
      );
      setSelectedDraftIds((prev) =>
        prev.map((id) => (id === draft.draftId ? res.draft.draftId : id)),
      );
      pushToast('Draf soal berhasil dibuat ulang oleh AI.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat ulang soal.', 'error');
    } finally {
      setBusyDraftId(null);
    }
  }

  async function handleSaveSingleDraft(draft: GeneratedQuestionDraft) {
    if (!draft.prompt.trim()) {
      pushToast('Teks pertanyaan tidak boleh kosong.', 'error');
      return;
    }
    setBusyDraftId(draft.draftId);
    try {
      const ctx = generatedContext;
      await apiFetch('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          materialId: ctx?.materialId || materialId || '',
          competencyId: ctx?.competencyId || '',
          subjectId: ctx?.subjectId || subjectId,
          classId: ctx?.classId || classId,
          chapter: ctx?.chapter || chapter || 'Umum',
          subchapter: ctx?.subchapter || subchapter || 'Umum',
          indicator: ctx?.indicator || indicator || 'Pemahaman konsep',
          type: draft.type,
          difficulty: draft.difficulty,
          targetMode: draft.targetMode,
          prompt: draft.prompt,
          imageUrl: draft.hasImage ? draft.imageUrl : undefined,
          imageCaption: draft.hasImage ? draft.imageCaption : undefined,
          matchColumns: draft.matchColumns,
          essayConfig: draft.essayConfig,
          options: draft.options,
          correctAnswer: draft.correctAnswer,
          explanation: draft.explanation,
          isApproved: true,
        }),
      });
      setDrafts((prev) => prev.filter((item) => item.draftId !== draft.draftId));
      setSelectedDraftIds((prev) => prev.filter((id) => id !== draft.draftId));
      pushToast('Soal berhasil disimpan ke Bank Soal.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan soal.', 'error');
    } finally {
      setBusyDraftId(null);
    }
  }

  async function handleSaveBulkDrafts(saveOnlySelected: boolean) {
    const targets = saveOnlySelected
      ? drafts.filter((d) => selectedDraftIds.includes(d.draftId))
      : drafts;
    if (targets.length === 0) {
      pushToast('Tidak ada draf soal yang dipilih untuk disimpan.', 'error');
      return;
    }
    const modeToUse = generatedContext?.deliveryMode || deliveryMode;
    setSavingBulk(true);
    try {
      const ctx = generatedContext;
      const res = await apiFetch<{ ok: boolean; createdCount: number }>('/api/questions/bulk', {
        method: 'POST',
        body: JSON.stringify({
          deliveryMode: modeToUse,
          materialId: ctx?.materialId || materialId || '',
          competencyId: ctx?.competencyId || '',
          subjectId: ctx?.subjectId || subjectId,
          classId: ctx?.classId || classId,
          chapter: ctx?.chapter || chapter || 'Umum',
          subchapter: ctx?.subchapter || subchapter || 'Umum',
          indicator: ctx?.indicator || indicator || 'Pemahaman konsep',
          items: targets.map((t) => ({
            ...t,
            imageUrl: t.hasImage ? t.imageUrl : undefined,
            imageCaption: t.hasImage ? t.imageCaption : undefined,
          })),
        }),
      });
      const savedIdsSet = new Set(targets.map((t) => t.draftId));
      setDrafts((prev) => prev.filter((d) => !savedIdsSet.has(d.draftId)));
      setSelectedDraftIds((prev) => prev.filter((id) => !savedIdsSet.has(id)));
      pushToast(`${res.createdCount} soal (termasuk ilustrasi terkait) berhasil disimpan ke Bank Soal.`, 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan paket soal secara massal.', 'error');
    } finally {
      setSavingBulk(false);
    }
  }

  const imageDraftCount = drafts.filter((d) => d.hasImage && d.imageUrl).length;
  const validDraftCount = drafts.filter((d) => d.validation.valid).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Generator Paket Soal &amp; Ilustrasi Otomatis (AI)</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Buat paket soal berbasis teks maupun soal pengamatan gambar (diagram, grafik, bangun datar, tabel visual, peta, dan ilustrasi) lengkap dengan tinjauan editor sebelum masuk Bank Soal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setDeliveryMode('cbt')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  deliveryMode === 'cbt'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mode CBT
              </button>
              <button
                type="button"
                onClick={() => setDeliveryMode('non_cbt')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  deliveryMode === 'non_cbt'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mode Non-CBT
              </button>
            </div>
            {drafts.length > 0 && (
              <button
                type="button"
                onClick={() => setSettingsCollapsed((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1"
              >
                {settingsCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                <span>{settingsCollapsed ? 'Tampilkan Pengaturan' : 'Lipat Pengaturan'}</span>
              </button>
            )}
          </div>
        </div>

        {!settingsCollapsed && (
          <form onSubmit={handleGeneratePackage} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Materi Referensi (Opsional)
                </label>
                <select
                  value={materialId}
                  onChange={(e) => handleSelectMaterial(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">-- Topik Kustom / Tanpa Materi Terkait --</option>
                  {data.materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.chapter} · {m.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Mata Pelajaran
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Kelas Terdaftar
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => handleSelectClass(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    {data.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tingkat Kelas (AI)
                  </label>
                  <input
                    type="text"
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    placeholder="Mis. Kelas 5 SD"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bab
                </label>
                <input
                  type="text"
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value)}
                  placeholder="Mis. Bab 3: Bangun Datar & Pengukuran"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Subbab / Pokok Bahasan
                </label>
                <input
                  type="text"
                  value={subchapter}
                  onChange={(e) => setSubchapter(e.target.value)}
                  placeholder="Mis. Luas dan Keliling Persegi Panjang"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tujuan Pembelajaran
                </label>
                <input
                  type="text"
                  value={learningObjective}
                  onChange={(e) => setLearningObjective(e.target.value)}
                  placeholder="Mis. Peserta didik mampu menghitung luas bangun datar dari gambar"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Indikator Pembelajaran
                </label>
                <input
                  type="text"
                  value={indicator}
                  onChange={(e) => setIndicator(e.target.value)}
                  placeholder="Mis. Disajikan gambar persegi panjang, siswa menentukan kelilingnya"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Jumlah Total Soal (1–50)
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={QUESTION_COUNT_PRESETS.includes(questionCount) ? String(questionCount) : 'custom'}
                    onChange={(e) => {
                      if (e.target.value !== 'custom') handleQuestionCountChange(Number(e.target.value));
                    }}
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    {QUESTION_COUNT_PRESETS.map((n) => (
                      <option key={n} value={n}>
                        {n} Soal
                      </option>
                    ))}
                    {!QUESTION_COUNT_PRESETS.includes(questionCount) && (
                      <option value="custom">Kustom ({questionCount} soal)</option>
                    )}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={questionCount}
                    onChange={(e) => handleQuestionCountChange(Number(e.target.value))}
                    className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs font-mono-nums text-center"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Soal Menggunakan Gambar (0–{questionCount})
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={questionCount}
                    value={imageQuestionCount}
                    onChange={(e) =>
                      setImageQuestionCount(
                        Math.max(0, Math.min(questionCount, Math.round(Number(e.target.value) || 0))),
                      )
                    }
                    className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs font-mono-nums text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setImageQuestionCount(0)}
                    className={`px-2 py-2 rounded-lg border text-[11px] font-medium ${
                      imageQuestionCount === 0
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageQuestionCount(Math.max(1, Math.ceil(questionCount / 2)))}
                    className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-[11px] font-medium"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageQuestionCount(questionCount)}
                    className={`px-2 py-2 rounded-lg border text-[11px] font-medium ${
                      imageQuestionCount === questionCount
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Semua
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tingkat Kesulitan
                </label>
                <select
                  value={difficultyMix}
                  onChange={(e) => setDifficultyMix(e.target.value as 'mixed' | DifficultyLevel)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="mixed">Campuran (Mudah, Sedang, Sulit)</option>
                  <option value="mudah">Mudah</option>
                  <option value="sedang">Sedang</option>
                  <option value="sulit">Sulit</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Jenis Gambar AI
                  </label>
                  <select
                    value={visualPreference}
                    onChange={(e) => setVisualPreference(e.target.value as VisualStyle)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    {VISUAL_STYLE_LABELS.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Rasio
                  </label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as '16:9' | '4:3' | '1:1')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs"
                  >
                    <option value="16:9">16:9</option>
                    <option value="4:3">4:3</option>
                    <option value="1:1">1:1</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {deliveryMode === 'cbt'
                    ? 'Jenis Soal Mode CBT (Hanya Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan — mendukung soal bergambar)'
                    : 'Jenis Soal Mode Non-CBT (Termasuk Isian Singkat, Uraian, Benar/Salah, serta seluruh PG)'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleTypeChoices.map((qt) => {
                  const checked = activeSelectedTypes.includes(qt.key);
                  return (
                    <label
                      key={qt.key}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleType(qt.key)}
                      />
                      <span>{qt.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedNotes((prev) => !prev)}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                {showAdvancedNotes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                <span>{showAdvancedNotes ? 'Sembunyikan catatan materi tambahan' : 'Tambah ringkasan / konteks materi khusus (opsional)'}</span>
              </button>
              {showAdvancedNotes && (
                <textarea
                  rows={3}
                  value={extraMaterialNotes}
                  onChange={(e) => setExtraMaterialNotes(e.target.value)}
                  placeholder="Tempelkan poin materi, rumus, data grafik/tabel yang ingin dijadikan soal, atau instruksi khusus untuk AI..."
                  className="mt-2 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Setiap hasil draf dapat ditinjau, diedit, dibuat ulang gambar/soalnya, lalu disimpan satu per satu atau sekaligus ke Bank Soal.
              </p>
              <button
                type="submit"
                disabled={generatingPackage}
                className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
              >
                {generatingPackage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {generatingPackage
                    ? `Menyusun ${questionCount} Soal (${imageQuestionCount} Bergambar)...`
                    : `Generate ${questionCount} Soal (${imageQuestionCount} Bergambar) · ${deliveryMode === 'cbt' ? 'Mode CBT' : 'Non-CBT'}`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>

      {drafts.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                Editor Tinjauan Hasil Generate ({drafts.length} Soal)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {imageDraftCount} soal bergambar · {validDraftCount}/{drafts.length} lolos validasi ·{' '}
                {generatedContext?.deliveryMode === 'cbt' ? 'Target Mode CBT' : 'Target Mode Non-CBT'}
                {generationBanner ? ` · ${generationBanner}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setSelectedDraftIds((prev) =>
                    prev.length === drafts.length ? [] : drafts.map((d) => d.draftId),
                  )
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {selectedDraftIds.length === drafts.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
              </button>
              {selectedDraftIds.length > 0 && selectedDraftIds.length < drafts.length && (
                <button
                  type="button"
                  disabled={savingBulk}
                  onClick={() => handleSaveBulkDrafts(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Terpilih ({selectedDraftIds.length})</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingBulk}
                onClick={() => handleSaveBulkDrafts(false)}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savingBulk ? 'Menyimpan...' : `Simpan Semua (${drafts.length} Soal)`}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrafts([]);
                  setSelectedDraftIds([]);
                  setSettingsCollapsed(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                Kosongkan Draf
              </button>
            </div>
          </div>

          <div className="space-y-5">
            {drafts.map((draft, idx) => {
              const isBusy = busyDraftId === draft.draftId;
              const isSelected = selectedDraftIds.includes(draft.draftId);
              const allowedDraftTypes =
                draft.targetMode === 'cbt'
                  ? TYPE_OPTIONS_META.filter((t) => t.cbtSupported)
                  : TYPE_OPTIONS_META;
              const expExpanded = Boolean(expandedExplanationIds[draft.draftId]);

              return (
                <div
                  key={draft.draftId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-3">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900 dark:text-white">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() =>
                            setSelectedDraftIds((prev) =>
                              prev.includes(draft.draftId)
                                ? prev.filter((id) => id !== draft.draftId)
                                : [...prev, draft.draftId],
                            )
                          }
                        />
                        <span>Draf #{idx + 1}</span>
                      </label>
                      <select
                        value={draft.type}
                        onChange={(e) =>
                          updateDraft(draft.draftId, (prev) =>
                            convertDraftType(prev, e.target.value as QuestionType),
                          )
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold"
                      >
                        {allowedDraftTypes.map((qt) => (
                          <option key={qt.key} value={qt.key}>
                            {qt.title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={draft.difficulty}
                        onChange={(e) =>
                          updateDraft(draft.draftId, (prev) => ({
                            ...prev,
                            difficulty: e.target.value as DifficultyLevel,
                          }))
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                      >
                        <option value="mudah">Mudah</option>
                        <option value="sedang">Sedang</option>
                        <option value="sulit">Sulit</option>
                      </select>
                      <span className="text-slate-500">
                        {draft.targetMode === 'cbt' ? 'Siap Mode CBT' : 'Mode Non-CBT'}
                      </span>
                      {draft.validation.valid ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tervalidasi</span>
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400 font-medium flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{draft.validation.issues[0] || 'Perlu tinjauan'}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRegenerateSingleDraft(draft)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium flex items-center gap-1 disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        <span>Buat Ulang Soal</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSaveSingleDraft(draft)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Simpan Soal Ini</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDrafts((prev) => prev.filter((item) => item.draftId !== draft.draftId));
                          setSelectedDraftIds((prev) => prev.filter((id) => id !== draft.draftId));
                        }}
                        className="px-2 py-1.5 text-rose-600 hover:underline flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>

                  {/* Embedded Image / Illustration Section */}
                  {draft.hasImage ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className="lg:col-span-5">
                          <QuestionImageViewer
                            imageUrl={draft.imageUrl}
                            imageCaption={draft.imageCaption}
                            alt={`Ilustrasi draf soal ${idx + 1}`}
                            compact
                          />
                        </div>
                        <div className="lg:col-span-7 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                              <span>Gambar Terintegrasi dalam Soal</span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  hasImage: false,
                                  imageUrl: undefined,
                                  imageCaption: undefined,
                                }))
                              }
                              className="text-xs text-rose-600 hover:underline"
                            >
                              Lepas Gambar
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <input
                              type="text"
                              value={draft.imagePrompt || ''}
                              onChange={(e) =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  imagePrompt: e.target.value,
                                }))
                              }
                              placeholder="Deskripsi visual untuk generate ulang gambar AI..."
                              className="sm:col-span-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                            />
                            <select
                              value={draft.visualType || 'diagram'}
                              onChange={(e) =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  visualType: e.target.value as QuestionVisualStyle,
                                }))
                              }
                              className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                            >
                              {VISUAL_STYLE_LABELS.filter((v) => v.value !== 'auto').map((v) => (
                                <option key={v.value} value={v.value}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={draft.aspectRatio || '16:9'}
                              onChange={(e) =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  aspectRatio: e.target.value as '16:9' | '4:3' | '1:1',
                                }))
                              }
                              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                            >
                              <option value="16:9">16:9</option>
                              <option value="4:3">4:3</option>
                              <option value="1:1">1:1</option>
                            </select>
                          </div>

                          <input
                            type="text"
                            value={draft.imageCaption || ''}
                            onChange={(e) =>
                              updateDraft(draft.draftId, (prev) => ({
                                ...prev,
                                imageCaption: e.target.value,
                              }))
                            }
                            placeholder="Keterangan gambar (ditampilkan ke siswa tanpa membocorkan jawaban)..."
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRegenerateDraftImage(draft)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                              <span>Buat Ulang Gambar AI</span>
                            </button>
                            <input
                              ref={(el) => {
                                uploadInputRefs.current[draft.draftId] = el;
                              }}
                              type="file"
                              accept=".png,.jpg,.jpeg,.webp,.svg"
                              className="hidden"
                              onChange={(e) => handleUploadDraftImage(draft, e.target.files?.[0])}
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => uploadInputRefs.current[draft.draftId]?.click()}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Ganti / Unggah Gambar</span>
                            </button>
                            {selectedMaterial?.illustrationUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(draft.draftId, (prev) => ({
                                    ...prev,
                                    hasImage: true,
                                    imageUrl: selectedMaterial.illustrationUrl,
                                    imageCaption:
                                      selectedMaterial.illustrationCaption || selectedMaterial.title,
                                    imageMethod: 'material',
                                  }))
                                }
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                              >
                                Pakai Gambar Materi
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      <span>Soal berbasis teks (tanpa gambar). Ingin menjadikannya soal berbasis gambar?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRegenerateSingleDraft(draft, true)}
                          className="px-3 py-1 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Buat Soal + Gambar (AI)</span>
                        </button>
                        <input
                          ref={(el) => {
                            uploadInputRefs.current[draft.draftId] = el;
                          }}
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,.svg"
                          className="hidden"
                          onChange={(e) => handleUploadDraftImage(draft, e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => uploadInputRefs.current[draft.draftId]?.click()}
                          className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium flex items-center gap-1"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Unggah Gambar</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Question Prompt */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Teks Pertanyaan
                    </label>
                    <textarea
                      rows={2}
                      value={draft.prompt}
                      onChange={(e) =>
                        updateDraft(draft.draftId, (prev) => ({ ...prev, prompt: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>

                  {/* Type-specific options & answer key */}
                  {(draft.type === 'pg' || draft.type === 'pg_kompleks') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          {draft.type === 'pg'
                            ? 'Opsi Jawaban (pilih 1 kunci benar)'
                            : 'Opsi Jawaban PG Kompleks (centang semua jawaban benar)'}
                        </span>
                        <span className="text-xs font-mono-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          Kunci: {draft.correctAnswer}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {draft.options.map((opt, oIdx) => {
                          const selectedKeys = new Set(
                            draft.correctAnswer.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
                          );
                          const isKey =
                            draft.type === 'pg'
                              ? draft.correctAnswer.toUpperCase() === opt.label.toUpperCase()
                              : selectedKeys.has(opt.label.toUpperCase());
                          return (
                            <div
                              key={opt.label + oIdx}
                              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${
                                isKey
                                  ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/25'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                              }`}
                            >
                              <input
                                type={draft.type === 'pg' ? 'radio' : 'checkbox'}
                                name={`key_${draft.draftId}`}
                                checked={isKey}
                                onChange={() =>
                                  updateDraft(draft.draftId, (prev) => {
                                    if (prev.type === 'pg') {
                                      return {
                                        ...prev,
                                        correctAnswer: opt.label,
                                        options: prev.options.map((o) => ({
                                          ...o,
                                          isCorrect: o.label === opt.label,
                                        })),
                                      };
                                    }
                                    const nextSet = new Set(
                                      prev.correctAnswer
                                        .split(',')
                                        .map((s) => s.trim().toUpperCase())
                                        .filter(Boolean),
                                    );
                                    if (nextSet.has(opt.label.toUpperCase())) {
                                      if (nextSet.size > 1) nextSet.delete(opt.label.toUpperCase());
                                    } else {
                                      nextSet.add(opt.label.toUpperCase());
                                    }
                                    const nextAns = Array.from(nextSet).sort().join(',');
                                    return {
                                      ...prev,
                                      correctAnswer: nextAns,
                                      options: prev.options.map((o) => ({
                                        ...o,
                                        isCorrect: nextSet.has(o.label.toUpperCase()),
                                      })),
                                    };
                                  })
                                }
                              />
                              <span className="text-xs font-bold w-4">{opt.label}.</span>
                              <input
                                type="text"
                                value={opt.text}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, (prev) => ({
                                    ...prev,
                                    options: prev.options.map((o, i) =>
                                      i === oIdx ? { ...o, text: e.target.value } : o,
                                    ),
                                  }))
                                }
                                className="flex-1 bg-transparent text-xs focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {draft.type === 'menjodohkan' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Pasangan PG Menghubungkan
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(draft.draftId, (prev) => {
                              const nextLabel = String.fromCharCode(65 + prev.options.length);
                              const colCount = Math.max(1, (prev.matchColumns?.length || 2) - 1);
                              const emptyTargets = Array.from({ length: colCount }, () => '');
                              const nextOpts = [
                                ...prev.options,
                                {
                                  label: nextLabel,
                                  text: '',
                                  matchTarget: '',
                                  matchTargets: emptyTargets,
                                  isCorrect: true,
                                },
                              ];
                              return {
                                ...prev,
                                options: nextOpts,
                                correctAnswer: buildMatchingAnswerString(nextOpts),
                              };
                            })
                          }
                          className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Pasangan</span>
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {draft.options.map((opt, oIdx) => {
                          const targetVal = opt.matchTargets?.[0] ?? opt.matchTarget ?? '';
                          return (
                            <div key={opt.label + oIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={opt.text}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, (prev) => {
                                    const nextOpts = prev.options.map((o, i) =>
                                      i === oIdx ? { ...o, text: e.target.value } : o,
                                    );
                                    return {
                                      ...prev,
                                      options: nextOpts,
                                      correctAnswer: buildMatchingAnswerString(nextOpts),
                                    };
                                  })
                                }
                                placeholder={`Pernyataan ${opt.label}`}
                                className="sm:col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={targetVal}
                                onChange={(e) =>
                                  updateDraft(draft.draftId, (prev) => {
                                    const nextOpts = prev.options.map((o, i) =>
                                      i === oIdx
                                        ? {
                                            ...o,
                                            matchTarget: e.target.value,
                                            matchTargets: [e.target.value, ...(o.matchTargets?.slice(1) || [])],
                                          }
                                        : o,
                                    );
                                    return {
                                      ...prev,
                                      options: nextOpts,
                                      correctAnswer: buildMatchingAnswerString(nextOpts),
                                    };
                                  })
                                }
                                placeholder={`Pasangan ${opt.label}`}
                                className="sm:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={draft.options.length <= 2}
                                onClick={() =>
                                  updateDraft(draft.draftId, (prev) => {
                                    const nextOpts = prev.options
                                      .filter((_, i) => i !== oIdx)
                                      .map((o, idx2) => ({ ...o, label: String.fromCharCode(65 + idx2) }));
                                    return {
                                      ...prev,
                                      options: nextOpts,
                                      correctAnswer: buildMatchingAnswerString(nextOpts),
                                    };
                                  })
                                }
                                className="sm:col-span-1 text-xs text-rose-600 hover:underline disabled:opacity-30"
                              >
                                Hapus
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {draft.type === 'benar_salah' && (
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Kunci Jawaban:</span>
                      {(['Benar', 'Salah'] as const).map((val) => (
                        <label key={val} className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                          <input
                            type="radio"
                            name={`bs_${draft.draftId}`}
                            checked={draft.correctAnswer.toLowerCase() === val.toLowerCase()}
                            onChange={() =>
                              updateDraft(draft.draftId, (prev) => ({
                                ...prev,
                                correctAnswer: val,
                                options: [
                                  { label: 'Benar', text: 'Pernyataan benar', isCorrect: val === 'Benar' },
                                  { label: 'Salah', text: 'Pernyataan salah', isCorrect: val === 'Salah' },
                                ],
                              }))
                            }
                          />
                          <span>{val}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {(draft.type === 'isian_singkat' || draft.type === 'uraian') && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                      <div className={draft.type === 'uraian' ? 'md:col-span-8' : 'md:col-span-12'}>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          {draft.type === 'isian_singkat' ? 'Kunci Jawaban Singkat' : 'Kunci / Rubrik Jawaban Uraian'}
                        </label>
                        <input
                          type="text"
                          value={draft.correctAnswer}
                          onChange={(e) =>
                            updateDraft(draft.draftId, (prev) => ({ ...prev, correctAnswer: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                        />
                      </div>
                      {draft.type === 'uraian' && (
                        <>
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Tinggi Baris
                            </label>
                            <input
                              type="number"
                              min={2}
                              max={12}
                              value={draft.essayConfig?.expectedRows || 4}
                              onChange={(e) =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  essayConfig: {
                                    ...prev.essayConfig,
                                    expectedRows: Math.max(2, Math.min(12, Number(e.target.value) || 4)),
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Format
                            </label>
                            <select
                              value={draft.essayConfig?.answerFormat || 'teks'}
                              onChange={(e) =>
                                updateDraft(draft.draftId, (prev) => ({
                                  ...prev,
                                  essayConfig: {
                                    expectedRows: prev.essayConfig?.expectedRows || 4,
                                    ...prev.essayConfig,
                                    answerFormat: e.target.value as 'teks' | 'langkah' | 'poin',
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                            >
                              <option value="teks">Paragraf</option>
                              <option value="langkah">Langkah</option>
                              <option value="poin">Poin</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Explanation toggle */}
                  <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedExplanationIds((prev) => ({
                          ...prev,
                          [draft.draftId]: !prev[draft.draftId],
                        }))
                      }
                      className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 flex items-center gap-1"
                    >
                      {expExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{expExpanded ? 'Tutup Pembahasan & Tips' : 'Lihat & Edit Pembahasan + Tips'}</span>
                    </button>
                    {expExpanded && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-2">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Alasan Jawaban Benar</label>
                          <textarea
                            rows={2}
                            value={draft.explanation.reasonCorrect}
                            onChange={(e) =>
                              updateDraft(draft.draftId, (prev) => ({
                                ...prev,
                                explanation: { ...prev.explanation, reasonCorrect: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Tips Mudah Mengingat</label>
                          <textarea
                            rows={2}
                            value={draft.explanation.easyTip}
                            onChange={(e) =>
                              updateDraft(draft.draftId, (prev) => ({
                                ...prev,
                                explanation: { ...prev.explanation, easyTip: e.target.value },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
