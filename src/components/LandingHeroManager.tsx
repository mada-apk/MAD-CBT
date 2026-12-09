import React, { useEffect, useRef, useState } from 'react';
import { Check, Image as ImageIcon, RotateCcw, Save, SlidersHorizontal, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  LandingHeroFit,
  LandingHeroHeight,
  LandingHeroPosition,
  LandingHeroPreset,
} from '../types/cbt.ts';
import { useToast } from './Toast.tsx';

export interface LandingHeroConfig {
  landingHeroPreset?: LandingHeroPreset;
  landingHeroImageUrl?: string;
  landingHeroFit?: LandingHeroFit;
  landingHeroPosition?: LandingHeroPosition;
  landingHeroHeight?: LandingHeroHeight;
  landingHeroOverlay?: number;
  landingHeroShowText?: boolean;
}

export const LANDING_HERO_PRESETS: Array<{
  key: LandingHeroPreset;
  label: string;
  description: string;
  previewClass: string;
  imageSrc?: string;
}> = [
  {
    key: 'classroom-default',
    label: 'Ruang Kelas Utama',
    description: 'Ilustrasi kelas belajar digital bawaan',
    previewClass: 'bg-gradient-to-br from-blue-600 to-indigo-700',
    imageSrc: '/src/assets/images/hero_classroom_learning_1796529329145.jpg',
  },
  {
    key: 'digital-library',
    label: 'Perpustakaan Digital',
    description: 'Suasana perpustakaan modern & tablet belajar',
    previewClass: 'bg-gradient-to-br from-amber-500 to-blue-700',
    imageSrc: '/src/assets/images/hero_digital_library_1796792806233.jpg',
  },
  {
    key: 'science-exploration',
    label: 'Eksplorasi Sains',
    description: 'Meja praktikum sains, globe & geometri',
    previewClass: 'bg-gradient-to-br from-emerald-500 to-cyan-700',
    imageSrc: '/src/assets/images/hero_science_exploration_1796792806691.jpg',
  },
  {
    key: 'campus-bright',
    label: 'Kampus Cerah',
    description: 'Lingkungan sekolah terbuka & taman belajar',
    previewClass: 'bg-gradient-to-br from-sky-500 to-emerald-600',
    imageSrc: '/src/assets/images/hero_campus_bright_1796792805969.jpg',
  },
  {
    key: 'gradient-minimal',
    label: 'Gradasi Modern',
    description: 'Banner warna biru-indigo bersih tanpa foto',
    previewClass: 'bg-gradient-to-br from-blue-600 via-indigo-700 to-cyan-600',
  },
];

const FIT_CLASSES: Record<LandingHeroFit, string> = {
  cover: 'object-cover',
  contain: 'object-contain',
};

const POSITION_CLASSES: Record<LandingHeroPosition, string> = {
  center: 'object-center',
  top: 'object-top',
  bottom: 'object-bottom',
  left: 'object-left',
  right: 'object-right',
};

const HEIGHT_CLASSES: Record<LandingHeroHeight, string> = {
  compact: 'h-48 sm:h-56 lg:h-64',
  normal: 'h-56 sm:h-72 lg:h-80',
  tall: 'h-64 sm:h-80 lg:h-96',
};

const PREVIEW_HEIGHT_CLASSES: Record<LandingHeroHeight, string> = {
  compact: 'h-32 sm:h-36',
  normal: 'h-40 sm:h-48',
  tall: 'h-48 sm:h-56',
};

const OVERLAY_CLASSES: Record<number, string> = {
  0: 'bg-transparent',
  10: 'bg-slate-950/10',
  20: 'bg-slate-950/20',
  30: 'bg-slate-950/30',
  40: 'bg-slate-950/40',
  50: 'bg-slate-950/50',
  60: 'bg-slate-950/60',
  70: 'bg-slate-950/70',
  80: 'bg-slate-950/80',
};

export function snapOverlayStep(raw?: number): number {
  const n = Number(raw ?? 40);
  if (!Number.isFinite(n)) return 40;
  return Math.min(80, Math.max(0, Math.round(n / 10) * 10));
}

export function resolveLandingHero(config?: LandingHeroConfig): {
  preset: LandingHeroPreset;
  imageSrc: string;
  gradientClass: string;
  fitClass: string;
  positionClass: string;
  heightClass: string;
  previewHeightClass: string;
  overlayClass: string;
  showText: boolean;
} {
  const preset: LandingHeroPreset = config?.landingHeroPreset || 'classroom-default';
  const customUrl = config?.landingHeroImageUrl || '';
  const fit: LandingHeroFit = config?.landingHeroFit === 'contain' ? 'contain' : 'cover';
  const position: LandingHeroPosition = config?.landingHeroPosition && POSITION_CLASSES[config.landingHeroPosition] ? config.landingHeroPosition : 'center';
  const height: LandingHeroHeight = config?.landingHeroHeight && HEIGHT_CLASSES[config.landingHeroHeight] ? config.landingHeroHeight : 'normal';
  const overlayStep = snapOverlayStep(config?.landingHeroOverlay);
  const showText = config?.landingHeroShowText !== false;

  const found = LANDING_HERO_PRESETS.find((p) => p.key === preset) || LANDING_HERO_PRESETS[0]!;
  const imageSrc = preset === 'custom' && customUrl ? customUrl : preset === 'custom' ? '' : found.imageSrc || '';

  return {
    preset,
    imageSrc,
    gradientClass: preset === 'custom' ? 'bg-gradient-to-br from-slate-800 to-slate-950' : found.previewClass,
    fitClass: FIT_CLASSES[fit],
    positionClass: POSITION_CLASSES[position],
    heightClass: HEIGHT_CLASSES[height],
    previewHeightClass: PREVIEW_HEIGHT_CLASSES[height],
    overlayClass: OVERLAY_CLASSES[overlayStep] || 'bg-slate-950/40',
    showText,
  };
}

