import { jsPDF } from 'jspdf';
import type { RtOfficial, SiteSettings } from '../types';

export type InvitationAudience =
  | 'semua'
  | 'bapak'
  | 'ibu'
  | 'pengurus'
  | 'kustom';

export interface InvitationDraft {
  audience: InvitationAudience;
  // Kop Surat
  kopLine1: string;
  kopLine2: string;
  kopLine3: string;
  kopAddress: string;
  kopLogoUrl: string;
  // Header metadata
  letterNumber: string;
  attachment: string;
  subject: string;
  // Recipient
  recipientLine1: string;
  recipientLine2: string;
  recipientPlace: string;
  // Body
  greeting: string;
  openingParagraph: string;
  // Event details
  eventDayDate: string;
  eventTime: string;
  eventPlace: string;
  eventHost: string;
  eventTitle: string;
  // Closing & signature
  closingParagraph1: string;
  closingParagraph2: string;
  closingGreeting: string;
  letterCityDate: string;
  signerTitle: string;
  signerName: string;
  signatureImageUrl: string;
}

export const DEFAULT_KOP_LOGO =
  '/assets/aistudio/Logo_Kota_Malang_color__1__d067ffff.png';

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAYS_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

export function formatIndonesianDayDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return `${DAYS_ID[dt.getDay()]}, ${d} ${MONTHS_ID[m - 1]} ${y}`;
}

export function formatIndonesianDateOnly(date: Date = new Date()): string {
  return `${date.getDate()} ${MONTHS_ID[date.getMonth()]} ${date.getFullYear()}`;
}

export const AUDIENCE_PRESETS: Array<{
  id: InvitationAudience;
  label: string;
  shortLabel: string;
  recipientPrefix: string;
  invitePhrase: string;
  closingTarget: string;
  defaultSubject: string;
  defaultEventTitle: string;
}> = [
  {
    id: 'semua',
    label: 'Seluruh Warga',
    shortLabel: 'Seluruh Warga',
    recipientPrefix: 'Bapak/Ibu/Saudara Warga',
    invitePhrase: 'Bapak/Ibu/Saudara',
    closingTarget: 'Bapak/Ibu/Saudara',
    defaultSubject: 'Undangan Pertemuan Rutin Warga',
    defaultEventTitle: 'Pertemuan Rutin Warga',
  },
  {
    id: 'bapak',
    label: 'Bapak-Bapak',
    shortLabel: 'Bapak-Bapak',
    recipientPrefix: 'Bapak-Bapak Warga',
    invitePhrase: 'Bapak-Bapak',
    closingTarget: 'Bapak-Bapak',
    defaultSubject: 'Undangan Pertemuan Rutin Bapak-Bapak',
    defaultEventTitle: 'Pertemuan Rutin Bapak-Bapak / Tahlil & Musyawarah',
  },
  {
    id: 'ibu',
    label: 'Ibu-Ibu / PKK',
    shortLabel: 'Ibu-Ibu',
    recipientPrefix: 'Ibu-Ibu Warga',
    invitePhrase: 'Ibu-Ibu',
    closingTarget: 'Ibu-Ibu',
    defaultSubject: 'Undangan Pertemuan Rutin Ibu-Ibu / PKK',
    defaultEventTitle: 'Pertemuan Rutin Ibu-Ibu & Arisan PKK',
  },
  {
    id: 'pengurus',
    label: 'Pengurus RT',
    shortLabel: 'Pengurus',
    recipientPrefix: 'Segenap Pengurus',
    invitePhrase: 'Bapak/Ibu Pengurus',
    closingTarget: 'Bapak/Ibu Pengurus',
    defaultSubject: 'Undangan Rapat Koordinasi Pengurus RT',
    defaultEventTitle: 'Rapat Koordinasi Pengurus RT',
  },
  {
    id: 'kustom',
    label: 'Sasaran Kustom',
    shortLabel: 'Kustom',
    recipientPrefix: 'Bapak/Ibu/Saudara Warga',
    invitePhrase: 'Bapak/Ibu/Saudara',
    closingTarget: 'Bapak/Ibu/Saudara',
    defaultSubject: 'Undangan Pertemuan Warga',
    defaultEventTitle: 'Pertemuan Warga',
  },
];

