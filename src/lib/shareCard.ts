import { formatDateId } from './format';
import { getNewsImages, stripNewsImageTokens } from './newsImages';
import type { AgendaItem, MeetingNoteItem, NewsItem } from '../types';

export type ShareEntityType = 'berita' | 'notulen' | 'agenda';

export function buildCleanShareUrl(type: ShareEntityType, id: string): string {
  return `${window.location.origin}/${type}/${encodeURIComponent(id)}`;
}

export function isPrivatePreviewOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-')
  );
}

export function getSharePreviewNotice(kindLabel: string): string {
  if (isPrivatePreviewOrigin()) {
    return `Teks & link ${kindLabel} tersalin. Catatan: URL pratinjau (ais-dev/localhost) terkunci login Google sehingga bot WhatsApp belum bisa menarik kartu preview otomatis—gunakan tombol "Bagikan" di HP atau "Kartu" untuk mengirim gambar pratinjau langsung, atau uji setelah deploy ke domain publik.`;
  }
  return `Tautan ${kindLabel} tersalin. Pratinjau judul, ringkasan & gambar otomatis tampil saat ditempel di WhatsApp/media sosial.`;
}

export function triggerDownloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          let last = lines[maxLines - 1];
          while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth) {
            last = last.slice(0, -1);
          }
          lines[maxLines - 1] = `${last}...`;
          return lines;
        }
        current = word;
      } else {
        let truncated = word;
        while (truncated.length > 3 && ctx.measureText(`${truncated}...`).width > maxWidth) {
          truncated = truncated.slice(0, -1);
        }
        lines.push(`${truncated}...`);
        if (lines.length === maxLines) return lines;
        current = '';
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function loadDrawableImage(sources: string[]): Promise<HTMLImageElement | null> {
  for (const src of sources) {
    if (!src) continue;
    try {
      const res = await fetch(src);
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) continue;
      const objectUrl = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
        };
        el.src = objectUrl;
      });
      if (img) return img;
    } catch {
      // try next source
    }
  }
  return null;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return;
  const scale = Math.max(dw / sw, dh / sh);
  const cw = dw / scale;
  const ch = dh / scale;
  const sx = (sw - cw) / 2;
  const sy = (sh - ch) / 2;
  ctx.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
}

async function canvasToJpegFile(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<File | null> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
  );
  if (!blob) return null;
  return new File([blob], filename, { type: 'image/jpeg' });
}

function drawFooter(ctx: CanvasRenderingContext2D, regionCode: string, rightText: string) {
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(60, 540, 1080, 1.5);

  ctx.fillStyle = '#065F46';
  drawRoundedRect(ctx, 60, 560, 12, 32, 4);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(`Portal Warga · ${regionCode}`, 84, 584);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const rw = ctx.measureText(rightText).width;
  ctx.fillText(rightText, 1140 - rw, 584);
}

export async function createNewsShareCardFile(
  item: NewsItem,
  regionCode = 'RT 01 / RW 05'
): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 1200, 630);

  ctx.fillStyle = '#065F46';
  ctx.fillRect(0, 0, 1200, 14);

  const primaryImg = getNewsImages(item)[0] || '';
  const imgSources = primaryImg
    ? primaryImg.startsWith('data:image/')
      ? [primaryImg, `/api/news/${encodeURIComponent(item.id)}/image.jpg`]
      : [`/api/news/${encodeURIComponent(item.id)}/image.jpg`, primaryImg]
    : [];
  const img = imgSources.length > 0 ? await loadDrawableImage(imgSources) : null;

  const textWidth = img ? 580 : 1080;

  if (img) {
    ctx.save();
    drawRoundedRect(ctx, 680, 56, 460, 446, 20);
    ctx.clip();
    drawCoverImage(ctx, img, 680, 56, 460, 446);
    ctx.restore();
  }

  // Category & Date pill
  ctx.fillStyle = '#D1FAE5';
  const catText = item.category.toUpperCase();
  ctx.font = '700 19px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const catWidth = Math.min(280, ctx.measureText(catText).width + 32);
  drawRoundedRect(ctx, 60, 58, catWidth, 38, 10);
  ctx.fill();

  ctx.fillStyle = '#065F46';
  ctx.fillText(catText, 76, 84);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(formatDateId(item.publishedAt.slice(0, 10)), 60 + catWidth + 18, 84);

  // Title
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const titleLines = wrapTextLines(ctx, item.title, textWidth, 4);
  let y = 152;
  for (const line of titleLines) {
    ctx.fillText(line, 60, y);
    y += 52;
  }

  // Summary
  ctx.fillStyle = '#475569';
  ctx.font = '400 24px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const summaryLines = wrapTextLines(
    ctx,
    item.summary || stripNewsImageTokens(item.content),
    textWidth,
    4
  );
  y += 18;
  for (const line of summaryLines) {
    ctx.fillText(line, 60, y);
    y += 35;
  }

  drawFooter(ctx, regionCode, `Berita · ${item.author}`);
  return canvasToJpegFile(canvas, `${item.id}-preview.jpg`);
}

