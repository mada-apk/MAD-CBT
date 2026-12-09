import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Unlink } from 'lucide-react';
import type { SafeQuestionForStudent } from '../../types/cbt.ts';

const POINT_COLORS = [
  '#2563eb', // blue-600
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#7c3aed', // violet-600
  '#e11d48', // rose-600
  '#0891b2', // cyan-600
];

function deterministicShuffle(items: string[], seedStr: string): string[] {
  if (items.length <= 1) return items;
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const j = Math.abs(seed) % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  // Avoid exact identical order when 2+ items exist
  if (arr.every((v, idx) => v === items[idx]) && arr.length >= 2) {
    const first = arr.shift()!;
    arr.push(first);
  }
  return arr;
}

interface PointCoord {
  x: number;
  y: number;
}

interface DragState {
  side: 'left' | 'right';
  key: string; // left label ('A') or right target text
  color: string;
  start: PointCoord;
  current: PointCoord;
}

export function MenjodohkanConnector({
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
  const boardRef = useRef<HTMLDivElement>(null);
  const leftDotRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rightDotRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rightCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const leftCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const targetColsCount = Math.max(
    1,
    ...question.options.map((o) =>
      o.matchTargets && o.matchTargets.length > 0 ? o.matchTargets.length : o.matchTarget ? 1 : 1,
    ),
  );

  const colHeaders = useMemo(
    () =>
      Array.isArray(question.matchColumns) && question.matchColumns.length >= targetColsCount + 1
        ? question.matchColumns
        : [
            'Pernyataan / Istilah',
            ...Array.from({ length: targetColsCount }, (_, i) => `Pasangan ${i + 1}`),
          ],
    [question.matchColumns, targetColsCount],
  );

  const [activeColIdx, setActiveColIdx] = useState(0);
  useEffect(() => {
    setActiveColIdx(0);
  }, [question.id]);

  // Distinct shuffled candidate pool per target column
  const poolPerCol: string[][] = useMemo(
    () =>
      Array.from({ length: targetColsCount }, (_, cIdx) => {
        const vals = question.options
          .map((o) =>
            o.matchTargets && o.matchTargets[cIdx] !== undefined
              ? o.matchTargets[cIdx]
              : cIdx === 0
                ? o.matchTarget
                : '',
          )
          .filter((v): v is string => Boolean(v && v.trim()));
        const unique = Array.from(new Set(vals));
        return deterministicShuffle(unique, `${question.id}_col_${cIdx}`);
      }),
    [question.id, question.options, targetColsCount],
  );

  const activePool = poolPerCol[activeColIdx] || [];

  // Parse serialized answer string into map: label -> [col0, col1, ...]
  const pairMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const part of value.split('|')) {
      const idx = part.indexOf(':');
      if (idx > 0) {
        const key = part.slice(0, idx).trim();
        const rawVals = part.slice(idx + 1).trim();
        const cols = rawVals ? rawVals.split('::').map((v) => v.trim()) : [];
        map.set(key, cols);
      }
    }
    return map;
  }, [value]);

  const commitMap = useCallback(
    (next: Map<string, string[]>) => {
      const serialized = Array.from(next.entries())
        .map(([k, vals]) =>
          targetColsCount === 1 ? `${k}:${vals[0] || ''}` : `${k}:${vals.join('::')}`,
        )
        .join('|');
      onChange(serialized);
    },
    [onChange, targetColsCount],
  );

  const connectPair = useCallback(
    (leftLabel: string, targetText: string) => {
      if (disabled) return;
      const next = new Map(pairMap);
      // When pool is 1-to-1 with left options, move target away from previous owner cleanly
      if (activePool.length >= question.options.length) {
        for (const [otherLabel, cols] of next.entries()) {
          if (otherLabel !== leftLabel && (cols[activeColIdx] || '') === targetText) {
            const updatedOther = [...cols];
            updatedOther[activeColIdx] = '';
            if (updatedOther.some((v) => v.trim().length > 0)) {
              next.set(otherLabel, updatedOther);
            } else {
              next.delete(otherLabel);
            }
          }
        }
      }
      const curr = [...(next.get(leftLabel) || Array(targetColsCount).fill(''))];
      while (curr.length < targetColsCount) curr.push('');
      curr[activeColIdx] = targetText;
      if (curr.some((v) => v.trim().length > 0)) {
        next.set(leftLabel, curr);
      } else {
        next.delete(leftLabel);
      }
      commitMap(next);
    },
    [activeColIdx, activePool.length, commitMap, disabled, pairMap, question.options.length, targetColsCount],
  );

  const disconnectLeft = useCallback(
    (leftLabel: string) => {
      if (disabled) return;
      const next = new Map(pairMap);
      const curr = [...(next.get(leftLabel) || Array(targetColsCount).fill(''))];
      curr[activeColIdx] = '';
      if (curr.some((v) => v.trim().length > 0)) {
        next.set(leftLabel, curr);
      } else {
        next.delete(leftLabel);
      }
      commitMap(next);
    },
    [activeColIdx, commitMap, disabled, pairMap, targetColsCount],
  );

  const resetCurrentColumn = useCallback(() => {
    if (disabled) return;
    const next = new Map(pairMap);
    for (const [k, cols] of next.entries()) {
      const updated = [...cols];
      updated[activeColIdx] = '';
      if (updated.some((v) => v.trim().length > 0)) {
        next.set(k, updated);
      } else {
        next.delete(k);
      }
    }
    commitMap(next);
  }, [activeColIdx, commitMap, disabled, pairMap]);

  // Measured anchor dot coordinates relative to boardRef
  const [coords, setCoords] = useState<{
    left: Record<string, PointCoord>;
    right: Record<string, PointCoord>;
    width: number;
    height: number;
  }>({ left: {}, right: {}, width: 0, height: 0 });

  const measureCoords = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const bRect = board.getBoundingClientRect();
    const left: Record<string, PointCoord> = {};
    const right: Record<string, PointCoord> = {};

    for (const opt of question.options) {
      const el = leftDotRefs.current[opt.label];
      if (el) {
        const r = el.getBoundingClientRect();
        left[opt.label] = {
          x: r.left - bRect.left + r.width / 2,
          y: r.top - bRect.top + r.height / 2,
        };
      }
    }
    for (const target of activePool) {
      const el = rightDotRefs.current[target];
      if (el) {
        const r = el.getBoundingClientRect();
        right[target] = {
          x: r.left - bRect.left + r.width / 2,
          y: r.top - bRect.top + r.height / 2,
        };
      }
    }
    setCoords({
      left,
      right,
      width: bRect.width,
      height: bRect.height,
    });
  }, [activePool, question.options]);

  useLayoutEffect(() => {
    measureCoords();
    const raf = requestAnimationFrame(measureCoords);
    return () => cancelAnimationFrame(raf);
  }, [measureCoords, value, activeColIdx]);

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const ro = new ResizeObserver(() => measureCoords());
    ro.observe(board);
    window.addEventListener('resize', measureCoords);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureCoords);
    };
  }, [measureCoords]);

  // Click-to-connect selected endpoint + active drag state
  const [selectedEndpoint, setSelectedEndpoint] = useState<{ side: 'left' | 'right'; key: string } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverTargetKey, setHoverTargetKey] = useState<string | null>(null);

  const getRelativeBoardPoint = useCallback((clientX: number, clientY: number): PointCoord => {
    const board = boardRef.current;
    if (!board) return { x: 0, y: 0 };
    const r = board.getBoundingClientRect();
    return {
      x: clientX - r.left,
      y: clientY - r.top,
    };
  }, []);

  const findHitTarget = useCallback(
    (sideLookingFor: 'left' | 'right', clientX: number, clientY: number): string | null => {
      const refs = sideLookingFor === 'right' ? rightCardRefs.current : leftCardRefs.current;
      const dotRefs = sideLookingFor === 'right' ? rightDotRefs.current : leftDotRefs.current;
      // First check tight proximity to anchor dots (generous 28px touch radius)
      for (const [key, dotEl] of Object.entries(dotRefs)) {
        if (!dotEl) continue;
        const dr = dotEl.getBoundingClientRect();
        const cx = dr.left + dr.width / 2;
        const cy = dr.top + dr.height / 2;
        if (Math.hypot(clientX - cx, clientY - cy) <= 28) {
          return key;
        }
      }
      // Then check full card bounding box
      for (const [key, cardEl] of Object.entries(refs)) {
        if (!cardEl) continue;
        const cr = cardEl.getBoundingClientRect();
        if (clientX >= cr.left && clientX <= cr.right && clientY >= cr.top && clientY <= cr.bottom) {
          return key;
        }
      }
      return null;
    },
    [],
  );

  useEffect(() => {
    if (!drag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const pt = getRelativeBoardPoint(e.clientX, e.clientY);
      setDrag((prev) => (prev ? { ...prev, current: pt } : null));
      const hit = findHitTarget(drag.side === 'left' ? 'right' : 'left', e.clientX, e.clientY);
      setHoverTargetKey(hit);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const lookingFor = drag.side === 'left' ? 'right' : 'left';
      const hit = findHitTarget(lookingFor, e.clientX, e.clientY);
      if (hit) {
        if (drag.side === 'left') {
          connectPair(drag.key, hit);
        } else {
          connectPair(hit, drag.key);
        }
        setSelectedEndpoint(null);
      }
      setDrag(null);
      setHoverTargetKey(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [connectPair, drag, findHitTarget, getRelativeBoardPoint]);

  const startDragFrom = (
    e: React.PointerEvent,
    side: 'left' | 'right',
    key: string,
    color: string,
  ) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const anchor = side === 'left' ? coords.left[key] : coords.right[key];
    const rel = getRelativeBoardPoint(e.clientX, e.clientY);
    setDrag({
      side,
      key,
      color,
      start: anchor || rel,
      current: rel,
    });
    setHoverTargetKey(null);
  };

  const handleTapEndpoint = (side: 'left' | 'right', key: string) => {
    if (disabled) return;
    if (!selectedEndpoint) {
      setSelectedEndpoint({ side, key });
      return;
    }
    if (selectedEndpoint.side === side) {
      if (selectedEndpoint.key === key) {
        setSelectedEndpoint(null);
      } else {
        setSelectedEndpoint({ side, key });
      }
      return;
    }
    if (selectedEndpoint.side === 'left' && side === 'right') {
      connectPair(selectedEndpoint.key, key);
    } else if (selectedEndpoint.side === 'right' && side === 'left') {
      connectPair(key, selectedEndpoint.key);
    }
    setSelectedEndpoint(null);
  };

  const colorForLeftLabel = (label: string) => {
    const idx = question.options.findIndex((o) => o.label === label);
    return POINT_COLORS[(idx >= 0 ? idx : 0) % POINT_COLORS.length]!;
  };

  const connectedPairsInCol = question.options
    .map((opt) => ({
      label: opt.label,
      target: (pairMap.get(opt.label) || [])[activeColIdx] || '',
      color: colorForLeftLabel(opt.label),
    }))
    .filter((p) => p.target.length > 0);

  const buildCurvePath = (p1: PointCoord, p2: PointCoord) => {
    const dx = Math.max(40, Math.abs(p2.x - p1.x) * 0.55);
    const c1x = p1.x + (p2.x >= p1.x ? dx : -dx);
    const c2x = p2.x - (p2.x >= p1.x ? dx : -dx);
    return `M ${p1.x} ${p1.y} C ${c1x} ${p1.y}, ${c2x} ${p2.y}, ${p2.x} ${p2.y}`;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Tarik garis dari titik kiri ke titik pasangan di kanan (atau klik titik kiri lalu klik titik kanan).
        </p>
        {!disabled && connectedPairsInCol.length > 0 && (
          <button
            type="button"
            onClick={resetCurrentColumn}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Garis</span>
          </button>
        )}
      </div>

      {targetColsCount > 1 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <span className="text-[11px] font-semibold text-slate-500">Pilih Kolom Pasangan:</span>
          {Array.from({ length: targetColsCount }, (_, cIdx) => {
            const filledCount = question.options.filter(
              (o) => Boolean((pairMap.get(o.label) || [])[cIdx]),
            ).length;
            const active = activeColIdx === cIdx;
            return (
              <button
                key={cIdx}
                type="button"
                onClick={() => {
                  setActiveColIdx(cIdx);
                  setSelectedEndpoint(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {colHeaders[cIdx + 1] || `Pasangan ${cIdx + 1}`} ({filledCount}/{question.options.length})
              </button>
            );
          })}
        </div>
      )}

      <div
        ref={boardRef}
        className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 sm:p-4 select-none overflow-hidden"
      >
        {/* Column Headers */}
        <div className="grid grid-cols-[1fr_44px_1fr] sm:grid-cols-[1fr_96px_1fr] items-center mb-2.5 text-[11px] font-bold text-slate-500">
          <span className="px-1">{colHeaders[0]}</span>
          <span />
          <span className="px-1 text-right sm:text-left">
            {colHeaders[activeColIdx + 1] || `Pasangan ${activeColIdx + 1}`}
          </span>
        </div>

        {/* Interactive Two-Side Point Board */}
        <div className="relative z-10 grid grid-cols-[1fr_44px_1fr] sm:grid-cols-[1fr_96px_1fr] items-stretch gap-y-3">
          {/* Left Column Cards */}
          <div className="space-y-3 flex flex-col justify-center">
            {question.options.map((opt) => {
              const color = colorForLeftLabel(opt.label);
              const linkedTarget = (pairMap.get(opt.label) || [])[activeColIdx] || '';
              const isSelected = selectedEndpoint?.side === 'left' && selectedEndpoint.key === opt.label;
              const isHovered = drag?.side === 'right' && hoverTargetKey === opt.label;
              const multiSummary =
                targetColsCount > 1
                  ? (pairMap.get(opt.label) || []).filter(Boolean)
                  : [];

              return (
                <div
                  key={opt.id}
                  ref={(el) => {
                    leftCardRefs.current[opt.label] = el;
                  }}
                  onClick={() => handleTapEndpoint('left', opt.label)}
                  className={`relative rounded-xl border p-3 pr-5 bg-white dark:bg-slate-900 transition-all cursor-pointer ${
                    isSelected || isHovered
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : linkedTarget
                        ? 'border-slate-300 dark:border-slate-700'
                        : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug">
                    <span className="font-bold mr-1.5" style={{ color }}>
                      {opt.label}.
                    </span>
                    <span>{opt.text}</span>
                  </div>
                  {linkedTarget && !disabled && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        disconnectLeft(opt.label);
                      }}
                      title="Lepas garis pasangan ini"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-600"
                    >
                      <Unlink className="w-3 h-3" />
                      <span className="truncate max-w-[140px] sm:max-w-[200px]">{linkedTarget}</span>
                    </button>
                  )}
                  {multiSummary.length > 0 && targetColsCount > 1 && (
                    <p className="mt-1 text-[10px] text-slate-500 truncate">
                      Terhubung: {multiSummary.join(' · ')}
                    </p>
                  )}

                  {/* Draggable Anchor Point on Right Edge */}
                  <button
                    ref={(el) => {
                      leftDotRefs.current[opt.label] = el;
                    }}
                    type="button"
                    disabled={disabled}
                    aria-label={`Titik hubung ${opt.label}`}
                    onPointerDown={(e) => startDragFrom(e, 'left', opt.label, color)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTapEndpoint('left', opt.label);
                    }}
                    className={`touch-none absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 border-white dark:border-slate-900 shadow-md flex items-center justify-center transition-transform ${
                      disabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing hover:scale-125'
                    } ${isSelected || isHovered ? 'scale-125 ring-4 ring-blue-500/30' : ''}`}
                    style={{ backgroundColor: color }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Center Gap for Curved Lines */}
          <div aria-hidden="true" />

          {/* Right Column Cards */}
          <div className="space-y-3 flex flex-col justify-center">
            {activePool.map((targetText) => {
              const linkedOwner = connectedPairsInCol.find((p) => p.target === targetText);
              const isSelected = selectedEndpoint?.side === 'right' && selectedEndpoint.key === targetText;
              const isHovered = drag?.side === 'left' && hoverTargetKey === targetText;
              const dotColor = linkedOwner?.color || (isHovered && drag ? drag.color : '#94a3b8');

              return (
                <div
                  key={targetText}
                  ref={(el) => {
                    rightCardRefs.current[targetText] = el;
                  }}
                  onClick={() => handleTapEndpoint('right', targetText)}
                  className={`relative rounded-xl border p-3 pl-5 bg-white dark:bg-slate-900 transition-all cursor-pointer ${
                    isSelected || isHovered
                      ? 'border-blue-600 ring-2 ring-blue-500/30 scale-[1.01]'
                      : linkedOwner
                        ? 'border-slate-300 dark:border-slate-700'
                        : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                  }`}
                >
                  {/* Draggable / Droppable Anchor Point on Left Edge */}
                  <button
                    ref={(el) => {
                      rightDotRefs.current[targetText] = el;
                    }}
                    type="button"
                    disabled={disabled}
                    aria-label={`Titik pasangan ${targetText}`}
                    onPointerDown={(e) => startDragFrom(e, 'right', targetText, dotColor)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTapEndpoint('right', targetText);
                    }}
                    className={`touch-none absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 border-white dark:border-slate-900 shadow-md flex items-center justify-center transition-transform ${
                      disabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing hover:scale-125'
                    } ${isSelected || isHovered ? 'scale-125 ring-4 ring-blue-500/30' : ''}`}
                    style={{ backgroundColor: dotColor }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </button>

                  <div className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug">
                    {targetText}
                  </div>
                  {linkedOwner && (
                    <p className="mt-1 text-[11px] font-semibold" style={{ color: linkedOwner.color }}>
                      Terhubung dengan {linkedOwner.label}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* SVG Lines Layer */}
        {coords.width > 0 && coords.height > 0 && (
          <svg
            width={coords.width}
            height={coords.height}
            viewBox={`0 0 ${coords.width} ${coords.height}`}
            className="absolute inset-0 pointer-events-none z-20"
          >
            {connectedPairsInCol.map((pair) => {
              const p1 = coords.left[pair.label];
              const p2 = coords.right[pair.target];
              if (!p1 || !p2) return null;
              return (
                <g key={`${pair.label}_${pair.target}`}>
                  <path
                    d={buildCurvePath(p1, p2)}
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={0.7}
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                  <path
                    d={buildCurvePath(p1, p2)}
                    fill="none"
                    stroke={pair.color}
                    strokeWidth={3}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {drag && (
              <g>
                <path
                  d={buildCurvePath(drag.start, drag.current)}
                  fill="none"
                  stroke={drag.color}
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                />
                <circle
                  cx={drag.current.x}
                  cy={drag.current.y}
                  r={6}
                  fill={drag.color}
                  stroke="#ffffff"
                  strokeWidth={2}
                />
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
