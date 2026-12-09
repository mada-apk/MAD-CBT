import React, { useEffect, useRef } from 'react';
import { typesetMath } from '../../lib/api.ts';
import type { SafeQuestionForStudent } from '../../types/cbt.ts';
import { MenjodohkanConnector } from './MenjodohkanConnector.tsx';

export function QuestionRenderer({
  question,
  value,
  onChange,
  disabled,
}: {
  question: SafeQuestionForStudent;
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    typesetMath(containerRef.current);
  }, [question.id, question.prompt]);

  if (question.type === 'pg' || question.type === 'benar_salah') {
    return (
      <div ref={containerRef} className="space-y-2.5">
        {question.options.map((opt) => {
          const picked = value.toLowerCase() === opt.label.toLowerCase();
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.label)}
              className={`w-full min-h-[46px] text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-center gap-3 ${
                picked
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-400'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                  picked ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </span>
              <span className="flex-1">{opt.text}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (question.type === 'pg_kompleks') {
    const selected = new Set(value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    const toggle = (label: string) => {
      const next = new Set(selected);
      if (next.has(label.toUpperCase())) next.delete(label.toUpperCase());
      else next.add(label.toUpperCase());
      onChange(Array.from(next).sort().join(','));
    };

    return (
      <div ref={containerRef} className="space-y-2.5">
        <p className="text-xs text-slate-500">Pilih lebih dari satu jawaban yang benar:</p>
        {question.options.map((opt) => {
          const checked = selected.has(opt.label.toUpperCase());
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(opt.label)}
              className={`w-full min-h-[46px] text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-center gap-3 ${
                checked
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-400'
              }`}
            >
              <input type="checkbox" checked={checked} readOnly className="w-4 h-4 rounded text-blue-600 pointer-events-none" />
              <span className="font-bold text-xs">{opt.label}.</span>
              <span className="flex-1">{opt.text}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (question.type === 'menjodohkan') {
    return (
      <div ref={containerRef}>
        <MenjodohkanConnector
          question={question}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
    );
  }

  if (question.type === 'isian_singkat') {
    return (
      <div ref={containerRef} className="space-y-2">
        <label className="block text-xs font-medium text-slate-500">Ketik jawaban singkat Anda:</label>
        <input
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Tulis jawaban di sini..."
          className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
      </div>
    );
  }

  // uraian (kolom jawaban dapat disesuaikan oleh guru)
  const essayCfg = question.essayConfig;
  const essayRows = essayCfg?.expectedRows || 4;
  const formatHint =
    essayCfg?.answerFormat === 'langkah'
      ? 'Format: Jelaskan langkah penyelesaian secara bertahap.'
      : essayCfg?.answerFormat === 'poin'
        ? 'Format: Tuliskan jawaban dalam bentuk poin-poin utama.'
        : 'Tulis jawaban uraian Anda dengan jelas:';
  const defaultPlaceholder =
    essayCfg?.answerFormat === 'langkah'
      ? 'Langkah 1: ...\nLangkah 2: ...\nKesimpulan: ...'
      : essayCfg?.answerFormat === 'poin'
        ? '- Poin 1: ...\n- Poin 2: ...'
        : 'Jelaskan jawabanmu secara lengkap...';

  return (
    <div ref={containerRef} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <label className="font-medium">{formatHint}</label>
        {essayCfg?.maxLength && (
          <span className="font-mono-nums text-[11px]">
            {value.length} / {essayCfg.maxLength} karakter
          </span>
        )}
      </div>
      <textarea
        rows={essayRows}
        maxLength={essayCfg?.maxLength}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={essayCfg?.placeholder || defaultPlaceholder}
        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
      />
    </div>
  );
}
