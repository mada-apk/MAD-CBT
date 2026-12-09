import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ThinkingLevel, Type } from '@google/genai';
import { callGeminiWithRetry, getGeminiClient } from './documentProcessor.ts';

export const ILLUSTRATION_DIR = path.resolve(process.cwd(), 'uploads', 'illustrations');
fs.mkdirSync(ILLUSTRATION_DIR, { recursive: true });

export type IllustrationStyle =
  | 'ilustrasi'
  | 'diagram'
  | 'grafik'
  | 'peta_konsep'
  | 'tabel_visual'
  | 'bangun_datar'
  | 'peta';

export type IllustrationAspect = '16:9' | '4:3' | '1:1';

function getDimensions(aspect: IllustrationAspect): { width: number; height: number } {
  if (aspect === '1:1') return { width: 640, height: 640 };
  if (aspect === '4:3') return { width: 760, height: 570 };
  return { width: 840, height: 472 };
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function sanitizeSvgMarkup(rawSvg: string, width: number, height: number): string | null {
  if (!rawSvg || typeof rawSvg !== 'string') return null;
  let svg = rawSvg.trim();
  const startIdx = svg.indexOf('<svg');
  const endIdx = svg.lastIndexOf('</svg>');
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) return null;
  svg = svg.slice(startIdx, endIdx + 6);

  // Strict security sanitization: strip script, foreignObject, iframe, embed, object, event handlers, external URIs
  svg = svg
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(?:iframe|object|embed|link)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(?:href|xlink:href)\s*=\s*(?:"\s*(?:javascript|data:text\/html|https?:)[^"]*"|'\s*(?:javascript|data:text\/html|https?:)[^']*')/gi,
      '',
    );

  // Ensure meaningful drawing primitives exist
  if (!/<(?:rect|circle|ellipse|path|polygon|polyline|line|text)\b/i.test(svg)) {
    return null;
  }

  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace('<svg', `<svg viewBox="0 0 ${width} ${height}"`);
  }
  if (!/preserveAspectRatio\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg preserveAspectRatio="xMidYMid meet"');
  }
  return svg;
}

