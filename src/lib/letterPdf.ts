import { jsPDF } from 'jspdf';
import type {
  LetterFormData,
  LetterKopSettings,
  LetterSettings,
  LetterTextBlocks,
  OverlayPlacement,
} from '../types';
import {
  formatLetterDateId,
  formatLetterNumber,
  getDiktumLabel,
  getEffectiveTextBlocks,
  getLetterDocumentTitle,
  hasCommonApplicantBlock,
  parseInlineFormatting,
  splitMixedKeyValueBlocks,
  stripFormattingMarkers,
} from './letterTemplates';

interface LoadedImage {
  dataUrl: string;
  aspectRatio: number;
}

async function loadImageSafe(src: string): Promise<LoadedImage | null> {
  const trimmed = (src || '').trim();
  if (!trimmed) return null;
  if (
    !trimmed.startsWith('data:image/') &&
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('http://')
  ) {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: w / h,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = trimmed;
  });
}

type WordToken = { text: string; bold: boolean; italic: boolean };

function setPdfFontFor(doc: jsPDF, t: { bold: boolean; italic: boolean }) {
  const style =
    t.bold && t.italic ? 'bolditalic' : t.bold ? 'bold' : t.italic ? 'italic' : 'normal';
  doc.setFont('helvetica', style);
}

function measureFormattedWidth(doc: jsPDF, text: string): number {
  const runs = parseInlineFormatting(text);
  let total = 0;
  for (const run of runs) {
    setPdfFontFor(doc, run);
    total += doc.getTextWidth(run.text);
  }
  doc.setFont('helvetica', 'normal');
  return total;
}

function wrapSingleLineFormatted(
  doc: jsPDF,
  text: string,
  maxWidth: number
): WordToken[][] {
  const runs = parseInlineFormatting(text);
  const tokens: WordToken[] = [];

  for (const run of runs) {
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({ text: part, bold: run.bold, italic: run.italic });
    }
  }

  const lines: WordToken[][] = [];
  let currentLine: WordToken[] = [];
  let currentWidth = 0;

  for (const token of tokens) {
    setPdfFontFor(doc, token);
    const tokenWidth = doc.getTextWidth(token.text);
    const isSpace = /^\s+$/.test(token.text);

    if (currentLine.length > 0 && !isSpace && currentWidth + tokenWidth > maxWidth) {
      lines.push(currentLine);
      currentLine = [token];
      currentWidth = tokenWidth;
    } else if (currentLine.length === 0 && isSpace) {
      continue;
    } else {
      currentLine.push(token);
      currentWidth += tokenWidth;
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  doc.setFont('helvetica', 'normal');
  return lines;
}

function drawWrappedTokens(
  doc: jsPDF,
  lines: WordToken[][],
  x: number,
  y: number,
  lineHeight: number
): number {
  let cursorY = y;
  for (const line of lines) {
    let cursorX = x;
    for (const token of line) {
      setPdfFontFor(doc, token);
      doc.text(token.text, cursorX, cursorY);
      cursorX += doc.getTextWidth(token.text);
    }
    cursorY += lineHeight;
  }
  doc.setFont('helvetica', 'normal');
  return cursorY;
}

function drawFormattedParagraph(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight = 5.2,
  ensureSpace?: (needed: number, currentY?: number) => number | void
): number {
  const rawLines = (text || '').split(/\r?\n/);
  let cursorY = y;

  for (const rawLine of rawLines) {
    if (!rawLine.trim()) {
      cursorY += lineHeight * 0.6;
      continue;
    }
    const wrappedLines = wrapSingleLineFormatted(doc, rawLine, maxWidth);
    const needed = Math.max(1, wrappedLines.length) * lineHeight + 1.5;
    if (ensureSpace) {
      const nextY = ensureSpace(needed, cursorY);
      if (typeof nextY === 'number') cursorY = nextY;
    }
    cursorY = drawWrappedTokens(doc, wrappedLines, x, cursorY, lineHeight);
  }

  doc.setFont('helvetica', 'normal');
  return cursorY;
}

function drawFormattedBlock(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight = 5.2,
  ensureSpace?: (needed: number, currentY?: number) => number | void
): number {
  const segments = splitMixedKeyValueBlocks(text);
  if (segments.length === 0) return y;

  let cursorY = y;
  for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
    const seg = segments[sIdx];
    if (seg.type === 'paragraph') {
      cursorY = drawFormattedParagraph(
        doc,
        seg.text,
        x,
        cursorY,
        maxWidth,
        lineHeight,
        ensureSpace
      );
      if (sIdx < segments.length - 1) cursorY += 1.5;
      continue;
    }

    // Aligned Key : Value block whose label column fits the longest label proportionally
    const measuredWidths = seg.rows.map((r) => measureFormattedWidth(doc, r.label));
    const maxLabelW = Math.max(0, ...measuredWidths);
    const labelColW = Math.min(maxWidth * 0.42, Math.max(14, maxLabelW));
    const colonX = x + labelColW + 2.5;
    const valX = colonX + 3.5;
    const valMaxW = Math.max(40, maxWidth - (valX - x));

    cursorY += 1;
    for (const row of seg.rows) {
      const labelLines = wrapSingleLineFormatted(doc, row.label, labelColW + 0.5);
      const valLines = wrapSingleLineFormatted(doc, row.value, valMaxW);
      const rowLineCount = Math.max(1, labelLines.length, valLines.length);
      const rowHeight = rowLineCount * lineHeight;

      if (ensureSpace) {
        const nextY = ensureSpace(rowHeight + 1.5, cursorY);
        if (typeof nextY === 'number') cursorY = nextY;
      }

      drawWrappedTokens(doc, labelLines, x, cursorY, lineHeight);
      doc.setFont('helvetica', 'normal');
      doc.text(':', colonX, cursorY);
      drawWrappedTokens(doc, valLines, valX, cursorY, lineHeight);
      cursorY += rowHeight;
    }
    if (sIdx < segments.length - 1) cursorY += 2;
  }

  doc.setFont('helvetica', 'normal');
  return cursorY;
}

