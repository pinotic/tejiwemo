export type ImageUploadPreset = 'avatar' | 'hero';

interface PresetSpec {
  maxWidth: number;
  maxHeight: number;
  maxDataUrlLength: number;
  initialQuality: number;
}

const PRESET_SPECS: Record<ImageUploadPreset, PresetSpec> = {
  avatar: {
    maxWidth: 480,
    maxHeight: 480,
    maxDataUrlLength: 180_000,
    initialQuality: 0.84,
  },
  hero: {
    maxWidth: 1440,
    maxHeight: 900,
    maxDataUrlLength: 380_000,
    initialQuality: 0.82,
  },
};

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(objectUrl) });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageFile(
  file: File,
  preset: ImageUploadPreset
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar yang valid (JPG, PNG, atau WebP).');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file terlalu besar (maksimal 15 MB sebelum kompresi).');
  }

  const spec = PRESET_SPECS[preset];
  const { img, cleanup } = await loadImageFromFile(file);

  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const scale = Math.min(1, spec.maxWidth / srcW, spec.maxHeight / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pengolahan gambar canvas.');
    }

    // Fill white background for transparent PNGs converted to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let quality = spec.initialQuality;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);

    while (dataUrl.length > spec.maxDataUrlLength && quality > 0.42) {
      quality = Math.max(0.4, quality - 0.1);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > spec.maxDataUrlLength) {
      // Final downscale fallback if image is still dense
      const shrinkCanvas = document.createElement('canvas');
      shrinkCanvas.width = Math.max(1, Math.round(targetW * 0.72));
      shrinkCanvas.height = Math.max(1, Math.round(targetH * 0.72));
      const shrinkCtx = shrinkCanvas.getContext('2d');
      if (shrinkCtx) {
        shrinkCtx.fillStyle = '#ffffff';
        shrinkCtx.fillRect(0, 0, shrinkCanvas.width, shrinkCanvas.height);
        shrinkCtx.drawImage(canvas, 0, 0, shrinkCanvas.width, shrinkCanvas.height);
        dataUrl = shrinkCanvas.toDataURL('image/jpeg', 0.7);
      }
    }

    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    return {
      dataUrl,
      sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    };
  } finally {
    cleanup();
  }
}