export function buildKopDefaultsFromSite(siteSettings: SiteSettings): {
  kopLine1: string;
  kopLine2: string;
  kopLine3: string;
  kopAddress: string;
  regionShort: string;
  cityName: string;
} {
  const regionCode = (siteSettings.regionCode || 'RT 01 / RW 05').trim();
  const regionIdentity = (siteSettings.regionIdentity || '').trim();
  const locationName = (siteSettings.locationName || 'Balai RT 01, Dinoyo, Kota Malang').trim();

  // Extract kelurahan / area hint if present
  const kelMatch = regionIdentity.match(/Kelurahan\s+([^·,]+)/i);
  const kelName = kelMatch ? kelMatch[1].trim() : 'Dinoyo';
  const regionDotCode = regionCode.replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ');

  return {
    kopLine1: 'PEMERINTAH KOTA MALANG',
    kopLine2: `KEC. LOWOKWARU – KEL. ${kelName.toUpperCase()}`,
    kopLine3: `${regionCode.toUpperCase()} ${kelName.toUpperCase()}`,
    kopAddress: `Sekretariat: ${locationName}`,
    regionShort: regionDotCode,
    cityName: 'Malang',
  };
}

export function getDefaultInvitationDraft(
  siteSettings: SiteSettings,
  officials: RtOfficial[],
  audience: InvitationAudience = 'semua'
): InvitationDraft {
  const kop = buildKopDefaultsFromSite(siteSettings);
  const preset = AUDIENCE_PRESETS.find((p) => p.id === audience) || AUDIENCE_PRESETS[0];
  const now = new Date();
  const romanMonth = ROMAN_MONTHS[now.getMonth()] || 'XI';
  const year = now.getFullYear();

  const ketua =
    officials.find((o) => /ketua\s*rt/i.test(o.position)) ||
    officials.find((o) => /ketua/i.test(o.position)) ||
    officials[0];

  const upcomingDate = new Date(now);
  upcomingDate.setDate(now.getDate() + 3);
  const upcomingIso = `${upcomingDate.getFullYear()}-${String(upcomingDate.getMonth() + 1).padStart(2, '0')}-${String(upcomingDate.getDate()).padStart(2, '0')}`;

  const regionShortCode = (siteSettings.regionCode || 'RT 01 / RW 05')
    .replace(/\s*\/\s*/g, '.')
    .replace(/\s+/g, '');
  const cleanRegion = (siteSettings.regionCode || 'RT 01 / RW 05').replace(/\s*\/\s*/g, ' ');

  const rtOnlyMatch = (siteSettings.regionCode || 'RT 01').match(/RT\s*\d+/i);
  const rtLabel = rtOnlyMatch ? rtOnlyMatch[0].toUpperCase() : 'RT 01';

  return {
    audience,
    kopLine1: kop.kopLine1,
    kopLine2: kop.kopLine2,
    kopLine3: kop.kopLine3,
    kopAddress: kop.kopAddress,
    kopLogoUrl: DEFAULT_KOP_LOGO,
    letterNumber: `……/${regionShortCode}/${romanMonth}/${year}`,
    attachment: '-',
    subject: preset.defaultSubject,
    recipientLine1: `${preset.recipientPrefix} ${cleanRegion}`,
    recipientLine2: 'Kelurahan Dinoyo, Kota Malang',
    recipientPlace: 'Tempat',
    greeting: 'Assalamu’alaikum Warahmatullahi Wabarakatuh,',
    openingParagraph: `Dengan hormat, sehubungan dengan agenda kegiatan rutin lingkungan, kami mengundang ${preset.invitePhrase} untuk menghadiri ${preset.defaultEventTitle} ${rtLabel} yang insya Allah akan dilaksanakan pada:`,
    eventDayDate: formatIndonesianDayDate(upcomingIso),
    eventTime: "19.30 WIB (Ba'da Isya')",
    eventPlace: `Balai ${rtLabel}`,
    eventHost: '',
    eventTitle: `${preset.defaultEventTitle} ${rtLabel}`,
    closingParagraph1: `Mengingat pentingnya acara ini, kami mohon kehadiran ${preset.closingTarget} tepat pada waktunya. Mari kita pererat silaturahmi, menjaga kerukunan, dan membangun kebersamaan di lingkungan ${rtLabel}.`,
    closingParagraph2: `Demikian undangan ini kami sampaikan. Atas perhatian dan kehadiran ${preset.closingTarget}, kami ucapkan terima kasih.`,
    closingGreeting: 'Wassalamu’alaikum Warahmatullahi Wabarakatuh.',
    letterCityDate: `${kop.cityName}, ${formatIndonesianDateOnly(now)}`,
    signerTitle: `Ketua ${siteSettings.regionCode || 'RT 01 / RW 05'}`,
    signerName: ketua?.name || '',
    signatureImageUrl: '',
  };
}

