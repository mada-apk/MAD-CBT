import React, { useEffect, useState } from 'react';
import { Calendar, Download, Edit3, Printer, RefreshCw, Search, ShieldAlert, CheckCircle2, Clock, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { exportExamCardsPdf } from '../../lib/pdfExport.ts';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  examAppliesToClass,
  isQuestionTypeAllowedInMode,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type DeliveryMode,
  type QuestionType,
} from '../../types/cbt.ts';
import type { TeacherWorkspaceData } from './TeacherDataModules.tsx';
import { useToast } from '../Toast.tsx';

const EXAM_QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  pg: 'PG Biasa (A–D)',
  pg_kompleks: 'PG Kompleks',
  menjodohkan: 'PG Menghubungkan (Menjodohkan)',
  benar_salah: 'Benar / Salah',
  isian_singkat: 'Isian Singkat',
  uraian: 'Uraian',
};

function formatTargetClassLabel(
  exam: { classId: string; targetClassIds?: string[] },
  classes: TeacherWorkspaceData['classes'],
): string {
  const multi = Array.isArray(exam.targetClassIds) ? exam.targetClassIds.filter(Boolean) : [];
  if (multi.length > 0) {
    return multi.map((id) => classes.find((c) => c.id === id)?.name || id).join(', ');
  }
  if (!exam.classId) return 'Semua Kelas';
  return classes.find((c) => c.id === exam.classId)?.name || exam.classId;
}

