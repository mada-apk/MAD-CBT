import React, { useRef, useState } from 'react';
import { Check, Image as ImageIcon, RotateCcw, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { WallpaperPreset } from '../types/cbt.ts';
import { useToast } from './Toast.tsx';

export interface WallpaperConfig {
  wallpaperPreset?: WallpaperPreset;
  wallpaperImageUrl?: string;
  wallpaperOpacity?: number;
}

export const WALLPAPER_PRESETS: Array<{
  key: WallpaperPreset;
  label: string;
  description: string;
  previewClass: string;
  imageSrc?: string;
}> = [
  {
    key: 'none',
    label: 'Polos Bersih',
    description: 'Latar standar bersih tanpa corak',
    previewClass: 'bg-slate-100 dark:bg-slate-800',
  },
  {
    key: 'ocean-breeze',
    label: 'Biru Langit',
    description: 'Gradasi biru & cyan lembut',
    previewClass: 'bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600',
  },
  {
    key: 'emerald-meadow',
    label: 'Hijau Segar',
    description: 'Gradasi hijau zamrud & teal',
    previewClass: 'bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600',
  },
  {
    key: 'sunset-warm',
    label: 'Senja Hangat',
    description: 'Gradasi jingga, amber & rose',
    previewClass: 'bg-gradient-to-br from-amber-300 via-orange-400 to-rose-500',
  },
  {
    key: 'midnight-aurora',
    label: 'Aurora Malam',
    description: 'Nuansa ungu, indigo & biru laut',
    previewClass: 'bg-gradient-to-br from-indigo-600 via-violet-600 to-cyan-500',
  },
  {
    key: 'dot-grid',
    label: 'Kisi Edukatif',
    description: 'Pola titik & garis lembut modern',
    previewClass:
      'bg-[radial-gradient(#3b82f6_1.2px,transparent_1.2px)] [background-size:18px_18px] bg-blue-50 dark:bg-slate-900',
  },
  {
    key: 'classroom-photo',
    label: 'Ruang Belajar',
    description: 'Foto ilustrasi kelas bawaan',
    previewClass: 'bg-slate-200 dark:bg-slate-800',
    imageSrc: '/src/assets/images/hero_classroom_learning_1796529329145.jpg',
  },
];

const OPACITY_CLASSES: Record<number, string> = {
  10: 'opacity-10',
  20: 'opacity-20',
  30: 'opacity-30',
  40: 'opacity-40',
  50: 'opacity-50',
  60: 'opacity-60',
  70: 'opacity-70',
  80: 'opacity-80',
  90: 'opacity-90',
};

function snapOpacityStep(raw?: number): number {
  const n = Number(raw ?? 30);
  if (!Number.isFinite(n)) return 30;
  const clamped = Math.min(90, Math.max(10, Math.round(n / 10) * 10));
  return clamped;
}

export function WallpaperBackdrop({ config }: { config: WallpaperConfig }) {
  const preset = config.wallpaperPreset || 'none';
  const step = snapOpacityStep(config.wallpaperOpacity);
  const opacityClass = OPACITY_CLASSES[step] || 'opacity-30';
  const customUrl = config.wallpaperImageUrl || '';
  const presetObj = WALLPAPER_PRESETS.find((p) => p.key === preset);

  const imageUrl =
    preset === 'custom' && customUrl
      ? customUrl
      : preset === 'classroom-photo'
        ? '/src/assets/images/hero_classroom_learning_1796529329145.jpg'
        : '';

  return (
    <div className="fixed inset-0 z-0 pointer-events-none bg-slate-50 dark:bg-slate-950 overflow-hidden no-print">
      {preset !== 'none' && !imageUrl && presetObj && (
        <div className={`absolute inset-0 ${presetObj.previewClass} ${opacityClass} transition-opacity duration-300`} />
      )}
      {imageUrl && (
        <>
          <img
            src={imageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ${opacityClass} transition-opacity duration-300`}
          />
          <div className="absolute inset-0 bg-slate-50/25 dark:bg-slate-950/35" />
        </>
      )}
    </div>
  );
}

export function WallpaperSettingsCard({
  config,
  onUpdated,
}: {
  config: WallpaperConfig;
  onUpdated: (next: WallpaperConfig) => void;
}) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<WallpaperPreset>(config.wallpaperPreset || 'none');
  const [imageUrl, setImageUrl] = useState<string>(config.wallpaperImageUrl || '');
  const [opacity, setOpacity] = useState<number>(snapOpacityStep(config.wallpaperOpacity));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  React.useEffect(() => {
    setSelectedPreset(config.wallpaperPreset || 'none');
    setImageUrl(config.wallpaperImageUrl || '');
    setOpacity(snapOpacityStep(config.wallpaperOpacity));
  }, [config.wallpaperPreset, config.wallpaperImageUrl, config.wallpaperOpacity]);

  async function saveWallpaperChoice(nextPreset: WallpaperPreset, nextOpacity: number, nextImgUrl = imageUrl) {
    setSaving(true);
    setSelectedPreset(nextPreset);
    setOpacity(nextOpacity);
    onUpdated({
      wallpaperPreset: nextPreset,
      wallpaperImageUrl: nextImgUrl,
      wallpaperOpacity: nextOpacity,
    });
    try {
      const updated = await apiFetch<WallpaperConfig>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          wallpaperPreset: nextPreset,
          wallpaperImageUrl: nextImgUrl,
          wallpaperOpacity: nextOpacity,
        }),
      });
      onUpdated({
        wallpaperPreset: updated.wallpaperPreset || nextPreset,
        wallpaperImageUrl: updated.wallpaperImageUrl ?? nextImgUrl,
        wallpaperOpacity: updated.wallpaperOpacity ?? nextOpacity,
      });
      pushToast('Wallpaper aplikasi berhasil diperbarui.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan pilihan wallpaper.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadWallpaper(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('wallpaper', file);
      form.append('wallpaperOpacity', String(opacity));
      const res = await apiFetch<{ settings: WallpaperConfig }>('/api/settings/wallpaper/upload', {
        method: 'POST',
        body: form,
      });
      const nextPreset = res.settings.wallpaperPreset || 'custom';
      const nextUrl = res.settings.wallpaperImageUrl || '';
      const nextOpacity = snapOpacityStep(res.settings.wallpaperOpacity ?? opacity);
      setSelectedPreset(nextPreset);
      setImageUrl(nextUrl);
      setOpacity(nextOpacity);
      onUpdated({
        wallpaperPreset: nextPreset,
        wallpaperImageUrl: nextUrl,
        wallpaperOpacity: nextOpacity,
      });
      pushToast('Wallpaper kustom berhasil diunggah dan diterapkan.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar wallpaper.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleRemoveCustomWallpaper() {
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: WallpaperConfig }>('/api/settings/wallpaper', {
        method: 'DELETE',
      });
      setSelectedPreset('none');
      setImageUrl('');
      onUpdated({
        wallpaperPreset: res.settings.wallpaperPreset || 'none',
        wallpaperImageUrl: '',
        wallpaperOpacity: snapOpacityStep(res.settings.wallpaperOpacity ?? opacity),
      });
      pushToast('Wallpaper dikembalikan ke tampilan standar bersih.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus wallpaper kustom.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div id="wallpaper-settings" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <ImageIcon className="w-4 h-4 text-blue-600" />
            <span>Opsi Wallpaper &amp; Unggah Latar Aplikasi</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih tema wallpaper bawaan atau unggah gambar sendiri (JPG, PNG, WEBP maks. 5 MB). Tampil di halaman login, ruang guru, dan ruang siswa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            onChange={handleUploadWallpaper}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading || saving}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Mengunggah...' : 'Upload Wallpaper'}</span>
          </button>
          {selectedPreset !== 'none' && (
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => saveWallpaperChoice('none', opacity)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Polos</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-3">
        {WALLPAPER_PRESETS.map((preset) => {
          const active = selectedPreset === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              disabled={saving || uploading}
              onClick={() => saveWallpaperChoice(preset.key, opacity)}
              className={`group text-left rounded-xl border-2 p-2 transition-all ${
                active
                  ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/40 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
              }`}
            >
              <div className={`relative h-16 w-full rounded-lg overflow-hidden border border-slate-200/80 dark:border-slate-700 ${preset.previewClass}`}>
                {preset.imageSrc && (
                  <img
                    src={preset.imageSrc}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                {active && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shadow">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white mt-2 truncate">{preset.label}</p>
              <p className="text-[11px] text-slate-500 truncate">{preset.description}</p>
            </button>
          );
        })}

        {imageUrl && (
          <div
            className={`rounded-xl border-2 p-2 transition-all ${
              selectedPreset === 'custom'
                ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/40 dark:bg-blue-950/30'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => saveWallpaperChoice('custom', opacity, imageUrl)}
              className="w-full text-left"
            >
              <div className="relative h-16 w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100">
                <img
                  src={imageUrl}
                  alt="Wallpaper Kustom"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {selectedPreset === 'custom' && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shadow">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white mt-2 truncate">Wallpaper Unggahan</p>
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={handleRemoveCustomWallpaper}
              className="mt-1 text-[11px] text-rose-600 hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus Gambar</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-4 py-3">
        <div className="flex-1 min-w-[200px] space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Intensitas / Kecerahan Wallpaper</span>
            <span className="font-mono-nums font-bold text-blue-600">{opacity}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={90}
            step={10}
            value={opacity}
            onChange={(e) => {
              const nextVal = snapOpacityStep(Number(e.target.value));
              setOpacity(nextVal);
              onUpdated({
                wallpaperPreset: selectedPreset,
                wallpaperImageUrl: imageUrl,
                wallpaperOpacity: nextVal,
              });
            }}
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>
        <button
          type="button"
          disabled={saving || uploading}
          onClick={() => saveWallpaperChoice(selectedPreset, opacity, imageUrl)}
          className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : 'Simpan Intensitas'}
        </button>
      </div>
    </div>
  );
}
