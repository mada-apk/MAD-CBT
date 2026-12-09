import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, clearAuthToken, downloadAuthenticatedCsv } from '../lib/api.ts';
import type { LoggedInUser } from './AuthGate.tsx';
import { useToast } from './Toast.tsx';
import { WallpaperSettingsCard, type WallpaperConfig } from './WallpaperManager.tsx';
import { LandingHeroSettingsCard, type LandingHeroConfig } from './LandingHeroManager.tsx';
import {
  ClassesManager,
  DocumentUploadManager,
  MaterialsManager,
  QuestionBankManager,
  StudentsManager,
  SubjectsManager,
  type TeacherWorkspaceData,
} from './teacher/TeacherDataModules.tsx';
import {
  CardsGeneratorManager,
  ExamSchedulerManager,
  LiveMonitoringPanel,
} from './teacher/TeacherExamAndMonitoring.tsx';
import {
  DiagnosticAnalyticsPanel,
  ResultsRecapPanel,
  SettingsAndGasPanel,
} from './teacher/TeacherAnalyticsAndSettings.tsx';

type TeacherMenuKey =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'subjects'
  | 'upload'
  | 'materials'
  | 'questions'
  | 'generator'
  | 'cards'
  | 'exams'
  | 'monitoring'
  | 'results'
  | 'analytics'
  | 'reports'
  | 'settings';

const MENU_ITEMS: Array<{ key: TeacherMenuKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'students', label: 'Data Peserta Didik', icon: Users },
  { key: 'classes', label: 'Data Kelas', icon: FolderKanban },
  { key: 'subjects', label: 'Mata Pelajaran', icon: BookOpen },
  { key: 'upload', label: 'Upload Dokumen', icon: Upload },
  { key: 'materials', label: 'Manajemen Materi', icon: FileText },
  { key: 'questions', label: 'Bank Soal', icon: HelpCircle },
  { key: 'generator', label: 'Generator Soal & Ujian', icon: Calendar },
  { key: 'cards', label: 'Kartu Ujian', icon: CreditCard },
  { key: 'exams', label: 'Jadwal Ujian', icon: Calendar },
  { key: 'monitoring', label: 'Live Monitoring', icon: Activity },
  { key: 'results', label: 'Rekap Nilai', icon: FileSpreadsheet },
  { key: 'analytics', label: 'Analisis Belajar', icon: BarChart3 },
  { key: 'reports', label: 'Laporan', icon: FileSpreadsheet },
  { key: 'settings', label: 'Pengaturan & GAS', icon: Settings },
];

