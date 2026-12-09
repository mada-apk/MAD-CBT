import React from 'react';

export interface BarDatum {
  label: string;
  value: number;
  sublabel?: string;
  colorClass?: string;
}

export function HorizontalBarChart({ data, emptyText }: { data: BarDatum[]; emptyText: string }) {
  if (data.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">{emptyText}</p>;
  }
  const maxVal = Math.max(100, ...data.map((d) => d.value));

  return (
    <div className="space-y-3">
      {data.map((d, idx) => (
        <div key={idx} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{d.label}</span>
            <span className="font-mono-nums text-slate-600 dark:text-slate-300 shrink-0">
              {d.value}% {d.sublabel ? `· ${d.sublabel}` : ''}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${d.colorClass || 'bg-blue-600'}`}
              style={{ width: `${Math.min(100, Math.max(0, (d.value / maxVal) * 100))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LineTrendChart({ points, emptyText }: { points: Array<{ label: string; value: number }>; emptyText: string }) {
  if (points.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">{emptyText}</p>;
  }

  const width = 460;
  const height = 160;
  const padX = 28;
  const padY = 20;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? padX + usableW / 2 : padX + (i / (points.length - 1)) * usableW;
    const y = padY + usableH - (Math.min(100, Math.max(0, pt.value)) / 100) * usableH;
    return { x, y, ...pt };
  });

  const pathD = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44" role="img" aria-label="Grafik perkembangan nilai">
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padY + usableH - (tick / 100) * usableH;
          return (
            <g key={tick}>
              <line x1={padX} x2={width - padX} y1={y} y2={y} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" />
              <text x={4} y={y + 3} fontSize="9" className="fill-slate-400 font-mono-nums">
                {tick}
              </text>
            </g>
          );
        })}
        {coords.length > 1 && <path d={pathD} fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {coords.map((c, i) => (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#2563EB" stroke="#ffffff" strokeWidth="1.5" />
            <text x={c.x} y={height - 4} textAnchor="middle" fontSize="9" className="fill-slate-500 dark:fill-slate-400">
              {c.label.slice(0, 10)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DonutBreakdown({
  segments,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
}) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  if (total === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">Belum ada data untuk ditampilkan.</p>;
  }

  let offset = 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <svg viewBox="0 0 120 120" className="w-32 h-32 shrink-0" role="img" aria-label="Diagram distribusi">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeWidth="16" />
        {segments.map((seg, i) => {
          const dash = (seg.value / total) * circumference;
          const el = (
            <circle
              key={i}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="16"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 60 60)"
            />
          );
          offset += dash;
          return el;
        })}
        <text x="60" y="64" textAnchor="middle" fontSize="16" fontWeight="700" className="fill-slate-900 dark:fill-slate-100 font-mono-nums">
          {total}
        </text>
      </svg>
      <div className="space-y-2 w-full">
        {segments.map((seg, i) => (
          <div key={i} className="flex items-center justify-between text-xs gap-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="text-slate-700 dark:text-slate-200">{seg.label}</span>
            </div>
            <span className="font-mono-nums font-semibold text-slate-900 dark:text-slate-100">
              {seg.value} ({Math.round((seg.value / total) * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