export function ExamSchedulerManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(data.subjects[0]?.id || '');
  // Empty classScope = Semua Kelas; 'multi' uses targetClassIds array; otherwise single classId
  const [classScope, setClassScope] = useState<string>('');
  const [targetClassIds, setTargetClassIds] = useState<string[]>([]);
  const [chapterFilter, setChapterFilter] = useState('');
  const [examMode, setExamMode] = useState<DeliveryMode>('cbt');
  const [cbtTypes, setCbtTypes] = useState<QuestionType[]>(() =>
    sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt),
  );
  const [nonCbtTypes, setNonCbtTypes] = useState<QuestionType[]>(() =>
    sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt),
  );
  const [questionCount, setQuestionCount] = useState(5);
  const [durationPreset, setDurationPreset] = useState<string>('45');
  const [customMinutes, setCustomMinutes] = useState(25);
  const [passingGrade, setPassingGrade] = useState(data.settings.defaultPassingGrade || 75);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [showResultToStudent, setShowResultToStudent] = useState(true);
  const [accessCode, setAccessCode] = useState('');

  // Inline edit state for existing exams
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editClassScope, setEditClassScope] = useState('');
  const [editTargetClassIds, setEditTargetClassIds] = useState<string[]>([]);
  const [editDurationMinutes, setEditDurationMinutes] = useState(30);
  const [editPassingGrade, setEditPassingGrade] = useState(75);
  const [editMaxAttempts, setEditMaxAttempts] = useState(1);
  const [editAccessCode, setEditAccessCode] = useState('');
  const [editShowResult, setEditShowResult] = useState(true);
  const [editIsActive, setEditIsActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setCbtTypes(sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt));
    setNonCbtTypes(sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt));
  }, [data.settings.questionTypesByMode]);

  const activeAllowedTypes = examMode === 'cbt' ? cbtTypes : nonCbtTypes;
  const activeAllowedSet = new Set<QuestionType>(activeAllowedTypes);

  const eligibleQuestionsCount = data.questions.filter((q) => {
    if (!q.isApproved) return false;
    if (subjectId && q.subjectId !== subjectId) return false;
    if (chapterFilter.trim() && q.chapter !== chapterFilter.trim()) return false;
    if (examMode === 'cbt' && !isQuestionTypeAllowedInMode(q.type, 'cbt')) return false;
    return activeAllowedSet.has(q.type);
  }).length;

  const targetStudentsCount = data.students.filter((s) =>
    examAppliesToClass(
      classScope === 'multi'
        ? { classId: '', targetClassIds }
        : { classId: classScope, targetClassIds: undefined },
      s.classId,
    ),
  ).length;

  function toggleMultiClass(targetId: string, list: string[], setter: (next: string[]) => void) {
    if (list.includes(targetId)) {
      setter(list.filter((id) => id !== targetId));
    } else {
      setter([...list, targetId]);
    }
  }

  function toggleModeQuestionType(targetMode: DeliveryMode, qType: QuestionType) {
    if (targetMode === 'cbt') {
      setCbtTypes((prev) => {
        if (prev.includes(qType)) {
          if (prev.length <= 1) {
            pushToast('Minimal 1 jenis soal harus aktif pada Mode CBT.', 'info');
            return prev;
          }
          return prev.filter((t) => t !== qType);
        }
        return sanitizeCbtQuestionTypes([...prev, qType]);
      });
      return;
    }
    setNonCbtTypes((prev) => {
      if (prev.includes(qType)) {
        if (prev.length <= 1) {
          pushToast('Minimal 1 jenis soal harus aktif pada Mode Non-CBT.', 'info');
          return prev;
        }
        return prev.filter((t) => t !== qType);
      }
      return sanitizeNonCbtQuestionTypes([...prev, qType]);
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (classScope === 'multi' && targetClassIds.length === 0) {
      pushToast('Pilih minimal 1 kelas target atau ubah ke Semua Kelas.', 'error');
      return;
    }
    const durationMinutes = durationPreset === 'custom' ? customMinutes : Number(durationPreset);
    const allowedQuestionTypes = examMode === 'cbt' ? sanitizeCbtQuestionTypes(cbtTypes) : sanitizeNonCbtQuestionTypes(nonCbtTypes);
    try {
      await apiFetch('/api/exams', {
        method: 'POST',
        body: JSON.stringify({
          title,
          subjectId,
          classId: classScope === 'multi' ? '' : classScope,
          targetClassIds: classScope === 'multi' ? targetClassIds : [],
          chapterFilter,
          examMode,
          allowedQuestionTypes,
          questionCount,
          durationMinutes,
          passingGrade,
          maxAttempts,
          shuffleQuestions,
          shuffleOptions,
          showResultToStudent,
          accessCode,
          isActive: true,
        }),
      });
      setTitle('');
      setAccessCode('');
      pushToast(
        examMode === 'cbt'
          ? 'Ujian Mode CBT berhasil dibuat dan langsung tampil ke siswa target.'
          : 'Asesmen Mode Non-CBT berhasil dibuat dan langsung tampil ke siswa target.',
        'success',
      );
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat ujian.', 'error');
    }
  }

  function startEditExam(ex: TeacherWorkspaceData['exams'][number]) {
    setEditingExamId(ex.id);
    setEditTitle(ex.title);
    const multi = Array.isArray(ex.targetClassIds) ? ex.targetClassIds.filter(Boolean) : [];
    if (multi.length > 1) {
      setEditClassScope('multi');
      setEditTargetClassIds(multi);
    } else if (multi.length === 1) {
      setEditClassScope(multi[0]!);
      setEditTargetClassIds([]);
    } else {
      setEditClassScope(ex.classId || '');
      setEditTargetClassIds([]);
    }
    setEditDurationMinutes(ex.durationMinutes);
    setEditPassingGrade(ex.passingGrade);
    setEditMaxAttempts(ex.maxAttempts);
    setEditAccessCode(ex.accessCode || '');
    setEditShowResult(ex.showResultToStudent);
    setEditIsActive(ex.isActive);
  }

  async function handleSaveEditExam(examId: string) {
    if (!editTitle.trim()) {
      pushToast('Nama ujian wajib diisi.', 'error');
      return;
    }
    if (editClassScope === 'multi' && editTargetClassIds.length === 0) {
      pushToast('Pilih minimal 1 kelas target atau pilih Semua Kelas.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await apiFetch(`/api/exams/${examId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editTitle.trim(),
          classId: editClassScope === 'multi' ? '' : editClassScope,
          targetClassIds: editClassScope === 'multi' ? editTargetClassIds : [],
          durationMinutes: editDurationMinutes,
          passingGrade: editPassingGrade,
          maxAttempts: editMaxAttempts,
          accessCode: editAccessCode.trim(),
          showResultToStudent: editShowResult,
          isActive: editIsActive,
        }),
      });
      setEditingExamId(null);
      pushToast('Jadwal & target kelas ujian berhasil diperbarui.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan perubahan ujian.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">
              {examMode === 'cbt' ? 'Buat & Jadwalkan Ujian Mode CBT' : 'Buat & Jadwalkan Asesmen Mode Non-CBT'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {examMode === 'cbt'
                ? 'Mode CBT hanya menampilkan dan mengizinkan Pilihan Ganda Biasa, PG Kompleks, dan Menjodohkan.'
                : 'Mode Non-CBT mendukung seluruh jenis soal termasuk Benar/Salah, Isian Singkat, dan Uraian.'}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setExamMode('cbt')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                examMode === 'cbt'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Mode CBT
            </button>
            <button
              type="button"
              onClick={() => setExamMode('non_cbt')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                examMode === 'non_cbt'
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Mode Non-CBT
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {examMode === 'cbt'
                ? 'Jenis Soal Diizinkan untuk Ujian Mode CBT'
                : 'Jenis Soal Diizinkan untuk Asesmen Mode Non-CBT'}
            </p>
            <span className="text-xs font-mono-nums text-slate-600 dark:text-slate-400">
              Soal tersedia di bank sesuai filter: <strong className="text-blue-600 dark:text-blue-400">{eligibleQuestionsCount} butir</strong>
            </span>
          </div>

          {examMode === 'cbt' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {CBT_ALLOWED_QUESTION_TYPES.map((qType) => {
                const checked = cbtTypes.includes(qType);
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
                      onChange={() => toggleModeQuestionType('cbt', qType)}
                    />
                    <span>{EXAM_QUESTION_TYPE_LABELS[qType]}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {NON_CBT_ALLOWED_QUESTION_TYPES.map((qType) => {
                const checked = nonCbtTypes.includes(qType);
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
                      onChange={() => toggleModeQuestionType('non_cbt', qType)}
                    />
                    <span>{EXAM_QUESTION_TYPE_LABELS[qType]}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Nama Ujian</label>
            <input
              type="text"
              required
              placeholder={examMode === 'cbt' ? 'Nama Ujian CBT (mis. PTS Matematika Bab 1)' : 'Nama Asesmen Non-CBT (mis. Tugas Uraian Bab 1)'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Mata Pelajaran</label>
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              Target Kelas ({targetStudentsCount} siswa akan melihat ujian)
            </label>
            <select
              value={classScope}
              onChange={(e) => setClassScope(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="">Semua Kelas ({data.students.length} siswa)</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              {data.classes.length > 1 && (
                <option value="multi">Pilih Beberapa Kelas Sekaligus...</option>
              )}
            </select>
          </div>
          {classScope === 'multi' && (
            <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Centang kelas yang berhak melihat &amp; mengerjakan ujian ini:
              </p>
              <div className="flex flex-wrap gap-2">
                {data.classes.map((c) => {
                  const picked = targetClassIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        picked
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        onChange={() => toggleMultiClass(c.id, targetClassIds, setTargetClassIds)}
                      />
                      <span>{c.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Filter Bab (opsional)</label>
            <input
              type="text"
              placeholder="Kosongkan untuk semua bab"
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Jumlah Soal</label>
              <input
                type="number"
                min={1}
                max={100}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mono-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">KKM / Passing Grade</label>
              <input
                type="number"
                min={0}
                max={100}
                value={passingGrade}
                onChange={(e) => setPassingGrade(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mono-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Timer Ujian</label>
              <select value={durationPreset} onChange={(e) => setDurationPreset(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm">
                <option value="0">Tanpa timer</option>
                <option value="15">15 menit</option>
                <option value="30">30 menit</option>
                <option value="45">45 menit</option>
                <option value="60">60 menit</option>
                <option value="90">90 menit</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            {durationPreset === 'custom' ? (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Durasi (menit)</label>
                <input
                  type="number"
                  min={1}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mono-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Maks. Percobaan</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-mono-nums"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700 dark:text-slate-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
            <span>Acak urutan soal</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
            <span>Acak pilihan jawaban</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={showResultToStudent} onChange={(e) => setShowResultToStudent(e.target.checked)} />
            <span>Tampilkan nilai langsung ke peserta setelah selesai</span>
          </label>
          <input
            type="text"
            placeholder="Kode akses (opsional)"
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
        </div>

        <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          {examMode === 'cbt' ? 'Buat & Aktifkan Jadwal Ujian CBT' : 'Buat & Aktifkan Jadwal Asesmen Non-CBT'}
        </button>
      </form>

      <div className="space-y-3">
        {data.exams.map((ex) => {
          const subj = data.subjects.find((s) => s.id === ex.subjectId);
          const modeLabel = ex.examMode === 'non_cbt' ? 'Mode Non-CBT' : 'Mode CBT';
          const resolvedAllowed =
            ex.examMode === 'non_cbt'
              ? sanitizeNonCbtQuestionTypes(ex.allowedQuestionTypes)
              : sanitizeCbtQuestionTypes(ex.allowedQuestionTypes);
          const classLabel = formatTargetClassLabel(ex, data.classes);
          const matchedStudents = data.students.filter((s) => examAppliesToClass(ex, s.classId)).length;
          const isEditing = editingExamId === ex.id;

          return (
            <div key={ex.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    <span className={ex.examMode === 'non_cbt' ? 'font-semibold text-amber-700 dark:text-amber-400' : 'font-semibold text-blue-700 dark:text-blue-400'}>
                      {modeLabel}
                    </span>
                    {' · '}
                    <span className={ex.isActive ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-rose-600 dark:text-rose-400'}>
                      {ex.isActive ? 'Aktif (Tampil di siswa)' : 'Nonaktif (Disembunyikan dari siswa)'}
                    </span>
                    {' · '}
                    {subj?.name || '-'} · {ex.questionCount} soal · {ex.durationMinutes === 0 ? 'Tanpa timer' : `${ex.durationMinutes} menit`} · KKM {ex.passingGrade}
                  </p>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span>{ex.title}</span>
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      Target: {classLabel} ({matchedStudents} siswa)
                    </span>
                    <span>·</span>
                    <span>Jenis soal: {resolvedAllowed.map((t) => EXAM_QUESTION_TYPE_LABELS[t]).join(' · ')}</span>
                  </p>
                  {ex.accessCode && (
                    <p className="text-xs text-slate-500">
                      Kode Akses: <span className="font-mono-nums font-semibold">{ex.accessCode}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/exams/${ex.id}`, { method: 'PUT', body: JSON.stringify({ isActive: !ex.isActive }) });
                        pushToast(
                          !ex.isActive
                            ? `Ujian "${ex.title}" kini aktif dan muncul di akun siswa (${classLabel}).`
                            : `Ujian "${ex.title}" dinonaktifkan dan disembunyikan dari siswa.`,
                          !ex.isActive ? 'success' : 'info',
                        );
                        onRefresh();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Gagal mengubah status ujian.', 'error');
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                      ex.isActive
                        ? 'border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {ex.isActive ? 'Nonaktifkan' : 'Aktifkan untuk Siswa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingExamId(null) : startEditExam(ex))}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditing ? 'Tutup Edit' : 'Edit Target / Jadwal'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/exams/${ex.id}`, { method: 'DELETE' });
                        onRefresh();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Gagal menghapus ujian.', 'error');
                      }
                    }}
                    className="text-rose-600 hover:underline px-1.5"
                  >
                    Hapus
                  </button>
                </div>
              </div>

              {isEditing && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-1">Nama Ujian</label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Target Kelas</label>
                      <select
                        value={editClassScope}
                        onChange={(e) => setEditClassScope(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Semua Kelas ({data.students.length} siswa)</option>
                        {data.classes.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                        {data.classes.length > 1 && <option value="multi">Pilih Beberapa Kelas...</option>}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Kode Akses (opsional)</label>
                      <input
                        type="text"
                        value={editAccessCode}
                        onChange={(e) => setEditAccessCode(e.target.value)}
                        placeholder="Kosongkan jika tanpa kode"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  {editClassScope === 'multi' && (
                    <div className="flex flex-wrap gap-2">
                      {data.classes.map((c) => {
                        const picked = editTargetClassIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className={`flex items-center gap-2 px-3 py-1 rounded-lg border text-xs cursor-pointer ${
                              picked
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 font-semibold'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={picked}
                              onChange={() => toggleMultiClass(c.id, editTargetClassIds, setEditTargetClassIds)}
                            />
                            <span>{c.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Durasi (menit, 0 = tanpa timer)</label>
                      <input
                        type="number"
                        min={0}
                        value={editDurationMinutes}
                        onChange={(e) => setEditDurationMinutes(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">KKM</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editPassingGrade}
                        onChange={(e) => setEditPassingGrade(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Maks. Percobaan</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={editMaxAttempts}
                        onChange={(e) => setEditMaxAttempts(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-nums"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={editIsActive} onChange={(e) => setEditIsActive(e.target.checked)} />
                        <span>Aktif (Tampil ke siswa)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={editShowResult} onChange={(e) => setEditShowResult(e.target.checked)} />
                        <span>Tampilkan nilai langsung</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingExamId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => handleSaveEditExam(ex.id)}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface GeneratedCardItem {
  id: string;
  participantNumber: string;
  templateStyle: 'modern' | 'minimalis' | 'colorful' | 'formal';
  cardSize: 'standard' | 'compact';
  qrDataUrl: string;
  student: {
    id: string;
    studentCode: string;
    displayPin?: string;
    nis: string;
    nisn: string;
    fullName: string;
    avatarUrl: string;
  };
  className: string;
  examTitle: string;
  examSchedule: string;
}

export function CardsGeneratorManager({ data }: { data: TeacherWorkspaceData }) {
  const { pushToast } = useToast();
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [studentId, setStudentId] = useState('');
  const [examId, setExamId] = useState(data.exams[0]?.id || '');
  const [templateStyle, setTemplateStyle] = useState<'modern' | 'minimalis' | 'colorful' | 'formal'>('modern');
  const [cardSize, setCardSize] = useState<'standard' | 'compact'>('standard');
  const [showPinOnCard, setShowPinOnCard] = useState(true);
  const [cards, setCards] = useState<GeneratedCardItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const classStudents = data.students.filter((s) => !classId || s.classId === classId);

  async function handleGenerate(overrideStudentId?: string) {
    const targetStuId = overrideStudentId !== undefined ? overrideStudentId : studentId;
    setLoading(true);
    try {
      const res = await apiFetch<{ cards: GeneratedCardItem[] }>('/api/cards/generate', {
        method: 'POST',
        body: JSON.stringify({
          classId: targetStuId ? undefined : classId,
          studentIds: targetStuId ? [targetStuId] : undefined,
          examId,
          templateStyle,
          cardSize,
        }),
      });
      setCards(res.cards);
      pushToast(`${res.cards.length} kartu peserta ber-QR Code siap diunduh atau dicetak.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat kartu.', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadPdf(targetCards: GeneratedCardItem[], customName?: string) {
    if (targetCards.length === 0) return;
    setDownloadingPdf(true);
    try {
      const clsName = data.classes.find((c) => c.id === classId)?.name || 'semua-kelas';
      const defaultName =
        targetCards.length === 1
          ? `kartu-ujian-${targetCards[0]!.student.studentCode}.pdf`
          : `kartu-ujian-${clsName}.pdf`;
      await exportExamCardsPdf(targetCards, {
        schoolName: data.settings.schoolName,
        showPinOnCard,
        fileName: customName || defaultName,
      });
      pushToast(`File PDF (${targetCards.length} kartu) berhasil diunduh.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat file PDF kartu.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handlePrintBrowser() {
    try {
      window.print();
    } catch {
      pushToast('Browser/pratinjau membatasi dialog cetak langsung. Gunakan tombol "Unduh PDF Kartu".', 'info');
    }
  }

  const styleMap: Record<string, string> = {
    modern: 'border-blue-200 bg-gradient-to-br from-white to-blue-50/70 text-slate-900',
    minimalis: 'border-slate-300 bg-white text-slate-900',
    colorful: 'border-indigo-200 bg-gradient-to-br from-blue-50 via-white to-cyan-50 text-slate-900',
    formal: 'border-slate-700 bg-white text-slate-900',
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Generator Kartu Peserta & Kartu Ujian QR</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih kelas, peserta, ujian, dan desain kartu, lalu unduh langsung sebagai file PDF siap cetak.
            </p>
          </div>
          {cards.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => handleDownloadPdf(cards)}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>{downloadingPdf ? 'Menyiapkan PDF...' : `Unduh PDF (${cards.length} Kartu)`}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintBrowser}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak</span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setStudentId('');
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">Seluruh Kelas</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">Semua Peserta ({classStudents.length})</option>
            {classStudents.map((s) => (
              <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>
            ))}
          </select>
          <select value={examId} onChange={(e) => setExamId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="">Kartu Peserta Umum</option>
            {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
          </select>
          <select value={templateStyle} onChange={(e) => setTemplateStyle(e.target.value as GeneratedCardItem['templateStyle'])} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="modern">Desain Modern</option>
            <option value="minimalis">Desain Minimalis</option>
            <option value="colorful">Desain Colorful Edukatif</option>
            <option value="formal">Desain Formal Sekolah</option>
          </select>
          <select value={cardSize} onChange={(e) => setCardSize(e.target.value as 'standard' | 'compact')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
            <option value="standard">Ukuran Standar (9x5.5 cm)</option>
            <option value="compact">Ukuran Ringkas</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => handleGenerate()}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {loading ? 'Membuat Kartu...' : studentId ? 'Buat 1 Kartu Peserta' : 'Generate Kartu Massal'}
          </button>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showPinOnCard}
              onChange={(e) => setShowPinOnCard(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Tampilkan PIN Login di Kartu</span>
          </label>
        </div>
      </div>

      {cards.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-card-grid">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`rounded-xl border-2 p-4 print-break-inside-avoid ${styleMap[card.templateStyle]} ${card.cardSize === 'compact' ? 'text-xs' : 'text-sm'}`}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-blue-700">{data.settings.schoolName}</p>
                  <p className="text-xs font-semibold text-slate-700">{card.examTitle}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-nums text-[11px] font-semibold text-slate-600">{card.participantNumber}</span>
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => handleDownloadPdf([card], `kartu-${card.student.studentCode}.pdf`)}
                    title="Unduh PDF kartu ini saja"
                    className="no-print px-2 py-1 rounded border border-blue-200 bg-white/80 hover:bg-blue-50 text-blue-700 text-[10px] font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3">
                <div className="flex items-center gap-3">
                  <img
                    src={card.student.avatarUrl || '/src/assets/images/avatar_student_boy_1796529330248.jpg'}
                    alt={card.student.fullName}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                  />
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-slate-900 text-sm">{card.student.fullName}</p>
                    <p className="text-slate-600">Kelas: <span className="font-semibold">{card.className}</span></p>
                    <p className="text-slate-600 font-mono-nums">NIS/NISN: {card.student.nis} / {card.student.nisn}</p>
                    <p className="text-blue-700 font-mono-nums font-bold">
                      Kode Login: {card.student.studentCode}
                      {showPinOnCard && card.student.displayPin ? ` · PIN: ${card.student.displayPin}` : ''}
                    </p>
                    <p className="text-slate-500">Jadwal: {card.examSchedule}</p>
                  </div>
                </div>
                <img src={card.qrDataUrl} alt="QR Kartu Peserta" className="w-20 h-20 rounded border border-slate-200 bg-white p-1 shrink-0" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface MonitoringPayload {
  polledAt: string;
  examTitle: string;
  summary: { registered: number; inProgress: number; submitted: number; notStarted: number };
  participants: Array<{
    studentId: string;
    studentCode: string;
    fullName: string;
    className: string;
    examStatus: string;
    answeredCount: number;
    totalQuestions: number;
    remainingSeconds: number | null;
    lastHeartbeatAt: string | null;
    connectionState: string;
  }>;
}

export function LiveMonitoringPanel({ data }: { data: TeacherWorkspaceData }) {
  const [examId, setExamId] = useState(data.exams[0]?.id || '');
  const [classId, setClassId] = useState('');
  const [search, setSearch] = useState('');
  const [payload, setPayload] = useState<MonitoringPayload | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchMonitor = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (examId) qs.set('examId', examId);
      if (classId) qs.set('classId', classId);
      const res = await apiFetch<MonitoringPayload>(`/api/monitoring?${qs.toString()}`);
      setPayload(res);
    } catch {
      // Errors like 401 session expiry are handled globally by apiFetch
    } finally {
      setLoading(false);
    }
  }, [examId, classId]);

  useEffect(() => {
    fetchMonitor();
    const timer = setInterval(fetchMonitor, 10000); // Polling berkala 10 detik
    return () => clearInterval(timer);
  }, [fetchMonitor]);

  const participants = (payload?.participants || []).filter((p) =>
    !search || `${p.fullName} ${p.studentCode}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">Monitoring Peserta Ujian (Polling Berkala)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Diperbarui otomatis setiap 10 detik · Pembaruan terakhir:{' '}
            <span className="font-mono-nums font-semibold text-slate-700 dark:text-slate-300">
              {payload ? new Date(payload.polledAt).toLocaleTimeString('id-ID') : '-'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={examId} onChange={(e) => setExamId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Ujian Aktif</option>
            {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
          </select>
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Kelas</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="relative">
            <input
              type="search"
              placeholder="Cari peserta..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-7 pr-3 py-1.5 text-xs"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
          </div>
          <button
            onClick={fetchMonitor}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {payload && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500">Peserta Terdaftar</p>
            <p className="text-2xl font-bold font-mono-nums mt-1">{payload.summary.registered}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500">Sedang Mengerjakan</p>
            <p className="text-2xl font-bold font-mono-nums text-blue-600 mt-1">{payload.summary.inProgress}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500">Sudah Mengumpulkan</p>
            <p className="text-2xl font-bold font-mono-nums text-emerald-600 mt-1">{payload.summary.submitted}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-xs text-slate-500">Belum Memulai</p>
            <p className="text-2xl font-bold font-mono-nums text-slate-600 dark:text-slate-400 mt-1">{payload.summary.notStarted}</p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-2.5 pr-3 font-medium">Peserta</th>
              <th className="py-2.5 px-3 font-medium">Kelas</th>
              <th className="py-2.5 px-3 font-medium">Status Ujian</th>
              <th className="py-2.5 px-3 font-medium">Progres Soal</th>
              <th className="py-2.5 px-3 font-medium">Sisa Waktu</th>
              <th className="py-2.5 pl-3 font-medium">Koneksi Terakhir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {participants.map((p) => (
              <tr key={p.studentId}>
                <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                  {p.fullName} <span className="font-mono-nums text-slate-500">({p.studentCode})</span>
                </td>
                <td className="py-2.5 px-3">{p.className}</td>
                <td className="py-2.5 px-3">
                  {p.examStatus === 'submitted' || p.examStatus === 'timed_out' ? (
                    <span className="text-emerald-600 font-semibold flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Selesai</span>
                  ) : p.examStatus === 'in_progress' ? (
                    <span className="text-blue-600 font-semibold flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Mengerjakan</span>
                  ) : (
                    <span className="text-slate-500">Belum Memulai</span>
                  )}
                </td>
                <td className="py-2.5 px-3 font-mono-nums">{p.answeredCount} / {p.totalQuestions} terjawab</td>
                <td className="py-2.5 px-3 font-mono-nums">
                  {p.remainingSeconds !== null ? `${Math.floor(p.remainingSeconds / 60)}m ${p.remainingSeconds % 60}d` : '-'}
                </td>
                <td className="py-2.5 pl-3">
                  {p.connectionState === 'Koneksi tertunda' ? (
                    <span className="text-amber-600 flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" /> {p.connectionState}</span>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-400">{p.connectionState}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
