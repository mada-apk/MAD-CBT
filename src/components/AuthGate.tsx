import React, { useState } from 'react';
import { Lock, UserCheck, GraduationCap, Moon, Sun, ShieldCheck, ArrowRight } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type {
  LandingHeroFit,
  LandingHeroHeight,
  LandingHeroPosition,
  LandingHeroPreset,
  WallpaperPreset,
} from '../types/cbt.ts';
import { resolveLandingHero } from './LandingHeroManager.tsx';
import { useToast } from './Toast.tsx';

export interface AuthBootstrapStatus {
  needsAdminSetup: boolean;
  hasEnvAdminOverride: boolean;
  schoolName: string;
  appTitle: string;
  hasDemoData: boolean;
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
}

export interface LoggedInUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: 'admin' | 'teacher' | 'student';
  avatarUrl: string;
}

export interface LoggedInStudent {
  id: string;
  studentCode: string;
  nis: string;
  nisn: string;
  fullName: string;
  classId: string;
  gender: 'L' | 'P';
  avatarUrl: string;
}

export function AuthGate({
  status,
  darkMode,
  onToggleDark,
  onAuthenticated,
}: {
  status: AuthBootstrapStatus;
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: (payload: { user: LoggedInUser; student?: LoggedInStudent }) => void;
}) {
  const { pushToast } = useToast();
  const [roleMode, setRoleMode] = useState<'student' | 'teacher'>('student');
  const [identifier, setIdentifier] = useState('');
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);

  // First-run admin claim state
  const [claimName, setClaimName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [includeDemo, setIncludeDemo] = useState(true);

  const heroVisual = resolveLandingHero({
    landingHeroPreset: status.landingHeroPreset,
    landingHeroImageUrl: status.landingHeroImageUrl,
    landingHeroFit: status.landingHeroFit,
    landingHeroPosition: status.landingHeroPosition,
    landingHeroHeight: status.landingHeroHeight,
    landingHeroOverlay: status.landingHeroOverlay,
    landingHeroShowText: status.landingHeroShowText,
  });

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: LoggedInUser }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: claimName,
          email: claimEmail,
          password: claimPassword,
          includeDemoData: includeDemo,
        }),
      });
      setAuthToken(res.token);
      pushToast('Akun Guru & Administrator berhasil diaktifkan.', 'success');
      onAuthenticated({ user: res.user });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal aktivasi akun.', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: LoggedInUser; student?: LoggedInStudent }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ roleMode, identifier, secret }),
      });
      setAuthToken(res.token);
      pushToast(`Selamat datang, ${res.user.fullName}`, 'success');
      onAuthenticated({ user: res.user, student: res.student });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Login gagal.', 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen relative z-10 bg-transparent flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-8">
        <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          MAD CBT
        </div>
        <div className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-300">
          <span className="whitespace-nowrap shrink-0">{status.schoolName}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap shrink-0">Pembelajaran & Ujian Semua Jenjang</span>
        </div>
        <button
          onClick={onToggleDark}
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Ubah mode tampilan"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{darkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 md:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className={`relative ${heroVisual.heightClass} w-full ${heroVisual.gradientClass}`}>
            {heroVisual.imageSrc && (
              <img
                src={heroVisual.imageSrc}
                alt="Ruang belajar digital semua jenjang MAD CBT"
                referrerPolicy="no-referrer"
                className={`w-full h-full ${heroVisual.fitClass} ${heroVisual.positionClass}`}
              />
            )}
            <div className={`absolute inset-0 ${heroVisual.overlayClass}`} />
            {heroVisual.showText && (
              <>
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent" />
                <div className="absolute bottom-5 left-6 right-6 text-white">
                  <p className="text-xs font-medium text-cyan-200">
                    Smart Learning & Examination System · PAUD/TK, SD/MI, SMP/MTs, SMA/MA/SMK & Umum
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold mt-1 text-balance leading-tight">
                    Belajar Terarah dari Dokumen Guru, Berlatih Bertahap, dan Ujian Tanpa Cemas
                  </h1>
                </div>
              </>
            )}
          </div>

          <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Materi Adaptif Semua Jenjang</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Penjelasan bertahap, contoh sehari-hari, rumus praktis, dan rangkuman langsung dari dokumen guru.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Latihan & CBT Aman</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Mendukung 6 tipe soal, pembahasan langkah demi langkah, autosave berkala, dan timer terverifikasi server.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Analisis Diagnostik</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                Memetakan kesulitan belajar berdasarkan bukti jawaban nyata lengkap dengan rekomendasi remedial.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-center">
          {status.needsAdminSetup ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div className="flex items-center gap-2.5 text-blue-600 dark:text-blue-400">
                <ShieldCheck className="w-5 h-5" />
                <span className="text-xs font-semibold">Aktivasi Awal Sekolah</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Buat Akun Guru / Administrator Pertama
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Belum ada akun pengelola terdaftar. Buat akun guru utama Anda untuk mengelola kelas, mengunggah dokumen materi, dan membagikan kode peserta didik.
              </p>

              <div className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap Guru / Admin
                  </label>
                  <input
                    type="text"
                    required
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    placeholder="Contoh: Ibu Hartati, S.Pd."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email Guru
                  </label>
                  <input
                    type="email"
                    required
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    placeholder="guru@sekolah.sch.id"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Password Baru (minimal 6 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    placeholder="Buat kata sandi yang aman"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDemo}
                    onChange={(e) => setIncludeDemo(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    Sertakan data contoh lintas jenjang (SD Kelas 4A, SMP Kelas 7A, SMA Kelas 10A, 2 mata pelajaran, 3 materi, 6 tipe soal, 3 peserta didik, dan 1 ujian aktif) agar langsung siap dicoba.
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{loading ? 'Mengaktifkan...' : 'Aktifkan & Masuk ke Dashboard'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">Masuk ke MAD CBT</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Pilih peran Anda lalu masukkan kredensial yang diberikan sekolah.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setRoleMode('student');
                    setIdentifier('');
                    setSecret('');
                  }}
                  className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    roleMode === 'student'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Peserta Didik</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoleMode('teacher');
                    setIdentifier('');
                    setSecret('');
                  }}
                  className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    roleMode === 'teacher'
                      ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Guru / Admin</span>
                </button>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {roleMode === 'student' ? 'Kode Peserta / NISN' : 'Email atau Username Guru'}
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={roleMode === 'student' ? 'Contoh: SD4A-001 / SMP7A-001 / SMA10A-001' : 'guru@sekolah.sch.id'}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {roleMode === 'student' ? 'PIN Peserta' : 'Password'}
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      required
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      placeholder={roleMode === 'student' ? 'Masukkan PIN peserta' : 'Masukkan password'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                  </div>
                </div>
              </div>

              {roleMode === 'student' && (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Kode Peserta dan PIN tercantum pada Kartu Ujian yang dibagikan oleh wali kelas atau guru.
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{loading ? 'Memeriksa...' : roleMode === 'student' ? 'Masuk ke Ruang Belajar' : 'Masuk ke Panel Guru'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
