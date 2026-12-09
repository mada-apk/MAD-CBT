import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  BookOpen,
  HelpCircle,
  Eye,
  EyeOff,
  Copy,
  KeyRound,
  Check,
  Download,
  FileSpreadsheet,
  Sparkles,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Edit3,
  Layers,
  ListChecks,
  Columns,
  AlignLeft,
  Image as ImageIcon,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  Loader2,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import {
  CBT_ALLOWED_QUESTION_TYPES,
  NON_CBT_ALLOWED_QUESTION_TYPES,
  sanitizeCbtQuestionTypes,
  sanitizeNonCbtQuestionTypes,
  type ClassRecord,
  type CompetencyRecord,
  type DeliveryMode,
  type DocumentRecord,
  type EducationLevel,
  type EssayBoxConfig,
  type MaterialRecord,
  type QuestionBankRecord,
  type QuestionOptionRecord,
  type QuestionType,
  type QuestionTypesByMode,
  type DifficultyLevel,
  type SubjectRecord,
  type WallpaperPreset,
  type LandingHeroPreset,
  type LandingHeroFit,
  type LandingHeroPosition,
  type LandingHeroHeight,
} from '../../types/cbt.ts';
import { useToast } from '../Toast.tsx';
import { QuestionImageViewer } from '../QuestionImageViewer.tsx';
import { AiQuestionPackagePanel } from './AiQuestionPackagePanel.tsx';
import { IllustrationPicker } from './IllustrationPicker.tsx';
import { BulkMaterialsPanel } from './BulkMaterialsPanel.tsx';

export interface TeacherWorkspaceData {
  settings: {
    schoolName: string;
    educationLevel?: EducationLevel | 'Semua Jenjang';
    schoolLogoUrl: string;
    principalName: string;
    teacherName: string;
    academicYear: string;
    semester: 'Ganjil' | 'Genap';
    defaultPassingGrade: number;
    defaultDurationMinutes: number;
    showExamResultsDefault: boolean;
    themeAccent: 'blue' | 'indigo' | 'cyan';
    appTitle: string;
    wallpaperPreset?: WallpaperPreset;
    wallpaperImageUrl?: string;
    wallpaperOpacity?: number;
    landingHeroPreset?: LandingHeroPreset;
    landingHeroImageUrl?: string;
    landingHeroFit?: LandingHeroFit;
    landingHeroPosition?: LandingHeroPosition;
    landingHeroHeight?: LandingHeroHeight;
    landingHeroOverlay?: number;
    landingHeroShowText?: boolean;
    scoringFormula: 'standard_100' | 'weighted_difficulty';
    questionTypesByMode?: QuestionTypesByMode;
    masteryThresholds: {
      sangatBaik: number;
      baik: number;
      cukup: number;
      minEvidenceCount: number;
    };
  };
  classes: ClassRecord[];
  subjects: SubjectRecord[];
  students: Array<{
    id: string;
    studentCode: string;
    displayPin?: string;
    nis: string;
    nisn: string;
    fullName: string;
    classId: string;
    gender: 'L' | 'P';
    avatarUrl: string;
    createdAt: string;
  }>;
  documents: DocumentRecord[];
  materials: MaterialRecord[];
  competencies: CompetencyRecord[];
  questions: QuestionBankRecord[];
  questionOptions: QuestionOptionRecord[];
  exams: Array<{
    id: string;
    title: string;
    subjectId: string;
    classId: string;
    targetClassIds?: string[];
    chapterFilter: string;
    competencyFilter: string;
    examMode?: DeliveryMode;
    allowedQuestionTypes?: QuestionType[];
    questionCount: number;
    scheduledStart: string;
    scheduledEnd: string;
    durationMinutes: number;
    passingGrade: number;
    maxAttempts: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showResultToStudent: boolean;
    isActive: boolean;
    accessCode?: string;
  }>;
  answers: Array<{
    id: string;
    sessionId: string;
    mode: string;
    examId?: string;
    studentId: string;
    questionId: string;
    studentAnswer: string;
    isCorrect: boolean | null;
    scoreAwarded: number;
    maxScore: number;
    needsManualReview: boolean;
    teacherComment?: string;
  }>;
  results: Array<{
    id: string;
    sessionId: string;
    examId: string;
    studentId: string;
    classId: string;
    subjectId: string;
    correctCount: number;
    wrongCount: number;
    blankCount: number;
    pendingEssayCount: number;
    finalScore: number;
    percentage: number;
    passed: boolean;
    durationSeconds: number;
    submittedAt: string;
  }>;
  activityLogs: Array<{
    id: string;
    actorName: string;
    role: string;
    action: string;
    details: string;
    createdAt: string;
  }>;
}

