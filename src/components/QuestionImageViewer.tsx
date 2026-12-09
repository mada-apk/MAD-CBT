import React, { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';

export interface QuestionImageViewerProps {
  imageUrl?: string;
  imageCaption?: string;
  alt?: string;
  compact?: boolean;
  className?: string;
}

export function QuestionImageViewer({
  imageUrl,
  imageCaption,
  alt = 'Ilustrasi pendukung soal',
  compact = false,
  className = '',
}: QuestionImageViewerProps) {
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  if (!imageUrl) return null;

  return (
    <>
      <figure
        className={`rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/70 p-2.5 sm:p-3 space-y-2 ${className}`}
      >
        <div className="relative rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white p-2 sm:p-3 flex items-center justify-center overflow-hidden">
          <img
            src={imageUrl}
            alt={imageCaption || alt}
            referrerPolicy="no-referrer"
            onClick={() => setZoomOpen(true)}
            className={`w-full object-contain rounded cursor-zoom-in select-none ${
              compact ? 'max-h-40 sm:max-h-48' : 'max-h-56 sm:max-h-72 lg:max-h-[420px]'
            }`}
          />
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            title="Perbesar gambar agar detail terbaca jelas"
            className="absolute top-2 right-2 px-2 py-1 rounded-md border border-slate-300 bg-white/95 hover:bg-slate-100 text-slate-700 text-[11px] font-medium flex items-center gap-1 shadow-sm"
          >
            <Maximize2 className="w-3 h-3" />
            <span className="hidden sm:inline">Perbesar</span>
          </button>
        </div>
        {imageCaption && (
          <figcaption className="text-[11px] sm:text-xs text-center text-slate-600 dark:text-slate-400 leading-snug px-2">
            {imageCaption}
          </figcaption>
        )}
      </figure>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={imageCaption || alt}
        >
          <div
            className="relative w-full max-w-4xl max-h-[92vh] rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-6 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
              <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                {imageCaption || alt}
              </p>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <X className="w-4 h-4" />
                <span>Tutup</span>
              </button>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto bg-white rounded-xl p-2">
              <img
                src={imageUrl}
                alt={imageCaption || alt}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
