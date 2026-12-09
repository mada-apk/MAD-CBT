import { jsPDF } from 'jspdf';

export interface PrintableExamCard {
  id: string;
  participantNumber: string;
  templateStyle: 'modern' | 'minimalis' | 'colorful' | 'formal';
  cardSize: 'standard' | 'compact';
  qrDataUrl: string;
  student: {
    id: string;
    studentCode: string;
    displayPin?: string;
    nis: string;
    nisn: string;
    fullName: string;
    avatarUrl: string;
  };
  className: string;
  examTitle: string;
  examSchedule: string;
}

const avatarCache = new Map<string, string | null>();

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (avatarCache.has(url)) return avatarCache.get(url) ?? null;

  if (url.startsWith('data:image/')) {
    avatarCache.set(url, url);
    return url;
  }

  try {
    const dataUrl = await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 2500);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 128, 128);
          ctx.drawImage(img, 0, 0, 128, 128);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
    avatarCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    avatarCache.set(url, null);
    return null;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ''}${parts[1]![0] || ''}`.toUpperCase();
}

function getCardPalette(style: PrintableExamCard['templateStyle']) {
  switch (style) {
    case 'modern':
      return {
        bg: [248, 250, 255] as const,
        border: [147, 197, 253] as const,
        accent: [29, 78, 216] as const,
        divider: [219, 234, 254] as const,
      };
    case 'colorful':
      return {
        bg: [240, 249, 255] as const,
        border: [129, 140, 248] as const,
        accent: [67, 56, 202] as const,
        divider: [199, 210, 254] as const,
      };
    case 'formal':
      return {
        bg: [255, 255, 255] as const,
        border: [51, 65, 85] as const,
        accent: [15, 23, 42] as const,
        divider: [203, 213, 225] as const,
      };
    case 'minimalis':
    default:
      return {
        bg: [255, 255, 255] as const,
        border: [203, 213, 225] as const,
        accent: [30, 41, 59] as const,
        divider: [226, 232, 240] as const,
      };
  }
}

export async function exportExamCardsPdf(
  cards: PrintableExamCard[],
  options: {
    schoolName: string;
    showPinOnCard: boolean;
    fileName?: string;
  },
): Promise<void> {
  if (cards.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const isCompact = cards[0]?.cardSize === 'compact';

  const pageWidth = 210;
  const pageHeight = 297;
  const cols = 2;
  const rowsPerPage = isCompact ? 5 : 4;
  const cardsPerPage = cols * rowsPerPage;

  const cardW = 92;
  const cardH = isCompact ? 48 : 57;
  const gapX = 8;
  const gapY = isCompact ? 6 : 8;
  const marginX = (pageWidth - (cols * cardW + (cols - 1) * gapX)) / 2;
  const marginY = 12;

  // Preload unique avatar images in parallel
  const uniqueUrls = Array.from(
    new Set(
      cards.map((c) => c.student.avatarUrl || '/src/assets/images/avatar_student_boy_1796529330248.jpg'),
    ),
  );
  await Promise.all(uniqueUrls.map((u) => loadImageAsDataUrl(u)));

  const totalPages = Math.ceil(cards.length / cardsPerPage);

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    const pageIndex = Math.floor(i / cardsPerPage);
    const slotOnPage = i % cardsPerPage;

    if (i > 0 && slotOnPage === 0) {
      doc.addPage('a4', 'portrait');
    }

    const col = slotOnPage % cols;
    const row = Math.floor(slotOnPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const palette = getCardPalette(card.templateStyle);

    // Card container
    doc.setFillColor(palette.bg[0], palette.bg[1], palette.bg[2]);
    doc.setDrawColor(palette.border[0], palette.border[1], palette.border[2]);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    const pad = 3.5;
    const innerW = cardW - pad * 2;

    // Header: School Name + Participant Number
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(palette.accent[0], palette.accent[1], palette.accent[2]);
    const schoolLines = doc.splitTextToSize(options.schoolName.toUpperCase(), innerW - 26);
    doc.text(schoolLines[0] || 'MAD CBT', x + pad, y + pad + 2.5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(card.participantNumber, x + cardW - pad, y + pad + 2.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    const examLines = doc.splitTextToSize(card.examTitle, innerW);
    doc.text(examLines[0] || 'Kartu Peserta', x + pad, y + pad + 6);

    // Header divider
    const dividerY = y + pad + 8;
    doc.setDrawColor(palette.divider[0], palette.divider[1], palette.divider[2]);
    doc.setLineWidth(0.3);
    doc.line(x + pad, dividerY, x + cardW - pad, dividerY);

    // Body layout
    const bodyY = dividerY + 2.8;
    const avatarSize = isCompact ? 11.5 : 13.5;
    const qrSize = isCompact ? 17 : 20;
    const qrX = x + cardW - pad - qrSize;
    const qrY = bodyY + 0.5;

    // Student Avatar
    const avatarUrl = card.student.avatarUrl || '/src/assets/images/avatar_student_boy_1796529330248.jpg';
    const avatarData = avatarCache.get(avatarUrl) ?? null;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    if (avatarData) {
      try {
        doc.addImage(avatarData, 'PNG', x + pad, bodyY, avatarSize, avatarSize);
        doc.rect(x + pad, bodyY, avatarSize, avatarSize, 'S');
      } catch {
        doc.setFillColor(226, 232, 240);
        doc.roundedRect(x + pad, bodyY, avatarSize, avatarSize, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(51, 65, 85);
        doc.text(getInitials(card.student.fullName), x + pad + avatarSize / 2, bodyY + avatarSize / 2 + 1, {
          align: 'center',
        });
      }
    } else {
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(x + pad, bodyY, avatarSize, avatarSize, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text(getInitials(card.student.fullName), x + pad + avatarSize / 2, bodyY + avatarSize / 2 + 1, {
        align: 'center',
      });
    }

    // QR Code on the right
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.rect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6, 'FD');
    if (card.qrDataUrl) {
      try {
        doc.addImage(card.qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      } catch {
        // Skip invalid QR image safely
      }
    }

    // Student info lines in the center column
    const infoX = x + pad + avatarSize + 2.8;
    const infoMaxW = qrX - infoX - 2.5;
    let cursorY = bodyY + 2.8;
    const lineStep = isCompact ? 3.8 : 4.4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isCompact ? 7.8 : 8.5);
    doc.setTextColor(15, 23, 42);
    const nameLines = doc.splitTextToSize(card.student.fullName, infoMaxW);
    doc.text(nameLines.slice(0, 2), infoX, cursorY);
    cursorY += Math.min(2, nameLines.length) * lineStep;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isCompact ? 6.6 : 7.1);
    doc.setTextColor(71, 85, 105);
    doc.text(`Kelas: ${card.className}`, infoX, cursorY);
    cursorY += lineStep;

    const nisText = `NIS/NISN: ${card.student.nis || '-'} / ${card.student.nisn || '-'}`;
    const nisLines = doc.splitTextToSize(nisText, infoMaxW);
    doc.text(nisLines[0] || nisText, infoX, cursorY);
    cursorY += lineStep;

    doc.setFont('courier', 'bold');
    doc.setFontSize(isCompact ? 6.8 : 7.2);
    doc.setTextColor(palette.accent[0], palette.accent[1], palette.accent[2]);
    const loginLine =
      options.showPinOnCard && card.student.displayPin
        ? `Kode: ${card.student.studentCode} · PIN: ${card.student.displayPin}`
        : `Kode: ${card.student.studentCode}`;
    const loginLines = doc.splitTextToSize(loginLine, infoMaxW);
    doc.text(loginLines[0] || loginLine, infoX, cursorY);
    cursorY += lineStep;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isCompact ? 6.3 : 6.7);
    doc.setTextColor(100, 116, 139);
    const schedLines = doc.splitTextToSize(`Jadwal: ${card.examSchedule}`, infoMaxW);
    doc.text(schedLines[0] || '', infoX, cursorY);

    // Page footer on last slot of each page or last card overall
    if (slotOnPage === cardsPerPage - 1 || i === cards.length - 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `${options.schoolName} · Kartu Peserta Ujian QR · Halaman ${pageIndex + 1} / ${totalPages}`,
        pageWidth / 2,
        pageHeight - 7,
        { align: 'center' },
      );
    }
  }

  const blob = doc.output('blob');
  const safeName = (options.fileName || 'kartu-peserta-ujian.pdf').replace(/[^a-z0-9_.-]+/gi, '_');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
