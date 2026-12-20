import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, Upload } from 'lucide-react';
import { compressImageFile } from '../lib/imageUpload';
import { MAX_NEWS_IMAGES } from '../lib/newsImages';

interface NewsImagesEditorProps {
  images: string[];
  uploading: boolean;
  onUploadingChange: (busy: boolean) => void;
  onChange: (nextImages: string[], indexMap?: Map<number, number | null>) => void;
  onInsertToken: (oneBasedIndex: number) => void;
  onError: (msg: string | null) => void;
  label?: string;
}

export function NewsImagesEditor({
  images,
  uploading,
  onUploadingChange,
  onChange,
  onInsertToken,
  onError,
  label = 'Foto Berita (Opsional)',
}: NewsImagesEditorProps) {
  const remainingSlots = Math.max(0, MAX_NEWS_IMAGES - images.length);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const allowed = fileList.slice(0, remainingSlots);
    if (allowed.length === 0) {
      onError(`Maksimal ${MAX_NEWS_IMAGES} foto per berita.`);
      return;
    }

    onError(null);
    onUploadingChange(true);
    try {
      const uploaded: string[] = [];
      for (const file of allowed) {
        const { dataUrl } = await compressImageFile(file, 'hero');
        uploaded.push(dataUrl);
      }
      if (uploaded.length > 0) {
        onChange([...images, ...uploaded]);
      }
      if (fileList.length > remainingSlots) {
        onError(
          `Hanya ${remainingSlots} foto pertama yang ditambahkan (maksimal ${MAX_NEWS_IMAGES} foto per berita).`
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal memproses foto berita.');
    } finally {
      onUploadingChange(false);
    }
  };

  const handleRemove = (targetIndex: number) => {
    const next = images.filter((_, idx) => idx !== targetIndex);
    const map = new Map<number, number | null>();
    images.forEach((_, oldIdx) => {
      if (oldIdx === targetIndex) {
        map.set(oldIdx, null);
      } else if (oldIdx < targetIndex) {
        map.set(oldIdx, oldIdx);
      } else {
        map.set(oldIdx, oldIdx - 1);
      }
    });
    onChange(next, map);
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return;
    const order = images.map((_, i) => i);
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    const next = order.map((oldIdx) => images[oldIdx]);
    const map = new Map<number, number | null>();
    order.forEach((oldIdx, newIdx) => {
      map.set(oldIdx, newIdx);
    });
    onChange(next, map);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          {label}{' '}
          <span className="font-normal text-slate-400">
            ({images.length}/{MAX_NEWS_IMAGES})
          </span>
        </label>
        {remainingSlots > 0 && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {uploading
                ? 'Memproses...'
                : images.length > 0
                  ? 'Tambah Foto'
                  : 'Upload Foto'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={uploading}
              onChange={handleFilesSelected}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {images.length === 0 ? (
        <label className="flex flex-col items-center justify-center gap-1 py-4 px-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 text-center cursor-pointer transition-colors">
          <ImagePlus className="w-5 h-5 text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-700">
            Klik untuk memilih satu atau beberapa foto sekaligus
          </span>
          <span className="text-[11px] text-slate-500">
            Maks. {MAX_NEWS_IMAGES} foto (JPG/PNG/WebP, otomatis dikompres). Foto pertama jadi sampul.
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={uploading}
            onChange={handleFilesSelected}
            className="sr-only"
          />
        </label>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {images.map((src, idx) => {
              const isCover = idx === 0;
              return (
                <div
                  key={`${idx}-${src.slice(-24)}`}
                  className={`rounded-lg border overflow-hidden bg-slate-50 flex flex-col ${
                    isCover ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                  }`}
                >
                  <div className="relative aspect-[16/10] bg-slate-200 overflow-hidden">
                    <img
                      src={src}
                      alt={isCover ? 'Foto utama berita' : `Foto ${idx + 1} berita`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[10px] font-semibold rounded shadow-xs ${
                        isCover
                          ? 'bg-emerald-800 text-white'
                          : 'bg-slate-900/75 text-white'
                      }`}
                    >
                      {isCover ? 'Utama' : `Foto ${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      aria-label={`Hapus foto ${idx + 1}`}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-white/90 hover:bg-red-50 text-slate-600 hover:text-red-700 shadow-xs transition-colors"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="p-1.5 flex items-center justify-between gap-1 bg-white border-t border-slate-100">
                    {isCover ? (
                      <span className="text-[10px] font-medium text-emerald-800 truncate px-0.5">
                        Sampul atas
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onInsertToken(idx + 1)}
                        title={`Sisipkan [FOTO ${idx + 1}] ke posisi kursor di isi berita`}
                        className="px-1.5 py-1 text-[10px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors whitespace-nowrap"
                      >
                        + Sisipkan
                      </button>
                    )}

                    <div className="flex items-center gap-0.5 shrink-0">
                      {!isCover && (
                        <button
                          type="button"
                          onClick={() => handleMove(idx, 0)}
                          title="Jadikan foto utama (sampul)"
                          aria-label={`Jadikan foto ${idx + 1} sebagai sampul`}
                          className="p-1 text-slate-400 hover:text-amber-600 rounded hover:bg-amber-50 transition-colors"
                        >
                          <Star className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, idx - 1)}
                        aria-label={`Geser foto ${idx + 1} ke kiri`}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100 transition-colors"
                      >
                        <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => handleMove(idx, idx + 1)}
                        aria-label={`Geser foto ${idx + 1} ke kanan`}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded hover:bg-slate-100 transition-colors"
                      >
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {images.length > 1 && (
            <p className="text-[11px] text-slate-500">
              Tekan <strong className="font-semibold text-slate-700">+ Sisipkan</strong> pada Foto 2–{images.length} untuk menyelipkannya di tengah paragraf. Foto yang tidak diselipkan akan tampil otomatis sebagai galeri di bawah berita.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
