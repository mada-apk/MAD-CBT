import React, { useEffect, useState } from 'react';
import { Download, Printer, CheckCircle2, AlertTriangle, Database, PlayCircle, Copy, FileCode2, Globe, Sparkles, SlidersHorizontal } from 'lucide-react';
import { apiFetch, downloadAuthenticatedCsv } from '../../lib/api.ts';
import { DonutBreakdown, HorizontalBarChart } from '../SimpleCharts.tsx';
import type { TeacherWorkspaceData } from './TeacherDataModules.tsx';
import { useToast } from '../Toast.tsx';
import { WallpaperSettingsCard, type WallpaperConfig } from '../WallpaperManager.tsx';
import { LandingHeroSettingsCard } from '../LandingHeroManager.tsx';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type QuestionType,
} from '../../types/cbt.ts';

export function ResultsRecapPanel({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [examFilter, setExamFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortDesc, setSortDesc] = useState(true);
  const [gradingScores, setGradingScores] = useState<Record<string, number>>({});

  const filtered = data.results
    .filter((r) => {
      if (examFilter && r.examId !== examFilter) return false;
      if (classFilter && r.classId !== classFilter) return false;
      if (search) {
        const stu = data.students.find((s) => s.id === r.studentId);
        if (!stu || !`${stu.fullName} ${stu.studentCode}`.toLowerCase().includes(search.toLowerCase())) return false;
      }
      return true;
    })
    .sort((a, b) => (sortDesc ? b.finalScore - a.finalScore : a.finalScore - b.finalScore));

  const scores = filtered.map((r) => r.finalScore);
  const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const max = scores.length > 0 ? Math.max(...scores) : 0;
  const min = scores.length > 0 ? Math.min(...scores) : 0;
  const sortedAsc = [...scores].sort((a, b) => a - b);
  const median =
    sortedAsc.length === 0
      ? 0
      : sortedAsc.length % 2 === 1
        ? sortedAsc[Math.floor(sortedAsc.length / 2)]!
        : Math.round((sortedAsc[sortedAsc.length / 2 - 1]! + sortedAsc[sortedAsc.length / 2]!) / 2);
  const passCount = filtered.filter((r) => r.passed).length;
  const passRate = filtered.length > 0 ? Math.round((passCount / filtered.length) * 100) : 0;

  const pendingEssays = data.answers.filter((a) => a.needsManualReview);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <select value={examFilter} onChange={(e) => setExamFilter(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Ujian</option>
            {data.exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Kelas</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input
            type="search"
            placeholder="Cari peserta..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
          <button
            onClick={() => setSortDesc(!sortDesc)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
          >
            Urut Nilai: {sortDesc ? 'Tertinggi' : 'Terendah'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => downloadAuthenticatedCsv(`/api/reports/export?type=results&examId=${examFilter}&classId=${classFilter}`, 'rekap_nilai_mad_cbt.csv')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel / CSV</span>
          </button>
          <button
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak PDF</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Rata-rata</p>
          <p className="text-2xl font-bold font-mono-nums mt-1">{avg}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Tertinggi</p>
          <p className="text-2xl font-bold font-mono-nums text-emerald-600 mt-1">{max}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Terendah</p>
          <p className="text-2xl font-bold font-mono-nums text-rose-600 mt-1">{min}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Median</p>
          <p className="text-2xl font-bold font-mono-nums mt-1">{median}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Ketuntasan</p>
          <p className="text-2xl font-bold font-mono-nums text-blue-600 mt-1">{passRate}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 overflow-x-auto">
          <h4 className="text-sm font-semibold mb-3">Tabel Rekap Nilai ({filtered.length} hasil)</h4>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3 font-medium">Peserta</th>
                <th className="py-2 px-3 font-medium">Kelas</th>
                <th className="py-2 px-3 font-medium text-right">B / S / K</th>
                <th className="py-2 px-3 font-medium text-right">Nilai</th>
                <th className="py-2 pl-3 font-medium">Ketuntasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">Belum ada hasil ujian terkumpul.</td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const stu = data.students.find((s) => s.id === r.studentId);
                  const cls = data.classes.find((c) => c.id === r.classId);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-medium">{stu?.fullName || r.studentId}</td>
                      <td className="py-2.5 px-3">{cls?.name || '-'}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums">{r.correctCount} / {r.wrongCount} / {r.blankCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono-nums font-bold">{r.finalScore}</td>
                      <td className="py-2.5 pl-3">
                        <span className={r.passed ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                          {r.passed ? 'Tuntas' : 'Perlu Remedial'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h4 className="text-sm font-semibold mb-4">Distribusi Ketuntasan</h4>
          <DonutBreakdown
            segments={[
              { label: 'Tuntas', value: passCount, color: '#059669' },
              { label: 'Belum Tuntas', value: filtered.length - passCount, color: '#D97706' },
            ]}
          />
        </div>
      </div>

      {pendingEssays.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 no-print">
          <h4 className="text-sm font-semibold">Pemeriksaan Jawaban Uraian ({pendingEssays.length} menunggu)</h4>
          <div className="space-y-3">
            {pendingEssays.map((ans) => {
              const stu = data.students.find((s) => s.id === ans.studentId);
              const q = data.questions.find((qb) => qb.id === ans.questionId);
              const val = gradingScores[ans.id] ?? ans.maxScore;
              return (
                <div key={ans.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">{stu?.fullName || ans.studentId} · {q?.prompt}</p>
                  <p className="text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-2.5 rounded">Jawaban: {ans.studentAnswer}</p>
                  <div className="flex items-center gap-3">
                    <label className="text-slate-500">Skor (0 – {ans.maxScore}):</label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={ans.maxScore}
                      value={val}
                      onChange={(e) => setGradingScores({ ...gradingScores, [ans.id]: Number(e.target.value) })}
                      className="w-24 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-mono-nums"
                    />
                    <button
                      onClick={async () => {
                        try {
                          await apiFetch('/api/results/grade-essay', {
                            method: 'POST',
                            body: JSON.stringify({ answerId: ans.id, scoreAwarded: val }),
                          });
                          pushToast('Nilai uraian disimpan dan rekap diperbarui.', 'success');
                          onRefresh();
                        } catch (err) {
                          pushToast(err instanceof Error ? err.message : 'Gagal menyimpan nilai uraian.', 'error');
                        }
                      }}
                      className="px-3 py-1 rounded bg-blue-600 text-white font-semibold"
                    >
                      Simpan Nilai
                    </button>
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

interface DiagnosticOverviewPayload {
  totalEvaluatedAnswers: number;
  competencyStats: Array<{
    competencyId: string;
    code: string;
    title: string;
    chapter: string;
    subchapter: string;
    total: number;
    correct: number;
    wrong: number;
    blank: number;
    accuracyPercent: number;
    hasEnoughEvidence: boolean;
  }>;
  questionStats: Array<{ questionId: string; prompt: string; type: string; difficulty: string; total: number; wrong: number; blank: number }>;
  questionTypeErrors: Array<{ type: string; total: number; wrong: number }>;
  classComparison: Array<{ classId: string; className: string; attempts: number; averageScore: number | null; passRate: number | null }>;
  studentGroups: Array<{
    studentId: string;
    studentCode: string;
    fullName: string;
    classId: string;
    groupLabel: string;
    averageAccuracy: number | null;
    weakCompetenciesCount: number;
    insufficientEvidenceCount: number;
    recommendations: Array<{
      analyticsId: string;
      competencyId: string;
      materialId: string;
      masteryCategory: string;
      accuracyPercent: number;
      totalAttempts: number;
      recommendationText: string;
      teacherFollowUpNote: string;
    }>;
  }>;
}

export function DiagnosticAnalyticsPanel({ data }: { data: TeacherWorkspaceData }) {
  const { pushToast } = useToast();
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [overview, setOverview] = useState<DiagnosticOverviewPayload | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadAnalytics = React.useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (classId) qs.set('classId', classId);
      if (subjectId) qs.set('subjectId', subjectId);
      const res = await apiFetch<DiagnosticOverviewPayload>(`/api/analytics/overview?${qs.toString()}`);
      setOverview(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memuat analitik pembelajaran.', 'error');
    }
  }, [classId, subjectId, pushToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Analisis Kesulitan Belajar Diagnostik</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Dihitung murni dari {overview?.totalEvaluatedAnswers || 0} bukti jawaban latihan & ujian. Kompetensi dengan bukti &lt; {data.settings.masteryThresholds.minEvidenceCount} soal ditandai Belum Cukup Bukti.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Kelas</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
            <option value="">Semua Mapel</option>
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      </div>

      {overview && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h4 className="text-sm font-semibold mb-4">Peta Penguasaan Kompetensi</h4>
              <HorizontalBarChart
                emptyText="Belum ada jawaban latihan atau ujian untuk dianalisis."
                data={overview.competencyStats.map((c) => ({
                  label: `${c.code} · ${c.title}`,
                  value: c.accuracyPercent,
                  sublabel: c.hasEnoughEvidence ? `${c.total} bukti` : `Belum cukup bukti (${c.total})`,
                  colorClass: !c.hasEnoughEvidence
                    ? 'bg-slate-400'
                    : c.accuracyPercent >= 75
                      ? 'bg-emerald-600'
                      : c.accuracyPercent >= 60
                        ? 'bg-amber-500'
                        : 'bg-rose-600',
                }))}
              />
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h4 className="text-sm font-semibold">Soal Paling Banyak Salah / Kosong</h4>
              {overview.questionStats.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">Belum ada data kesalahan soal.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.questionStats.slice(0, 5).map((q) => (
                    <div key={q.questionId} className="rounded-lg border border-slate-100 dark:border-slate-800 p-3 text-xs">
                      <p className="font-medium text-slate-900 dark:text-white line-clamp-2">{q.prompt}</p>
                      <p className="text-slate-500 mt-1 font-mono-nums">
                        {q.type.toUpperCase()} · Salah: {q.wrong} · Kosong: {q.blank} · Total dijawab: {q.total}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h4 className="text-sm font-semibold">Pengelompokan Peserta Didik & Rekomendasi Tindak Lanjut</h4>
            <div className="space-y-3">
              {overview.studentGroups.map((sg) => (
                <div key={sg.studentId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{sg.fullName} ({sg.studentCode})</p>
                      <p className="text-xs text-slate-500">
                        {sg.groupLabel} · {sg.averageAccuracy !== null ? `Ketepatan rata-rata ${sg.averageAccuracy}%` : 'Belum cukup bukti'}
                      </p>
                    </div>
                  </div>

                  {sg.recommendations.map((rec) => (
                    <div key={rec.analyticsId} className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{rec.masteryCategory}</span>
                        <span className="font-mono-nums text-slate-500">{rec.accuracyPercent}% ({rec.totalAttempts} soal)</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">{rec.recommendationText}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          placeholder="Catatan tindak lanjut guru..."
                          value={noteDrafts[rec.analyticsId] ?? rec.teacherFollowUpNote}
                          onChange={(e) => setNoteDrafts({ ...noteDrafts, [rec.analyticsId]: e.target.value })}
                          className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                        />
                        <button
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/analytics/${rec.analyticsId}/note`, {
                                method: 'POST',
                                body: JSON.stringify({ note: noteDrafts[rec.analyticsId] ?? rec.teacherFollowUpNote }),
                              });
                              pushToast('Catatan tindak lanjut disimpan.', 'success');
                            } catch (err) {
                              pushToast(err instanceof Error ? err.message : 'Gagal menyimpan catatan.', 'error');
                            }
                          }}
                          className="px-3 py-1 rounded bg-blue-600 text-white font-medium"
                        >
                          Simpan Catatan
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function SettingsAndGasPanel({
  data,
  isAdmin = true,
  onRefresh,
  wallpaperConfig,
  onWallpaperUpdated,
}: {
  data: TeacherWorkspaceData;
  isAdmin?: boolean;
  onRefresh: () => void;
  wallpaperConfig?: WallpaperConfig;
  onWallpaperUpdated?: (cfg: WallpaperConfig) => void;
}) {
  const { pushToast } = useToast();
  const [schoolName, setSchoolName] = useState(data.settings.schoolName);
  const [educationLevel, setEducationLevel] = useState<string>(data.settings.educationLevel || 'Semua Jenjang');
  const [principalName, setPrincipalName] = useState(data.settings.principalName);
  const [teacherName, setTeacherName] = useState(data.settings.teacherName);
  const [academicYear, setAcademicYear] = useState(data.settings.academicYear);
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(data.settings.semester);
  const [passingGrade, setPassingGrade] = useState(data.settings.defaultPassingGrade);
  const [scoringFormula, setScoringFormula] = useState(data.settings.scoringFormula);
  const [minEvidenceCount, setMinEvidenceCount] = useState(data.settings.masteryThresholds.minEvidenceCount);
  const [cbtQuestionTypes, setCbtQuestionTypes] = useState<QuestionType[]>(() =>
    sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt),
  );
  const [nonCbtQuestionTypes, setNonCbtQuestionTypes] = useState<QuestionType[]>(() =>
    sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt),
  );
  const [savingModeConfig, setSavingModeConfig] = useState(false);

  const [selfTestResult, setSelfTestResult] = useState<{
    ranAt: string;
    allPassed: boolean;
    checks: Array<{ name: string; passed: boolean; detail: string }>;
  } | null>(null);
  const [aiTestResult, setAiTestResult] = useState<{
    ranAt: string;
    configured: boolean;
    connected: boolean;
    model: string;
    mode: 'gemini-ai' | 'local-parser';
    latencyMs?: number;
    detail: string;
  } | null>(null);
  const [isTestingSystem, setIsTestingSystem] = useState(false);
  const [isTestingAi, setIsTestingAi] = useState(false);
  const [dbValidation, setDbValidation] = useState<{ valid: boolean; tables: Array<{ name: string; count: number }>; issues: string[] } | null>(null);
  const [gasFiles, setGasFiles] = useState<Array<{ name: string; category: string; content: string }>>([]);
  const [activeGasFile, setActiveGasFile] = useState<string>('Code.gs');
  const [xtgemTargetUrl, setXtgemTargetUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : 'TEMPEL_LINK_EXEC_ANDA_DI_SINI',
  );

  useEffect(() => {
    setCbtQuestionTypes(sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt));
    setNonCbtQuestionTypes(sanitizeNonCbtQuestionTypes(data.settings.questionTypesByMode?.non_cbt));
  }, [data.settings.questionTypesByMode]);

  useEffect(() => {
    apiFetch<{ files: Array<{ name: string; category: string; content: string }> }>('/api/gas/files')
      .then((res) => setGasFiles(res.files))
      .catch(() => {});
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          schoolName,
          educationLevel,
          principalName,
          teacherName,
          academicYear,
          semester,
          defaultPassingGrade: passingGrade,
          scoringFormula,
          questionTypesByMode: {
            cbt: cbtQuestionTypes,
            non_cbt: nonCbtQuestionTypes,
          },
          masteryThresholds: {
            ...data.settings.masteryThresholds,
            minEvidenceCount,
          },
        }),
      });
      pushToast('Pengaturan sekolah disimpan.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    }
  }

  async function saveQuestionModeSettings() {
    if (cbtQuestionTypes.length === 0) {
      pushToast('Pilih minimal 1 jenis soal Pilihan Ganda untuk Mode CBT.', 'error');
      return;
    }
    if (nonCbtQuestionTypes.length === 0) {
      pushToast('Pilih minimal 1 jenis soal untuk Mode Non-CBT.', 'error');
      return;
    }
    setSavingModeConfig(true);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          questionTypesByMode: {
            cbt: cbtQuestionTypes,
            non_cbt: nonCbtQuestionTypes,
          },
        }),
      });
      pushToast('Pengaturan jenis soal terpisah untuk Mode CBT & Non-CBT berhasil disimpan.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan jenis soal per mode.', 'error');
    } finally {
      setSavingModeConfig(false);
    }
  }

  const selectedGas = gasFiles.find((f) => f.name === activeGasFile) || gasFiles[0];
  const xtgemTemplate = gasFiles.find((f) => f.name === 'XtGem_Embed_Bebas_Iklan.html')?.content || '';
  const sanitizedXtgemUrl = (xtgemTargetUrl.trim() || 'TEMPEL_LINK_EXEC_ANDA_DI_SINI')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const generatedXtgemHtml = xtgemTemplate
    ? xtgemTemplate.replace('TEMPEL_LINK_EXEC_ANDA_DI_SINI', sanitizedXtgemUrl)
    : '';

  function handleDownloadXtgemHtml() {
    if (!generatedXtgemHtml) return;
    const blob = new Blob([generatedXtgemHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'index-xtgem-bebas-iklan.html';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    pushToast('File index-xtgem-bebas-iklan.html berhasil diunduh.', 'success');
  }

  return (
    <div className="space-y-6">
      <form onSubmit={saveSettings} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-semibold">Identitas Lembaga / Sekolah & Kebijakan Penilaian</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Nama Sekolah / Lembaga</label>
            <input type="text" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Cakupan Jenjang Pendidikan</label>
            <select value={educationLevel} onChange={(e) => setEducationLevel(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="Semua Jenjang">Semua Jenjang (PAUD / SD / SMP / SMA / Umum)</option>
              <option value="PAUD/TK">PAUD / TK</option>
              <option value="SD/MI">SD / MI</option>
              <option value="SMP/MTs">SMP / MTs</option>
              <option value="SMA/MA/SMK">SMA / MA / SMK</option>
              <option value="Umum">Umum / Kesetaraan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Kepala Sekolah / Pimpinan</label>
            <input type="text" value={principalName} onChange={(e) => setPrincipalName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Guru / Pengajar Pengampu</label>
            <input type="text" value={teacherName} onChange={(e) => setTeacherName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Tahun Pelajaran</label>
            <input type="text" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Semester</label>
            <select value={semester} onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">KKM Default / Rumus Nilai</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={0} max={100} value={passingGrade} onChange={(e) => setPassingGrade(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-nums" />
              <select value={scoringFormula} onChange={(e) => setScoringFormula(e.target.value as 'standard_100' | 'weighted_difficulty')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs">
                <option value="standard_100">Standar 0–100</option>
                <option value="weighted_difficulty">Bobot Kesulitan</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Minimal Bukti Diagnosis (soal)</label>
            <input type="number" min={1} max={10} value={minEvidenceCount} onChange={(e) => setMinEvidenceCount(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-nums" />
          </div>
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          Simpan Pengaturan
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              <span>Pengaturan Jenis Soal Terpisah per Mode (CBT vs Non-CBT)</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur jenis soal default secara terpisah. Pada Mode CBT hanya Pilihan Ganda (Biasa, Kompleks, Menjodohkan) yang diizinkan; soal Isian dan Uraian hanya tersedia di luar Mode CBT.
            </p>
          </div>
          <button
            type="button"
            disabled={savingModeConfig}
            onClick={saveQuestionModeSettings}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {savingModeConfig ? 'Menyimpan...' : 'Simpan Pengaturan Jenis Soal'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Mode CBT (Ujian & Simulasi CBT)</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Hanya menampilkan dan mengizinkan 3 jenis pilihan ganda terstruktur.
              </p>
            </div>
            <div className="space-y-2 text-xs">
              {CBT_ALLOWED_QUESTION_TYPES.map((qt) => {
                const labels: Record<string, string> = {
                  pg: 'Pilihan Ganda Biasa (A, B, C, D)',
                  pg_kompleks: 'Pilihan Ganda Kompleks (>1 jawaban benar)',
                  menjodohkan: 'Pilihan Ganda Menghubungkan (Menjodohkan)',
                };
                const checked = cbtQuestionTypes.includes(qt);
                return (
                  <label key={qt} className="flex items-center gap-2.5 cursor-pointer text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setCbtQuestionTypes((prev) => {
                          if (prev.includes(qt)) {
                            if (prev.length === 1) return prev;
                            return prev.filter((item) => item !== qt);
                          }
                          return [...prev, qt];
                        });
                      }}
                    />
                    <span className="font-medium">{labels[qt]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Mode Non-CBT (Latihan, Tugas & Ujian Non-CBT)</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Seluruh jenis soal termasuk Isian Singkat dan Uraian bebas tersedia sesuai kebutuhan guru.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {NON_CBT_ALLOWED_QUESTION_TYPES.map((qt) => {
                const labels: Record<string, string> = {
                  pg: 'Pilihan Ganda Biasa (A–D)',
                  pg_kompleks: 'Pilihan Ganda Kompleks',
                  menjodohkan: 'PG Menghubungkan / Menjodohkan',
                  benar_salah: 'Benar / Salah',
                  isian_singkat: 'Soal Isian Singkat',
                  uraian: 'Soal Uraian',
                };
                const checked = nonCbtQuestionTypes.includes(qt);
                return (
                  <label key={qt} className="flex items-center gap-2 cursor-pointer text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setNonCbtQuestionTypes((prev) => {
                          if (prev.includes(qt)) {
                            if (prev.length === 1) return prev;
                            return prev.filter((item) => item !== qt);
                          }
                          return [...prev, qt];
                        });
                      }}
                    />
                    <span className="font-medium">{labels[qt]}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <WallpaperSettingsCard
        config={
          wallpaperConfig || {
            wallpaperPreset: data.settings.wallpaperPreset || 'none',
            wallpaperImageUrl: data.settings.wallpaperImageUrl || '',
            wallpaperOpacity: data.settings.wallpaperOpacity ?? 30,
          }
        }
        onUpdated={(next) => {
          if (onWallpaperUpdated) onWallpaperUpdated(next);
        }}
      />

      {isAdmin && (
        <LandingHeroSettingsCard
          config={{
            landingHeroPreset: data.settings.landingHeroPreset || 'classroom-default',
            landingHeroImageUrl: data.settings.landingHeroImageUrl || '',
            landingHeroFit: data.settings.landingHeroFit || 'cover',
            landingHeroPosition: data.settings.landingHeroPosition || 'center',
            landingHeroHeight: data.settings.landingHeroHeight || 'normal',
            landingHeroOverlay: data.settings.landingHeroOverlay ?? 40,
            landingHeroShowText: data.settings.landingHeroShowText ?? true,
          }}
          onUpdated={() => {
            onRefresh();
          }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600" />
            <span>Manajemen Database (19 Tabel)</span>
          </h4>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={async () => {
                try {
                  const res = await apiFetch<{ valid: boolean; tables: Array<{ name: string; count: number }>; issues: string[] }>('/api/admin/database/validate');
                  setDbValidation(res);
                  pushToast(res.valid ? 'Seluruh 19 tabel valid.' : 'Ditemukan masalah integritas database.', res.valid ? 'success' : 'error');
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Gagal memvalidasi database.', 'error');
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Validasi 19 Tabel
            </button>
            <button
              onClick={async () => {
                try {
                  const res = await apiFetch<{ backupFile: string; totalRecords: number }>('/api/admin/database/backup', { method: 'POST' });
                  pushToast(`Backup dibuat: ${res.backupFile} (${res.totalRecords} baris)`, 'success');
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Gagal membuat backup database.', 'error');
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Backup Database
            </button>
            <button
              onClick={async () => {
                try {
                  await apiFetch('/api/admin/database/clear-cache', { method: 'POST' });
                  pushToast('Cache server dibersihkan.', 'info');
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Gagal membersihkan cache.', 'error');
                }
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Bersihkan Cache
            </button>
            <button
              onClick={async () => {
                try {
                  const res = await apiFetch<{ message: string }>('/api/admin/database/seed-demo', { method: 'POST' });
                  pushToast(res.message, 'success');
                  onRefresh();
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Gagal memuat data contoh.', 'error');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
            >
              Muat Data Contoh Lintas Jenjang
            </button>
          </div>
          {dbValidation && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] pt-2">
              {dbValidation.tables.map((t) => (
                <div key={t.name} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="truncate">{t.name}</span>
                  <span className="font-mono-nums font-bold">{t.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">Halaman Pengujian Sistem (Administrator)</h4>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isTestingAi}
                onClick={async () => {
                  setIsTestingAi(true);
                  try {
                    const res = await apiFetch<{
                      ranAt: string;
                      configured: boolean;
                      connected: boolean;
                      model: string;
                      mode: 'gemini-ai' | 'local-parser';
                      latencyMs?: number;
                      detail: string;
                    }>('/api/admin/test-ai', { method: 'POST' });
                    setAiTestResult(res);
                    pushToast(
                      res.connected ? 'Koneksi API Gemini AI aktif dan merespons normal!' : res.detail,
                      res.connected ? 'success' : 'error',
                    );
                  } catch (err) {
                    pushToast(err instanceof Error ? err.message : 'Gagal menguji koneksi API AI.', 'error');
                  } finally {
                    setIsTestingAi(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isTestingAi ? 'Menguji API AI...' : 'Uji Koneksi API AI'}</span>
              </button>
              <button
                type="button"
                disabled={isTestingSystem}
                onClick={async () => {
                  setIsTestingSystem(true);
                  try {
                    const res = await apiFetch<{ ranAt: string; allPassed: boolean; checks: Array<{ name: string; passed: boolean; detail: string }> }>('/api/admin/self-test', { method: 'POST' });
                    setSelfTestResult(res);
                    pushToast(res.allPassed ? 'Seluruh pengujian sistem lulus!' : 'Ada pengujian yang gagal atau belum aktif.', res.allPassed ? 'success' : 'error');
                  } catch (err) {
                    pushToast(err instanceof Error ? err.message : 'Gagal menjalankan pengujian sistem.', 'error');
                  } finally {
                    setIsTestingSystem(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <PlayCircle className="w-4 h-4" />
                <span>{isTestingSystem ? 'Menguji...' : 'Jalankan Pengujian'}</span>
              </button>
            </div>
          </div>
          {aiTestResult && (
            <div className="flex items-start gap-2 rounded-lg border border-slate-100 dark:border-slate-800 p-2.5 text-xs">
              {aiTestResult.connected ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Hasil Uji API Gemini AI ({aiTestResult.connected ? 'Aktif — Mode Gemini AI' : 'Belum Aktif — Mode Parser Lokal'})
                </p>
                <p className="text-slate-500">{aiTestResult.detail}</p>
              </div>
            </div>
          )}
          {!selfTestResult ? (
            <p className="text-xs text-slate-500">Klik tombol di atas untuk memverifikasi integritas 19 tabel, hashing password, token sesi, penilaian 6 tipe soal, isolasi kunci jawaban, ambang analitik, serta koneksi API Gemini AI.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {selfTestResult.checks.map((c, idx) => (
                <div key={idx} className="flex items-start gap-2 rounded-lg border border-slate-100 dark:border-slate-800 p-2.5">
                  {c.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />}
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                    <p className="text-slate-500">{c.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-blue-600" />
              <span>Source Code Modular Google Apps Script (.gs & .html) & Panduan</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Salin modul di bawah ke proyek Google Apps Script Anda untuk menjalankan MAD CBT dengan backend Google Sheets & Google Drive.
            </p>
          </div>
          {selectedGas && (
            <button
              onClick={() => {
                navigator.clipboard.writeText(selectedGas.content);
                pushToast(`Kode ${selectedGas.name} disalin ke clipboard.`, 'success');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Salin {selectedGas.name}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-3 max-h-80 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
            {gasFiles.map((f) => (
              <button
                key={f.name}
                onClick={() => setActiveGasFile(f.name)}
                className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono-nums truncate ${
                  selectedGas?.name === f.name
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>
          <pre className="lg:col-span-9 max-h-80 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-4 text-[11px] font-mono leading-relaxed">
            {selectedGas?.content || 'Memuat berkas GAS...'}
          </pre>
        </div>
      </div>

      {generatedXtgemHtml && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-semibold flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <span>Kode Embed XtGem Bebas Iklan (Siap Tempel)</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Sudah disisipkan skrip CSS &amp; JavaScript untuk menyembunyikan/menghapus iklan XtGem secara otomatis dan menampilkan aplikasi penuh layar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(generatedXtgemHtml);
                  pushToast('Kode HTML XtGem bebas iklan berhasil disalin.', 'success');
                }}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Kode XtGem</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadXtgemHtml}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh HTML</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              URL Aplikasi / Link Web App GAS (<span className="font-mono-nums">.../exec</span>)
            </label>
            <input
              type="url"
              value={xtgemTargetUrl}
              onChange={(e) => setXtgemTargetUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec atau URL aplikasi"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-nums"
            />
          </div>

          <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-4 text-[11px] font-mono leading-relaxed">
            {generatedXtgemHtml}
          </pre>
        </div>
      )}
    </div>
  );
}