function wrapLines(text: string, maxChars = 28, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function parseFactPairs(facts: string[]): Array<{ label: string; valueNum: number | null; rawValue: string }> {
  const parsed: Array<{ label: string; valueNum: number | null; rawValue: string }> = [];
  for (const f of facts) {
    const clean = f.trim();
    if (!clean) continue;
    const sepMatch = clean.match(/^([^:=]+)\s*[:=]\s*(.+)$/);
    if (sepMatch) {
      const label = sepMatch[1]!.trim().slice(0, 20);
      const rawVal = sepMatch[2]!.trim().slice(0, 26);
      const numMatch = rawVal.match(/-?\d+(?:[.,]\d+)?/);
      const valueNum = numMatch ? Number(numMatch[0].replace(',', '.')) : null;
      parsed.push({ label, valueNum: Number.isFinite(valueNum) ? valueNum : null, rawValue: rawVal });
    } else {
      const numMatch = clean.match(/(-?\d+(?:[.,]\d+)?)/);
      const valueNum = numMatch ? Number(numMatch[1]!.replace(',', '.')) : null;
      parsed.push({
        label: clean.slice(0, 20),
        valueNum: Number.isFinite(valueNum) ? valueNum : null,
        rawValue: clean.slice(0, 26),
      });
    }
  }
  return parsed.slice(0, 6);
}

function buildFallbackEducationalSvg(params: {
  prompt: string;
  subjectName: string;
  chapter: string;
  subchapter: string;
  style: IllustrationStyle;
  aspectRatio: IllustrationAspect;
  visualFacts?: string[];
}): { svgMarkup: string; caption: string } {
  const { width, height } = getDimensions(params.aspectRatio);
  const titleText = (params.subchapter || params.chapter || params.subjectName || 'Ilustrasi Soal').slice(0, 52);
  const facts = (params.visualFacts || []).filter(Boolean);
  const pairs = parseFactPairs(facts);
  const centerX = Math.round(width / 2);

  if (params.style === 'grafik') {
    const chartItems =
      pairs.filter((p) => p.valueNum !== null && p.valueNum > 0).length >= 2
        ? pairs.filter((p) => p.valueNum !== null && p.valueNum > 0).slice(0, 5)
        : [
            { label: 'Data A', valueNum: 25, rawValue: '25' },
            { label: 'Data B', valueNum: 40, rawValue: '40' },
            { label: 'Data C', valueNum: 30, rawValue: '30' },
            { label: 'Data D', valueNum: 50, rawValue: '50' },
          ];
    const maxVal = Math.max(...chartItems.map((c) => c.valueNum || 1), 1);
    const chartLeft = 90;
    const chartRight = width - 60;
    const chartTop = 128;
    const chartBottom = height - 86;
    const plotH = chartBottom - chartTop;
    const slotW = (chartRight - chartLeft) / chartItems.length;
    const barColors = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#6366F1'];

    const barsSvg = chartItems
      .map((item, idx) => {
        const val = item.valueNum || 0;
        const barH = Math.max(18, Math.round((val / maxVal) * (plotH - 26)));
        const bw = Math.min(72, Math.round(slotW * 0.56));
        const bx = Math.round(chartLeft + idx * slotW + (slotW - bw) / 2);
        const by = chartBottom - barH;
        const color = barColors[idx % barColors.length]!;
        return `
          <rect x="${bx}" y="${by}" width="${bw}" height="${barH}" rx="6" fill="${color}"/>
          <text x="${bx + bw / 2}" y="${by - 8}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(item.rawValue)}</text>
          <text x="${bx + bw / 2}" y="${chartBottom + 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="600" fill="#334155">${escapeXml(item.label)}</text>`;
      })
      .join('\n');

    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">
  <rect width="${width}" height="${height}" rx="18" fill="#F8FAFC"/>
  <rect x="28" y="24" width="${width - 56}" height="68" rx="12" fill="#1E40AF"/>
  <text x="48" y="50" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#BFDBFE">${escapeXml((params.subjectName || 'GRAFIK DATA').toUpperCase())} · GRAFIK PENGAMATAN</text>
  <text x="48" y="76" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(titleText)}</text>
  <line x1="${chartLeft}" y1="${chartTop}" x2="${chartLeft}" y2="${chartBottom}" stroke="#64748B" stroke-width="2"/>
  <line x1="${chartLeft}" y1="${chartBottom}" x2="${chartRight}" y2="${chartBottom}" stroke="#64748B" stroke-width="2"/>
  <line x1="${chartLeft}" y1="${chartTop + Math.round(plotH * 0.5)}" x2="${chartRight}" y2="${chartTop + Math.round(plotH * 0.5)}" stroke="#CBD5E1" stroke-dasharray="4 4"/>
  ${barsSvg}
  <text x="${centerX}" y="${height - 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#64748B">${escapeXml(params.prompt.slice(0, 75))}</text>
</svg>`;
    return { svgMarkup, caption: `Grafik visual: ${params.prompt.slice(0, 120)}` };
  }

  if (params.style === 'bangun_datar') {
    const isCircle = /lingkaran|diameter|jari-jari|luas lingkaran/i.test(params.prompt + ' ' + facts.join(' '));
    const isTriangle = /segitiga|alas|tinggi|phytagoras|siku/i.test(params.prompt + ' ' + facts.join(' '));
    const labelA = facts[0]?.slice(0, 26) || 'Sisi a = 12 cm';
    const labelB = facts[1]?.slice(0, 26) || 'Sisi b = 8 cm';
    const labelC = facts[2]?.slice(0, 26) || 'Sudut / Keterangan';

    let shapeSvg = '';
    if (isCircle) {
      const r = Math.min(115, Math.round(height * 0.25));
      const cy = Math.round(height * 0.56);
      shapeSvg = `
        <circle cx="${centerX}" cy="${cy}" r="${r}" fill="#DBEAFE" stroke="#2563EB" stroke-width="4"/>
        <circle cx="${centerX}" cy="${cy}" r="5" fill="#1E3A8A"/>
        <line x1="${centerX}" y1="${cy}" x2="${centerX + r}" y2="${cy}" stroke="#DC2626" stroke-width="3"/>
        <text x="${centerX + Math.round(r / 2)}" y="${cy - 10}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#B91C1C">${escapeXml(labelA)}</text>
        <text x="${centerX}" y="${cy + r + 30}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="#1E293B">${escapeXml(labelB)}</text>`;
    } else if (isTriangle) {
      const x1 = centerX - 135;
      const x2 = centerX + 135;
      const yBase = height - 105;
      const yTop = 148;
      shapeSvg = `
        <polygon points="${x1},${yBase} ${x2},${yBase} ${x1},${yTop}" fill="#DBEAFE" stroke="#2563EB" stroke-width="4" stroke-linejoin="round"/>
        <rect x="${x1}" y="${yBase - 20}" width="20" height="20" fill="none" stroke="#1E40AF" stroke-width="2"/>
        <text x="${centerX}" y="${yBase + 26}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#0F172A">${escapeXml(labelA)}</text>
        <text x="${x1 - 14}" y="${Math.round((yTop + yBase) / 2)}" text-anchor="end" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#1D4ED8">${escapeXml(labelB)}</text>
        <text x="${centerX + 36}" y="${Math.round((yTop + yBase) / 2) - 8}" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="#334155">${escapeXml(labelC)}</text>`;
    } else {
      const rw = 280;
      const rh = 155;
      const rx = centerX - Math.round(rw / 2);
      const ry = 155;
      shapeSvg = `
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="#DBEAFE" stroke="#2563EB" stroke-width="4"/>
        <text x="${centerX}" y="${ry + rh + 28}" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#0F172A">${escapeXml(labelA)}</text>
        <text x="${rx + rw + 16}" y="${ry + Math.round(rh / 2) + 5}" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#1D4ED8">${escapeXml(labelB)}</text>
        <text x="${centerX}" y="${ry - 14}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="600" fill="#334155">${escapeXml(labelC)}</text>`;
    }

    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">
  <rect width="${width}" height="${height}" rx="18" fill="#F8FAFC"/>
  <rect x="28" y="24" width="${width - 56}" height="68" rx="12" fill="#0F766E"/>
  <text x="48" y="50" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#CCFBF1">${escapeXml((params.subjectName || 'GEOMETRI').toUpperCase())} · GAMBAR BANGUN</text>
  <text x="48" y="76" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(titleText)}</text>
  ${shapeSvg}
  <text x="${centerX}" y="${height - 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#64748B">${escapeXml(params.prompt.slice(0, 75))}</text>