async function drawKopSurat(
  doc: jsPDF,
  kop: LetterKopSettings,
  marginX: number,
  pageWidth: number
): Promise<number> {
  let y = 18;
  const contentWidth = pageWidth - marginX * 2; // 170mm
  const logoSize = 20;

  const [leftLogo, rightLogo] = await Promise.all([
    loadImageSafe(kop.logoLeftUrl),
    loadImageSafe(kop.logoRightUrl),
  ]);

  if (leftLogo) {
    const w = leftLogo.aspectRatio >= 1 ? logoSize : logoSize * leftLogo.aspectRatio;
    const h = leftLogo.aspectRatio >= 1 ? logoSize / leftLogo.aspectRatio : logoSize;
    doc.addImage(
      leftLogo.dataUrl,
      'PNG',
      marginX + (logoSize - w) / 2,
      y + (logoSize - h) / 2,
      w,
      h
    );
  }

  if (rightLogo) {
    const w = rightLogo.aspectRatio >= 1 ? logoSize : logoSize * rightLogo.aspectRatio;
    const h = rightLogo.aspectRatio >= 1 ? logoSize / rightLogo.aspectRatio : logoSize;
    doc.addImage(
      rightLogo.dataUrl,
      'PNG',
      pageWidth - marginX - logoSize + (logoSize - w) / 2,
      y + (logoSize - h) / 2,
      w,
      h
    );
  }

  const centerX = pageWidth / 2;
  let textY = y + 5;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  if (kop.line1.trim()) {
    doc.text(kop.line1.trim(), centerX, textY, { align: 'center' });
    textY += 5.2;
  }
  doc.setFontSize(11.5);
  if (kop.line2.trim()) {
    doc.text(kop.line2.trim(), centerX, textY, { align: 'center' });
    textY += 5.2;
  }
  doc.setFontSize(12);
  if (kop.line3.trim()) {
    doc.text(kop.line3.trim(), centerX, textY, { align: 'center' });
    textY += 4.5;
  }

  const hasAnyLogo = Boolean(leftLogo || rightLogo);
  y = hasAnyLogo ? Math.max(y + logoSize + 2, textY + 1) : textY + 1;

  // Double horizontal border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.9);
  doc.line(marginX, y, pageWidth - marginX, y);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 1.2, pageWidth - marginX, y + 1.2);
  y += 3;

  const bottomGapMm =
    typeof kop.bottomMarginMm === 'number' && Number.isFinite(kop.bottomMarginMm)
      ? Math.max(0, Math.min(25, Math.round(kop.bottomMarginMm)))
      : 4;

  // Light blue motto box
  if (kop.motto.trim()) {
    doc.setFillColor(219, 234, 254); // blue-100
    doc.setDrawColor(147, 197, 253); // blue-300
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentWidth, 7, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138); // blue-900
    doc.text(kop.motto.trim(), centerX, y + 4.7, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    y += 7 + bottomGapMm + 3;
  } else {
    y += bottomGapMm + 3;
  }

  return y;
}

