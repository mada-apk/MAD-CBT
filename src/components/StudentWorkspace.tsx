import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart2,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  HelpCircle,
  Home,
  LogOut,
  Moon,
  PenTool,
  RefreshCw,
  Sun,
  Trophy,
} from 'lucide-react';
import { apiFetch, clearAuthToken, typesetMath } from '../lib/api.ts';
import type { LoggedInStudent, LoggedInUser } from './AuthGate.tsx';
import { LineTrendChart } from './SimpleCharts.tsx';
import { useToast } from './Toast.tsx';
import type { WallpaperConfig } from './WallpaperManager.tsx';
import { QuestionImageViewer } from './QuestionImageViewer.tsx';
import { CbtExamRunner, ExplanationCard, PracticeRunner, type StudentWorkspaceData } from './student/StudentPracticeAndExam.tsx';

type StudentMenu = 'beranda' | 'materi' | 'latihan' | 'pembahasan' | 'simulasi' | 'ujian' | 'hasil' | 'progres';

const STUDENT_MENUS: Array<{ key: StudentMenu; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'beranda', label: 'Beranda', shortLabel: 'Beranda', icon: Home },
  { key: 'materi', label: 'Materi & Pembahasan', shortLabel: 'Materi', icon: BookOpen },
  { key: 'latihan', label: 'Latihan & Pembahasan', shortLabel: 'Latihan', icon: PenTool },
  { key: 'pembahasan', label: 'Pembahasan Soal', shortLabel: 'Pembahasan', icon: HelpCircle },
  { key: 'simulasi', label: 'Simulasi Ujian', shortLabel: 'Simulasi', icon: ClipboardList },
  { key: 'ujian', label: 'Ujian', shortLabel: 'Ujian', icon: Award },
  { key: 'hasil', label: 'Hasil Belajar', shortLabel: 'Hasil', icon: Trophy },
  { key: 'progres', label: 'Progres Saya', shortLabel: 'Progres', icon: BarChart2 },
];