export async function createNotulenShareCardFile(
  note: MeetingNoteItem,
  groupLabel: string,
  regionCode = 'RT 01 / RW 05'
): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 1200, 630);

  ctx.fillStyle = '#065F46';
  ctx.fillRect(0, 0, 1200, 14);

  // Top badge
  ctx.fillStyle = '#D1FAE5';
  const badgeLabel = `NOTULEN RAPAT · ${note.referenceCode}`;
  ctx.font = '700 19px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const badgeW = Math.min(480, ctx.measureText(badgeLabel).width + 32);
  drawRoundedRect(ctx, 60, 52, badgeW, 38, 10);
  ctx.fill();

  ctx.fillStyle = '#065F46';
  ctx.fillText(badgeLabel, 76, 78);

  ctx.fillStyle = '#475569';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(groupLabel, 60 + badgeW + 18, 78);

  // Title
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 38px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const titleLines = wrapTextLines(ctx, note.title, 1080, 2);
  let y = 142;
  for (const line of titleLines) {
    ctx.fillText(line, 60, y);
    y += 48;
  }

  // Meta bar
  const hostInfo = note.host?.trim() || note.location;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 60, y + 4, 1080, 64, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = '600 21px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const metaText = `${formatDateId(note.date)} · ${note.time}   |   Tuan Rumah: ${hostInfo}   |   ${note.attendeesCount} Hadir`;
  const metaLine = wrapTextLines(ctx, metaText, 1030, 1)[0] || metaText;
  ctx.fillText(metaLine, 82, y + 44);

  // Decisions highlight box
  const boxY = y + 88;
  const boxH = 520 - boxY;
  ctx.fillStyle = '#ECFDF5';
  ctx.strokeStyle = '#A7F3D0';
  drawRoundedRect(ctx, 60, boxY, 1080, boxH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#065F46';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('HASIL KEPUTUSAN & TINDAK LANJUT', 86, boxY + 38);

  ctx.fillStyle = '#0F172A';
  ctx.font = '500 23px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const decLines = wrapTextLines(
    ctx,
    note.decisions || note.agendaTopics,
    1028,
    Math.max(2, Math.floor((boxH - 60) / 34))
  );
  let dy = boxY + 76;
  for (const line of decLines) {
    ctx.fillText(line, 86, dy);
    dy += 34;
  }

  drawFooter(ctx, regionCode, `Notulis: ${note.noteTaker}`);
  return canvasToJpegFile(canvas, `${note.id}-notulen.jpg`);
}

export async function createAgendaShareCardFile(
  item: AgendaItem,
  divLabel: string,
  regionCode = 'RT 01 / RW 05'
): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 1200, 630);

  ctx.fillStyle = '#065F46';
  ctx.fillRect(0, 0, 1200, 14);

  // Left calendar date card
  const parsed = new Date(`${item.date}T00:00:00`);
  const dayStr = Number.isNaN(parsed.getTime()) ? '--' : String(parsed.getDate());
  const monthStr = Number.isNaN(parsed.getTime())
    ? 'AGENDA'
    : new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(parsed).toUpperCase();
  const yearStr = Number.isNaN(parsed.getTime()) ? '' : String(parsed.getFullYear());

  ctx.fillStyle = '#065F46';
  drawRoundedRect(ctx, 60, 66, 200, 220, 22);
  ctx.fill();

  ctx.fillStyle = '#A7F3D0';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const mw = ctx.measureText(monthStr).width;
  ctx.fillText(monthStr, 60 + (200 - mw) / 2, 120);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 84px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const dw = ctx.measureText(dayStr).width;
  ctx.fillText(dayStr, 60 + (200 - dw) / 2, 212);

  if (yearStr) {
    ctx.fillStyle = '#D1FAE5';
    ctx.font = '600 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    const yw = ctx.measureText(yearStr).width;
    ctx.fillText(yearStr, 60 + (200 - yw) / 2, 254);
  }

  // Right content
  ctx.fillStyle = '#D1FAE5';
  const badgeText = `AGENDA · ${divLabel.toUpperCase()}`;
  ctx.font = '700 19px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const badgeW = Math.min(480, ctx.measureText(badgeText).width + 32);
  drawRoundedRect(ctx, 300, 66, badgeW, 38, 10);
  ctx.fill();

  ctx.fillStyle = '#065F46';
  ctx.fillText(badgeText, 316, 92);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(item.category, 300 + badgeW + 18, 92);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 42px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const titleLines = wrapTextLines(ctx, item.title, 840, 3);
  let y = 160;
  for (const line of titleLines) {
    ctx.fillText(line, 300, y);
    y += 54;
  }

  // Schedule & location box
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  const infoY = Math.max(y + 10, 330);
  drawRoundedRect(ctx, 60, infoY, 1080, 178, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${formatDateId(item.date)}  ·  ${item.startTime} – ${item.endTime} WIB`,
    90,
    infoY + 46
  );

  ctx.fillStyle = '#065F46';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const locLine = wrapTextLines(ctx, `Lokasi: ${item.location}`, 1020, 1)[0];
  ctx.fillText(locLine || `Lokasi: ${item.location}`, 90, infoY + 86);

  if (item.description) {
    ctx.fillStyle = '#475569';
    ctx.font = '400 21px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    const descLines = wrapTextLines(ctx, item.description, 1020, 2);
    let dy = infoY + 126;
    for (const line of descLines) {
      ctx.fillText(line, 90, dy);
      dy += 30;
    }
  }

  drawFooter(ctx, regionCode, `${item.rsvpCount} Warga Terkonfirmasi Hadir`);
  return canvasToJpegFile(canvas, `${item.id}-agenda.jpg`);
}