</svg>`;
    return { svgMarkup, caption: `Bangun geometris: ${params.prompt.slice(0, 120)}` };
  }

  if (params.style === 'tabel_visual') {
    const rows =
      pairs.length >= 2
        ? pairs.slice(0, 4)
        : [
            { label: 'Komponen 1', valueNum: null, rawValue: 'Keterangan A' },
            { label: 'Komponen 2', valueNum: null, rawValue: 'Keterangan B' },
            { label: 'Komponen 3', valueNum: null, rawValue: 'Keterangan C' },
          ];
    const rowH = 52;
    const startY = 128;
    const rowsSvg = rows
      .map((r, i) => {
        const y = startY + (i + 1) * rowH;
        const fill = i % 2 === 0 ? '#FFFFFF' : '#F1F5F9';
        return `
          <rect x="64" y="${y}" width="${width - 128}" height="${rowH}" fill="${fill}" stroke="#CBD5E1"/>
          <text x="88" y="${y + 32}" font-family="Arial, sans-serif" font-size="14" font-weight="600" fill="#0F172A">${escapeXml(r.label)}</text>
          <text x="${centerX + 24}" y="${y + 32}" font-family="Arial, sans-serif" font-size="14" fill="#334155">${escapeXml(r.rawValue)}</text>`;
      })
      .join('\n');

    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">
  <rect width="${width}" height="${height}" rx="18" fill="#F8FAFC"/>
  <rect x="28" y="24" width="${width - 56}" height="68" rx="12" fill="#1D4ED8"/>
  <text x="48" y="50" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#DBEAFE">${escapeXml((params.subjectName || 'TABEL DATA').toUpperCase())} · TABEL VISUAL</text>
  <text x="48" y="76" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(titleText)}</text>
  <rect x="64" y="${startY}" width="${width - 128}" height="${rowH}" rx="6" fill="#0F172A"/>
  <text x="88" y="${startY + 32}" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">Unsur / Kategori</text>
  <text x="${centerX + 24}" y="${startY + 32}" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">Data / Nilai Pengamatan</text>
  ${rowsSvg}
  <line x1="${centerX}" y1="${startY}" x2="${centerX}" y2="${startY + (rows.length + 1) * rowH}" stroke="#94A3B8" stroke-width="1.5"/>
  <text x="${centerX}" y="${height - 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#64748B">${escapeXml(params.prompt.slice(0, 75))}</text>
</svg>`;
    return { svgMarkup, caption: `Tabel visual: ${params.prompt.slice(0, 120)}` };
  }

  if (params.style === 'peta') {
    const loc1 = facts[0]?.slice(0, 22) || 'Titik A (Utara)';
    const loc2 = facts[1]?.slice(0, 22) || 'Titik B (Timur)';
    const loc3 = facts[2]?.slice(0, 22) || 'Titik C (Selatan)';
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">
  <rect width="${width}" height="${height}" rx="18" fill="#ECFEFF"/>
  <rect x="28" y="24" width="${width - 56}" height="68" rx="12" fill="#0369A1"/>
  <text x="48" y="50" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#BAE6FD">${escapeXml((params.subjectName || 'PETA').toUpperCase())} · DENAH &amp; PETA VISUAL</text>
  <text x="48" y="76" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(titleText)}</text>
  <rect x="52" y="116" width="${width - 104}" height="${height - 172}" rx="14" fill="#FFFFFF" stroke="#7DD3FC" stroke-width="2"/>
  <path d="M 140 ${height - 140} Q ${centerX - 40} 180 ${width - 150} ${Math.round(height * 0.56)}" fill="none" stroke="#0EA5E9" stroke-width="4" stroke-dasharray="8 6"/>
  <circle cx="155" cy="${height - 145}" r="14" fill="#2563EB"/>
  <text x="155" y="${height - 115}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(loc1)}</text>
  <circle cx="${centerX}" cy="200" r="14" fill="#10B981"/>
  <text x="${centerX}" y="176" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(loc2)}</text>
  <circle cx="${width - 165}" cy="${Math.round(height * 0.56)}" r="14" fill="#F59E0B"/>
  <text x="${width - 165}" y="${Math.round(height * 0.56) + 32}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(loc3)}</text>
  <g transform="translate(${width - 110}, 152)">
    <circle cx="0" cy="0" r="24" fill="#F8FAFC" stroke="#64748B" stroke-width="1.5"/>
    <polygon points="0,-18 -6,4 0,0 6,4" fill="#DC2626"/>
    <text x="0" y="-27" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#0F172A">U</text>
  </g>
  <text x="${centerX}" y="${height - 22}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#64748B">${escapeXml(params.prompt.slice(0, 75))}</text>