export function applyAudienceToDraft(
  prev: InvitationDraft,
  nextAudience: InvitationAudience,
  siteSettings: SiteSettings
): InvitationDraft {
  const preset =
    AUDIENCE_PRESETS.find((p) => p.id === nextAudience) || AUDIENCE_PRESETS[0];
  const cleanRegion = (siteSettings.regionCode || 'RT 01 / RW 05').replace(
    /\s*\/\s*/g,
    ' '
  );
  const rtOnlyMatch = (siteSettings.regionCode || 'RT 01').match(/RT\s*\d+/i);
  const rtLabel = rtOnlyMatch ? rtOnlyMatch[0].toUpperCase() : 'RT 01';

  return {
    ...prev,
    audience: nextAudience,
    subject:
      nextAudience === 'kustom' ? prev.subject : preset.defaultSubject,
    recipientLine1:
      nextAudience === 'kustom'
        ? prev.recipientLine1
        : `${preset.recipientPrefix} ${cleanRegion}`,
    eventTitle:
      nextAudience === 'kustom'
        ? prev.eventTitle
        : `${preset.defaultEventTitle} ${rtLabel}`,
    openingParagraph: `Dengan hormat, sehubungan dengan agenda kegiatan lingkungan, kami mengundang ${preset.invitePhrase} untuk menghadiri ${nextAudience === 'kustom' ? prev.eventTitle : `${preset.defaultEventTitle} ${rtLabel}`} yang insya Allah akan dilaksanakan pada:`,
    closingParagraph1: `Mengingat pentingnya acara ini, kami mohon kehadiran ${preset.closingTarget} tepat pada waktunya. Mari kita pererat silaturahmi, menjaga kerukunan, dan membangun kebersamaan di lingkungan ${rtLabel}.`,
    closingParagraph2: `Demikian undangan ini kami sampaikan. Atas perhatian dan kehadiran ${preset.closingTarget}, kami ucapkan terima kasih.`,
    signerTitle:
      nextAudience === 'ibu'
        ? `Ketua PKK ${siteSettings.regionCode || 'RT 01 / RW 05'}`
        : prev.signerTitle.startsWith('Ketua PKK')
          ? `Ketua ${siteSettings.regionCode || 'RT 01 / RW 05'}`
          : prev.signerTitle,
  };
}

interface LoadedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  aspectRatio: number;
}