export function StudentWorkspace({
  user,
  student,
  darkMode,
  onToggleDark,
  onWallpaperUpdated,
  onLoggedOut,
}: {
  user: LoggedInUser;
  student?: LoggedInStudent;
  darkMode: boolean;
  onToggleDark: () => void;
  onWallpaperUpdated?: (cfg: WallpaperConfig) => void;
  onLoggedOut: () => void;
}) {
  const { pushToast } = useToast();
  const [menu, setMenu] = useState<StudentMenu>('beranda');
  const [data, setData] = useState<StudentWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);

  // Material & Discussion explorer state
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [pembahasanFilterStatus, setPembahasanFilterStatus] = useState<'all' | 'wrong' | 'correct'>('all');
  const [practicePresetMaterial, setPracticePresetMaterial] = useState<string | undefined>(undefined);
  const [practicePresetMode, setPracticePresetMode] = useState<'belajar' | 'simulasi' | 'remedial'>('belajar');
  const materialContentRef = useRef<HTMLDivElement>(null);
  const pembahasanRef = useRef<HTMLDivElement>(null);

  const loadWorkspace = useCallback(
    async (silent = false) => {
      try {
        const res = await apiFetch<StudentWorkspaceData>('/api/workspace');
        setData(res);
        if (onWallpaperUpdated && res.settings) {
          onWallpaperUpdated({
            wallpaperPreset: res.settings.wallpaperPreset || 'none',
            wallpaperImageUrl: res.settings.wallpaperImageUrl || '',
            wallpaperOpacity: res.settings.wallpaperOpacity ?? 30,
          });
        }
        if (!selectedMaterialId && res.materials.length > 0) {
          setSelectedMaterialId(res.materials[0]!.id);
        }
      } catch (err) {
        if (!silent) {
          pushToast(err instanceof Error ? err.message : 'Gagal memuat ruang belajar.', 'error');
        }
      } finally {
        setLoading(false);
      }
    },
    [onWallpaperUpdated, pushToast, selectedMaterialId],
  );

  useEffect(() => {
    loadWorkspace(false);
  }, [loadWorkspace]);

  // Keep active exam list fresh when switching to Beranda/Ujian or refocusing the tab
  useEffect(() => {
    if (menu === 'ujian' || menu === 'beranda') {
      loadWorkspace(true);
    }
  }, [menu, loadWorkspace]);

  useEffect(() => {
    const onFocus = () => loadWorkspace(true);
    window.addEventListener('focus', onFocus);
    const timer =
      menu === 'ujian' || menu === 'beranda'
        ? setInterval(() => loadWorkspace(true), 20000)
        : null;
    return () => {
      window.removeEventListener('focus', onFocus);
      if (timer) clearInterval(timer);
    };
  }, [menu, loadWorkspace]);

  useEffect(() => {
    if (menu === 'materi') {
      typesetMath(materialContentRef.current);
    }
    if (menu === 'pembahasan') {
      typesetMath(pembahasanRef.current);
    }
  }, [menu, selectedMaterialId, selectedClassId, selectedSubjectId, pembahasanFilterStatus]);

  async function updateProgress(materialId: string, action: 'complete' | 'bookmark' | 'repeat') {
    try {
      await apiFetch('/api/learning-progress', {
        method: 'POST',
        body: JSON.stringify({ materialId, action }),
      });
      if (action === 'complete') pushToast('Hebat! Materi ditandai sudah dipelajari.', 'success');
      if (action === 'bookmark') pushToast('Status simpan materi diperbarui.', 'info');
      if (action === 'repeat') pushToast('Penjelasan diulang — baca perlahan bagian intinya ya!', 'info');
      loadWorkspace();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memperbarui progres belajar.', 'error');
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    clearAuthToken();
    onLoggedOut();
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 flex items-center justify-center">
        <div className="w-full max-w-3xl space-y-4">
          <div className="h-12 w-64 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  const completedCount = data.learningProgress.filter((p) => p.status === 'completed').length;
  const totalMaterials = data.materials.length;
  const learnPct = totalMaterials > 0 ? Math.round((completedCount / totalMaterials) * 100) : 0;
  const studentClassObj = data.classes.find((c) => c.id === student?.classId);
  const studentClass = studentClassObj
    ? `${studentClassObj.name}${studentClassObj.educationLevel ? ` (${studentClassObj.educationLevel})` : ''}`
    : 'Semua Jenjang';

  const filteredMaterials = data.materials.filter(
    (m) =>
      (!selectedClassId || m.classId === selectedClassId) &&
      (!selectedSubjectId || m.subjectId === selectedSubjectId),
  );
  const currentMaterial = filteredMaterials.find((m) => m.id === selectedMaterialId) || filteredMaterials[0];
  const currentMatIndex = currentMaterial ? filteredMaterials.findIndex((m) => m.id === currentMaterial.id) : -1;
  const currentProgress = currentMaterial ? data.learningProgress.find((p) => p.materialId === currentMaterial.id) : undefined;

  const weakRecommendations = data.analytics.filter(
    (a) => a.masteryCategory === 'Perlu Bimbingan' || a.masteryCategory === 'Cukup',
  );

  return (
    <div className="min-h-screen relative z-10 bg-transparent pb-20 md:pb-8">
      {/* Top Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={student?.avatarUrl || '/src/assets/images/avatar_student_boy_1796529330248.jpg'}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {student?.studentCode || ''} · {studentClass}
              </p>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 overflow-x-auto">
            {STUDENT_MENUS.map((m) => (
              <button
                key={m.key}
                onClick={() => setMenu(m.key)}
                title={m.label}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  menu === m.key
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {m.key === 'ujian' && data.exams.length > 0
                  ? `${m.shortLabel} (${data.exams.length})`
                  : m.shortLabel}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onToggleDark}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Ubah mode gelap"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto py-1.5 px-2">
        {STUDENT_MENUS.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.key}
              onClick={() => setMenu(m.key)}
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-lg text-[10px] font-medium min-w-[64px] shrink-0 ${
                menu === m.key ? 'text-blue-600 dark:text-blue-400 font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="whitespace-nowrap">
                {m.key === 'ujian' && data.exams.length > 0
                  ? `${m.shortLabel} (${data.exams.length})`
                  : m.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {menu === 'beranda' && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-2 max-w-xl">
                <p className="text-xs text-cyan-200 font-medium">{data.settings.schoolName} · {studentClass}</p>
                <h1 className="text-2xl sm:text-3xl font-bold">Halo, {user.fullName.split(' ')[0]}! Siap belajar hari ini?</h1>
                <p className="text-sm text-blue-100">
                  Kamu sudah mempelajari {completedCount} dari {totalMaterials} materi. Yuk baca materi dulu sebelum berlatih dan ikut ujian!
                </p>
              </div>
              <div className="bg-white/10 backdrop-blur rounded-xl p-4 min-w-[190px] space-y-2">
                <div className="flex justify-between text-xs">
                  <span>Progres Belajar</span>
                  <span className="font-mono-nums font-bold">{learnPct}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-white/20 overflow-hidden">
                  <div className="h-full bg-cyan-300 rounded-full" style={{ width: `${learnPct}%` }} />
                </div>
                <p className="text-[11px] text-blue-100 font-mono-nums">
                  {data.results.length} ujian selesai
                </p>
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Materi & Pembahasan</h2>
                  {data.materials.slice(0, 3).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        setSelectedMaterialId(m.id);
                        setMenu('materi');
                      }}
                      className="w-full text-left p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 hover:border-blue-500 text-xs"
                    >
                      <p className="font-semibold text-slate-900 dark:text-white">{m.title}</p>
                      <p className="text-slate-500 mt-0.5">{m.chapter}</p>
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setMenu('materi')}
                  className="text-xs font-semibold text-blue-600 hover:underline text-left"
                >
                  Buka semua materi & pembahasan →
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Latihan & Pembahasan</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Kerjakan soal latihan mode belajar dengan pembahasan langsung langkah demi langkah, rumus, dan tips mudah.
                  </p>
                  <p className="text-xs font-mono-nums text-blue-600 font-semibold">
                    {(data.reviewedQuestions || []).length} soal sudah masuk arsip pembahasan
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setPracticePresetMode('belajar');
                      setPracticePresetMaterial(undefined);
                      setMenu('latihan');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                  >
                    Mulai Latihan
                  </button>
                  <button
                    onClick={() => setMenu('pembahasan')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    Arsip Pembahasan
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Ujian Aktif</h2>
                  <button
                    type="button"
                    onClick={() => loadWorkspace(true)}
                    title="Periksa ujian terbaru"
                    className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Cek</span>
                  </button>
                </div>
                {data.exams.length === 0 ? (
                  <div className="space-y-2 py-2">
                    <p className="text-xs text-slate-500">Belum ada ujian aktif untuk kelasmu.</p>
                    {(data.inactiveExams || []).length > 0 && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        Ada {(data.inactiveExams || []).length} jadwal ujian kelasmu yang belum diaktifkan oleh guru.
                      </p>
                    )}
                  </div>
                ) : (
                  data.exams.map((ex) => (
                    <div key={ex.id} className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 text-xs space-y-2">
                      <p className="font-semibold text-slate-900 dark:text-white">{ex.title}</p>
                      <p className="text-slate-500">{ex.questionCount} soal · {ex.durationMinutes === 0 ? 'Tanpa timer' : `${ex.durationMinutes} menit`}</p>
                      <button
                        onClick={() => setMenu('ujian')}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                      >
                        Buka Ujian
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Rekomendasi Belajar</h2>
                {weakRecommendations.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Kerjakan latihan soal atau ujian agar sistem bisa memberi saran materi yang tepat untukmu.
                  </p>
                ) : (
                  weakRecommendations.map((rec) => (
                    <div key={rec.id} className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20 text-xs space-y-2">
                      <p className="font-semibold text-amber-800 dark:text-amber-300">{rec.masteryCategory} ({rec.accuracyPercent}%)</p>
                      <p className="text-slate-700 dark:text-slate-300">{rec.recommendationText}</p>
                      <button
                        onClick={() => {
                          setPracticePresetMode('remedial');
                          setPracticePresetMaterial(rec.materialId);
                          setMenu('latihan');
                        }}
                        className="px-3 py-1 rounded bg-amber-600 text-white font-semibold"
                      >
                        Latihan Remedial
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {menu === 'materi' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <aside className="lg:col-span-4 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h2 className="text-sm font-bold">Pilih Kelas / Jenjang & Mata Pelajaran</h2>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Semua Kelas / Jenjang</option>
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.educationLevel ? ` (${c.educationLevel})` : ''}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Semua Mata Pelajaran</option>
                  {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <div className="space-y-2">
                  {filteredMaterials.map((m) => {
                    const prog = data.learningProgress.find((p) => p.materialId === m.id);
                    const done = prog?.status === 'completed';
                    return (
                      <button
                        key={m.id}
                        onClick={() => setSelectedMaterialId(m.id)}
                        className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                          currentMaterial?.id === m.id
                            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{m.title}</span>
                          {done && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                        </div>
                        <p className="text-slate-500 mt-0.5">{m.chapter} · {m.subchapter}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            <section ref={materialContentRef} className="lg:col-span-8">
              {!currentMaterial ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  Belum ada materi dipublikasikan oleh guru.
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 space-y-6">
                  <div className="space-y-1 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <p className="text-xs text-blue-600 font-semibold">
                      {data.classes.find((c) => c.id === currentMaterial.classId)?.name || 'Semua Kelas'} ·{' '}
                      {data.subjects.find((s) => s.id === currentMaterial.subjectId)?.name || ''} ·{' '}
                      {currentMaterial.chapter} · {currentMaterial.subchapter}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">{currentMaterial.title}</h2>
                  </div>

                  {(() => {
                    const linkedComps = (data.competencies || []).filter((c) =>
                      (currentMaterial.competencyIds || []).includes(c.id),
                    );
                    if (linkedComps.length === 0) return null;
                    return (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Kompetensi Dasar & Indikator Pencapaian:</p>
                        {linkedComps.map((comp) => {
                          const compIndicators =
                            Array.isArray(comp.indicators) && comp.indicators.length > 0
                              ? comp.indicators
                              : comp.indicator
                                ? [comp.indicator]
                                : [];
                          return (
                            <div key={comp.id} className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                              <p className="font-semibold text-blue-700 dark:text-blue-400">
                                {comp.code} — {comp.title}
                              </p>
                              {comp.learningObjective && (
                                <p className="text-slate-600 dark:text-slate-400">{comp.learningObjective}</p>
                              )}
                              {compIndicators.length > 0 && (
                                <ul className="list-disc pl-5 space-y-0.5">
                                  {compIndicators.map((ind, idx) => <li key={idx}>{ind}</li>)}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {(currentMaterial.learningObjectives || []).length > 0 && (
                    <div className="rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900 p-4 space-y-1.5">
                      <p className="text-xs font-bold text-blue-800 dark:text-blue-300">Tujuan Belajar:</p>
                      <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
                        {(currentMaterial.learningObjectives || []).map((obj, i) => <li key={i}>{obj}</li>)}
                      </ul>
                    </div>
                  )}

                  {currentMaterial.illustrationUrl && (
                    <figure className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                      <img
                        src={currentMaterial.illustrationUrl}
                        alt={currentMaterial.illustrationCaption || currentMaterial.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-72 object-contain rounded-lg mx-auto"
                      />
                      {currentMaterial.illustrationCaption && (
                        <figcaption className="text-xs text-center text-slate-600 dark:text-slate-400">
                          {currentMaterial.illustrationCaption}
                        </figcaption>
                      )}
                    </figure>
                  )}

                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Penjelasan Bertahap</h3>
                    {(currentMaterial.kidFriendlySections || []).map((sec, i) => (
                      <p key={i} className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                        {sec}
                      </p>
                    ))}
                  </div>

                  {(currentMaterial.dailyLifeExamples || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Contoh dalam Kehidupan Sehari-hari</h3>
                      <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
                        {(currentMaterial.dailyLifeExamples || []).map((ex, i) => <li key={i}>{ex}</li>)}
                      </ul>
                    </div>
                  )}

                  {currentMaterial.comparisonTable && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-800 rounded-lg">
                        <thead className="bg-slate-50 dark:bg-slate-950">
                          <tr>
                            {(currentMaterial.comparisonTable.headers || []).map((h, i) => (
                              <th key={i} className="p-2.5 font-semibold border-b border-slate-200 dark:border-slate-800">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(currentMaterial.comparisonTable.rows || []).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {(row || []).map((cell, cIdx) => <td key={cIdx} className="p-2.5">{cell}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {(currentMaterial.formulas || []).length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Rumus & Cara Menggunakannya</h3>
                      {(currentMaterial.formulas || []).map((f, i) => (
                        <div key={i} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm space-y-1">
                          <p className="font-semibold text-blue-700 dark:text-blue-400">{f.formula}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-400">{f.usage}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {(currentMaterial.workedExamples || []).length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Contoh Soal & Pembahasan Lengkap</h3>
                      {(currentMaterial.workedExamples || []).map((w, i) => (
                        <div key={i} className="rounded-xl border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/30 dark:bg-blue-950/15 p-4 space-y-2.5 text-sm">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            Contoh {i + 1}: {w.problem}
                          </p>
                          <div className="space-y-1">
                            <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">Pembahasan Langkah demi Langkah:</p>
                            <ol className="list-decimal pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1 leading-relaxed">
                              {(w.steps || []).map((st, sIdx) => <li key={sIdx}>{st}</li>)}
                            </ol>
                          </div>
                          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Jawaban Akhir: {w.answer}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {(currentMaterial.commonMistakes || []).length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-1.5">
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-300">Kesalahan Umum yang Perlu Dihindari:</p>
                      <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        {(currentMaterial.commonMistakes || []).map((m, i) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50 dark:bg-slate-950">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Rangkuman Singkat</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">{currentMaterial.summary}</p>
                  </div>

                  {/* 6 Tombol Navigasi & Aksi Materi */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      disabled={currentMatIndex <= 0}
                      onClick={() => setSelectedMaterialId(filteredMaterials[currentMatIndex - 1]!.id)}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                    >
                      Materi Sebelumnya
                    </button>
                    <button
                      disabled={currentMatIndex < 0 || currentMatIndex >= filteredMaterials.length - 1}
                      onClick={() => setSelectedMaterialId(filteredMaterials[currentMatIndex + 1]!.id)}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                    >
                      Materi Berikutnya
                    </button>
                    <button
                      onClick={() => updateProgress(currentMaterial.id, 'complete')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{currentProgress?.status === 'completed' ? 'Sudah Dipelajari' : 'Tandai Sudah Dipelajari'}</span>
                    </button>
                    <button
                      onClick={() => updateProgress(currentMaterial.id, 'bookmark')}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{currentProgress?.isBookmarked ? 'Tersimpan' : 'Simpan Materi'}</span>
                    </button>
                    <button
                      onClick={() => {
                        updateProgress(currentMaterial.id, 'repeat');
                        materialContentRef.current?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Ulangi Penjelasan</span>
                    </button>
                    <button
                      onClick={() => {
                        setPracticePresetMode('belajar');
                        setPracticePresetMaterial(currentMaterial.id);
                        setMenu('latihan');
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                    >
                      Latihan & Pembahasan ({data.questionCountByMaterial[currentMaterial.id] || 0} soal)
                    </button>
                    <button
                      onClick={() => setMenu('pembahasan')}
                      className="px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                    >
                      Buka Arsip Pembahasan Soal
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {menu === 'pembahasan' && (
          <div ref={pembahasanRef} className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Pembahasan Soal & Contoh Penyelesaian</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Pelajari contoh soal beserta langkah pembahasan tiap materi serta ulas kembali pembahasan soal latihan dan ujian yang sudah dikerjakan.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setPracticePresetMode('belajar');
                    setPracticePresetMaterial(undefined);
                    setMenu('latihan');
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                >
                  Kerjakan Latihan Baru
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Semua Kelas / Jenjang</option>
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.educationLevel ? ` (${c.educationLevel})` : ''}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Semua Mata Pelajaran</option>
                  {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select
                  value={pembahasanFilterStatus}
                  onChange={(e) => setPembahasanFilterStatus(e.target.value as 'all' | 'wrong' | 'correct')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="all">Semua Status Soal Dikerjakan</option>
                  <option value="wrong">Perlu Dipelajari Ulang (Salah / Melihat Pembahasan)</option>
                  <option value="correct">Sudah Benar</option>
                </select>
              </div>
            </div>

            {/* Bagian 1: Pembahasan Contoh Soal & Rumus dari Materi */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Pembahasan Contoh Soal & Rumus per Materi ({filteredMaterials.length})
              </h3>
              {filteredMaterials.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Belum ada materi pada filter kelas/mapel ini.</p>
              ) : (
                <div className="space-y-4">
                  {filteredMaterials.map((m) => {
                    const subj = data.subjects.find((s) => s.id === m.subjectId);
                    const cls = data.classes.find((c) => c.id === m.classId);
                    return (
                      <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs text-blue-600 font-semibold">
                              {cls?.name || 'Umum'} · {subj?.name || ''} · {m.chapter}
                            </p>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{m.title}</h4>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setSelectedMaterialId(m.id);
                                setMenu('materi');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                            >
                              Baca Materi Lengkap
                            </button>
                            <button
                              onClick={() => {
                                setPracticePresetMode('belajar');
                                setPracticePresetMaterial(m.id);
                                setMenu('latihan');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                            >
                              Latihan Soal ({data.questionCountByMaterial[m.id] || 0})
                            </button>
                          </div>
                        </div>

                        {(m.formulas || []).length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {(m.formulas || []).map((f, idx) => (
                              <div key={idx} className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs">
                                <p className="font-semibold text-blue-700 dark:text-blue-400">{f.formula}</p>
                                <p className="text-slate-600 dark:text-slate-400 mt-0.5">{f.usage}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {(m.workedExamples || []).length > 0 ? (
                          <div className="space-y-2.5">
                            {(m.workedExamples || []).map((w, wIdx) => (
                              <div key={wIdx} className="rounded-lg border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/15 p-3.5 text-xs space-y-1.5">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  Contoh Soal {wIdx + 1}: {w.problem}
                                </p>
                                <ol className="list-decimal pl-5 space-y-0.5 text-slate-700 dark:text-slate-300">
                                  {(w.steps || []).map((st, sIdx) => <li key={sIdx}>{st}</li>)}
                                </ol>
                                <p className="font-bold text-emerald-700 dark:text-emerald-400">Jawaban: {w.answer}</p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">{m.summary}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bagian 2: Arsip Pembahasan Soal Latihan & Ujian Saya */}
            {(() => {
              const reviewedList = (data.reviewedQuestions || []).filter((item) => {
                if (selectedClassId && item.classId !== selectedClassId) return false;
                if (selectedSubjectId && item.subjectId !== selectedSubjectId) return false;
                if (pembahasanFilterStatus === 'wrong' && item.isCorrect !== false) return false;
                if (pembahasanFilterStatus === 'correct' && item.isCorrect !== true) return false;
                return true;
              });
              return (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Arsip Pembahasan Soal Latihan & Ujian Saya ({reviewedList.length})
                    </h3>
                    <span className="text-xs text-slate-500">
                      Menampilkan pembahasan lengkap soal yang telah Anda kerjakan
                    </span>
                  </div>

                  {reviewedList.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Belum ada soal latihan pada filter ini. Mulai kerjakan latihan mode Belajar untuk mengumpulkan pembahasan soal di sini!
                      </p>
                      <button
                        onClick={() => {
                          setPracticePresetMode('belajar');
                          setPracticePresetMaterial(undefined);
                          setMenu('latihan');
                        }}
                        className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                      >
                        Mulai Latihan & Pembahasan
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {reviewedList.map((item, idx) => {
                        const subj = data.subjects.find((s) => s.id === item.subjectId);
                        return (
                          <div key={item.questionId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                              <span>
                                #{idx + 1} · {subj?.name || ''} · {item.chapter} · Tingkat {item.difficulty}
                              </span>
                              <span className="font-mono-nums">
                                Jawabanmu: <strong className="text-slate-800 dark:text-slate-200">{item.studentAnswer || '(kosong)'}</strong>
                              </span>
                            </div>
                            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{item.prompt}</p>
                            <QuestionImageViewer
                              imageUrl={item.imageUrl}
                              imageCaption={item.imageCaption}
                              alt="Ilustrasi soal"
                              compact
                            />
                            {(item.options || []).length > 0 && item.type !== 'menjodohkan' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                                {(item.options || []).map((opt, oIdx) => (
                                  <div key={oIdx} className="rounded-lg bg-slate-50 dark:bg-slate-950 px-3 py-1.5 border border-slate-200 dark:border-slate-800">
                                    <span className="font-semibold">{opt.label}.</span> {opt.text}
                                  </div>
                                ))}
                              </div>
                            )}
                            <ExplanationCard
                              isCorrect={item.isCorrect}
                              correctAnswer={item.correctAnswer}
                              explanation={item.explanation}
                            />
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                onClick={() => {
                                  setSelectedMaterialId(item.materialId);
                                  setMenu('materi');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                              >
                                Buka Materi Terkait
                              </button>
                              <button
                                onClick={() => {
                                  setPracticePresetMode('belajar');
                                  setPracticePresetMaterial(item.materialId);
                                  setMenu('latihan');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                              >
                                Latih Ulang Topik Ini
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {(menu === 'latihan' || menu === 'simulasi') && (
          <PracticeRunner
            data={data}
            initialMode={menu === 'simulasi' ? 'simulasi' : practicePresetMode}
            initialMaterialId={practicePresetMaterial}
            onDone={() => loadWorkspace(true)}
          />
        )}

        {menu === 'ujian' && <CbtExamRunner data={data} onFinished={() => loadWorkspace(true)} onRefresh={() => loadWorkspace(true)} />}

        {menu === 'hasil' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-base font-bold mb-4">Perkembangan Nilai Ujian Saya</h2>
              <LineTrendChart
                emptyText="Belum ada riwayat nilai ujian yang dipublikasikan."
                points={data.results.map((r, i) => ({ label: `Ujian ${i + 1}`, value: r.finalScore }))}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
              <h3 className="text-sm font-bold mb-3">Riwayat Hasil Ujian</h3>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Nama Ujian</th>
                    <th className="py-2 px-3 font-medium text-right">Benar / Salah / Kosong</th>
                    <th className="py-2 px-3 font-medium text-right">Nilai</th>
                    <th className="py-2 pl-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.results.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">Belum ada hasil ujian.</td>
                    </tr>
                  ) : (
                    data.results.map((r) => {
                      const exTitle = data.exams.find((e) => e.id === r.examId)?.title || data.examTitlesById?.[r.examId] || r.examId;
                      return (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-3 font-semibold">{exTitle}</td>
                          <td className="py-2.5 px-3 text-right font-mono-nums">{r.correctCount} / {r.wrongCount} / {r.blankCount}</td>
                          <td className="py-2.5 px-3 text-right font-mono-nums font-bold">{r.finalScore}</td>
                          <td className="py-2.5 pl-3">
                            <span className={r.passed ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                              {r.passed ? 'Tuntas' : 'Perlu Penguatan'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {menu === 'progres' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="text-base font-bold">Progres Penguasaan Kompetensi & Rekomendasi Belajar</h2>
              {data.analytics.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Belum ada data jawaban latihan atau ujian. Yuk kerjakan latihan soal terlebih dahulu!
                </p>
              ) : (
                <div className="space-y-3">
                  {data.analytics.map((a) => {
                    const mat = data.materials.find((m) => m.id === a.materialId);
                    return (
                      <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{mat?.title || a.competencyId}</span>
                          <span className="font-mono-nums font-bold text-blue-600">
                            {a.masteryCategory} · {a.accuracyPercent}% ({a.totalAttempts} soal)
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">{a.recommendationText}</p>
                        {a.teacherFollowUpNote && (
                          <p className="text-blue-700 dark:text-blue-300 font-medium">Catatan Guru: {a.teacherFollowUpNote}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
