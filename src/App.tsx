import React, { useEffect, useState } from 'react';
import { AuthGate, type AuthBootstrapStatus, type LoggedInStudent, type LoggedInUser } from './components/AuthGate.tsx';
import { StudentWorkspace } from './components/StudentWorkspace.tsx';
import { TeacherWorkspace } from './components/TeacherWorkspace.tsx';
import { ToastProvider, useToast } from './components/Toast.tsx';
import { WallpaperBackdrop, type WallpaperConfig } from './components/WallpaperManager.tsx';
import { apiFetch, registerUnauthorizedHandler } from './lib/api.ts';

function AppInner() {
  const { pushToast } = useToast();
  const [darkMode, setDarkMode] = useState(false);
  const [bootstrap, setBootstrap] = useState<AuthBootstrapStatus | null>(null);
  const [authSession, setAuthSession] = useState<{ user: LoggedInUser; student?: LoggedInStudent } | null>(null);
  const [bootError, setBootError] = useState('');
  const [wallpaper, setWallpaper] = useState<WallpaperConfig>({
    wallpaperPreset: 'none',
    wallpaperImageUrl: '',
    wallpaperOpacity: 30,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const loadBootstrap = React.useCallback(async () => {
    try {
      setBootError('');
      const res = await apiFetch<AuthBootstrapStatus>('/api/auth/bootstrap-status');
      setBootstrap(res);
      setWallpaper({
        wallpaperPreset: res.wallpaperPreset || 'none',
        wallpaperImageUrl: res.wallpaperImageUrl || '',
        wallpaperOpacity: res.wallpaperOpacity ?? 30,
      });
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Gagal terhubung ke server MAD CBT.');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAuthSession((prev) => {
        if (prev) {
          pushToast('Sesi Anda telah berakhir, silakan masuk kembali.', 'info');
        }
        return null;
      });
      loadBootstrap();
    });
    return () => registerUnauthorizedHandler(null);
  }, [loadBootstrap, pushToast]);

  return (
    <>
      <WallpaperBackdrop config={wallpaper} />
      {bootError ? (
        <div className="min-h-screen relative z-10 bg-transparent flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Koneksi Server Terputus</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">{bootError}</p>
            <button onClick={loadBootstrap} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              Coba Lagi
            </button>
          </div>
        </div>
      ) : !bootstrap ? (
        <div className="min-h-screen relative z-10 bg-transparent flex flex-col items-center justify-center p-6 gap-4">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-sm animate-bounce">
            M
          </div>
          <div className="text-center space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white">MAD CBT – Smart Learning & Examination System</p>
            <p className="text-xs text-slate-500">Menyiapkan ruang belajar dan database...</p>
          </div>
        </div>
      ) : !authSession ? (
        <AuthGate
          status={bootstrap}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onAuthenticated={(payload) => {
            setAuthSession(payload);
          }}
        />
      ) : authSession.user.role === 'student' ? (
        <StudentWorkspace
          user={authSession.user}
          student={authSession.student}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onWallpaperUpdated={setWallpaper}
          onLoggedOut={() => {
            setAuthSession(null);
            loadBootstrap();
          }}
        />
      ) : (
        <TeacherWorkspace
          user={authSession.user}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          wallpaperConfig={wallpaper}
          onWallpaperUpdated={setWallpaper}
          onLoggedOut={() => {
            setAuthSession(null);
            loadBootstrap();
          }}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