</svg>`;
    return { svgMarkup, caption: `Peta / denah visual: ${params.prompt.slice(0, 120)}` };
  }

  // Default: Diagram / Konsep / Ilustrasi 3-tahap
  const titleLines = wrapLines(params.subchapter || params.chapter || params.subjectName || 'Ilustrasi Pembelajaran', 38, 2);
  const conceptLines = wrapLines(facts.join(' · ') || params.prompt || 'Visualisasi konsep inti materi pembelajaran', 34, 3);
  const boxW = Math.round((width - 140) / 3);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#EFF6FF"/>
      <stop offset="100%" stop-color="#ECFEFF"/>
    </linearGradient>
    <linearGradient id="cardGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#2563EB"/>
      <stop offset="100%" stop-color="#0EA5E9"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="20" fill="url(#bgGrad)"/>
  <circle cx="${width - 70}" cy="70" r="95" fill="#DBEAFE" opacity="0.6"/>
  <circle cx="80" cy="${height - 50}" r="75" fill="#CFFAFE" opacity="0.6"/>
  <rect x="36" y="28" width="${width - 72}" height="74" rx="14" fill="url(#cardGrad)"/>
  <text x="56" y="54" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#DBEAFE">${escapeXml((params.subjectName || 'MATERI').toUpperCase())} · ${escapeXml(params.style.toUpperCase())}</text>
  <text x="56" y="82" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#FFFFFF">${escapeXml(titleLines[0] || '')}</text>

  <rect x="44" y="130" width="${boxW}" height="${height - 205}" rx="14" fill="#FFFFFF" stroke="#BFDBFE" stroke-width="2"/>
  <circle cx="${44 + Math.round(boxW / 2)}" cy="176" r="24" fill="#DBEAFE"/>
  <text x="${44 + Math.round(boxW / 2)}" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#1D4ED8">1</text>
  <text x="${44 + Math.round(boxW / 2)}" y="224" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#0F172A">Unsur Utama</text>
  <text x="${44 + Math.round(boxW / 2)}" y="250" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#475569">${escapeXml(facts[0]?.slice(0, 26) || conceptLines[0] || '')}</text>

  <path d="M ${48 + boxW} ${Math.round(height * 0.56)} L ${68 + boxW} ${Math.round(height * 0.56)}" stroke="#2563EB" stroke-width="3" stroke-linecap="round"/>

  <rect x="${70 + boxW}" y="130" width="${boxW}" height="${height - 205}" rx="14" fill="#FFFFFF" stroke="#99F6E4" stroke-width="2"/>
  <circle cx="${centerX}" cy="176" r="24" fill="#CCFBF1"/>
  <text x="${centerX}" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#0F766E">2</text>
  <text x="${centerX}" y="224" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#0F172A">Proses / Relasi</text>
  <text x="${centerX}" y="250" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#475569">${escapeXml(facts[1]?.slice(0, 26) || conceptLines[1] || params.chapter || 'Hubungan antar konsep')}</text>

  <path d="M ${74 + boxW * 2} ${Math.round(height * 0.56)} L ${94 + boxW * 2} ${Math.round(height * 0.56)}" stroke="#0EA5E9" stroke-width="3" stroke-linecap="round"/>

  <rect x="${96 + boxW * 2}" y="130" width="${boxW}" height="${height - 205}" rx="14" fill="#FFFFFF" stroke="#FDE68A" stroke-width="2"/>
  <circle cx="${96 + boxW * 2 + Math.round(boxW / 2)}" cy="176" r="24" fill="#FEF3C7"/>
  <text x="${96 + boxW * 2 + Math.round(boxW / 2)}" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#B45309">3</text>
  <text x="${96 + boxW * 2 + Math.round(boxW / 2)}" y="224" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#0F172A">Hasil / Pengamatan</text>
  <text x="${96 + boxW * 2 + Math.round(boxW / 2)}" y="250" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#475569">${escapeXml(facts[2]?.slice(0, 26) || conceptLines[2] || 'Amati diagram dengan teliti')}</text>

  <text x="${centerX}" y="${height - 26}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#64748B">Ilustrasi Edukatif MAD CBT · ${escapeXml(params.subchapter || params.chapter || '')}</text>
</svg>`;

  return {
    svgMarkup,
    caption: `Diagram konsep: ${params.prompt.slice(0, 120)}`,
  };
}