async function loadImageForPdf(src: string): Promise<LoadedPdfImage | null> {
  const trimmed = src.trim();
  if (!trimmed) return null;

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
        const dataUrl = canvas.toDataURL('image/png');
        resolve({
          dataUrl,
          format: 'PNG',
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

export async function generateInvitationPdf(draft: InvitationDraft): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 25;
  const contentWidth = pageWidth - marginX * 2; // 160mm
  let y = 18;

  // --- 1. Kop Surat ---
  const logoInfo = draft.kopLogoUrl ? await loadImageForPdf(draft.kopLogoUrl) : null;
  const logoSize = 23;
  if (logoInfo) {
    const drawW = logoInfo.aspectRatio >= 1 ? logoSize : logoSize * logoInfo.aspectRatio;
    const drawH = logoInfo.aspectRatio >= 1 ? logoSize / logoInfo.aspectRatio : logoSize;
    const logoX = marginX + (logoSize - drawW) / 2;
    const logoY = y + (logoSize - drawH) / 2;
    doc.addImage(logoInfo.dataUrl, logoInfo.format, logoX, logoY, drawW, drawH);
  }

  const textCenterX = logoInfo ? marginX + logoSize + (contentWidth - logoSize) / 2 : pageWidth / 2;
  let kopY = y + 4.5;

  doc.setTextColor(15, 23, 42);
  if (draft.kopLine1.trim()) {
    doc.setFont('times', 'bold');
    doc.setFontSize(12);
    doc.text(draft.kopLine1.trim(), textCenterX, kopY, { align: 'center' });
    kopY += 5.2;
  }
  if (draft.kopLine2.trim()) {
    doc.setFont('times', 'bold');
    doc.setFontSize(11.5);
    doc.text(draft.kopLine2.trim(), textCenterX, kopY, { align: 'center' });
    kopY += 6;
  }
  if (draft.kopLine3.trim()) {
    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    doc.text(draft.kopLine3.trim(), textCenterX, kopY, { align: 'center' });
    kopY += 5;
  }
  if (draft.kopAddress.trim()) {
    doc.setFont('times', 'italic');
    doc.setFontSize(9.5);
    doc.text(draft.kopAddress.trim(), textCenterX, kopY, { align: 'center' });
    kopY += 4;
  }

  y = Math.max(y + logoSize + 3, kopY + 2);

  // Double horizontal rule under Kop Surat
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(marginX, y, pageWidth - marginX, y);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 1.3, pageWidth - marginX, y + 1.3);
  y += 9;

  // --- 2. Nomor / Lampiran / Perihal ---
  const metaLabelX = marginX;
  const metaColonX = marginX + 24;
  const metaValueX = marginX + 28;
  const metaMaxW = pageWidth - marginX - metaValueX;

  doc.setFontSize(11);
  const drawMetaRow = (label: string, value: string, boldValue = false) => {
    doc.setFont('times', 'normal');
    doc.text(label, metaLabelX, y);
    doc.text(':', metaColonX, y);
    doc.setFont('times', boldValue ? 'bold' : 'normal');
    const lines = doc.splitTextToSize(value.trim() || '-', metaMaxW) as string[];
    doc.text(lines, metaValueX, y);
    y += Math.max(1, lines.length) * 5.2;
  };

  drawMetaRow('Nomor', draft.letterNumber);
  drawMetaRow('Lampiran', draft.attachment);
  drawMetaRow('Perihal', draft.subject, true);
  y += 5;

  // --- 3. Kepada Yth. ---
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text('Kepada Yth.', marginX, y);
  y += 5.2;
  if (draft.recipientLine1.trim()) {
    const lines = doc.splitTextToSize(draft.recipientLine1.trim(), contentWidth) as string[];
    doc.text(lines, marginX, y);
    y += lines.length * 5.2;
  }
  if (draft.recipientLine2.trim()) {
    const lines = doc.splitTextToSize(draft.recipientLine2.trim(), contentWidth) as string[];
    doc.text(lines, marginX, y);
    y += lines.length * 5.2;
  }
  doc.text('di –', marginX, y);
  y += 5.2;
  const placeText = draft.recipientPlace.trim() || 'Tempat';
  const placeX = marginX + 7;
  doc.text(placeText, placeX, y);
  const placeWidth = doc.getTextWidth(placeText);
  doc.setLineWidth(0.25);
  doc.line(placeX, y + 0.8, placeX + placeWidth, y + 0.8);
  y += 9;

  // --- 4. Salam & Paragraf Pembuka ---
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 22;
    }
  };

  if (draft.greeting.trim()) {
    ensureSpace(8);
    doc.setFont('times', 'italic');
    doc.text(draft.greeting.trim(), marginX, y);
    y += 7;
  }

  if (draft.openingParagraph.trim()) {
    doc.setFont('times', 'normal');
    const openLines = doc.splitTextToSize(draft.openingParagraph.trim(), contentWidth) as string[];
    ensureSpace(openLines.length * 5.3 + 4);
    doc.text(openLines, marginX, y);
    y += openLines.length * 5.3 + 4;
  }

  // --- 5. Rincian Acara ---
  const detLabelX = marginX + 12;
  const detColonX = marginX + 44;
  const detValueX = marginX + 48;
  const detMaxW = pageWidth - marginX - detValueX;

  const eventRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Hari/Tanggal', value: draft.eventDayDate },
    { label: 'Waktu', value: draft.eventTime },
    { label: 'Tempat', value: draft.eventPlace },
  ];
  if (draft.eventHost.trim()) {
    eventRows.push({ label: 'Tuan Rumah', value: draft.eventHost });
  }
  eventRows.push({ label: 'Acara', value: draft.eventTitle, bold: true });

  for (const row of eventRows) {
    if (!row.value.trim()) continue;
    doc.setFont('times', row.bold ? 'bold' : 'normal');
    const valLines = doc.splitTextToSize(row.value.trim(), detMaxW) as string[];
    ensureSpace(valLines.length * 5.3 + 1);
    doc.setFont('times', 'normal');
    doc.text(row.label, detLabelX, y);
    doc.text(':', detColonX, y);
    doc.setFont('times', row.bold ? 'bold' : 'normal');
    doc.text(valLines, detValueX, y);
    y += Math.max(1, valLines.length) * 5.3;
  }
  y += 5;

  // --- 6. Paragraf Penutup ---
  doc.setFont('times', 'normal');
  if (draft.closingParagraph1.trim()) {
    const close1 = doc.splitTextToSize(draft.closingParagraph1.trim(), contentWidth) as string[];
    ensureSpace(close1.length * 5.3 + 4);
    doc.text(close1, marginX, y);
    y += close1.length * 5.3 + 4;
  }
  if (draft.closingParagraph2.trim()) {
    const close2 = doc.splitTextToSize(draft.closingParagraph2.trim(), contentWidth) as string[];
    ensureSpace(close2.length * 5.3 + 4);
    doc.text(close2, marginX, y);
    y += close2.length * 5.3 + 5;
  }
  if (draft.closingGreeting.trim()) {
    ensureSpace(10);
    doc.setFont('times', 'italic');
    doc.text(draft.closingGreeting.trim(), marginX, y);
    y += 12;
  }

  // --- 7. Blok Tanda Tangan (Kanan Bawah) ---
  ensureSpace(46);
  const sigCenterX = pageWidth - marginX - 32;
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  if (draft.letterCityDate.trim()) {
    doc.text(draft.letterCityDate.trim(), sigCenterX, y, { align: 'center' });
    y += 5.2;
  }
  if (draft.signerTitle.trim()) {
    doc.text(draft.signerTitle.trim(), sigCenterX, y, { align: 'center' });
    y += 4;
  }

  const sigInfo = draft.signatureImageUrl
    ? await loadImageForPdf(draft.signatureImageUrl)
    : null;

  if (sigInfo) {
    const maxSigW = 36;
    const maxSigH = 18;
    const ratio = sigInfo.aspectRatio;
    let drawW = maxSigW;
    let drawH = drawW / ratio;
    if (drawH > maxSigH) {
      drawH = maxSigH;
      drawW = drawH * ratio;
    }
    doc.addImage(
      sigInfo.dataUrl,
      sigInfo.format,
      sigCenterX - drawW / 2,
      y + 2,
      drawW,
      drawH
    );
    y += 23;
  } else {
    y += 21;
  }

  doc.setFont('times', 'bold');
  const cleanSigner = draft.signerName.trim();
  const signerDisplay = cleanSigner
    ? `(${cleanSigner})`
    : '(…………………………………)';
  doc.text(signerDisplay, sigCenterX, y, { align: 'center' });

  const audienceSlug =
    draft.audience === 'bapak'
      ? 'Bapak-Bapak'
      : draft.audience === 'ibu'
        ? 'Ibu-Ibu'
        : draft.audience === 'pengurus'
          ? 'Pengurus'
          : draft.audience === 'kustom'
            ? 'Khusus'
            : 'Warga';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `Undangan_RT_${audienceSlug}_${dateStamp}.pdf`;

  doc.save(fileName);
  return fileName;
}
