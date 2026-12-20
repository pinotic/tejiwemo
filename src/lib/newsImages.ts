import type { NewsItem } from '../types';

export const MAX_NEWS_IMAGES = 6;

const IMAGE_TOKEN_LINE_RE = /^\[(?:FOTO|GAMBAR)\s+(\d+)\]$/i;
const IMAGE_TOKEN_GLOBAL_RE = /\[(?:FOTO|GAMBAR)\s+(\d+)\]/gi;

export function getNewsImages(
  item: Pick<NewsItem, 'imageUrl' | 'images'> | null | undefined
): string[] {
  if (!item) return [];
  const fromList = Array.isArray(item.images)
    ? item.images.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  if (fromList.length > 0) {
    return fromList.slice(0, MAX_NEWS_IMAGES);
  }
  const single = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
  return single ? [single] : [];
}

export function stripNewsImageTokens(text: string): string {
  return (text || '')
    .replace(IMAGE_TOKEN_GLOBAL_RE, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type NewsContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; index: number; src: string };

export function parseNewsContentBlocks(
  content: string,
  images: string[]
): { blocks: NewsContentBlock[]; remainingImageIndexes: number[] } {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: NewsContentBlock[] = [];
  const usedIndexes = new Set<number>();
  let textBuffer: string[] = [];

  const flushText = () => {
    if (textBuffer.length === 0) return;
    const joined = textBuffer.join('\n').trim();
    textBuffer = [];
    if (joined) {
      blocks.push({ type: 'text', text: joined });
    }
  };

  for (const line of lines) {
    const match = IMAGE_TOKEN_LINE_RE.exec(line.trim());
    if (match) {
      const idx = Number.parseInt(match[1], 10) - 1;
      if (Number.isFinite(idx) && idx >= 0 && idx < images.length) {
        flushText();
        // Avoid duplicate inline render of the cover image (index 0)
        if (idx === 0) {
          usedIndexes.add(0);
          continue;
        }
        if (!usedIndexes.has(idx)) {
          usedIndexes.add(idx);
          blocks.push({ type: 'image', index: idx, src: images[idx] });
        }
        continue;
      }
    }
    textBuffer.push(line);
  }

  flushText();

  const remainingImageIndexes: number[] = [];
  for (let i = 1; i < images.length; i += 1) {
    if (!usedIndexes.has(i)) {
      remainingImageIndexes.push(i);
    }
  }

  return { blocks, remainingImageIndexes };
}

/**
 * Remaps inline [FOTO N] tokens inside content when images are reordered or removed.
 * indexMap maps old 0-based index -> new 0-based index (or null if removed).
 */
export function remapNewsImageTokens(
  content: string,
  indexMap: Map<number, number | null>
): string {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const match = IMAGE_TOKEN_LINE_RE.exec(trimmed);
    if (match) {
      const oldIdx = Number.parseInt(match[1], 10) - 1;
      if (indexMap.has(oldIdx)) {
        const nextIdx = indexMap.get(oldIdx);
        if (nextIdx === null || nextIdx === undefined || nextIdx === 0) {
          // Removed image or promoted to cover (index 0): drop token line cleanly
          continue;
        }
        out.push(`[FOTO ${nextIdx + 1}]`);
        continue;
      }
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

export function insertTokenAtCursor(
  textarea: HTMLTextAreaElement | null,
  currentValue: string,
  token: string
): { nextValue: string; nextCursor: number } {
  const start = textarea?.selectionStart ?? currentValue.length;
  const end = textarea?.selectionEnd ?? start;
  const before = currentValue.slice(0, start);
  const after = currentValue.slice(end);
  const leading = before.length === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trailing = after.length === 0 ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const inserted = `${leading}${token}${trailing}`;
  return {
    nextValue: `${before}${inserted}${after}`,
    nextCursor: before.length + inserted.length,
  };
}
