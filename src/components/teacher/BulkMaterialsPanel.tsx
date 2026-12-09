import React, { useState } from 'react';
import { Sparkles, Plus, Trash2, ArrowUp, ArrowDown, Copy, Save, FileText, Image as ImageIcon, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { ClassRecord, SubjectRecord } from '../../types/cbt.ts';
import { useToast } from '../Toast.tsx';
import { IllustrationPicker } from './IllustrationPicker.tsx';

export interface BulkMaterialDraftRow {
  tempId: string;
  subjectId: string;
  subjectName: string;
  createNewSubject: boolean;
  classId: string;
  chapter: string;
  subchapter: string;
  title: string;
  objectivesText: string;
  sectionsText: string;
  examplesText: string;
  formulaText: string;
  mistakesText: string;
  summary: string;
  illustrationUrl?: string;
  illustrationCaption?: string;
  isApproved: boolean;
  showIllustration?: boolean;
}

interface ParsedBulkApiItem {
  tempId: string;
  subjectId: string;
  subjectName: string;
  createNewSubject: boolean;
  classId: string;
  chapter: string;
  subchapter: string;
  title: string;
  learningObjectives: string[];
  kidFriendlySections: string[];
  dailyLifeExamples: string[];
  formulas: Array<{ formula: string; usage: string }>;
  commonMistakes: string[];
  summary: string;
  isApproved: boolean;
}

function makeEmptyRow(defaultSubjectId: string, defaultSubjectName: string, defaultClassId: string): BulkMaterialDraftRow {
  return {
    tempId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    subjectId: defaultSubjectId,
    subjectName: defaultSubjectName,
    createNewSubject: !defaultSubjectId,
    classId: defaultClassId,
    chapter: 'Bab 1',
    subchapter: '',
    title: '',
    objectivesText: '',
    sectionsText: '',
    examplesText: '',
    formulaText: '',
    mistakesText: '',
    summary: '',
    isApproved: true,
    showIllustration: false,
  };
}

export function BulkMaterialsPanel({
  subjects,
  classes,
  onSaved,
}: {
  subjects: SubjectRecord[];
  classes: ClassRecord[];
  onSaved: () => void;
}) {
  const { pushToast } = useToast();
  const defSubj = subjects[0]?.id || '';
  const defSubjName = subjects[0]?.name || '';
  const defCls = classes[0]?.id || '';

  const [subTab, setSubTab] = useState<'text' | 'grid'>('text');
  const [rawText, setRawText] = useState('');
  const [defaultSubjectId, setDefaultSubjectId] = useState(defSubj);
  const [defaultClassId, setDefaultClassId] = useState(defCls);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<BulkMaterialDraftRow[]>(() => [
    makeEmptyRow(defSubj, defSubjName, defCls),
  ]);

  async function handleLoadSample() {
    try {
      const res = await apiFetch<{ sampleText: string }>('/api/materials/bulk-sample');
      setRawText(res.sampleText);
      pushToast('Contoh format input materi massal dimuat.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memuat contoh format.', 'error');
    }
  }

  async function handleParseText() {
    if (!rawText.trim()) {
      pushToast('Tempel atau ketik daftar materi massal terlebih dahulu.', 'error');
      return;
    }
    setParsing(true);
    try {
      const res = await apiFetch<{ items: ParsedBulkApiItem[]; method: string }>('/api/materials/bulk-parse', {
        method: 'POST',
        body: JSON.stringify({
          rawText,
          defaultSubjectId: defaultSubjectId || defSubj,
          defaultClassId: defaultClassId || defCls,
        }),
      });
      if (!res.items || res.items.length === 0) {
        pushToast('Tidak ada materi terdeteksi. Coba gunakan contoh format atau edit di tabel massal.', 'info');
        return;
      }
      setRows(
        res.items.map((it) => ({
          tempId: it.tempId,
          subjectId: it.subjectId || '',
          subjectName: it.subjectName || '',
          createNewSubject: Boolean(it.createNewSubject),
          classId: it.classId || defaultClassId || defCls,
          chapter: it.chapter || 'Bab 1',
          subchapter: it.subchapter || it.title,
          title: it.title || it.subchapter,
          objectivesText: (it.learningObjectives || []).join('\n'),
          sectionsText: (it.kidFriendlySections || []).join('\n\n'),
          examplesText: (it.dailyLifeExamples || []).join('\n'),
          formulaText: (it.formulas || []).map((f) => (f.usage ? `${f.formula} | ${f.usage}` : f.formula)).join('\n'),
          mistakesText: (it.commonMistakes || []).join('\n'),
          summary: it.summary || '',
          isApproved: it.isApproved !== false,
          showIllustration: false,
        })),
      );
      setSubTab('grid');
      pushToast(
        `${res.items.length} materi berhasil dipilah (${res.method === 'gemini-ai' ? 'AI Gemini' : 'Parser Terstruktur'}). Silakan periksa & simpan.`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menganalisis materi massal.', 'error');
    } finally {
      setParsing(false);
    }
  }

  function updateRow(tempId: string, patch: Partial<BulkMaterialDraftRow>) {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  }

  function moveRow(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item!);
      return next;
    });
  }

  function duplicateRow(idx: number) {
    const src = rows[idx];
    if (!src) return;
    const copy: BulkMaterialDraftRow = {
      ...src,
      tempId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: `${src.title} (Salinan)`,
    };
    setRows((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  }

  async function handleSaveAll() {
    const valid = rows.filter((r) => (r.title || r.subchapter).trim().length > 0);
    if (valid.length === 0) {
      pushToast('Minimal 1 baris harus memiliki Judul Materi atau Subbab.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = valid.map((r) => {
        const subjObj = subjects.find((s) => s.id === r.subjectId);
        return {
          subjectId: r.createNewSubject ? '' : r.subjectId,
          subjectName: r.createNewSubject ? r.subjectName : (subjObj?.name || r.subjectName),
          classId: r.classId,
          chapter: r.chapter || 'Bab Umum',
          subchapter: r.subchapter || r.title,
          title: r.title || r.subchapter,
          learningObjectives: r.objectivesText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          kidFriendlySections: r.sectionsText.split(/\n{2,}|\n/).map((s) => s.trim()).filter(Boolean),
          dailyLifeExamples: r.examplesText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          formulas: r.formulaText
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const [formula, usage] = line.split('|').map((p) => p.trim());
              return { formula: formula || line, usage: usage || 'Gunakan sesuai konsep materi.' };
            }),
          commonMistakes: r.mistakesText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          summary: r.summary.trim() || r.sectionsText.split(/\n+/)[0]?.trim() || r.title,
          illustrationUrl: r.illustrationUrl,
          illustrationCaption: r.illustrationCaption,
          isApproved: r.isApproved,
        };
      });

      const res = await apiFetch<{ createdCount: number; subjectsCreatedCount: number }>('/api/materials/bulk-save', {
        method: 'POST',
        body: JSON.stringify({ items: payload }),
      });

      pushToast(
        `${res.createdCount} materi berhasil disimpan terpisah${res.subjectsCreatedCount > 0 ? ` (+${res.subjectsCreatedCount} mata pelajaran baru)` : ''}.`,
        'success',
      );
      setRawText('');
      setRows([makeEmptyRow(defaultSubjectId || defSubj, subjects.find((s) => s.id === (defaultSubjectId || defSubj))?.name || '', defaultClassId || defCls)]);
      onSaved();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan materi massal.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span>Input Materi Secara Massal (Multi-Mapel, Bab, Subbab & Rincian)</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Masukkan banyak materi sekaligus dari silabus/catatan agar dipilah otomatis oleh AI, lalu tinjau, ubah urutan, tambah/hapus, dan simpan per kategori.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('text')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              subTab === 'text' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            1. Pilah dari Teks (AI)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('grid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              subTab === 'grid' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            2. Editor Massal ({rows.length} baris)
          </button>
        </div>
      </div>

      {subTab === 'text' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Mata Pelajaran Bawaan (jika teks tidak menyebut mapel)</label>
              <select
                value={defaultSubjectId}
                onChange={(e) => setDefaultSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Kelas Bawaan</label>
              <select
                value={defaultClassId}
                onChange={(e) => setDefaultClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleLoadSample}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>Muat Contoh Format Massal</span>
            </button>
          </div>

          <textarea
            rows={9}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Tempel daftar beberapa mata pelajaran, bab, subbab, hingga rincian materi sekaligus di sini.\nContoh:\n[MATA_PELAJARAN]: Matematika\n[BAB]: Bab 1 Pecahan\n[SUBBAB]: Penjumlahan Pecahan\n[PENJELASAN]: Samakan penyebut terlebih dahulu...\n---`}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-xs leading-relaxed font-mono"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500">
              AI otomatis mendeteksi batas mata pelajaran, bab, subbab, tujuan, rumus, contoh, dan rangkuman.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSubTab('grid')}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Isi Langsung di Editor Tabel
              </button>
              <button
                type="button"
                disabled={parsing}
                onClick={handleParseText}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{parsing ? 'Memilah Struktur Materi...' : 'Analisis & Pilah Otomatis (AI)'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950 rounded-lg p-3 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    makeEmptyRow(
                      defaultSubjectId || defSubj,
                      subjects.find((s) => s.id === (defaultSubjectId || defSubj))?.name || '',
                      defaultClassId || defCls,
                    ),
                  ])
                }
                className="px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris Materi</span>
              </button>
              <span className="text-xs text-slate-500">Total {rows.length} baris disiapkan</span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveAll}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Menyimpan...' : `Simpan Semua Materi (${rows.filter((r) => (r.title || r.subchapter).trim()).length})`}</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
            {rows.map((row, idx) => (
              <div key={row.tempId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/40">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="text-xs font-bold text-blue-700 dark:text-blue-400">
                    Materi #{idx + 1} · {row.chapter || 'Bab'} › {row.subchapter || row.title || 'Subbab Baru'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => moveRow(idx, -1)} disabled={idx === 0} title="Geser naik" className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => moveRow(idx, 1)} disabled={idx === rows.length - 1} title="Geser turun" className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => duplicateRow(idx)} title="Duplikat baris" className="p-1 rounded border border-slate-300 dark:border-slate-700">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateRow(row.tempId, { showIllustration: !row.showIllustration })}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium flex items-center gap-1"
                    >
                      <ImageIcon className="w-3 h-3 text-blue-600" />
                      <span>{row.illustrationUrl ? 'Gambar Terpasang' : 'Gambar'}</span>
                    </button>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((item) => item.tempId !== row.tempId))}
                        className="p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                        title="Hapus baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Mata Pelajaran</label>
                    <select
                      value={row.createNewSubject ? '__NEW__' : row.subjectId}
                      onChange={(e) => {
                        if (e.target.value === '__NEW__') {
                          updateRow(row.tempId, { createNewSubject: true, subjectId: '' });
                        } else {
                          const s = subjects.find((item) => item.id === e.target.value);
                          updateRow(row.tempId, { createNewSubject: false, subjectId: e.target.value, subjectName: s?.name || '' });
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                      <option value="__NEW__">+ Buat Mapel Baru...</option>
                    </select>
                    {row.createNewSubject && (
                      <input
                        type="text"
                        placeholder="Nama Mapel Baru..."
                        value={row.subjectName}
                        onChange={(e) => updateRow(row.tempId, { subjectName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-blue-400 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Kelas</label>
                    <select
                      value={row.classId}
                      onChange={(e) => updateRow(row.tempId, { classId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Bab</label>
                    <input
                      type="text"
                      value={row.chapter}
                      onChange={(e) => updateRow(row.tempId, { chapter: e.target.value })}
                      placeholder="Mis. Bab 1: Pecahan"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Subbab</label>
                    <input
                      type="text"
                      value={row.subchapter}
                      onChange={(e) => updateRow(row.tempId, { subchapter: e.target.value })}
                      placeholder="Mis. 1.1 Pecahan Senilai"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Judul Materi</label>
                    <input
                      type="text"
                      value={row.title}
                      onChange={(e) => updateRow(row.tempId, { title: e.target.value })}
                      placeholder="Judul materi siswa..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Penjelasan Materi</label>
                    <textarea
                      rows={3}
                      value={row.sectionsText}
                      onChange={(e) => updateRow(row.tempId, { sectionsText: e.target.value })}
                      placeholder="Penjelasan inti materi..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Tujuan Pembelajaran (1 baris 1 tujuan)</label>
                      <textarea
                        rows={1}
                        value={row.objectivesText}
                        onChange={(e) => updateRow(row.tempId, { objectivesText: e.target.value })}
                        placeholder="Peserta didik mampu memahami..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Rangkuman Singkat</label>
                      <input
                        type="text"
                        value={row.summary}
                        onChange={(e) => updateRow(row.tempId, { summary: e.target.value })}
                        placeholder="Inti materi..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={row.examplesText}
                    onChange={(e) => updateRow(row.tempId, { examplesText: e.target.value })}
                    placeholder="Contoh sehari-hari..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={row.formulaText}
                    onChange={(e) => updateRow(row.tempId, { formulaText: e.target.value })}
                    placeholder="Rumus | Keterangan (opsional)"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={row.mistakesText}
                    onChange={(e) => updateRow(row.tempId, { mistakesText: e.target.value })}
                    placeholder="Kesalahan umum yang dihindari..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                  />
                </div>

                {row.showIllustration && (
                  <IllustrationPicker
                    imageUrl={row.illustrationUrl}
                    imageCaption={row.illustrationCaption}
                    defaultPrompt={row.title || row.subchapter}
                    subjectName={row.subjectName}
                    classLevel={classes.find((c) => c.id === row.classId)?.name || ''}
                    chapter={row.chapter}
                    subchapter={row.subchapter}
                    targetLabel="Materi"
                    onChange={(next) =>
                      updateRow(row.tempId, {
                        illustrationUrl: next.imageUrl,
                        illustrationCaption: next.imageCaption,
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
