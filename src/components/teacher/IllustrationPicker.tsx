import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Sparkles, Upload, Trash2, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { QuestionVisualStyle } from '../../types/cbt.ts';
import { QuestionImageViewer } from '../QuestionImageViewer.tsx';
import { useToast } from '../Toast.tsx';

export interface IllustrationPickerProps {
  imageUrl?: string;
  imageCaption?: string;
  defaultPrompt?: string;
  subjectName?: string;
  classLevel?: string;
  chapter?: string;
  subchapter?: string;
  targetLabel?: string;
  onChange: (next: { imageUrl?: string; imageCaption?: string }) => void;
}

export function IllustrationPicker({
  imageUrl,
  imageCaption,
  defaultPrompt = '',
  subjectName = '',
  classLevel = '',
  chapter = '',
  subchapter = '',
  targetLabel = 'Materi',
  onChange,
}: IllustrationPickerProps) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [style, setStyle] = useState<QuestionVisualStyle>('diagram');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '1:1'>('16:9');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);

  const effectivePrompt = (promptInput || defaultPrompt || subchapter || chapter).trim();

  async function handleGenerateAi() {
    if (!effectivePrompt) {
      pushToast(`Tuliskan deskripsi gambar atau judul ${targetLabel.toLowerCase()} terlebih dahulu.`, 'error');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch<{
        imageUrl: string;
        caption?: string;
        method?: string;
      }>('/api/ai/generate-illustration', {
        method: 'POST',
        body: JSON.stringify({
          prompt: effectivePrompt,
          questionPrompt: defaultPrompt || undefined,
          subjectName,
          classLevel,
          chapter,
          subchapter,
          style,
          aspectRatio,
        }),
      });
      onChange({
        imageUrl: res.imageUrl,
        imageCaption: imageCaption || res.caption || effectivePrompt,
      });
      pushToast(
        res.method === 'gemini-ai'
          ? `Ilustrasi vektor AI berhasil dibuat dan disisipkan ke ${targetLabel.toLowerCase()}.`
          : `Diagram edukatif berhasil dibuat dan disisipkan ke ${targetLabel.toLowerCase()}.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal membuat ilustrasi AI.', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function handleUploadFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{ imageUrl: string; caption?: string }>('/api/illustrations/upload', {
        method: 'POST',
        body: form,
      });
      onChange({
        imageUrl: res.imageUrl,
        imageCaption: imageCaption || res.caption || file.name.replace(/\.[^.]+$/, ''),
      });
      pushToast(`Gambar berhasil diunggah dan disisipkan ke ${targetLabel.toLowerCase()}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengunggah gambar.', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-blue-600" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Ilustrasi / Gambar Pendukung {targetLabel}
          </span>
        </div>
        {imageUrl && (
          <button
            type="button"
            onClick={() => onChange({ imageUrl: undefined, imageCaption: undefined })}
            className="text-xs text-rose-600 hover:underline flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Gambar</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <input
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder={
            defaultPrompt
              ? `Deskripsi gambar AI (kosongkan untuk gunakan: "${defaultPrompt.slice(0, 48)}")`
              : 'Deskripsikan gambar/diagram yang ingin dibuat AI (mis. Siklus air hujan & penguapan)...'
          }
          className="md:col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
        />
        <select
          value={style}
          onChange={(e) => setStyle(e.target.value as QuestionVisualStyle)}
          className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
        >
          <option value="diagram">Diagram Konsep</option>
          <option value="ilustrasi">Ilustrasi Edukatif</option>
          <option value="grafik">Grafik / Bagan</option>
          <option value="tabel_visual">Tabel Visual</option>
          <option value="bangun_datar">Bangun Datar / Geometri</option>
          <option value="peta">Peta / Denah</option>
          <option value="peta_konsep">Peta Konsep</option>
        </select>
        <select
          value={aspectRatio}
          onChange={(e) => setAspectRatio(e.target.value as '16:9' | '4:3' | '1:1')}
          className="md:col-span-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-xs"
        >
          <option value="16:9">16:9</option>
          <option value="4:3">4:3</option>
          <option value="1:1">1:1</option>
        </select>
        <div className="md:col-span-3 flex items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateAi}
            className="flex-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{generating ? 'Membuat...' : 'Generate AI'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg"
            className="hidden"
            onChange={(e) => handleUploadFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Unggah</span>
          </button>
        </div>
      </div>

      {imageUrl && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 items-start">
          <div className="md:col-span-5">
            <QuestionImageViewer
              imageUrl={imageUrl}
              alt={imageCaption || `Ilustrasi ${targetLabel}`}
              compact
            />
          </div>
          <div className="md:col-span-7 space-y-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Keterangan Gambar (ditampilkan di bawah ilustrasi siswa)
            </label>
            <input
              type="text"
              value={imageCaption || ''}
              onChange={(e) => onChange({ imageUrl, imageCaption: e.target.value })}
              placeholder={`Keterangan singkat gambar ${targetLabel.toLowerCase()}...`}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
}