export function StudentsManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [fullName, setFullName] = useState('');
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [search, setSearch] = useState('');
  const [lastCreatedCreds, setLastCreatedCreds] = useState<{ code: string; pin: string } | null>(null);
  const [showAllPins, setShowAllPins] = useState(false);
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});
  const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [newPinInput, setNewPinInput] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Bulk import states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showFormatGuide, setShowFormatGuide] = useState(true);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importDefaultClassId, setImportDefaultClassId] = useState(data.classes[0]?.id || '');
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [importLoading, setImportLoading] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);
  const [importReport, setImportReport] = useState<{
    ok: boolean;
    preview: boolean;
    totalRows: number;
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
    errorCount: number;
    rows: Array<{
      row: number;
      status: 'create' | 'update' | 'skip' | 'error';
      fullName: string;
      classId: string;
      className: string;
      gender: 'L' | 'P';
      nis: string;
      nisn: string;
      studentCode: string;
      pin: string;
      message: string;
    }>;
  } | null>(null);

  const filtered = data.students.filter((s) => {
    if (filterClass && s.classId !== filterClass) return false;
    if (search && !`${s.fullName} ${s.studentCode} ${s.nisn}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  function toggleRevealPin(studentId: string) {
    setRevealedPins((prev) => ({ ...prev, [studentId]: !prev[studentId] }));
  }

  async function handleCopyCreds(s: TeacherWorkspaceData['students'][number]) {
    const text = s.displayPin
      ? `Nama: ${s.fullName}\nKode Peserta: ${s.studentCode}\nPIN Login: ${s.displayPin}`
      : `Nama: ${s.fullName}\nKode Peserta: ${s.studentCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStudentId(s.id);
      pushToast(`Kode & PIN ${s.fullName} disalin.`, 'success');
      setTimeout(() => {
        setCopiedStudentId((curr) => (curr === s.id ? null : curr));
      }, 2000);
    } catch {
      pushToast('Gagal menyalin ke clipboard.', 'error');
    }
  }

  async function handleResetPin(studentId: string, customPin?: string) {
    setSavingPin(true);
    try {
      const res = await apiFetch<{ ok: boolean; id: string; studentCode: string; displayPin: string }>(`/api/students/${studentId}/pin`, {
        method: 'PUT',
        body: JSON.stringify({ pin: (customPin ?? newPinInput).trim() }),
      });
      setRevealedPins((prev) => ({ ...prev, [studentId]: true }));
      setEditingPinId(null);
      setNewPinInput('');
      pushToast(`PIN untuk ${res.studentCode} diperbarui menjadi ${res.displayPin}.`, 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memperbarui PIN peserta.', 'error');
    } finally {
      setSavingPin(false);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ student: { studentCode: string }; initialPin: string }>('/api/students', {
        method: 'POST',
        body: JSON.stringify({ fullName, classId, nis, nisn, gender, studentCode, pin }),
      });
      setLastCreatedCreds({ code: res.student.studentCode, pin: res.initialPin });
      setFullName('');
      setNis('');
      setNisn('');
      setStudentCode('');
      setPin('');
      pushToast('Peserta didik berhasil ditambahkan.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menambah peserta.', 'error');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/students/${id}`, { method: 'DELETE' });
      pushToast('Data peserta dihapus.', 'info');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus peserta.', 'error');
    }
  }

  async function handleDownloadTemplate(format: 'xlsx' | 'csv') {
    setDownloadingTpl(true);
    try {
      const filename = format === 'csv' ? 'format_upload_peserta_mad_cbt.csv' : 'format_upload_peserta_mad_cbt.xlsx';
      await downloadAuthenticatedFile(`/api/students/template?format=${format}`, filename);
      pushToast(`Template ${format.toUpperCase()} berhasil diunduh.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunduh template peserta.', 'error');
    } finally {
      setDownloadingTpl(false);
    }
  }

  async function runImportRequest(file: File, preview: boolean, defClassId = importDefaultClassId, dupMode = duplicateMode) {
    setImportLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('defaultClassId', defClassId);
      formData.append('duplicateMode', dupMode);
      formData.append('preview', preview ? 'true' : 'false');
      const report = await apiFetch<NonNullable<typeof importReport>>(`/api/students/import?preview=${preview ? 'true' : 'false'}`, {
        method: 'POST',
        body: formData,
      });
      setImportReport(report);
      if (preview) {
        if (report.totalRows === 0) {
          pushToast('Tidak ada baris data yang ditemukan pada berkas.', 'info');
        } else {
          pushToast(`Pratinjau siap: ${report.importedCount} baru, ${report.updatedCount} perbarui, ${report.errorCount} perlu perbaikan.`, 'info');
        }
      } else {
        pushToast(
          `Impor selesai: ${report.importedCount} ditambahkan, ${report.updatedCount} diperbarui, ${report.skippedCount} dilewati.`,
          report.importedCount + report.updatedCount > 0 ? 'success' : 'info',
        );
        if (report.importedCount + report.updatedCount > 0) {
          onRefresh();
        }
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memproses berkas peserta.', 'error');
    } finally {
      setImportLoading(false);
    }
  }

  function handleSelectImportFile(file: File | null) {
    setImportFile(file);
    setImportReport(null);
    if (file) {
      void runImportRequest(file, true);
    }
  }

  function handleExportImportedCredentials() {
    if (!importReport) return;
    const validRows = importReport.rows.filter((r) => r.status === 'create' || r.status === 'update');
    if (validRows.length === 0) return;
    const header = ['No', 'Nama Lengkap', 'Kelas', 'JK', 'NIS', 'NISN', 'Kode Peserta', 'PIN Login'];
    const escapeCell = (v: string) => (/[",\n\r;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [
      header.join(','),
      ...validRows.map((r, idx) =>
        [String(idx + 1), r.fullName, r.className, r.gender, r.nis, r.nisn, r.studentCode, r.pin].map(escapeCell).join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `akun_peserta_hasil_impor_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Tambah Peserta Didik Baru</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Nama Lengkap Peserta Didik"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <select
            required
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">Pilih Kelas...</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as 'L' | 'P')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select>
          <input
            type="text"
            placeholder="NIS (opsional)"
            value={nis}
            onChange={(e) => setNis(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="NISN (opsional)"
            value={nisn}
            onChange={(e) => setNisn(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Kode (auto)"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="PIN (auto=kode)"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={data.classes.length === 0}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Simpan Peserta Didik</span>
          </button>
          {lastCreatedCreds && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              Terdaftar — Kode Peserta: <span className="font-mono-nums font-bold">{lastCreatedCreds.code}</span> · PIN: <span className="font-mono-nums font-bold">{lastCreatedCreds.pin}</span>
            </p>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Upload Data Peserta Didik Massal (Excel / CSV)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Unduh template resmi, isi daftar peserta di Excel atau Google Sheets, lalu unggah untuk membuat ratusan akun sekaligus.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingTpl}
              onClick={() => handleDownloadTemplate('xlsx')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Format Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={downloadingTpl}
              onClick={() => handleDownloadTemplate('csv')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Format CSV (.csv)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFormatGuide((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium whitespace-nowrap shrink-0"
            >
              {showFormatGuide ? 'Sembunyikan Panduan Format' : 'Lihat Panduan Format'}
            </button>
          </div>
        </div>

        {showFormatGuide && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Struktur Kolom Upload (.xlsx / .xls / .csv)
              </p>
              <span className="text-[11px] text-slate-500">
                Template Excel sudah disertai sheet Panduan & Daftar Nama Kelas sekolah Anda.
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-1.5 pr-3 font-semibold">Nama Kolom</th>
                    <th className="py-1.5 px-3 font-semibold">Status</th>
                    <th className="py-1.5 px-3 font-semibold">Contoh Isi</th>
                    <th className="py-1.5 pl-3 font-semibold">Aturan Pengisian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-slate-700 dark:text-slate-300">
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">Nama Lengkap</td>
                    <td className="py-1.5 px-3 text-rose-600 font-semibold">Wajib</td>
                    <td className="py-1.5 px-3">Ahmad Fauzi</td>
                    <td className="py-1.5 pl-3">Nama lengkap peserta didik.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">Kelas</td>
                    <td className="py-1.5 px-3 text-amber-600 font-semibold">Wajib / Default</td>
                    <td className="py-1.5 px-3">{data.classes[0]?.name || 'Kelas 4A'}</td>
                    <td className="py-1.5 pl-3">Samakan dengan nama kelas di sistem, atau kosongkan jika memakai Kelas Default di bawah.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">Jenis Kelamin (L/P)</td>
                    <td className="py-1.5 px-3 text-slate-500">Opsional</td>
                    <td className="py-1.5 px-3">L atau P</td>
                    <td className="py-1.5 pl-3">Isi L (Laki-laki) atau P (Perempuan). Default L jika kosong.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">NIS</td>
                    <td className="py-1.5 px-3 text-slate-500">Opsional</td>
                    <td className="py-1.5 px-3 font-mono-nums">2026001</td>
                    <td className="py-1.5 pl-3">Nomor Induk Sekolah. Dibuat otomatis jika dikosongkan.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">NISN</td>
                    <td className="py-1.5 px-3 text-slate-500">Opsional</td>
                    <td className="py-1.5 px-3 font-mono-nums">0151234501</td>
                    <td className="py-1.5 pl-3">10 digit NISN. Dibuat otomatis jika dikosongkan.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">Kode Peserta</td>
                    <td className="py-1.5 px-3 text-slate-500">Opsional</td>
                    <td className="py-1.5 px-3 font-mono-nums">PES-202</td>
                    <td className="py-1.5 pl-3">Kode login siswa. Kosongkan untuk dibuat otomatis sesuai jenjang kelas.</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-mono-nums font-semibold">PIN Login</td>
                    <td className="py-1.5 px-3 text-slate-500">Opsional</td>
                    <td className="py-1.5 px-3 font-mono-nums">482910</td>
                    <td className="py-1.5 pl-3">Minimal 4 karakter. Jika kosong, PIN otomatis sama dengan Kode Peserta.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Kelas Default (jika kolom Kelas di file kosong)
            </label>
            <select
              value={importDefaultClassId}
              onChange={(e) => {
                const nextClassId = e.target.value;
                setImportDefaultClassId(nextClassId);
                if (importFile && (!importReport || importReport.preview)) {
                  void runImportRequest(importFile, true, nextClassId, duplicateMode);
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Wajib isi kolom Kelas di file</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Jika Kode Peserta / NISN Sudah Ada
            </label>
            <select
              value={duplicateMode}
              onChange={(e) => {
                const nextDup = e.target.value === 'update' ? 'update' : 'skip';
                setDuplicateMode(nextDup);
                if (importFile && (!importReport || importReport.preview)) {
                  void runImportRequest(importFile, true, importDefaultClassId, nextDup);
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="skip">Lewati peserta yang sudah terdaftar</option>
              <option value="update">Perbarui data peserta yang cocok</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Pilih File Excel (.xlsx / .xls) atau CSV (.csv)
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => handleSelectImportFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-blue-900/40 dark:file:text-blue-300 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {importReport && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {importReport.preview ? 'Pratinjau File:' : 'Hasil Impor:'} {importFile?.name || ''}
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  Total: <strong className="font-mono-nums">{importReport.totalRows}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Baru: <strong className="font-mono-nums">{importReport.importedCount}</strong>
                </span>
                {importReport.updatedCount > 0 && (
                  <span className="text-blue-700 dark:text-blue-400">
                    Perbarui: <strong className="font-mono-nums">{importReport.updatedCount}</strong>
                  </span>
                )}
                {importReport.skippedCount > 0 && (
                  <span className="text-amber-700 dark:text-amber-400">
                    Dilewati: <strong className="font-mono-nums">{importReport.skippedCount}</strong>
                  </span>
                )}
                {importReport.errorCount > 0 && (
                  <span className="text-rose-600 dark:text-rose-400">
                    Error: <strong className="font-mono-nums">{importReport.errorCount}</strong>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {importReport.preview ? (
                  <>
                    <button
                      type="button"
                      disabled={importLoading || (importReport.importedCount === 0 && importReport.updatedCount === 0) || !importFile}
                      onClick={() => importFile && runImportRequest(importFile, false)}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {importLoading
                          ? 'Menyimpan...'
                          : `Simpan ${importReport.importedCount + importReport.updatedCount} Peserta ke Database`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportFile(null);
                        setImportReport(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                    >
                      Batal
                    </button>
                  </>
                ) : (
                  <>
                    {importReport.importedCount + importReport.updatedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleExportImportedCredentials}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Akun & PIN Hasil Impor (.csv)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setImportFile(null);
                        setImportReport(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
                    >
                      Tutup Ringkasan
                    </button>
                  </>
                )}
              </div>
            </div>

            {importReport.rows.length > 0 && (
              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-2.5 font-semibold">Baris</th>
                      <th className="py-2 px-2.5 font-semibold">Status</th>
                      <th className="py-2 px-2.5 font-semibold">Nama Lengkap</th>
                      <th className="py-2 px-2.5 font-semibold">Kelas</th>
                      <th className="py-2 px-2.5 font-semibold">L/P</th>
                      <th className="py-2 px-2.5 font-semibold">Kode Peserta</th>
                      <th className="py-2 px-2.5 font-semibold">PIN Login</th>
                      <th className="py-2 px-2.5 font-semibold">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importReport.rows.map((row) => (
                      <tr key={`${row.row}-${row.studentCode}-${row.fullName}`}>
                        <td className="py-1.5 px-2.5 font-mono-nums text-slate-500">{row.row}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          {row.status === 'create' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> Baru
                            </span>
                          )}
                          {row.status === 'update' && (
                            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> Perbarui
                            </span>
                          )}
                          {row.status === 'skip' && (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                              <AlertTriangle className="w-3 h-3" /> Lewati
                            </span>
                          )}
                          {row.status === 'error' && (
                            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                              <AlertTriangle className="w-3 h-3" /> Error
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 font-medium text-slate-900 dark:text-slate-100">{row.fullName}</td>
                        <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300">{row.className}</td>
                        <td className="py-1.5 px-2.5">{row.gender}</td>
                        <td className="py-1.5 px-2.5 font-mono-nums font-semibold text-blue-700 dark:text-blue-400">{row.studentCode || '-'}</td>
                        <td className="py-1.5 px-2.5 font-mono-nums">{row.pin || '-'}</td>
                        <td className="py-1.5 px-2.5 text-slate-500">{row.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Daftar Peserta Didik ({filtered.length})</h3>
            <p className="text-xs text-slate-500 mt-0.5">Kelola Kode Peserta dan PIN login untuk dibagikan kepada peserta didik.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllPins((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {showAllPins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showAllPins ? 'Sembunyikan Semua PIN' : 'Tampilkan Semua PIN'}</span>
            </button>
            <input
              type="search"
              placeholder="Cari nama / kode / NISN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="">Semua Kelas</option>
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 pr-3 font-medium">Nama Peserta</th>
                <th className="py-2.5 px-3 font-medium">Kode Peserta</th>
                <th className="py-2.5 px-3 font-medium">PIN Login</th>
                <th className="py-2.5 px-3 font-medium">NIS / NISN</th>
                <th className="py-2.5 px-3 font-medium">Kelas</th>
                <th className="py-2.5 pl-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Belum ada peserta didik pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const cls = data.classes.find((c) => c.id === s.classId);
                  const isPinVisible = showAllPins || !!revealedPins[s.id];
                  const isEditingPin = editingPinId === s.id;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-middle">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={s.avatarUrl || '/src/assets/images/avatar_student_boy_1796529330248.jpg'}
                            alt={s.fullName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <span>{s.fullName}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {s.studentCode}
                      </td>
                      <td className="py-2.5 px-3">
                        {isEditingPin ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={newPinInput}
                              onChange={(e) => setNewPinInput(e.target.value)}
                              placeholder="Kosong = acak 6 digit"
                              className="w-36 rounded border border-blue-400 dark:border-blue-600 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono-nums"
                            />
                            <button
                              type="button"
                              disabled={savingPin}
                              onClick={() => handleResetPin(s.id)}
                              className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              disabled={savingPin}
                              onClick={() => {
                                setEditingPinId(null);
                                setNewPinInput('');
                              }}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] whitespace-nowrap shrink-0"
                            >
                              Batal
                            </button>
                          </div>
                        ) : s.displayPin ? (
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <span className="font-mono-nums font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 min-w-[78px] inline-block text-center">
                              {isPinVisible ? s.displayPin : '••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleRevealPin(s.id)}
                              title={isPinVisible ? 'Sembunyikan PIN' : 'Lihat PIN'}
                              aria-label={isPinVisible ? `Sembunyikan PIN ${s.fullName}` : `Lihat PIN ${s.fullName}`}
                              className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                            >
                              {isPinVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyCreds(s)}
                              title="Salin Kode & PIN"
                              aria-label={`Salin Kode dan PIN ${s.fullName}`}
                              className="p-1 rounded text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
                            >
                              {copiedStudentId === s.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPinId(s.id);
                                setNewPinInput(s.displayPin || '');
                              }}
                              title="Ubah / Reset PIN"
                              aria-label={`Ubah PIN ${s.fullName}`}
                              className="p-1 rounded text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/30"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span className="text-[11px] text-slate-400 italic">PIN terenkripsi</span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPinId(s.id);
                                setNewPinInput('');
                              }}
                              className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Atur PIN</span>
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">{s.nis} / {s.nisn}</td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">{cls?.name || '-'}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          className="text-rose-600 hover:text-rose-700 p-1 rounded"
                          aria-label={`Hapus ${s.fullName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const GRADE_OPTIONS_BY_LEVEL: Record<EducationLevel, Array<{ value: number; label: string }>> = {
  'PAUD/TK': [
    { value: 0, label: 'PAUD / KB / TK A-B' },
  ],
  'SD/MI': [1, 2, 3, 4, 5, 6].map((g) => ({ value: g, label: `SD/MI Kelas ${g}` })),
  'SMP/MTs': [7, 8, 9].map((g) => ({ value: g, label: `SMP/MTs Kelas ${g}` })),
  'SMA/MA/SMK': [10, 11, 12].map((g) => ({ value: g, label: `SMA/MA/SMK Kelas ${g}` })),
  'Umum': [
    { value: 0, label: 'Program Umum / Kesetaraan' },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => ({ value: g, label: `Tingkat ${g}` })),
  ],
};

function inferLevelFromGrade(gradeLevel: number): EducationLevel {
  if (gradeLevel <= 0) return 'PAUD/TK';
  if (gradeLevel <= 6) return 'SD/MI';
  if (gradeLevel <= 9) return 'SMP/MTs';
  if (gradeLevel <= 12) return 'SMA/MA/SMK';
  return 'Umum';
}

export function ClassesManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [name, setName] = useState('');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('SD/MI');
  const [gradeLevel, setGradeLevel] = useState(4);
  const [homeroomTeacher, setHomeroomTeacher] = useState('');
  const [filterLevel, setFilterLevel] = useState<string>('');

  const gradeOptions = GRADE_OPTIONS_BY_LEVEL[educationLevel];

  function handleLevelChange(nextLevel: EducationLevel) {
    setEducationLevel(nextLevel);
    const firstOpt = GRADE_OPTIONS_BY_LEVEL[nextLevel][0];
    if (firstOpt) setGradeLevel(firstOpt.value);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name,
          educationLevel,
          gradeLevel,
          homeroomTeacher,
          academicYear: data.settings.academicYear,
        }),
      });
      setName('');
      setHomeroomTeacher('');
      pushToast('Kelas berhasil ditambahkan.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menambah kelas.', 'error');
    }
  }

  const visibleClasses = data.classes.filter((c) => {
    if (!filterLevel) return true;
    const lvl = c.educationLevel || inferLevelFromGrade(c.gradeLevel);
    return lvl === filterLevel;
  });

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-semibold">Tambah Kelas & Jenjang Pendidikan</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={educationLevel}
            onChange={(e) => handleLevelChange(e.target.value as EducationLevel)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="PAUD/TK">Jenjang PAUD / TK</option>
            <option value="SD/MI">Jenjang SD / MI</option>
            <option value="SMP/MTs">Jenjang SMP / MTs</option>
            <option value="SMA/MA/SMK">Jenjang SMA / MA / SMK</option>
            <option value="Umum">Umum / Kesetaraan</option>
          </select>
          <select
            value={gradeLevel}
            onChange={(e) => setGradeLevel(Number(e.target.value))}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            {gradeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Nama Kelas (mis. Kelas 7A / XII IPA 1)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Nama Wali Kelas"
            value={homeroomTeacher}
            onChange={(e) => setHomeroomTeacher(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          Simpan Kelas
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Kelas ({visibleClasses.length})</h3>
        <select
          value={filterLevel}
          onChange={(e) => setFilterLevel(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="">Semua Jenjang</option>
          <option value="PAUD/TK">PAUD / TK</option>
          <option value="SD/MI">SD / MI</option>
          <option value="SMP/MTs">SMP / MTs</option>
          <option value="SMA/MA/SMK">SMA / MA / SMK</option>
          <option value="Umum">Umum / Kesetaraan</option>
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleClasses.map((c) => {
          const count = data.students.filter((s) => s.classId === c.id).length;
          const level = c.educationLevel || inferLevelFromGrade(c.gradeLevel);
          return (
            <div key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">
                  {level} · {c.gradeLevel > 0 ? `Tingkat ${c.gradeLevel}` : 'Non-Tingkat'} · {c.academicYear}
                </p>
                <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{c.name}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Wali Kelas: {c.homeroomTeacher || '-'}</p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="font-mono-nums font-semibold text-blue-700 dark:text-blue-400">{count} peserta didik</span>
                <button
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/classes/${c.id}`, { method: 'DELETE' });
                      pushToast('Kelas dihapus.', 'info');
                      onRefresh();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Gagal menghapus kelas.', 'error');
                    }
                  }}
                  className="text-rose-600 hover:underline"
                >
                  Hapus
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SubjectsManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({ code, name, description }),
      });
      setCode('');
      setName('');
      setDescription('');
      pushToast('Mata pelajaran ditambahkan.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menambah mapel.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-base font-semibold">Tambah Mata Pelajaran</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Kode (mis. BIN-04)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Nama Mata Pelajaran"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Ringkasan ruang lingkup"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          Simpan Mata Pelajaran
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.subjects.map((s) => (
          <div key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-mono-nums text-slate-500">{s.code}</p>
              <h4 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{s.name}</h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{s.description || 'Belum ada deskripsi.'}</p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                {data.materials.filter((m) => m.subjectId === s.id).length} materi · {data.questions.filter((q) => q.subjectId === s.id).length} soal
              </span>
              <button
                onClick={async () => {
                  try {
                    await apiFetch(`/api/subjects/${s.id}`, { method: 'DELETE' });
                    pushToast('Mata pelajaran dihapus.', 'info');
                    onRefresh();
                  } catch (err) {
                    pushToast(err instanceof Error ? err.message : 'Gagal menghapus mata pelajaran.', 'error');
                  }
                }}
                className="text-rose-600 hover:underline"
              >
                Hapus
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DocumentUploadManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [subjectId, setSubjectId] = useState(data.subjects[0]?.id || '');
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [regenCount, setRegenCount] = useState<number>(10);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('cbt');
  const [cbtPreset, setCbtPreset] = useState<'cbt_mix' | 'pg' | 'pg_kompleks' | 'menjodohkan'>('cbt_mix');
  const [nonCbtPreset, setNonCbtPreset] = useState<'mixed' | 'pg' | 'pg_bs_isian' | 'hots'>('mixed');
  const [difficultyMix, setDifficultyMix] = useState<'mixed' | DifficultyLevel>('mixed');
  const [autoPublish, setAutoPublish] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [downloadingDocTpl, setDownloadingDocTpl] = useState<'docx' | 'xlsx' | 'txt' | null>(null);
  const [showTemplateGuide, setShowTemplateGuide] = useState(false);

  const activeDocQuestionTypes = deliveryMode === 'cbt' ? cbtPreset : nonCbtPreset;
  const activeDocAllowedTypes: QuestionType[] | undefined =
    deliveryMode === 'cbt' && cbtPreset === 'cbt_mix'
      ? sanitizeCbtQuestionTypes(data.settings.questionTypesByMode?.cbt)
      : undefined;

  const uploadPresetValues = [0, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
  const questionPresetValues = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100];

  function normalizeUploadCount(val: number): number {
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.max(5, Math.min(100, Math.round(val)));
  }

  function normalizeGenCount(val: number): number {
    if (!Number.isFinite(val)) return 10;
    return Math.max(5, Math.min(100, Math.round(val)));
  }

  const selectedDoc = data.documents.find((d) => d.id === selectedDocId) || data.documents[0];
  const [editChapter, setEditChapter] = useState('');
  const [editSubchapter, setEditSubchapter] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editExplanation, setEditExplanation] = useState('');

  React.useEffect(() => {
    if (selectedDoc) {
      setEditChapter(selectedDoc.extractedPayload.chapter);
      setEditSubchapter(selectedDoc.extractedPayload.subchapter);
      setEditSummary(selectedDoc.extractedPayload.summary);
      setEditExplanation(selectedDoc.extractedPayload.simpleExplanation.join('\n\n'));
    }
  }, [selectedDoc?.id]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      pushToast('Pilih berkas dokumen terlebih dahulu.', 'error');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('subjectId', subjectId);
      form.append('classId', classId);
      const normalizedUploadCount = normalizeUploadCount(questionCount);
      form.append('questionCount', String(normalizedUploadCount));
      form.append('deliveryMode', deliveryMode);
      form.append('questionTypes', activeDocQuestionTypes);
      if (activeDocAllowedTypes) {
        form.append('allowedTypes', JSON.stringify(activeDocAllowedTypes));
      }
      form.append('difficultyMix', difficultyMix);
      form.append('autoPublish', autoPublish ? 'true' : 'false');
      const uploaded = await apiFetch<DocumentRecord & { autoPublished?: boolean; questionsCreated?: number }>('/api/documents/upload', {
        method: 'POST',
        body: form,
      });
      setFile(null);
      if (docFileInputRef.current) docFileInputRef.current.value = '';
      setSelectedDocId(uploaded.id);
      if (uploaded.autoPublished) {
        pushToast(
          `Berhasil! Materi dan ${uploaded.questionsCreated ?? 0} soal otomatis diterbitkan ke Materi & Bank Soal.`,
          'success',
        );
      } else {
        const candCount = uploaded.extractedPayload?.candidateQuestions?.length || 0;
        pushToast(`Dokumen diproses (+${candCount} soal siap tinjau). Periksa hasil sebelum publikasi.`, 'success');
      }
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleRegenerateDocQuestions(doc: DocumentRecord, append: boolean) {
    setRegenerating(true);
    try {
      const targetCount = normalizeGenCount(regenCount);
      setRegenCount(targetCount);
      const res = await apiFetch<{
        document: DocumentRecord;
        generatedCount: number;
        pushedToBank: number;
        note: string;
      }>(`/api/documents/${doc.id}/generate-questions`, {
        method: 'POST',
        body: JSON.stringify({
          questionCount: targetCount,
          deliveryMode,
          questionTypes: activeDocQuestionTypes,
          allowedTypes: activeDocAllowedTypes,
          difficultyMix,
          append,
          publishToBank: doc.status === 'approved',
        }),
      });
      pushToast(
        doc.status === 'approved'
          ? `${res.generatedCount} soal dibuat & ${res.pushedToBank} soal ditambahkan ke Bank Soal.`
          : `${res.generatedCount} soal berhasil digenerate ulang pada dokumen ini.`,
        'success',
      );
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat soal otomatis.', 'error');
    } finally {
      setRegenerating(false);
    }
  }

  async function handleSaveEdits(doc: DocumentRecord) {
    try {
      await apiFetch(`/api/documents/${doc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          extractedPayload: {
            ...doc.extractedPayload,
            chapter: editChapter,
            subchapter: editSubchapter,
            summary: editSummary,
            simpleExplanation: editExplanation
              .split(/\n\n+/)
              .map((s) => s.trim())
              .filter(Boolean),
          },
        }),
      });
      pushToast('Hasil ekstraksi diperbarui.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.', 'error');
    }
  }

  async function handlePublish(docId: string) {
    try {
      const res = await apiFetch<{ questionsCreated: number }>(`/api/documents/${docId}/publish`, { method: 'POST' });
      pushToast(`Materi disetujui & dipublikasikan (+${res.questionsCreated} soal dari dokumen).`, 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mempublikasikan materi.', 'error');
    }
  }

  async function handleDownloadDocTemplate(format: 'docx' | 'xlsx' | 'txt') {
    setDownloadingDocTpl(format);
    try {
      const subjName = data.subjects.find((s) => s.id === subjectId)?.name || '';
      const clsName = data.classes.find((c) => c.id === classId)?.name || '';
      const params = new URLSearchParams({ format });
      if (subjName) params.set('subjectName', subjName);
      if (clsName) params.set('classLevel', clsName);
      await downloadAuthenticatedFile(
        `/api/documents/template?${params.toString()}`,
        `template_dokumen_mad_cbt.${format}`,
      );
      pushToast(`Template dokumen .${format.toUpperCase()} berhasil diunduh.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunduh template dokumen.', 'error');
    } finally {
      setDownloadingDocTpl(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-600" />
              <span>Template Dokumen Terstruktur (Mudah Dibaca & Diproses AI)</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Unduh template resmi berpenanda khusus agar AI langsung mengenali Mata Pelajaran, Bab, Subbab, Tujuan, Penjelasan, Rumus, dan Soal Latihan secara konsisten.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTemplateGuide((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1"
          >
            <span>{showTemplateGuide ? 'Tutup Panduan Tag' : 'Lihat Panduan Struktur Tag'}</span>
            {showTemplateGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={downloadingDocTpl !== null}
            onClick={() => handleDownloadDocTemplate('docx')}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{downloadingDocTpl === 'docx' ? 'Menyiapkan...' : 'Unduh Template Word (.docx)'}</span>
          </button>
          <button
            type="button"
            disabled={downloadingDocTpl !== null}
            onClick={() => handleDownloadDocTemplate('xlsx')}
            className="px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{downloadingDocTpl === 'xlsx' ? 'Menyiapkan...' : 'Unduh Template Excel (.xlsx)'}</span>
          </button>
          <button
            type="button"
            disabled={downloadingDocTpl !== null}
            onClick={() => handleDownloadDocTemplate('txt')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloadingDocTpl === 'txt' ? 'Menyiapkan...' : 'Unduh Template Teks (.txt)'}</span>
          </button>
        </div>

        {showTemplateGuide && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-xs space-y-2">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Struktur Tag Penanda Otomatis di Dokumen Word/Teks:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                [MATA_PELAJARAN] · [KELAS_JENJANG] · [BAB] · [SUBBAB]
              </div>
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                [TUJUAN_PEMBELAJARAN] · [KOMPETENSI] · [KONSEP_UTAMA]
              </div>
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                [PENJELASAN_MATERI] · [RUMUS] · [CONTOH_SEHARI_HARI]
              </div>
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                [CONTOH_PENYELESAIAN] · [KESALAHAN_UMUM] · [RANGKUMAN]
              </div>
              <div className="p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 sm:col-span-2">
                [SOAL_LATIHAN] dengan penanda [PG], [PG_KOMPLEKS], [MENJODOHKAN], [URAIAN], [BENAR_SALAH], [ISIAN_SINGKAT]
              </div>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleUpload} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <span>Unggah Dokumen & Auto-Generate Materi + Soal</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Unggah PDF, DOCX, DOC, PPTX, XLSX, TXT, JPG, atau PNG (maks. 15 MB). Sistem otomatis menyusun materi pembelajaran dan membuat soal latihan beserta pembahasannya langsung dari dokumen Anda.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Mata Pelajaran</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Kelas / Jenjang</label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {data.classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Berkas Dokumen Sumber</label>
            <input
              ref={docFileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.pptx,.xlsx,.txt,.jpg,.jpeg,.png"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Mode Target Pembuatan Soal
              </span>
              <p className="text-[11px] text-slate-500">
                {deliveryMode === 'cbt'
                  ? 'Mode CBT hanya menampilkan dan menghasilkan PG Biasa, PG Kompleks, dan Menjodohkan.'
                  : 'Mode Non-CBT mendukung seluruh jenis soal termasuk Isian Singkat dan Uraian.'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Jumlah Soal Auto-Generate (5–100 butir)
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={uploadPresetValues.includes(questionCount) ? String(questionCount) : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setQuestionCount(Number(e.target.value));
                  }}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="0">0 (Hanya ekstrak materi)</option>
                  {questionPresetValues.map((cnt) => (
                    <option key={cnt} value={cnt}>{cnt} Soal + Pembahasan</option>
                  ))}
                  {!uploadPresetValues.includes(questionCount) && (
                    <option value="custom">Kustom ({questionCount} soal)</option>
                  )}
                </select>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={questionCount}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setQuestionCount(Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 0);
                  }}
                  onBlur={() => setQuestionCount((prev) => normalizeUploadCount(prev))}
                  title="Masukkan angka 0 atau 5 sampai 100 butir soal"
                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-nums text-center"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                {deliveryMode === 'cbt' ? 'Tipe Soal Mode CBT' : 'Tipe Soal Mode Non-CBT'}
              </label>
              {deliveryMode === 'cbt' ? (
                <select
                  value={cbtPreset}
                  onChange={(e) => setCbtPreset(e.target.value as 'cbt_mix' | 'pg' | 'pg_kompleks' | 'menjodohkan')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                >
                  <option value="cbt_mix">Campuran CBT (PG Biasa, PG Kompleks, Menjodohkan)</option>
                  <option value="pg">Pilihan Ganda Biasa (A–D)</option>
                  <option value="pg_kompleks">Pilihan Ganda Kompleks</option>
                  <option value="menjodohkan">PG Menghubungkan (Menjodohkan)</option>
                </select>
              ) : (
                <select
                  value={nonCbtPreset}
                  onChange={(e) => setNonCbtPreset(e.target.value as 'mixed' | 'pg' | 'pg_bs_isian' | 'hots')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                >
                  <option value="mixed">Campuran Lengkap (Semua Tipe termasuk Isian & Uraian)</option>
                  <option value="pg">Pilihan Ganda Saja (A–D)</option>
                  <option value="pg_bs_isian">PG + Benar/Salah + Isian Singkat</option>
                  <option value="hots">HOTS (PG Kompleks, Isian & Uraian)</option>
                </select>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Tingkat Kesulitan</label>
              <select
                value={difficultyMix}
                onChange={(e) => setDifficultyMix(e.target.value as 'mixed' | DifficultyLevel)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="mixed">Campuran (Mudah, Sedang, Sulit)</option>
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sulit">Sulit</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPublish}
              onChange={(e) => setAutoPublish(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Otomatis buat & publikasikan ke menu Materi dan Bank Soal setelah unggah</span>
          </label>
          <button
            type="submit"
            disabled={uploading}
            className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>
              {uploading
                ? 'Memproses Materi & Soal...'
                : autoPublish
                  ? 'Unggah & Otomatis Buat Materi + Soal'
                  : 'Unggah & Ekstrak untuk Ditinjau'}
            </span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h4 className="text-sm font-semibold">Riwayat Dokumen ({data.documents.length})</h4>
          {data.documents.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada dokumen diunggah.</p>
          ) : (
            <div className="space-y-2">
              {data.documents.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    selectedDoc?.id === doc.id
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{doc.fileName}</span>
                    <span className={`text-[11px] font-medium shrink-0 ${doc.status === 'approved' ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {doc.status === 'approved' ? 'Dipublikasikan' : 'Perlu Verifikasi'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {Math.round(doc.fileSize / 1024)} KB · {doc.extractionReport.extractionMethod}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          {!selectedDoc ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <FileText className="w-8 h-8 mx-auto mb-2 text-slate-400" />
              Pilih atau unggah dokumen untuk memeriksa hasil ekstraksi.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">{selectedDoc.fileName}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedDoc.extractionReport.confidenceNote}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleSaveEdits(selectedDoc)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Simpan Koreksi
                  </button>
                  {selectedDoc.status !== 'approved' && (
                    <button
                      onClick={() => handlePublish(selectedDoc.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui & Publikasikan</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-1.5">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">Bagian Ditemukan</p>
                  {selectedDoc.extractionReport.foundParts.length === 0 ? (
                    <p className="text-slate-500">Belum ada bagian terstruktur yang terbaca.</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                      {selectedDoc.extractionReport.foundParts.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  )}
                </div>
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-3.5 space-y-1.5">
                  <p className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Belum Tersedia / Perlu Dilengkapi Guru</span>
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    {[...selectedDoc.extractionReport.missingParts, ...selectedDoc.extractionReport.needsInfo, ...selectedDoc.extractionReport.unreadablePages].map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bab</label>
                    <input
                      type="text"
                      value={editChapter}
                      onChange={(e) => setEditChapter(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subbab / Judul Materi</label>
                    <input
                      type="text"
                      value={editSubchapter}
                      onChange={(e) => setEditSubchapter(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Penjelasan Materi (pisahkan paragraf dengan baris kosong)</label>
                  <textarea
                    rows={5}
                    value={editExplanation}
                    onChange={(e) => setEditExplanation(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rangkuman</label>
                  <textarea
                    rows={2}
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h5 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Soal Hasil Ekstraksi / Auto-Generate ({selectedDoc.extractedPayload.candidateQuestions.length} butir)
                        </h5>
                        <p className="text-[11px] text-slate-500">
                          {deliveryMode === 'cbt'
                            ? 'Mode CBT aktif — hanya memproses PG Biasa, PG Kompleks, dan Menjodohkan.'
                            : 'Mode Non-CBT aktif — seluruh jenis soal termasuk Isian & Uraian tersedia.'}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => setDeliveryMode('cbt')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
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
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            deliveryMode === 'non_cbt'
                              ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Mode Non-CBT
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {deliveryMode === 'cbt' ? (
                          <select
                            value={cbtPreset}
                            onChange={(e) => setCbtPreset(e.target.value as 'cbt_mix' | 'pg' | 'pg_kompleks' | 'menjodohkan')}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                          >
                            <option value="cbt_mix">Campuran CBT (PG, PG Kompleks, Menjodohkan)</option>
                            <option value="pg">PG Biasa (A–D)</option>
                            <option value="pg_kompleks">PG Kompleks</option>
                            <option value="menjodohkan">PG Menghubungkan</option>
                          </select>
                        ) : (
                          <select
                            value={nonCbtPreset}
                            onChange={(e) => setNonCbtPreset(e.target.value as 'mixed' | 'pg' | 'pg_bs_isian' | 'hots')}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                          >
                            <option value="mixed">Campuran Lengkap (Semua Tipe)</option>
                            <option value="pg">PG Biasa Saja (A–D)</option>
                            <option value="pg_bs_isian">PG + Benar/Salah + Isian Singkat</option>
                            <option value="hots">HOTS (PG Kompleks, Isian & Uraian)</option>
                          </select>
                        )}
                        <select
                          value={questionPresetValues.includes(regenCount) ? String(regenCount) : 'custom'}
                          onChange={(e) => {
                            if (e.target.value !== 'custom') setRegenCount(Number(e.target.value));
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                        >
                          {questionPresetValues.map((cnt) => (
                            <option key={cnt} value={cnt}>{cnt} butir</option>
                          ))}
                          {!questionPresetValues.includes(regenCount) && (
                            <option value="custom">{regenCount} butir</option>
                          )}
                        </select>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          value={regenCount}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setRegenCount(Number.isFinite(val) ? Math.max(1, Math.min(100, val)) : 5);
                          }}
                          onBlur={() => setRegenCount((prev) => normalizeGenCount(prev))}
                          title="Jumlah soal 5–100 butir"
                          className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-mono-nums text-center"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => handleRegenerateDocQuestions(selectedDoc, false)}
                          className="px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{regenerating ? `Membuat ${regenCount} soal...` : 'Generate Ulang Soal'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={regenerating}
                          onClick={() => handleRegenerateDocQuestions(selectedDoc, true)}
                          className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{selectedDoc.status === 'approved' ? '+ Tambah Soal ke Bank' : '+ Tambah Soal Lagi'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {selectedDoc.extractedPayload.candidateQuestions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum ada butir soal pada dokumen ini. Klik &ldquo;Generate Ulang Soal&rdquo; untuk membuat soal otomatis dari isi dokumen.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {selectedDoc.extractedPayload.candidateQuestions.map((cq, qIdx) => (
                        <div key={qIdx} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1 bg-slate-50/50 dark:bg-slate-950/40">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-blue-700 dark:text-blue-400">
                              #{qIdx + 1} · {cq.type.toUpperCase()} · {cq.difficulty}
                            </span>
                            <span className="font-mono-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              Kunci: {cq.correctAnswer}
                            </span>
                          </div>
                          <p className="font-medium text-slate-900 dark:text-slate-100 whitespace-pre-line">{cq.prompt}</p>
                          {cq.options && cq.options.length > 0 && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                              Opsi: {cq.options.map((o, oi) => `${String.fromCharCode(65 + oi)}. ${o}`).join(' · ')}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-500">
                            Pembahasan: {cq.reasonCorrect || cq.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MaterialsManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const [matTab, setMatTab] = useState<'list' | 'bulk' | 'single'>('list');
  const [viewMode, setViewMode] = useState<'hierarchy' | 'flat'>('hierarchy');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [searchText, setSearchText] = useState('');

  // Single create states
  const [title, setTitle] = useState('');
  const [chapter, setChapter] = useState('');
  const [subchapter, setSubchapter] = useState('');
  const [subjectId, setSubjectId] = useState(data.subjects[0]?.id || '');
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [objectivesText, setObjectivesText] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [dailyExample, setDailyExample] = useState('');
  const [formulaText, setFormulaText] = useState('');
  const [mistakeText, setMistakeText] = useState('');
  const [summary, setSummary] = useState('');
  const [illustrationUrl, setIllustrationUrl] = useState<string | undefined>(undefined);
  const [illustrationCaption, setIllustrationCaption] = useState<string | undefined>(undefined);

  // Edit existing material states
  const [editingMat, setEditingMat] = useState<MaterialRecord | null>(null);
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editClassId, setEditClassId] = useState('');
  const [editChapter, setEditChapter] = useState('');
  const [editSubchapter, setEditSubchapter] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editObjectives, setEditObjectives] = useState('');
  const [editSections, setEditSections] = useState('');
  const [editExamples, setEditExamples] = useState('');
  const [editFormulas, setEditFormulas] = useState('');
  const [editMistakes, setEditMistakes] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editIllustrationUrl, setEditIllustrationUrl] = useState<string | undefined>(undefined);
  const [editIllustrationCaption, setEditIllustrationCaption] = useState<string | undefined>(undefined);
  const [savingEdit, setSavingEdit] = useState(false);

  function startEditMaterial(m: MaterialRecord) {
    setEditingMat(m);
    setEditSubjectId(m.subjectId);
    setEditClassId(m.classId);
    setEditChapter(m.chapter);
    setEditSubchapter(m.subchapter);
    setEditTitle(m.title);
    setEditObjectives((m.learningObjectives || []).join('\n'));
    setEditSections((m.kidFriendlySections || []).join('\n\n'));
    setEditExamples((m.dailyLifeExamples || []).join('\n'));
    setEditFormulas((m.formulas || []).map((f) => (f.usage ? `${f.formula} | ${f.usage}` : f.formula)).join('\n'));
    setEditMistakes((m.commonMistakes || []).join('\n'));
    setEditSummary(m.summary || '');
    setEditIllustrationUrl(m.illustrationUrl);
    setEditIllustrationCaption(m.illustrationCaption);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMat) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/materials/${editingMat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          subjectId: editSubjectId,
          classId: editClassId,
          chapter: editChapter,
          subchapter: editSubchapter,
          title: editTitle,
          learningObjectives: editObjectives.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          kidFriendlySections: editSections.split(/\n{2,}|\n/).map((s) => s.trim()).filter(Boolean),
          dailyLifeExamples: editExamples.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          formulas: editFormulas
            .split(/\n+/)
            .map((l) => l.trim())
            .filter(Boolean)
            .map((l) => {
              const [formula, usage] = l.split('|').map((p) => p.trim());
              return { formula: formula || l, usage: usage || 'Gunakan sesuai langkah materi.' };
            }),
          commonMistakes: editMistakes.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          summary: editSummary,
          illustrationUrl: editIllustrationUrl || '',
          illustrationCaption: editIllustrationCaption || '',
        }),
      });
      setEditingMat(null);
      pushToast('Struktur & isi materi berhasil diperbarui.', 'success');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memperbarui materi.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/materials', {
        method: 'POST',
        body: JSON.stringify({
          title,
          chapter,
          subchapter: subchapter || title,
          subjectId,
          classId,
          learningObjectives: objectivesText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          kidFriendlySections: bodyText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          dailyLifeExamples: dailyExample ? [dailyExample] : [],
          formulas: formulaText ? [{ formula: formulaText, usage: 'Gunakan sesuai langkah pada contoh soal.' }] : [],
          commonMistakes: mistakeText ? [mistakeText] : [],
          summary,
          illustrationUrl,
          illustrationCaption,
          isApproved: true,
        }),
      });
      setTitle('');
      setChapter('');
      setSubchapter('');
      setObjectivesText('');
      setBodyText('');
      setDailyExample('');
      setFormulaText('');
      setMistakeText('');
      setSummary('');
      setIllustrationUrl(undefined);
      setIllustrationCaption(undefined);
      pushToast('Materi baru berhasil disimpan.', 'success');
      setMatTab('list');
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan materi.', 'error');
    }
  }

  async function handleReorderMaterial(matId: string, dir: -1 | 1) {
    const ordered = [...data.materials].sort((a, b) => a.orderIndex - b.orderIndex);
    const idx = ordered.findIndex((m) => m.id === matId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ordered.length) return;
    const [item] = ordered.splice(idx, 1);
    ordered.splice(target, 0, item!);
    try {
      await apiFetch('/api/materials/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds: ordered.map((m) => m.id) }),
      });
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengubah urutan materi.', 'error');
    }
  }

  const sortedMaterials = [...data.materials]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .filter((m) => {
      if (filterSubject && m.subjectId !== filterSubject) return false;
      if (filterClass && m.classId !== filterClass) return false;
      if (searchText && !`${m.title} ${m.chapter} ${m.subchapter} ${m.summary}`.toLowerCase().includes(searchText.toLowerCase())) {
        return false;
      }
      return true;
    });

  // Group into Mapel -> Bab -> Subbab/Materials
  const groupedHierarchy = new Map<string, Map<string, MaterialRecord[]>>();
  for (const m of sortedMaterials) {
    const subjName = data.subjects.find((s) => s.id === m.subjectId)?.name || 'Lainnya';
    if (!groupedHierarchy.has(subjName)) groupedHierarchy.set(subjName, new Map());
    const chapMap = groupedHierarchy.get(subjName)!;
    const chapKey = m.chapter || 'Bab Umum';
    if (!chapMap.has(chapKey)) chapMap.set(chapKey, []);
    chapMap.get(chapKey)!.push(m);
  }

  function renderMaterialCard(m: MaterialRecord) {
    const subj = data.subjects.find((s) => s.id === m.subjectId);
    const cls = data.classes.find((c) => c.id === m.classId);
    const qCount = data.questions.filter((q) => q.materialId === m.id).length;

    return (
      <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {m.illustrationUrl && (
            <img
              src={m.illustrationUrl}
              alt={m.title}
              className="w-20 h-14 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0"
            />
          )}
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
              <span className="font-mono-nums font-semibold text-blue-700 dark:text-blue-400">#{m.orderIndex}</span>
              <span>· {cls ? cls.name : 'Umum'}</span>
              <span>· {subj?.name || '-'}</span>
              <span>· {m.chapter}</span>
              <span>› {m.subchapter}</span>
              <span className="font-mono-nums text-emerald-700 dark:text-emerald-400 font-medium">· {qCount} soal</span>
            </p>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate">{m.title}</span>
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{m.summary}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <button
            type="button"
            title="Naikkan urutan"
            onClick={() => handleReorderMaterial(m.id, -1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Turunkan urutan"
            onClick={() => handleReorderMaterial(m.id, 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => startEditMaterial(m)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1 hover:bg-blue-50 dark:hover:bg-blue-950/30"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiFetch(`/api/materials/${m.id}`, {
                  method: 'PUT',
                  body: JSON.stringify({ isApproved: !m.isApproved }),
                });
                onRefresh();
              } catch (err) {
                pushToast(err instanceof Error ? err.message : 'Gagal memperbarui status materi.', 'error');
              }
            }}
            className={`px-2.5 py-1.5 rounded-lg border font-medium ${m.isApproved ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-amber-300 text-amber-700'}`}
          >
            {m.isApproved ? 'Aktif' : 'Draf'}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiFetch(`/api/materials/${m.id}`, { method: 'DELETE' });
                pushToast('Materi dihapus.', 'info');
                onRefresh();
              } catch (err) {
                pushToast(err instanceof Error ? err.message : 'Gagal menghapus materi.', 'error');
              }
            }}
            className="text-rose-600 hover:underline px-1.5"
          >
            Hapus
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMatTab('list')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
              matTab === 'list' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Struktur & Daftar Materi ({data.materials.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMatTab('bulk')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
              matTab === 'bulk' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Input Materi Massal (AI & Tabel)</span>
          </button>
          <button
            type="button"
            onClick={() => setMatTab('single')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
              matTab === 'single' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Materi Satuan</span>
          </button>
        </div>
      </div>

      {matTab === 'bulk' && (
        <BulkMaterialsPanel
          subjects={data.subjects}
          classes={data.classes}
          onSaved={() => {
            setMatTab('list');
            onRefresh();
          }}
        />
      )}

      {matTab === 'single' && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-base font-semibold">Tambah Materi Pembelajaran Satuan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input type="text" required placeholder="Bab (mis. Bab 1: Pecahan)" value={chapter} onChange={(e) => setChapter(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="text" placeholder="Subbab (mis. 1.1 Pecahan Senilai)" value={subchapter} onChange={(e) => setSubchapter(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="text" required placeholder="Judul Materi" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <textarea rows={2} placeholder="Tujuan pembelajaran (pisahkan dengan Enter, opsional)..." value={objectivesText} onChange={(e) => setObjectivesText(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <textarea rows={3} required placeholder="Penjelasan bertahap sesuai jenjang peserta didik..." value={bodyText} onChange={(e) => setBodyText(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input type="text" placeholder="Contoh kehidupan sehari-hari" value={dailyExample} onChange={(e) => setDailyExample(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="text" placeholder="Rumus (opsional)" value={formulaText} onChange={(e) => setFormulaText(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="text" placeholder="Kesalahan umum yang dihindari" value={mistakeText} onChange={(e) => setMistakeText(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <input type="text" required placeholder="Rangkuman singkat materi" value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />

          <IllustrationPicker
            imageUrl={illustrationUrl}
            imageCaption={illustrationCaption}
            defaultPrompt={title || subchapter || chapter}
            subjectName={data.subjects.find((s) => s.id === subjectId)?.name}
            classLevel={data.classes.find((c) => c.id === classId)?.name}
            chapter={chapter}
            subchapter={subchapter}
            targetLabel="Materi"
            onChange={(next) => {
              setIllustrationUrl(next.imageUrl);
              setIllustrationCaption(next.imageCaption);
            }}
          />

          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
            Publikasikan Materi
          </button>
        </form>
      )}

      {editingMat && (
        <form onSubmit={handleSaveEdit} className="rounded-xl border-2 border-blue-500 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-blue-600" />
              <span>Edit Materi & Kategori: {editingMat.title}</span>
            </h3>
            <button
              type="button"
              onClick={() => setEditingMat(null)}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tutup</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Mata Pelajaran</label>
              <select value={editSubjectId} onChange={(e) => setEditSubjectId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Kelas</label>
              <select value={editClassId} onChange={(e) => setEditClassId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Bab</label>
              <input type="text" required value={editChapter} onChange={(e) => setEditChapter(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Subbab</label>
              <input type="text" required value={editSubchapter} onChange={(e) => setEditSubchapter(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Judul Materi</label>
              <input type="text" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Tujuan Pembelajaran (1 baris = 1 tujuan)</label>
              <textarea rows={2} value={editObjectives} onChange={(e) => setEditObjectives(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Contoh Sehari-hari (1 baris = 1 contoh)</label>
              <textarea rows={2} value={editExamples} onChange={(e) => setEditExamples(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Penjelasan Materi (pisahkan paragraf dengan baris kosong)</label>
            <textarea rows={4} value={editSections} onChange={(e) => setEditSections(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Rumus (format: Rumus | Kegunaan)</label>
              <textarea rows={2} value={editFormulas} onChange={(e) => setEditFormulas(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Kesalahan Umum yang Dihindari</label>
              <textarea rows={2} value={editMistakes} onChange={(e) => setEditMistakes(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Rangkuman Singkat</label>
            <input type="text" value={editSummary} onChange={(e) => setEditSummary(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" />
          </div>

          <IllustrationPicker
            imageUrl={editIllustrationUrl}
            imageCaption={editIllustrationCaption}
            defaultPrompt={editTitle || editSubchapter || editChapter}
            subjectName={data.subjects.find((s) => s.id === editSubjectId)?.name}
            classLevel={data.classes.find((c) => c.id === editClassId)?.name}
            chapter={editChapter}
            subchapter={editSubchapter}
            targetLabel="Materi"
            onChange={(next) => {
              setEditIllustrationUrl(next.imageUrl);
              setEditIllustrationCaption(next.imageCaption);
            }}
          />

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setEditingMat(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Batal
            </button>
            <button type="submit" disabled={savingEdit} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50">
              {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan Materi'}
            </button>
          </div>
        </form>
      )}

      {matTab === 'list' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Cari judul, bab, atau subbab..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <select value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
                <option value="">Semua Mata Pelajaran</option>
                {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
                <option value="">Semua Kelas</option>
                {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('hierarchy')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'hierarchy' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'border border-slate-300 dark:border-slate-700'}`}
              >
                Kelompok Mapel & Bab
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'flat' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'border border-slate-300 dark:border-slate-700'}`}
              >
                Daftar Berurutan
              </button>
            </div>
          </div>

          {sortedMaterials.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              Belum ada materi sesuai filter. Gunakan Input Materi Massal atau Tambah Materi Satuan.
            </div>
          ) : viewMode === 'flat' ? (
            <div className="space-y-3">{sortedMaterials.map((m) => renderMaterialCard(m))}</div>
          ) : (
            <div className="space-y-5">
              {Array.from(groupedHierarchy.entries()).map(([subjName, chapMap]) => (
                <div key={subjName} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                    Mata Pelajaran: {subjName}
                  </h4>
                  {Array.from(chapMap.entries()).map(([chapName, items]) => (
                    <div key={chapName} className="space-y-2.5 pl-2 border-l-2 border-blue-200 dark:border-blue-900">
                      <p className="text-xs font-bold text-blue-700 dark:text-blue-400 pl-2">
                        {chapName} ({items.length} subbab)
                      </p>
                      <div className="space-y-2 pl-2">{items.map((m) => renderMaterialCard(m))}</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface MatchingRowState {
  id: string;
  leftText: string;
  targets: string[];
}

export function QuestionBankManager({ data, onRefresh }: { data: TeacherWorkspaceData; onRefresh: () => void }) {
  const { pushToast } = useToast();
  const editorRef = useRef<HTMLFormElement | null>(null);

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [materialId, setMaterialId] = useState(data.materials[0]?.id || '');
  const [editorMode, setEditorMode] = useState<DeliveryMode>('cbt');
  const [cbtEditorType, setCbtEditorType] = useState<QuestionType>('pg');
  const [nonCbtEditorType, setNonCbtEditorType] = useState<QuestionType>('pg');
  const type: QuestionType = editorMode === 'cbt' ? cbtEditorType : nonCbtEditorType;
  const setType = (next: QuestionType) => {
    if (editorMode === 'cbt') {
      if (CBT_ALLOWED_QUESTION_TYPES.includes(next)) {
        setCbtEditorType(next);
      }
    } else {
      setNonCbtEditorType(next);
    }
  };
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('sedang');
  const [prompt, setPrompt] = useState('');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [imageCaption, setImageCaption] = useState<string | undefined>(undefined);

  // PG & PG Kompleks dynamic options
  const [pgOptions, setPgOptions] = useState<Array<{ label: string; text: string }>>([
    { label: 'A', text: '' },
    { label: 'B', text: '' },
    { label: 'C', text: '' },
    { label: 'D', text: '' },
  ]);
  const [pgSingleKey, setPgSingleKey] = useState('A');
  const [pgComplexKeys, setPgComplexKeys] = useState<string[]>(['A']);

  // Menjodohkan multi-column builder (2 to 4 columns)
  const [matchCols, setMatchCols] = useState<string[]>(['Pernyataan / Istilah', 'Pasangan 1']);
  const [matchRows, setMatchRows] = useState<MatchingRowState[]>([
    { id: 'mr_1', leftText: '', targets: [''] },
    { id: 'mr_2', leftText: '', targets: [''] },
    { id: 'mr_3', leftText: '', targets: [''] },
  ]);

  // Uraian customizable box config
  const [essayRows, setEssayRows] = useState(4);
  const [essayFormat, setEssayFormat] = useState<'teks' | 'langkah' | 'poin'>('teks');
  const [essayMaxLength, setEssayMaxLength] = useState<number>(0);
  const [essayPlaceholder, setEssayPlaceholder] = useState('');
  const [essayRubric, setEssayRubric] = useState('');

  // Benar/Salah & Isian Singkat & Umum answer
  const [correctAnswer, setCorrectAnswer] = useState('A');
  const [reasonCorrect, setReasonCorrect] = useState('');
  const [stepsText, setStepsText] = useState('');
  const [easyTip, setEasyTip] = useState('');

  // Draft AI single question loading
  const [draftingAi, setDraftingAi] = useState(false);

  // Bank Filters
  const [filterSubject, setFilterSubject] = useState('');
  const [filterMaterial, setFilterMaterial] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterModeCompat, setFilterModeCompat] = useState<'' | 'cbt' | 'non_cbt_only'>('');
  const [searchQuery, setSearchQuery] = useState('');

  function resetEditor() {
    setEditingQuestionId(null);
    setPrompt('');
    setImageUrl(undefined);
    setImageCaption(undefined);
    setPgOptions([
      { label: 'A', text: '' },
      { label: 'B', text: '' },
      { label: 'C', text: '' },
      { label: 'D', text: '' },
    ]);
    setPgSingleKey('A');
    setPgComplexKeys(['A']);
    setMatchCols(['Pernyataan / Istilah', 'Pasangan 1']);
    setMatchRows([
      { id: 'mr_1', leftText: '', targets: [''] },
      { id: 'mr_2', leftText: '', targets: [''] },
      { id: 'mr_3', leftText: '', targets: [''] },
    ]);
    setEssayRows(4);
    setEssayFormat('teks');
    setEssayMaxLength(0);
    setEssayPlaceholder('');
    setEssayRubric('');
    setCorrectAnswer('A');
    setReasonCorrect('');
    setStepsText('');
    setEasyTip('');
  }

  function startEditQuestion(q: QuestionBankRecord) {
    const qOpts = data.questionOptions
      .filter((o) => o.questionId === q.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);

    setEditingQuestionId(q.id);
    setMaterialId(q.materialId || data.materials[0]?.id || '');
    if (CBT_ALLOWED_QUESTION_TYPES.includes(q.type) && q.targetMode !== 'non_cbt') {
      setEditorMode('cbt');
      setCbtEditorType(q.type);
    } else {
      setEditorMode('non_cbt');
      setNonCbtEditorType(q.type);
    }
    setDifficulty(q.difficulty);
    setPrompt(q.prompt);
    setImageUrl(q.imageUrl);
    setImageCaption(q.imageCaption);
    setCorrectAnswer(q.correctAnswer);
    setReasonCorrect(q.explanation?.reasonCorrect || '');
    setStepsText((q.explanation?.steps || []).join('\n'));
    setEasyTip(q.explanation?.easyTip || '');

    if (q.type === 'pg' || q.type === 'pg_kompleks') {
      if (qOpts.length > 0) {
        setPgOptions(qOpts.map((o) => ({ label: o.label, text: o.text })));
      }
      const keys = q.correctAnswer.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      setPgSingleKey(keys[0] || 'A');
      setPgComplexKeys(keys.length > 0 ? keys : ['A']);
    } else if (q.type === 'menjodohkan') {
      const targetColsCount = Math.max(
        1,
        ...(qOpts.map((o) => (o.matchTargets && o.matchTargets.length > 0 ? o.matchTargets.length : o.matchTarget ? 1 : 1))),
      );
      const cols =
        Array.isArray(q.matchColumns) && q.matchColumns.length >= targetColsCount + 1
          ? q.matchColumns
          : ['Pernyataan / Istilah', ...Array.from({ length: targetColsCount }, (_, i) => `Pasangan ${i + 1}`)];
      setMatchCols(cols);
      if (qOpts.length > 0) {
        setMatchRows(
          qOpts.map((o, i) => {
            const rawTargets = o.matchTargets && o.matchTargets.length > 0 ? o.matchTargets : [o.matchTarget || ''];
            const padded = Array.from({ length: cols.length - 1 }, (_, cIdx) => rawTargets[cIdx] || '');
            return { id: `mr_edit_${i}`, leftText: o.text, targets: padded };
          }),
        );
      }
    } else if (q.type === 'uraian') {
      setEssayRows(q.essayConfig?.expectedRows || 4);
      setEssayFormat(q.essayConfig?.answerFormat || 'teks');
      setEssayMaxLength(q.essayConfig?.maxLength || 0);
      setEssayPlaceholder(q.essayConfig?.placeholder || '');
      setEssayRubric(q.essayConfig?.rubricNotes || '');
    }

    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleGenerateAiDraft() {
    setDraftingAi(true);
    try {
      const res = await apiFetch<{
        prompt: string;
        options: Array<{ label: string; text: string; matchTarget?: string; matchTargets?: string[]; isCorrect: boolean }>;
        matchColumns?: string[];
        correctAnswer: string;
        reasonCorrect: string;
        steps: string[];
        easyTip: string;
        method: string;
      }>('/api/questions/ai-draft', {
        method: 'POST',
        body: JSON.stringify({
          materialId: materialId || data.materials[0]?.id,
          type,
          targetMode: editorMode,
          difficulty,
          matchingColumnsCount: matchCols.length,
        }),
      });
      setPrompt(res.prompt || '');
      setReasonCorrect(res.reasonCorrect || '');
      setStepsText((res.steps || []).join('\n'));
      setEasyTip(res.easyTip || '');

      if (type === 'pg' || type === 'pg_kompleks') {
        if (res.options && res.options.length > 0) {
          setPgOptions(res.options.map((o) => ({ label: o.label, text: o.text })));
        }
        const keys = (res.correctAnswer || 'A').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
        setPgSingleKey(keys[0] || 'A');
        setPgComplexKeys(keys.length > 0 ? keys : ['A']);
      } else if (type === 'menjodohkan') {
        if (res.matchColumns && res.matchColumns.length >= 2) {
          setMatchCols(res.matchColumns);
        }
        if (res.options && res.options.length > 0) {
          const colsRight = Math.max(1, (res.matchColumns?.length || matchCols.length) - 1);
          setMatchRows(
            res.options.map((o, i) => {
              const tList = o.matchTargets && o.matchTargets.length > 0 ? o.matchTargets : [o.matchTarget || ''];
              return {
                id: `mr_ai_${i}`,
                leftText: o.text,
                targets: Array.from({ length: colsRight }, (_, ci) => tList[ci] || ''),
              };
            }),
          );
        }
      } else {
        setCorrectAnswer(res.correctAnswer || '');
      }
      pushToast(`Draf soal ${type.toUpperCase()} siap diedit!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat draf soal AI.', 'error');
    } finally {
      setDraftingAi(false);
    }
  }

  function addMatchColumn() {
    if (matchCols.length >= 4) return;
    setMatchCols((prev) => [...prev, `Pasangan ${prev.length}`]);
    setMatchRows((prev) => prev.map((r) => ({ ...r, targets: [...r.targets, ''] })));
  }

  function removeMatchColumn(colIdx: number) {
    if (matchCols.length <= 2 || colIdx === 0) return;
    setMatchCols((prev) => prev.filter((_, idx) => idx !== colIdx));
    setMatchRows((prev) =>
      prev.map((r) => ({ ...r, targets: r.targets.filter((_, tIdx) => tIdx !== colIdx - 1) })),
    );
  }

  async function handleSubmitQuestion(e: React.FormEvent) {
    e.preventDefault();
    const mat = data.materials.find((m) => m.id === materialId);
    const compId = mat?.competencyIds[0] || data.competencies[0]?.id || '';

    let options: Array<{ label: string; text: string; matchTarget?: string; matchTargets?: string[]; isCorrect: boolean }> = [];
    let finalAnswer = correctAnswer.trim();
    let finalMatchColumns: string[] | undefined = undefined;
    let finalEssayConfig: EssayBoxConfig | undefined = undefined;

    if (type === 'pg') {
      const validOpts = pgOptions.filter((o) => o.text.trim().length > 0);
      if (validOpts.length < 2) {
        pushToast('Pilihan Ganda Biasa memerlukan minimal 2 opsi jawaban.', 'error');
        return;
      }
      finalAnswer = pgSingleKey.toUpperCase();
      options = validOpts.map((o) => ({
        label: o.label,
        text: o.text.trim(),
        isCorrect: o.label.toUpperCase() === finalAnswer,
      }));
    } else if (type === 'pg_kompleks') {
      const validOpts = pgOptions.filter((o) => o.text.trim().length > 0);
      if (validOpts.length < 2 || pgComplexKeys.length === 0) {
        pushToast('PG Kompleks memerlukan opsi dan minimal 1 kunci jawaban benar.', 'error');
        return;
      }
      const keySet = new Set(pgComplexKeys.map((k) => k.toUpperCase()));
      finalAnswer = Array.from(keySet).sort().join(',');
      options = validOpts.map((o) => ({
        label: o.label,
        text: o.text.trim(),
        isCorrect: keySet.has(o.label.toUpperCase()),
      }));
    } else if (type === 'benar_salah') {
      finalAnswer = finalAnswer.toLowerCase() === 'salah' ? 'Salah' : 'Benar';
      options = [
        { label: 'Benar', text: 'Benar', isCorrect: finalAnswer === 'Benar' },
        { label: 'Salah', text: 'Salah', isCorrect: finalAnswer === 'Salah' },
      ];
    } else if (type === 'menjodohkan') {
      const validRows = matchRows.filter((r) => r.leftText.trim() && r.targets.some((t) => t.trim()));
      if (validRows.length < 2) {
        pushToast('Soal Menjodohkan memerlukan minimal 2 baris pasangan.', 'error');
        return;
      }
      finalMatchColumns = matchCols.map((c, idx) => c.trim() || (idx === 0 ? 'Pernyataan' : `Pasangan ${idx}`));
      options = validRows.map((r, idx) => {
        const lbl = String.fromCharCode(65 + idx);
        const cleanTargets = r.targets.map((t) => t.trim());
        return {
          label: lbl,
          text: r.leftText.trim(),
          matchTarget: cleanTargets[0] || '',
          matchTargets: cleanTargets,
          isCorrect: true,
        };
      });
      finalAnswer = options
        .map((o) => {
          const ts = o.matchTargets || [o.matchTarget || ''];
          return ts.length <= 1 ? `${o.label}:${ts[0] || ''}` : `${o.label}:${ts.join('::')}`;
        })
        .join('|');
    } else if (type === 'uraian') {
      finalEssayConfig = {
        expectedRows: Math.max(2, Math.min(16, essayRows)),
        answerFormat: essayFormat,
        maxLength: essayMaxLength > 0 ? essayMaxLength : undefined,
        placeholder: essayPlaceholder.trim() || undefined,
        rubricNotes: essayRubric.trim() || undefined,
      };
    }

    const payload = {
      materialId,
      competencyId: compId,
      subjectId: mat?.subjectId || data.subjects[0]?.id || '',
      classId: mat?.classId || data.classes[0]?.id || '',
      chapter: mat?.chapter || 'Umum',
      subchapter: mat?.subchapter || 'Umum',
      indicator: mat?.title || 'Pemahaman konsep',
      type,
      targetMode: editorMode,
      difficulty,
      prompt,
      imageUrl: imageUrl || '',
      imageCaption: imageCaption || '',
      matchColumns: finalMatchColumns,
      essayConfig: finalEssayConfig,
      correctAnswer: finalAnswer,
      options,
      explanation: {
        correctAnswerLabel: finalAnswer,
        reasonCorrect,
        steps: stepsText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
        easyTip,
      },
    };

    try {
      if (editingQuestionId) {
        await apiFetch(`/api/questions/${editingQuestionId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        pushToast('Soal berhasil diperbarui.', 'success');
      } else {
        await apiFetch('/api/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast('Soal baru berhasil ditambahkan ke Bank Soal.', 'success');
      }
      resetEditor();
      onRefresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan soal.', 'error');
    }
  }

  const visibleQs = data.questions.filter((q) => {
    if (filterSubject && q.subjectId !== filterSubject) return false;
    if (filterMaterial && q.materialId !== filterMaterial) return false;
    if (filterType && q.type !== filterType) return false;
    if (filterModeCompat === 'cbt' && !CBT_ALLOWED_QUESTION_TYPES.includes(q.type)) return false;
    if (filterModeCompat === 'non_cbt_only' && CBT_ALLOWED_QUESTION_TYPES.includes(q.type)) return false;
    if (searchQuery && !`${q.prompt} ${q.chapter} ${q.subchapter} ${q.correctAnswer}`.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    return true;
  });

  const currentMatObj = data.materials.find((m) => m.id === materialId);

  const QUESTION_TYPE_CARDS: Array<{ key: QuestionType; title: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'pg', title: 'PG Biasa (A–D)', subtitle: '1 jawaban benar', icon: HelpCircle },
    { key: 'pg_kompleks', title: 'PG Kompleks', subtitle: 'Lebih dari 1 benar', icon: ListChecks },
    { key: 'menjodohkan', title: 'Menjodohkan', subtitle: '2 kolom atau lebih', icon: Columns },
    { key: 'uraian', title: 'Soal Uraian', subtitle: 'Kolom jawaban kustom', icon: AlignLeft },
    { key: 'benar_salah', title: 'Benar / Salah', subtitle: '2 pilihan biner', icon: CheckCircle2 },
    { key: 'isian_singkat', title: 'Isian Singkat', subtitle: 'Kata/angka tepat', icon: Edit3 },
  ];

  const visibleEditorCards =
    editorMode === 'cbt'
      ? QUESTION_TYPE_CARDS.filter((qt) => CBT_ALLOWED_QUESTION_TYPES.includes(qt.key))
      : QUESTION_TYPE_CARDS;

  return (
    <div className="space-y-6">
      <AiQuestionPackagePanel data={data} onRefresh={onRefresh} />

      <form ref={editorRef} onSubmit={handleSubmitQuestion} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {editingQuestionId ? 'Edit Soal Terpilih' : 'Editor Soal Fleksibel per Mode (CBT vs Non-CBT)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {editorMode === 'cbt'
                ? 'Mode CBT aktif: hanya menampilkan PG Biasa, PG Kompleks, dan Menjodohkan. Soal Isian & Uraian hanya tersedia di Mode Non-CBT.'
                : 'Mode Non-CBT aktif: seluruh jenis soal (PG Biasa, PG Kompleks, Menjodohkan, B/S, Isian Singkat, Uraian) tersedia.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setEditorMode('cbt')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  editorMode === 'cbt'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mode CBT
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('non_cbt')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  editorMode === 'non_cbt'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mode Non-CBT
              </button>
            </div>
            <button
              type="button"
              disabled={draftingAi || data.materials.length === 0}
              onClick={handleGenerateAiDraft}
              className="px-3.5 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {draftingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{draftingAi ? 'Menyusun Draf...' : 'Buat Draf 1 Soal (AI)'}</span>
            </button>
            {editingQuestionId && (
              <button
                type="button"
                onClick={resetEditor}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal Edit</span>
              </button>
            )}
          </div>
        </div>

        {/* Selector Jenis Soal Mandiri (Terfilter Otomatis sesuai Mode CBT / Non-CBT) */}
        <div className={`grid grid-cols-2 ${editorMode === 'cbt' ? 'sm:grid-cols-3' : 'sm:grid-cols-3 lg:grid-cols-6'} gap-2`}>
          {visibleEditorCards.map((qt) => {
            const Icon = qt.icon;
            const active = type === qt.key;
            return (
              <button
                key={qt.key}
                type="button"
                onClick={() => {
                  setType(qt.key);
                  if (qt.key === 'benar_salah' && correctAnswer !== 'Benar' && correctAnswer !== 'Salah') {
                    setCorrectAnswer('Benar');
                  }
                }}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                    : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-blue-600' : 'text-slate-500'}`} />
                  <span>{qt.title}</span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">{qt.subtitle}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Materi / Bab / Subbab Terkait</label>
            <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
              {data.materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {data.subjects.find((s) => s.id === m.subjectId)?.name || 'Mapel'} · {m.chapter} · {m.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Tingkat Kesulitan</label>
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
              <option value="mudah">Mudah</option>
              <option value="sedang">Sedang</option>
              <option value="sulit">Sulit</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Teks Pertanyaan / Stimulus Soal</label>
          <textarea
            rows={3}
            required
            placeholder="Tuliskan pertanyaan soal secara jelas..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        {/* Ilustrasi / Gambar untuk Soal */}
        <IllustrationPicker
          imageUrl={imageUrl}
          imageCaption={imageCaption}
          defaultPrompt={prompt || currentMatObj?.title}
          subjectName={data.subjects.find((s) => s.id === currentMatObj?.subjectId)?.name}
          classLevel={data.classes.find((c) => c.id === currentMatObj?.classId)?.name}
          chapter={currentMatObj?.chapter}
          subchapter={currentMatObj?.subchapter}
          targetLabel="Soal"
          onChange={(next) => {
            setImageUrl(next.imageUrl);
            setImageCaption(next.imageCaption);
          }}
        />

        {/* PG BIASA */}
        {type === 'pg' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Pilihan Ganda Biasa (Pilih 1 jawaban benar)
              </p>
              {pgOptions.length < 5 && (
                <button
                  type="button"
                  onClick={() => setPgOptions((prev) => [...prev, { label: String.fromCharCode(65 + prev.length), text: '' }])}
                  className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Opsi E</span>
                </button>
              )}
            </div>
            <div className="space-y-2">
              {pgOptions.map((opt, idx) => (
                <div key={opt.label} className="flex items-center gap-2.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0">
                    <input
                      type="radio"
                      name="pgSingleKey"
                      checked={pgSingleKey === opt.label}
                      onChange={() => setPgSingleKey(opt.label)}
                    />
                    <span className={`px-2 py-1 rounded ${pgSingleKey === opt.label ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}>
                      {opt.label}
                    </span>
                  </label>
                  <input
                    type="text"
                    required={idx < 2}
                    placeholder={`Teks Pilihan ${opt.label}...`}
                    value={opt.text}
                    onChange={(e) =>
                      setPgOptions((prev) => prev.map((p) => (p.label === opt.label ? { ...p, text: e.target.value } : p)))
                    }
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PG KOMPLEKS */}
        {type === 'pg_kompleks' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Pilihan Ganda Kompleks (Centang semua jawaban benar) — Kunci: <span className="text-emerald-600 font-mono">{pgComplexKeys.join(', ') || '-'}</span>
              </p>
              {pgOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPgOptions((prev) => [...prev, { label: String.fromCharCode(65 + prev.length), text: '' }])}
                  className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Opsi</span>
                </button>
              )}
            </div>
            <div className="space-y-2">
              {pgOptions.map((opt, idx) => {
                const isChecked = pgComplexKeys.includes(opt.label);
                return (
                  <div key={opt.label} className="flex items-center gap-2.5">
                    <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() =>
                          setPgComplexKeys((prev) =>
                            prev.includes(opt.label)
                              ? prev.filter((k) => k !== opt.label)
                              : [...prev, opt.label].sort(),
                          )
                        }
                      />
                      <span className={`px-2 py-1 rounded ${isChecked ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800'}`}>
                        {opt.label}
                      </span>
                    </label>
                    <input
                      type="text"
                      required={idx < 2}
                      placeholder={`Pernyataan / Opsi ${opt.label}...`}
                      value={opt.text}
                      onChange={(e) =>
                        setPgOptions((prev) => prev.map((p) => (p.label === opt.label ? { ...p, text: e.target.value } : p)))
                      }
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PG MENGHUBUNGKAN / MENJODOHKAN (2+ KOLOM) */}
        {type === 'menjodohkan' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Pilihan Ganda Menghubungkan ({matchCols.length} Kolom)
                </p>
                <p className="text-[11px] text-slate-500">
                  Anda dapat menambah hingga 4 kolom untuk memasangkan item kiri dengan 1 hingga 3 kolom pasangan di kanan.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {matchCols.length < 4 && (
                  <button
                    type="button"
                    onClick={addMatchColumn}
                    className="px-2.5 py-1 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Kolom Pasangan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setMatchRows((prev) => [
                      ...prev,
                      { id: `mr_${Date.now()}`, leftText: '', targets: Array(matchCols.length - 1).fill('') },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-1.5 text-left w-8">#</th>
                    {matchCols.map((colName, cIdx) => (
                      <th key={cIdx} className="p-1.5 text-left min-w-[170px]">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={colName}
                            onChange={(e) =>
                              setMatchCols((prev) => prev.map((c, i) => (i === cIdx ? e.target.value : c)))
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
                          />
                          {cIdx > 0 && matchCols.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeMatchColumn(cIdx)}
                              title="Hapus kolom ini"
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th className="p-1.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {matchRows.map((row, rIdx) => (
                    <tr key={row.id}>
                      <td className="p-1.5 font-bold text-slate-600">{String.fromCharCode(65 + rIdx)}.</td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          placeholder={`Item kiri ${String.fromCharCode(65 + rIdx)}...`}
                          value={row.leftText}
                          onChange={(e) =>
                            setMatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, leftText: e.target.value } : r)))
                          }
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      {row.targets.map((tVal, tIdx) => (
                        <td key={tIdx} className="p-1.5">
                          <input
                            type="text"
                            placeholder={`Pasangan kolom ${tIdx + 2}...`}
                            value={tVal}
                            onChange={(e) =>
                              setMatchRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, targets: r.targets.map((curr, ci) => (ci === tIdx ? e.target.value : curr)) }
                                    : r,
                                ),
                              )
                            }
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                        </td>
                      ))}
                      <td className="p-1.5">
                        {matchRows.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setMatchRows((prev) => prev.filter((r) => r.id !== row.id))}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* BENAR / SALAH */}
        {type === 'benar_salah' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Kunci Jawaban:</span>
            {(['Benar', 'Salah'] as const).map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setCorrectAnswer(val)}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold border ${
                  correctAnswer === val ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        )}

        {/* ISIAN SINGKAT */}
        {type === 'isian_singkat' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Kunci Jawaban Isian Singkat
            </label>
            <input
              type="text"
              required
              placeholder="Tuliskan kata / angka jawaban tepat..."
              value={correctAnswer}
              onChange={(e) => setCorrectAnswer(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        )}

        {/* URAIAN DENGAN KOLOM JAWABAN YANG DAPAT DISESUAIKAN */}
        {type === 'uraian' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Pengaturan Kolom Jawaban Soal Uraian
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Tinggi Kolom Jawaban (baris: {essayRows})
                </label>
                <input
                  type="range"
                  min={2}
                  max={14}
                  value={essayRows}
                  onChange={(e) => setEssayRows(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Format Penulisan Siswa</label>
                <select
                  value={essayFormat}
                  onChange={(e) => setEssayFormat(e.target.value as 'teks' | 'langkah' | 'poin')}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                >
                  <option value="teks">Paragraf Teks Bebas</option>
                  <option value="langkah">Langkah Penyelesaian Bertahap</option>
                  <option value="poin">Poin-poin Utama</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Batas Karakter Maks. (0 = bebas)</label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={essayMaxLength}
                  onChange={(e) => setEssayMaxLength(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Placeholder petunjuk di kolom jawaban siswa..."
                value={essayPlaceholder}
                onChange={(e) => setEssayPlaceholder(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="Rubrik penilaian guru (opsional)..."
                value={essayRubric}
                onChange={(e) => setEssayRubric(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Kata Kunci / Inti Jawaban Acuan</label>
              <textarea
                rows={2}
                required
                placeholder="Tuliskan inti jawaban yang diharapkan untuk acuan koreksi & pembahasan..."
                value={correctAnswer}
                onChange={(e) => setCorrectAnswer(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Alasan mengapa jawaban tersebut benar"
            value={reasonCorrect}
            onChange={(e) => setReasonCorrect(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Langkah penyelesaian (opsional)"
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Cara mudah memahami soal / tips"
            value={easyTip}
            onChange={(e) => setEasyTip(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <button type="submit" className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">
          {editingQuestionId ? 'Simpan Perubahan Soal' : 'Simpan ke Bank Soal'}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Daftar Bank Soal ({visibleQs.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari soal / bab..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-7 pr-3 py-1.5 text-xs"
              />
            </div>
            <select value={filterSubject} onChange={(e) => { setFilterSubject(e.target.value); setFilterMaterial(''); }} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs">
              <option value="">Semua Mapel</option>
              {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={filterMaterial} onChange={(e) => setFilterMaterial(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs max-w-[200px]">
              <option value="">Semua Materi / Bab</option>
              {data.materials
                .filter((m) => !filterSubject || m.subjectId === filterSubject)
                .map((m) => <option key={m.id} value={m.id}>{m.chapter} · {m.title}</option>)}
            </select>
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs">
              <option value="">Semua Tipe Soal</option>
              <option value="pg">PG Biasa</option>
              <option value="pg_kompleks">PG Kompleks</option>
              <option value="menjodohkan">Menjodohkan (2+ Kolom)</option>
              <option value="uraian">Uraian</option>
              <option value="benar_salah">Benar/Salah</option>
              <option value="isian_singkat">Isian Singkat</option>
            </select>
            <select value={filterModeCompat} onChange={(e) => setFilterModeCompat(e.target.value as '' | 'cbt' | 'non_cbt_only')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs">
              <option value="">Semua Mode</option>
              <option value="cbt">Kompatibel Mode CBT</option>
              <option value="non_cbt_only">Khusus Non-CBT (Isian/Uraian/BS)</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          {visibleQs.map((q, idx) => (
            <div key={q.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row items-start gap-3 min-w-0 flex-1">
                {q.imageUrl && (
                  <div className="w-full sm:w-40 shrink-0">
                    <QuestionImageViewer
                      imageUrl={q.imageUrl}
                      alt={q.imageCaption || 'Ilustrasi soal'}
                      compact
                    />
                  </div>
                )}
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-slate-500">
                    #{idx + 1} · <span className="font-semibold text-blue-700 dark:text-blue-400">{q.type.toUpperCase()}</span>
                    {' '}·{' '}
                    <span className={CBT_ALLOWED_QUESTION_TYPES.includes(q.type) ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                      {CBT_ALLOWED_QUESTION_TYPES.includes(q.type) ? 'Siap Mode CBT & Non-CBT' : 'Khusus di luar Mode CBT'}
                    </span>
                    {q.type === 'menjodohkan' && q.matchColumns && ` (${q.matchColumns.length} kolom)`}
                    {q.type === 'uraian' && q.essayConfig && ` (${q.essayConfig.expectedRows} baris)`}
                    {' '}· Tingkat {q.difficulty} · {q.chapter} › {q.subchapter}
                  </p>
                  <p className="text-sm font-medium text-slate-900 dark:text-white flex items-start gap-2">
                    <HelpCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>{q.prompt}</span>
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Kunci: <span className="font-mono-nums font-semibold">{q.correctAnswer}</span> · {q.explanation.reasonCorrect}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-xs">
                <button
                  type="button"
                  onClick={() => startEditQuestion(q)}
                  className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium flex items-center gap-1 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/questions/${q.id}`, { method: 'DELETE' });
                      pushToast('Soal dihapus.', 'info');
                      if (editingQuestionId === q.id) resetEditor();
                      onRefresh();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Gagal menghapus soal.', 'error');
                    }
                  }}
                  className="text-rose-600 hover:underline px-1.5"
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