export function LandingHeroSettingsCard({
  config,
  onUpdated,
}: {
  config: LandingHeroConfig;
  onUpdated: (next: LandingHeroConfig) => void;
}) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<LandingHeroPreset>(config.landingHeroPreset || 'classroom-default');
  const [imageUrl, setImageUrl] = useState<string>(config.landingHeroImageUrl || '');
  const [fit, setFit] = useState<LandingHeroFit>(config.landingHeroFit || 'cover');
  const [position, setPosition] = useState<LandingHeroPosition>(config.landingHeroPosition || 'center');
  const [height, setHeight] = useState<LandingHeroHeight>(config.landingHeroHeight || 'normal');
  const [overlay, setOverlay] = useState<number>(snapOverlayStep(config.landingHeroOverlay));
  const [showText, setShowText] = useState<boolean>(config.landingHeroShowText !== false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setSelectedPreset(config.landingHeroPreset || 'classroom-default');
    setImageUrl(config.landingHeroImageUrl || '');
    setFit(config.landingHeroFit || 'cover');
    setPosition(config.landingHeroPosition || 'center');
    setHeight(config.landingHeroHeight || 'normal');
    setOverlay(snapOverlayStep(config.landingHeroOverlay));
    setShowText(config.landingHeroShowText !== false);
  }, [
    config.landingHeroPreset,
    config.landingHeroImageUrl,
    config.landingHeroFit,
    config.landingHeroPosition,
    config.landingHeroHeight,
    config.landingHeroOverlay,
    config.landingHeroShowText,
  ]);

  const activeVisual = resolveLandingHero({
    landingHeroPreset: selectedPreset,
    landingHeroImageUrl: imageUrl,
    landingHeroFit: fit,
    landingHeroPosition: position,
    landingHeroHeight: height,
    landingHeroOverlay: overlay,
    landingHeroShowText: showText,
  });

  async function saveHeroSettings(overrides?: Partial<LandingHeroConfig>) {
    const payload: LandingHeroConfig = {
      landingHeroPreset: overrides?.landingHeroPreset ?? selectedPreset,
      landingHeroImageUrl: overrides?.landingHeroImageUrl ?? imageUrl,
      landingHeroFit: overrides?.landingHeroFit ?? fit,
      landingHeroPosition: overrides?.landingHeroPosition ?? position,
      landingHeroHeight: overrides?.landingHeroHeight ?? height,
      landingHeroOverlay: overrides?.landingHeroOverlay ?? overlay,
      landingHeroShowText: overrides?.landingHeroShowText ?? showText,
    };
    setSaving(true);
    try {
      const updated = await apiFetch<LandingHeroConfig>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onUpdated({
        landingHeroPreset: updated.landingHeroPreset || payload.landingHeroPreset,
        landingHeroImageUrl: updated.landingHeroImageUrl ?? payload.landingHeroImageUrl,
        landingHeroFit: updated.landingHeroFit || payload.landingHeroFit,
        landingHeroPosition: updated.landingHeroPosition || payload.landingHeroPosition,
        landingHeroHeight: updated.landingHeroHeight || payload.landingHeroHeight,
        landingHeroOverlay: updated.landingHeroOverlay ?? payload.landingHeroOverlay,
        landingHeroShowText: updated.landingHeroShowText ?? payload.landingHeroShowText,
      });
      pushToast('Pengaturan gambar tampilan awal disimpan.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan gambar tampilan awal.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadHero(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('heroImage', file);
      const res = await apiFetch<{ settings: LandingHeroConfig }>('/api/settings/landing-hero/upload', {
        method: 'POST',
        body: form,
      });
      const nextPreset = res.settings.landingHeroPreset || 'custom';
      const nextUrl = res.settings.landingHeroImageUrl || '';
      setSelectedPreset(nextPreset);
      setImageUrl(nextUrl);
      onUpdated({
        ...res.settings,
        landingHeroPreset: nextPreset,
        landingHeroImageUrl: nextUrl,
        landingHeroFit: fit,
        landingHeroPosition: position,
        landingHeroHeight: height,
        landingHeroOverlay: overlay,
        landingHeroShowText: showText,
      });
      pushToast('Gambar tampilan awal kustom berhasil diunggah.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar tampilan awal.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleResetDefault() {
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: LandingHeroConfig }>('/api/settings/landing-hero', {
        method: 'DELETE',
      });
      setSelectedPreset('classroom-default');
      setImageUrl('');
      setFit('cover');
      setPosition('center');
      setHeight('normal');
      setOverlay(40);
      setShowText(true);
      onUpdated({
        landingHeroPreset: res.settings.landingHeroPreset || 'classroom-default',
        landingHeroImageUrl: '',
        landingHeroFit: 'cover',
        landingHeroPosition: 'center',
        landingHeroHeight: 'normal',
        landingHeroOverlay: 40,
        landingHeroShowText: true,
      });
      pushToast('Gambar tampilan awal dikembalikan ke pengaturan default.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengatur ulang gambar tampilan awal.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div id="landing-hero-settings" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <ImageIcon className="w-4 h-4 text-blue-600" />
            <span>Pengaturan Gambar Tampilan Awal (Khusus Admin)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur gambar banner di halaman login awal: pilih ilustrasi atau unggah foto sekolah, lalu sesuaikan posisi, ukuran bingkai, overlay, dan teksnya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            onChange={handleUploadHero}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading || saving}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Mengunggah...' : 'Upload Gambar'}</span>
          </button>
          <button
            type="button"
            disabled={saving || uploading}
            onClick={handleResetDefault}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
        </div>
      </div>

      {/* Live Preview */}
      <div className={`relative ${activeVisual.previewHeightClass} w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 ${activeVisual.gradientClass} transition-all duration-300`}>
        {activeVisual.imageSrc && (
          <img
            src={activeVisual.imageSrc}
            alt="Pratinjau gambar tampilan awal"
            referrerPolicy="no-referrer"
            className={`w-full h-full ${activeVisual.fitClass} ${activeVisual.positionClass} transition-all duration-300`}
          />
        )}
        <div className={`absolute inset-0 ${activeVisual.overlayClass} transition-colors duration-300`} />
        {activeVisual.showText && (
          <>
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 text-white">
              <p className="text-[11px] font-medium text-cyan-200">Pratinjau Tampilan Awal</p>
              <p className="text-sm sm:text-base font-bold leading-snug">
                Belajar Terarah dari Dokumen Guru, Berlatih Bertahap, dan Ujian Tanpa Cemas
              </p>
            </div>
          </>
        )}
      </div>

      {/* Presets + Uploaded Image */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {LANDING_HERO_PRESETS.map((preset) => {
          const active = selectedPreset === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              disabled={saving || uploading}
              onClick={() => {
                setSelectedPreset(preset.key);
                saveHeroSettings({ landingHeroPreset: preset.key });
              }}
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
              onClick={() => {
                setSelectedPreset('custom');
                saveHeroSettings({ landingHeroPreset: 'custom', landingHeroImageUrl: imageUrl });
              }}
              className="w-full text-left"
            >
              <div className="relative h-16 w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100">
                <img
                  src={imageUrl}
                  alt="Gambar Tampilan Awal Unggahan"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {selectedPreset === 'custom' && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shadow">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white mt-2 truncate">Foto Unggahan</p>
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={handleResetDefault}
              className="mt-1 text-[11px] text-rose-600 hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus Foto</span>
            </button>
          </div>
        )}
      </div>

      {/* Image Adjustment Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
            <span>Atur Tampilan &amp; Tata Letak Gambar</span>
          </p>
          <button
            type="button"
            disabled={saving || uploading}
            onClick={() => saveHeroSettings()}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Gambar'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Mode Pas Gambar</label>
            <select
              value={fit}
              onChange={(e) => setFit(e.target.value as LandingHeroFit)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="cover">Penuhi Bingkai (Crop Rapi)</option>
              <option value="contain">Utuh Tanpa Terpotong</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Posisi Fokus Gambar</label>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value as LandingHeroPosition)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="center">Tengah (Center)</option>
              <option value="top">Atas (Top)</option>
              <option value="bottom">Bawah (Bottom)</option>
              <option value="left">Kiri (Left)</option>
              <option value="right">Kanan (Right)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Tinggi Banner Awal</label>
            <select
              value={height}
              onChange={(e) => setHeight(e.target.value as LandingHeroHeight)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="compact">Kompak</option>
              <option value="normal">Normal (Standar)</option>
              <option value="tall">Tinggi / Lebar</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-600 dark:text-slate-400 font-medium">Kegelapan Overlay</label>
              <span className="font-mono-nums font-bold text-blue-600">{overlay}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              step={10}
              value={overlay}
              onChange={(e) => setOverlay(snapOverlayStep(Number(e.target.value)))}
              className="w-full accent-blue-600 cursor-pointer mt-1.5"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={showText}
            onChange={(e) => setShowText(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>Tampilkan teks judul sambutan di atas gambar (nonaktifkan jika banner/poster sekolah sudah berisi tulisan)</span>
        </label>
      </div>
    </div>
  );
}