async function drawImageOverlay(
  doc: jsPDF,
  src: string,
  anchorCenterX: number,
  anchorTopY: number,
  baseMaxW: number,
  baseMaxH: number,
  placement: OverlayPlacement
): Promise<void> {
  const img = await loadImageSafe(src);
  if (!img) return;
  const scaleFactor = Math.max(0.4, Math.min(3, (placement.scale || 100) / 100));
  const maxW = baseMaxW * scaleFactor;
  const maxH = baseMaxH * scaleFactor;
  let drawW = maxW;
  let drawH = drawW / img.aspectRatio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * img.aspectRatio;
  }
  const anchorCenterY = anchorTopY + baseMaxH / 2;
  const x = anchorCenterX - drawW / 2 + (placement.offsetX || 0);
  const y = anchorCenterY - drawH / 2 + (placement.offsetY || 0);
  doc.addImage(img.dataUrl, 'PNG', x, y, drawW, drawH);
}

async function drawDualSignatureBlock(
  doc: jsPDF,
  data: LetterFormData,
  settings: LetterSettings,
  cityName: string,
  yStart: number,
  marginX: number,
  pageWidth: number,
  isSkKep: boolean
): Promise<number> {
  const dateLabel = formatLetterDateId(data.letterDate);
  const leftCenterX = marginX + 35;
  const rightCenterX = pageWidth - marginX - 35;
  let y = yStart;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);

  if (isSkKep) {
    const labelX = pageWidth - marginX - 72;
    doc.text(`Ditetapkan di`, labelX, y);
    doc.text(`: ${cityName || 'Malang'}`, labelX + 27, y);
    y += 5;
    doc.text(`Pada tanggal`, labelX, y);
    doc.text(`: ${dateLabel}`, labelX + 27, y);
    y += 6.5;
  } else {
    doc.text(`${cityName || 'Malang'}, ${dateLabel}`, rightCenterX, y, { align: 'center' });
    y += 5;
    doc.text('Pengurus RT.01 RW.05', rightCenterX, y, { align: 'center' });
    y += 6;
  }

  const rightTitle = (data.sekretarisTitle || 'Sekretaris').trim() || 'Sekretaris';
  const showRightDigital =
    data.signatureMode === 'digital' && rightTitle.toLowerCase() === 'sekretaris';

  doc.setFont('helvetica', 'bold');
  doc.text('Ketua RT', leftCenterX, y, { align: 'center' });
  const rightTitleLines = doc.splitTextToSize(rightTitle, 68) as string[];
  doc.text(rightTitleLines, rightCenterX, y, { align: 'center' });

  const titleHeightExtra = Math.max(0, rightTitleLines.length - 1) * 4.5;
  const sigAreaTop = y + 2 + titleHeightExtra;
  if (data.signatureMode === 'digital') {
    await Promise.all([
      drawImageOverlay(
        doc,
        settings.ketuaSignatureUrl,
        leftCenterX,
        sigAreaTop,
        34,
        18,
        settings.ketuaPlacement
      ),
      showRightDigital
        ? drawImageOverlay(
            doc,
            settings.sekretarisSignatureUrl,
            rightCenterX,
            sigAreaTop,
            34,
            18,
            settings.sekretarisPlacement
          )
        : Promise.resolve(),
      drawImageOverlay(
        doc,
        settings.stampImageUrl,
        pageWidth / 2,
        sigAreaTop - 2,
        28,
        24,
        settings.stampPlacement
      ),
    ]);
  }

  const nameY = sigAreaTop + 21;
  doc.setFont('helvetica', 'bold');
  const kName = data.ketuaName.trim() ? `( ${data.ketuaName.trim()} )` : '( ................................ )';
  const sName = data.sekretarisName.trim()
    ? `( ${data.sekretarisName.trim()} )`
    : '( ................................ )';
  doc.text(kName, leftCenterX, nameY, { align: 'center' });
  doc.text(sName, rightCenterX, nameY, { align: 'center' });
  doc.setFont('helvetica', 'normal');

  return nameY + 6;
}