export function TeacherWorkspace({
  user,
  darkMode,
  onToggleDark,
  wallpaperConfig,
  onWallpaperUpdated,
  onLoggedOut,
}: {
  user: LoggedInUser;
  darkMode: boolean;
  onToggleDark: () => void;
  wallpaperConfig: WallpaperConfig;
  onWallpaperUpdated: (cfg: WallpaperConfig) => void;
  onLoggedOut: () => void;
}) {
  const { pushToast } = useToast();
  const [activeMenu, setActiveMenu] = useState<TeacherMenuKey>('dashboard');
  const [data, setData] = useState<TeacherWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);
  const [appearanceTab, setAppearanceTab] = useState<'wallpaper' | 'landing'>('wallpaper');

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await apiFetch<TeacherWorkspaceData>('/api/workspace');
      setData(res);
      if (res.settings) {
        onWallpaperUpdated({
          wallpaperPreset: res.settings.wallpaperPreset || 'none',
          wallpaperImageUrl: res.settings.wallpaperImageUrl || '',
          wallpaperOpacity: res.settings.wallpaperOpacity ?? 30,
        });
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memuat data guru.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onWallpaperUpdated, pushToast]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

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
        <div className="w-full max-w-4xl space-y-4">
          <div className="h-10 w-56 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const avgScore =
    data.results.length > 0
      ? Math.round(data.results.reduce((acc, r) => acc + r.finalScore, 0) / data.results.length)
      : 0;
  const passRate =
    data.results.length > 0
      ? Math.round((data.results.filter((r) => r.passed).length / data.results.length) * 100)
      : 0;

  return (
    <div className="min-h-screen relative z-10 bg-transparent flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 no-print">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <p className="text-base font-bold text-slate-900 dark:text-white tracking-tight">MAD CBT</p>
          <p className="text-xs text-slate-500 truncate mt-0.5">{data.settings.schoolName}</p>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setActiveMenu(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <img
            src={user.avatarUrl || '/src/assets/images/avatar_teacher_1796529331669.jpg'}
            alt={user.fullName}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</p>
            <p className="text-[11px] text-slate-500">Guru / Admin</p>
          </div>
          <button onClick={handleLogout} className="text-slate-400 hover:text-rose-600 p-1" aria-label="Keluar">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-72 max-w-full bg-white dark:bg-slate-900 h-full overflow-y-auto p-4 space-y-2 z-10">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-slate-900 dark:text-white">Menu Guru MAD CBT</span>
              <button onClick={() => setMobileNavOpen(false)} aria-label="Tutup menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            {MENU_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveMenu(item.key);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium ${
                    activeMenu === item.key ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {MENU_ITEMS.find((m) => m.key === activeMenu)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWallpaperModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
              title="Ubah wallpaper dan gambar tampilan awal"
            >
              <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Tampilan &amp; Gambar</span>
            </button>
            <button
              onClick={onToggleDark}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Ubah mode gelap"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={handleLogout}
              className="lg:hidden px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium"
            >
              Keluar
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {activeMenu === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Peserta Didik</p>
                  <p className="text-2xl font-bold font-mono-nums mt-1">{data.students.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Kelas & Mapel</p>
                  <p className="text-2xl font-bold font-mono-nums mt-1">{data.classes.length} / {data.subjects.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Materi & Bank Soal</p>
                  <p className="text-2xl font-bold font-mono-nums mt-1">{data.materials.length} / {data.questions.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">Ujian Aktif · Ketuntasan</p>
                  <p className="text-2xl font-bold font-mono-nums mt-1 text-blue-600">
                    {data.exams.filter((e) => e.isActive).length} · {passRate}%
                  </p>
                </div>
              </div>

              {data.students.length === 0 && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Database Sekolah Masih Kosong</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Anda dapat langsung mengunggah dokumen materi sendiri, atau memuat data contoh lintas jenjang (PAUD/SD/SMP/SMA) untuk mencoba semua modul.
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{ message: string }>('/api/admin/database/seed-demo', { method: 'POST' });
                        pushToast(res.message, 'success');
                        loadWorkspace();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Gagal memuat data contoh.', 'error');
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold shrink-0"
                  >
                    Muat Data Contoh Lintas Jenjang
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Aktivitas Terbaru</h3>
                    <span className="text-xs text-slate-500 font-mono-nums">Rata-rata nilai: {avgScore}</span>
                  </div>
                  {data.activityLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">Belum ada aktivitas tercatat.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.activityLogs.slice(0, 8).map((log) => (
                        <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-white">{log.actorName}</span>{' '}
                            <span className="text-slate-600 dark:text-slate-400">— {log.details}</span>
                          </div>
                          <span className="text-[11px] font-mono-nums text-slate-400 shrink-0">
                            {new Date(log.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Akses Cepat Guru</h3>
                  <div className="grid grid-cols-1 gap-2">
                    <button onClick={() => setActiveMenu('upload')} className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-white">Unggah Dokumen Kurikulum</p>
                      <p className="text-slate-500 mt-0.5">Ekstrak materi dan soal langsung dari PDF/DOCX/PPTX.</p>
                    </button>
                    <button onClick={() => setActiveMenu('cards')} className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-white">Cetak Kartu Peserta QR</p>
                      <p className="text-slate-500 mt-0.5">Bagikan kode login dan PIN peserta didik per kelas.</p>
                    </button>
                    <button onClick={() => setActiveMenu('monitoring')} className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-white">Pantau Ujian Berlangsung</p>
                      <p className="text-slate-500 mt-0.5">Lihat progres pengerjaan dan sisa waktu peserta.</p>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeMenu === 'students' && <StudentsManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'classes' && <ClassesManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'subjects' && <SubjectsManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'upload' && <DocumentUploadManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'materials' && <MaterialsManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'questions' && <QuestionBankManager data={data} onRefresh={loadWorkspace} />}
          {(activeMenu === 'generator' || activeMenu === 'exams') && <ExamSchedulerManager data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'cards' && <CardsGeneratorManager data={data} />}
          {activeMenu === 'monitoring' && <LiveMonitoringPanel data={data} />}
          {activeMenu === 'results' && <ResultsRecapPanel data={data} onRefresh={loadWorkspace} />}
          {activeMenu === 'analytics' && <DiagnosticAnalyticsPanel data={data} />}
          {activeMenu === 'reports' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <h3 className="text-base font-semibold">Pusat Laporan & Ekspor Resmi Sekolah</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Seluruh laporan menyertakan identitas {data.settings.schoolName} dan periode {data.settings.academicYear} Semester {data.settings.semester}.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    onClick={() => downloadAuthenticatedCsv('/api/reports/export?type=results', 'laporan_hasil_ujian.csv')}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left text-xs space-y-1"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">Rekap Hasil Ujian (CSV/Excel)</p>
                    <p className="text-slate-500">Nilai akhir, benar/salah/kosong, durasi, dan ketuntasan.</p>
                  </button>
                  <button
                    onClick={() => downloadAuthenticatedCsv('/api/reports/export?type=competency', 'laporan_analisis_kompetensi.csv')}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left text-xs space-y-1"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">Analisis Kompetensi (CSV/Excel)</p>
                    <p className="text-slate-500">Persentase penguasaan tiap bab dan kecukupan bukti.</p>
                  </button>
                  <button
                    onClick={() => downloadAuthenticatedCsv('/api/reports/export?type=remedial', 'daftar_peserta_remedial.csv')}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left text-xs space-y-1"
                  >
                    <p className="font-bold text-slate-900 dark:text-white">Daftar Peserta Remedial (CSV/Excel)</p>
                    <p className="text-slate-500">Siswa kategori Perlu Bimbingan/Cukup beserta rekomendasinya.</p>
                  </button>
                </div>
              </div>
              <ResultsRecapPanel data={data} onRefresh={loadWorkspace} />
            </div>
          )}
          {activeMenu === 'settings' && (
            <SettingsAndGasPanel
              data={data}
              isAdmin={user.role === 'admin'}
              onRefresh={loadWorkspace}
              wallpaperConfig={wallpaperConfig}
              onWallpaperUpdated={onWallpaperUpdated}
            />
          )}
        </main>
      </div>

      {wallpaperModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs no-print">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {user.role === 'admin' ? (
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAppearanceTab('wallpaper')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      appearanceTab === 'wallpaper'
                        ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Wallpaper Latar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppearanceTab('landing')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      appearanceTab === 'landing'
                        ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    Gambar Tampilan Awal
                  </button>
                </div>
              ) : (
                <p className="text-sm font-bold text-slate-900 dark:text-white">Pengaturan Cepat Wallpaper Aplikasi</p>
              )}
              <button
                type="button"
                onClick={() => setWallpaperModalOpen(false)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                aria-label="Tutup modal tampilan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {appearanceTab === 'wallpaper' || user.role !== 'admin' ? (
              <WallpaperSettingsCard
                config={wallpaperConfig}
                onUpdated={(next) => {
                  onWallpaperUpdated(next);
                }}
              />
            ) : (
              <LandingHeroSettingsCard
                config={{
                  landingHeroPreset: data.settings.landingHeroPreset,
                  landingHeroImageUrl: data.settings.landingHeroImageUrl,
                  landingHeroFit: data.settings.landingHeroFit,
                  landingHeroPosition: data.settings.landingHeroPosition,
                  landingHeroHeight: data.settings.landingHeroHeight,
                  landingHeroOverlay: data.settings.landingHeroOverlay,
                  landingHeroShowText: data.settings.landingHeroShowText,
                }}
                onUpdated={(next: LandingHeroConfig) => {
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          settings: {
                            ...prev.settings,
                            landingHeroPreset: next.landingHeroPreset,
                            landingHeroImageUrl: next.landingHeroImageUrl,
                            landingHeroFit: next.landingHeroFit,
                            landingHeroPosition: next.landingHeroPosition,
                            landingHeroHeight: next.landingHeroHeight,
                            landingHeroOverlay: next.landingHeroOverlay,
                            landingHeroShowText: next.landingHeroShowText,
                          },
                        }
                      : prev,
                  );
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