export async function generateEducationalIllustration(params: {
  prompt: string;
  subjectName?: string;
  classLevel?: string;
  chapter?: string;
  subchapter?: string;
  style?: IllustrationStyle;
  aspectRatio?: IllustrationAspect;
  visualFacts?: string[];
  questionPrompt?: string;
}): Promise<{
  imageUrl: string;
  caption: string;
  method: 'gemini-ai' | 'local-diagram';
}> {
  const style: IllustrationStyle = params.style || 'diagram';
  const aspectRatio: IllustrationAspect = params.aspectRatio || '16:9';
  const { width, height } = getDimensions(aspectRatio);
  const cleanPrompt = (params.prompt || params.subchapter || params.chapter || 'Ilustrasi materi pembelajaran').trim();
  const subjectName = (params.subjectName || 'Pembelajaran').trim();
  const classLevel = (params.classLevel || 'Umum').trim();
  const chapter = (params.chapter || '').trim();
  const subchapter = (params.subchapter || '').trim();
  const visualFacts = Array.isArray(params.visualFacts) ? params.visualFacts.filter(Boolean) : [];

  let svgMarkup: string | null = null;
  let caption = cleanPrompt.slice(0, 140);
  let method: 'gemini-ai' | 'local-diagram' = 'local-diagram';

  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const styleGuideMap: Record<IllustrationStyle, string> = {
        diagram:
          'Buat diagram alur/struktur/siklus atau anatomi berlabel jelas lengkap dengan panah arah, bentuk geometris/organik rapi, dan kotak keterangan.',
        grafik:
          'Buat grafik batang/garis/lingkaran dengan sumbu X dan Y, skala angka, nilai data tepat sesuai fakta visual, dan legenda yang mudah dibaca.',
        tabel_visual:
          'Buat tabel perbandingan visual yang rapi dengan header kontras, baris selang-seling, dan angka/data tepat sesuai fakta visual.',
        bangun_datar:
          'Buat gambar bangun datar atau bangun ruang geometris presisi (segitiga, persegi panjang, trapesium, lingkaran, kubus, dll) lengkap dengan label ukuran sisi, tinggi, atau sudut tepat sesuai fakta visual.',
        peta:
          'Buat peta/denah skematis lengkap dengan arah mata angin (U/T/S/B), jalur/lokasi bertanda jelas, dan jarak atau koordinat sesuai fakta visual.',
        peta_konsep:
          'Buat peta konsep hierarkis dengan simpul utama di tengah/atas dan cabang subkonsep terhubung panah/garis rapi.',
        ilustrasi:
          'Buat ilustrasi visual tematik (kegiatan sehari-hari, pecahan visual, eksperimen IPA, organ tubuh, benda kontekstual) dengan bentuk SVG kaya warna dan label singkat yang membantu siswa menganalisis soal.',
      };

      const styleGuide = styleGuideMap[style] || styleGuideMap.diagram;

      const response = await callGeminiWithRetry((modelName) =>
        gemini.models.generateContent({
          model: modelName,
          contents: `Buatkan kode vektor SVG edukatif berkualitas tinggi, berwarna cerah ramah pelajar, dan akurat 100% sesuai konteks soal/materi.
Konteks:
- Mata Pelajaran: ${subjectName}
- Jenjang/Kelas: ${classLevel}
- Bab / Subbab: ${chapter} ${subchapter ? `/ ${subchapter}` : ''}
- Permintaan Ilustrasi: ${cleanPrompt}
- Gaya Visual: ${style} — ${styleGuide}
${params.questionPrompt ? `- Pertanyaan Siswa yang Menyertai Gambar: "${params.questionPrompt}"` : ''}
${visualFacts.length > 0 ? `- FAKTA VISUAL WAJIB (HARUS digambar/ditulis tepat di gambar): ${visualFacts.join(' | ')}` : ''}

SYARAT TEKNIS & KUALITAS WAJIB:
1. Ukuran tepat viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet".
2. Beri margin aman minimal 32px dari keempat tepi kanvas agar TIDAK ADA teks, label, panah, atau bangun yang terpotong keluar viewBox.
3. Latar belakang terang & kontras tinggi (mis. #FFFFFF atau #F8FAFC dengan teks gelap #0F172A) agar jelas di komputer, tablet, ponsel, maupun mode gelap.
4. Pastikan teks tidak saling bertumpuk. Jika soal menanyakan nilai/nama suatu bagian yang harus ditebak siswa (mis. "Berapa luas?" atau "Bagian X disebut?"), JANGAN membocorkan kunci jawabannya langsung di dalam gambar (gunakan tanda tanya "?" atau label huruf A/B/C/X jika perlu).
5. DILARANG memakai <script>, <foreignObject>, atribut on*, atau link gambar eksternal (http/https). Gunakan hanya elemen vektor SVG murni (<rect>, <circle>, <ellipse>, <path>, <polygon>, <polyline>, <line>, <text>, <g>, <defs>, <linearGradient>).`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'Anda adalah ilustrator pendidikan dan desainer diagram CBT profesional. Hasilkan JSON berisi caption singkat (tidak membocorkan kunci jawaban) dan svgMarkup vektor SVG yang valid, presisi, tidak terpotong, dan selaras sempurna dengan soal.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['caption', 'svgMarkup'],
              properties: {
                caption: { type: Type.STRING },
                svgMarkup: { type: Type.STRING },
              },
            },
          },
        }),
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as { caption?: string; svgMarkup?: string };
      const sanitized = sanitizeSvgMarkup(parsed.svgMarkup || '', width, height);
      if (sanitized) {
        svgMarkup = sanitized;
        if (parsed.caption && parsed.caption.trim()) {
          caption = parsed.caption.trim().slice(0, 180);
        }
        method = 'gemini-ai';
      }
    } catch {
      // Fall back to deterministic educational diagram below
    }
  }

  if (!svgMarkup) {
    const fb = buildFallbackEducationalSvg({
      prompt: cleanPrompt,
      subjectName,
      chapter,
      subchapter,
      style,
      aspectRatio,
      visualFacts,
    });
    svgMarkup = fb.svgMarkup;
    caption = fb.caption;
    method = 'local-diagram';
  }

  const fileName = `ill_${Date.now()}_${crypto.randomUUID().slice(0, 8)}.svg`;
  const targetPath = path.resolve(ILLUSTRATION_DIR, fileName);
  fs.writeFileSync(targetPath, svgMarkup, 'utf8');

  return {
    imageUrl: `/api/illustrations/${fileName}`,
    caption,
    method,
  };
}