function drawTable(
  doc: jsPDF,
  headers: string[],
  rows: string[][],
  colWidths: number[],
  marginX: number,
  startY: number,
  ensureSpace: (needed: number) => void
): number {
  let y = startY;
  const rowPadY = 2.2;
  const lineH = 4.4;

  const drawRow = (cells: string[], isHeader: boolean) => {
    doc.setFont('helvetica', isHeader ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    const wrapped = cells.map((cell, idx) =>
      doc.splitTextToSize(cell || '-', Math.max(8, colWidths[idx] - 4)) as string[]
    );
    const maxLines = Math.max(1, ...wrapped.map((w) => w.length));
    const rowH = maxLines * lineH + rowPadY * 2;
    ensureSpace(rowH + 2);

    let x = marginX;
    for (let i = 0; i < cells.length; i++) {
      if (isHeader) {
        doc.setFillColor(241, 245, 249);
        doc.rect(x, y, colWidths[i], rowH, 'FD');
      } else {
        doc.rect(x, y, colWidths[i], rowH);
      }
      doc.text(wrapped[i], x + 2, y + rowPadY + 3.2);
      x += colWidths[i];
    }
    y += rowH;
  };

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.25);
  drawRow(headers, true);
  for (const r of rows) {
    drawRow(r, false);
  }
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  return y + 4;
}

export interface GenerateLetterPdfOptions {
  data: LetterFormData;
  settings: LetterSettings;
  kopSnapshot?: LetterKopSettings;
  seqNumber: number | null;
  letterNumberOverride?: string;
  regionTag?: string;
  cityName?: string;
}

export async function generateOfficialLetterPdf(
  opts: GenerateLetterPdfOptions
): Promise<string> {
  const {
    data,
    settings,
    kopSnapshot = settings.kop,
    seqNumber,
    letterNumberOverride,
    regionTag = settings.regionTag || 'RT.01/RW.05',
    cityName = settings.cityName || 'Malang',
  } = opts;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 20; // 2 cm margin
  const contentWidth = pageWidth - marginX * 2; // 170mm
  const blocks: LetterTextBlocks = getEffectiveTextBlocks(data);
  const resolvedLetterNumber =
    letterNumberOverride || formatLetterNumber(seqNumber, data.code, data.letterDate, regionTag);

  let y = await drawKopSurat(doc, kopSnapshot, marginX, pageWidth);

  const ensureSpace = (neededMm: number, currentY?: number): number => {
    const baseY = typeof currentY === 'number' ? currentY : y;
    if (baseY + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 20;
      return 20;
    }
    return baseY;
  };

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);

  if (data.code === 'UND' || data.code === 'PMB') {
    // Aturan Cetak 8: UND dan PMB tampilkan "Nomor" dan "Perihal" di atas "Kepada Yth."
    const subjectText = data.code === 'UND' ? data.undSubject : data.pmbSubject;
    const recipientText = data.code === 'UND' ? data.undRecipient : data.pmbRecipient;

    doc.setFont('helvetica', 'normal');
    doc.text('Nomor', marginX, y);
    doc.text(':', marginX + 20, y);
    doc.text(resolvedLetterNumber, marginX + 24, y);
    y += 5.2;

    doc.text('Perihal', marginX, y);
    doc.text(':', marginX + 20, y);
    doc.setFont('helvetica', 'bold');
    const subjLines = doc.splitTextToSize(subjectText || '-', contentWidth - 24) as string[];
    doc.text(subjLines, marginX + 24, y);
    y += Math.max(1, subjLines.length) * 5.2 + 4;

    doc.setFont('helvetica', 'normal');
    doc.text('Kepada Yth.', marginX, y);
    y += 5.2;
    if (data.code === 'UND') {
      doc.setFont('helvetica', 'bold');
      doc.text(`Bapak/Ibu/Saudara ${recipientText || '-'}`, marginX, y);
      doc.setFont('helvetica', 'normal');
      y += 5.2;
      doc.text('di Kelurahan Dinoyo', marginX, y);
      y += 7;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.text(recipientText || 'Seluruh Warga', marginX, y);
      doc.setFont('helvetica', 'normal');
      y += 5.2;
      doc.text('di tempat', marginX, y);
      y += 7;
    }

    doc.setFont('helvetica', 'italic');
    doc.text('Assalamualaikum Wr. Wb.', marginX, y);
    y += 6.5;
    doc.setFont('helvetica', 'normal');

    y = drawFormattedBlock(doc, blocks.openingText, marginX, y, contentWidth, 5.2, ensureSpace);
    y += 2;

    for (const p of blocks.bodyParagraphs) {
      y = drawFormattedBlock(doc, p, marginX, y, contentWidth, 5.2, ensureSpace);
      y += 2;
    }

    if (data.code === 'UND') {
      const rows: Array<[string, string]> = [
        ['Hari/Tanggal', data.undDayDate],
        ['Jam', data.undTime ? `${data.undTime} WIB` : '-'],
        ['Tuan Rumah', data.undHost || '-'],
        ['Tempat', data.undPlace],
        ['Acara', data.undEvent],
      ];
      for (const [label, val] of rows) {
        const valLines = doc.splitTextToSize(val || '-', contentWidth - 40) as string[];
        ensureSpace(valLines.length * 5.2 + 2);
        doc.text(label, marginX + 6, y);
        doc.text(':', marginX + 35, y);
        doc.text(valLines, marginX + 39, y);
        y += Math.max(1, valLines.length) * 5.2;
      }
      y += 3.5;
    }

    y = drawFormattedBlock(doc, blocks.closingText, marginX, y, contentWidth, 5.2, ensureSpace);
    y += 2;

    doc.setFont('helvetica', 'italic');
    doc.text('Wassalamualaikum Wr. Wb.', marginX, y);
    y += 7;
    doc.setFont('helvetica', 'normal');

    if (data.code === 'UND' && blocks.extraNote?.trim()) {
      ensureSpace(10);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.text(`Catatan: ${blocks.extraNote.trim()}`, marginX, y);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      y += 7;
    }

    ensureSpace(46);
    y = await drawDualSignatureBlock(doc, data, settings, cityName, y, marginX, pageWidth, false);
  } else if (data.code === 'SK-KEP') {
    // SURAT KEPUTUSAN
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('SURAT KEPUTUSAN', pageWidth / 2, y, { align: 'center' });
    y += 5.5;
    doc.setFontSize(11);
    doc.text('KETUA RUKUN TETANGGA 01 RUKUN WARGA 05 KELURAHAN DINOYO', pageWidth / 2, y, {
      align: 'center',
    });
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.text(`Nomor: ${resolvedLetterNumber}`, pageWidth / 2, y, { align: 'center' });
    y += 7;

    doc.setFont('helvetica', 'bold');
    doc.text('TENTANG', pageWidth / 2, y, { align: 'center' });
    y += 5.2;
    const tentangLines = doc.splitTextToSize(
      (data.skTentang || '-').toUpperCase(),
      contentWidth - 16
    ) as string[];
    doc.text(tentangLines, pageWidth / 2, y, { align: 'center' });
    y += tentangLines.length * 5.2 + 5;

    doc.text('KETUA RT.01 RW.05,', marginX, y);
    y += 6.5;

    const labelW = 31;
    const bodyX = marginX + labelW + 4;
    const bodyW = contentWidth - labelW - 4;

    // Menimbang
    doc.setFont('helvetica', 'bold');
    doc.text('Menimbang', marginX, y);
    doc.text(':', marginX + labelW, y);
    doc.setFont('helvetica', 'normal');
    data.skMenimbang.filter((m) => m.trim()).forEach((item, idx) => {
      const letter = String.fromCharCode(97 + idx);
      const lines = doc.splitTextToSize(item.trim(), bodyW - 7) as string[];
      ensureSpace(lines.length * 5 + 2);
      doc.text(`${letter}.`, bodyX, y);
      doc.text(lines, bodyX + 6, y);
      y += lines.length * 5 + 1;
    });
    y += 2;

    // Mengingat
    ensureSpace(8);
    doc.setFont('helvetica', 'bold');
    doc.text('Mengingat', marginX, y);
    doc.text(':', marginX + labelW, y);
    doc.setFont('helvetica', 'normal');
    data.skMengingat.filter((m) => m.trim()).forEach((item, idx) => {
      const lines = doc.splitTextToSize(item.trim(), bodyW - 7) as string[];
      ensureSpace(lines.length * 5 + 2);
      doc.text(`${idx + 1}.`, bodyX, y);
      doc.text(lines, bodyX + 6, y);
      y += lines.length * 5 + 1;
    });
    y += 2;

    // Memperhatikan
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Memperhatikan', marginX, y);
    doc.text(':', marginX + labelW, y);
    doc.setFont('helvetica', 'normal');
    y = drawFormattedBlock(doc, blocks.openingText, bodyX, y, bodyW, 5, ensureSpace);
    y += 4;

    // MEMUTUSKAN
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.text('MEMUTUSKAN', pageWidth / 2, y, { align: 'center' });
    y += 6;
    doc.text('Menetapkan :', marginX, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    data.skDiktum.filter((d) => d.text.trim()).forEach((item, idx) => {
      const ord = getDiktumLabel(idx);
      const lines = doc.splitTextToSize(item.text.trim(), bodyW) as string[];
      ensureSpace(lines.length * 5 + 3);
      doc.setFont('helvetica', 'bold');
      doc.text(ord, marginX, y);
      doc.text(':', marginX + labelW, y);
      doc.setFont('helvetica', 'normal');
      doc.text(lines, bodyX, y);
      y += lines.length * 5 + 2.5;
    });
    y += 4;

    ensureSpace(48);
    await drawDualSignatureBlock(doc, data, settings, cityName, y, marginX, pageWidth, true);

    // Lampiran on new page
    doc.addPage();
    y = 20;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('LAMPIRAN : SURAT KEPUTUSAN KETUA RT.01 RW.05 KELURAHAN DINOYO', marginX, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.text(`Nomor   : ${resolvedLetterNumber}`, marginX, y);
    y += 5;
    const tentLines = doc.splitTextToSize(`Tentang : ${data.skTentang || '-'}`, contentWidth) as string[];
    doc.text(tentLines, marginX, y);
    y += tentLines.length * 5 + 5;

    const lampRows = data.skLampiranMembers
      .filter((r) => r.jabatan.trim() || r.nama.trim())
      .map((r, i) => [String(i + 1), r.jabatan || '-', r.nama || '-']);

    const localEnsure = (needed: number) => {
      if (y + needed > pageHeight - 20) {
        doc.addPage();
        y = 20;
      }
    };
    y = drawTable(
      doc,
      ['No', 'Jabatan', 'Nama'],
      lampRows.length > 0 ? lampRows : [['1', '-', '-']],
      [14, 72, 84],
      marginX,
      y,
      localEnsure
    );

    if (y + 48 > pageHeight - 20) {
      doc.addPage();
      y = 20;
    }
    await drawDualSignatureBlock(doc, data, settings, cityName, y + 4, marginX, pageWidth, true);
  } else {
    // Surat Keterangan / Pengantar (SK-KTP, SK-KK, SK-DOM, SK-USAHA, SK-TM, SK-SKCK, SK-AHLI, SK-KEL)
    const title = getLetterDocumentTitle(data);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(title, pageWidth / 2, y, { align: 'center' });
    const titleW = doc.getTextWidth(title);
    doc.setLineWidth(0.4);
    doc.line(pageWidth / 2 - titleW / 2, y + 1, pageWidth / 2 + titleW / 2, y + 1);
    y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(`Nomor : ${resolvedLetterNumber}`, pageWidth / 2, y, { align: 'center' });
    y += 8;

    // Opening
    y = drawFormattedBlock(doc, blocks.openingText, marginX, y, contentWidth, 5.2, ensureSpace);
    y += 2;

    // Applicant block if applicable
    if (hasCommonApplicantBlock(data.code)) {
      const a = data.applicant;
      const fields: Array<[string, string]> = [
        ['Nama Lengkap', a.fullName || '-'],
        ['NIK', a.nik || '-'],
        ['No. KK', a.noKk || '-'],
        ['Tempat / Tgl Lahir', a.birthPlaceDate || '-'],
        ['Jenis Kelamin', a.gender || '-'],
        ['Agama', a.religion || '-'],
        ['Status Perkawinan', a.maritalStatus || '-'],
        ['Pekerjaan', a.occupation || '-'],
        ['Kewarganegaraan', a.nationality || '-'],
        ['Alamat', a.address || '-'],
      ];
      for (const [label, val] of fields) {
        const valLines = doc.splitTextToSize(val, contentWidth - 48) as string[];
        ensureSpace(valLines.length * 5 + 1);
        doc.text(label, marginX + 6, y);
        doc.text(':', marginX + 43, y);
        doc.setFont('helvetica', label === 'Nama Lengkap' ? 'bold' : 'normal');
        doc.text(valLines, marginX + 47, y);
        doc.setFont('helvetica', 'normal');
        y += Math.max(1, valLines.length) * 5;
      }
      y += 3.5;
    }

    if (data.code === 'SK-AHLI') {
      if (blocks.bodyParagraphs[0]) {
        y = drawFormattedBlock(
          doc,
          blocks.bodyParagraphs[0],
          marginX,
          y,
          contentWidth,
          5.2,
          ensureSpace
        );
        y += 2;
      }
      const heirRows = data.heirs.map((h, i) => [
        String(i + 1),
        h.name || '-',
        h.nik || '-',
        h.age ? `${h.age} th` : '-',
        h.relation || '-',
      ]);
      y = drawTable(
        doc,
        ['No', 'Nama Lengkap', 'NIK', 'Umur', 'Hubungan'],
        heirRows.length > 0 ? heirRows : [['1', '-', '-', '-', '-']],
        [12, 50, 44, 20, 44],
        marginX,
        y,
        ensureSpace
      );
      if (blocks.bodyParagraphs[1]) {
        y = drawFormattedBlock(
          doc,
          blocks.bodyParagraphs[1],
          marginX,
          y,
          contentWidth,
          5.2,
          ensureSpace
        );
        y += 2;
      }
    } else {
      for (const p of blocks.bodyParagraphs) {
        y = drawFormattedBlock(doc, p, marginX, y, contentWidth, 5.2, ensureSpace);
        y += 2;
      }
      if (data.code === 'SK-KK') {
        const kkRows = data.kkMembers.map((m, i) => [
          String(i + 1),
          m.name || '-',
          m.nik || '-',
          m.relation || '-',
        ]);
        y = drawTable(
          doc,
          ['No', 'Nama Anggota Keluarga', 'NIK', 'Hubungan'],
          kkRows.length > 0 ? kkRows : [['1', '-', '-', '-']],
          [14, 62, 50, 44],
          marginX,
          y,
          ensureSpace
        );
      }
    }

    if (blocks.closingText.trim()) {
      y = drawFormattedBlock(doc, blocks.closingText, marginX, y, contentWidth, 5.2, ensureSpace);
      y += 4;
    }

    // Extra signature sections for SK-AHLI (heirs, 2 witnesses, RT, Mengetahui RW & Lurah)
    if (data.code === 'SK-AHLI') {
      ensureSpace(32);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Tanda Tangan Para Ahli Waris:', marginX, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      data.heirs.forEach((h, idx) => {
        ensureSpace(7);
        doc.text(`${idx + 1}. ${h.name || '-'}`, marginX + 2, y);
        doc.text('( ................................ )', marginX + 95, y);
        y += 7;
      });
      y += 3;

      ensureSpace(26);
      doc.setFont('helvetica', 'bold');
      doc.text('Saksi-Saksi:', marginX, y);
      y += 5.5;
      doc.setFont('helvetica', 'normal');
      const leftX = marginX + 35;
      const rightX = pageWidth - marginX - 35;
      doc.text('Saksi I', leftX, y, { align: 'center' });
      doc.text('Saksi II', rightX, y, { align: 'center' });
      y += 14;
      doc.text(
        `( ${data.witness1Name.trim() || '........................'} )`,
        leftX,
        y,
        { align: 'center' }
      );
      doc.text(
        `( ${data.witness2Name.trim() || '........................'} )`,
        rightX,
        y,
        { align: 'center' }
      );
      y += 9;
    }

    ensureSpace(48);
    y = await drawDualSignatureBlock(doc, data, settings, cityName, y, marginX, pageWidth, false);

    if (data.code === 'SK-AHLI') {
      ensureSpace(34);
      y += 3;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.text('Mengetahui,', pageWidth / 2, y, { align: 'center' });
      y += 5.5;
      const leftX = marginX + 35;
      const rightX = pageWidth - marginX - 35;
      doc.setFont('helvetica', 'bold');
      doc.text('Ketua RW 05', leftX, y, { align: 'center' });
      doc.text('Lurah Dinoyo', rightX, y, { align: 'center' });
      y += 18;
      doc.setFont('helvetica', 'normal');
      doc.text('( ................................ )', leftX, y, { align: 'center' });
      doc.text('( ................................ )', rightX, y, { align: 'center' });
    }
  }

  const safeTitle = stripFormattingMarkers(getLetterDocumentTitle(data))
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const seqPrefix = seqNumber ? `${seqNumber}_` : 'Draft_';
  const fileName = `${seqPrefix}${data.code}_${safeTitle}.pdf`;
  doc.save(fileName);
  return fileName;
}
