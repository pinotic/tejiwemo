import {
  CheckCircle2,
  Download,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  LetterRecord,
  LetterSettings,
  LettersWorkspacePayload,
  OverlayPlacement,
} from '../types';
import {
  DEFAULT_KOTA_MALANG_LOGO,
  DEFAULT_RT01_LOGO,
  getTodayIsoDate,
} from '../lib/letterTemplates';

interface LetterSettingsPanelProps {
  settings: LetterSettings;
  letters: LetterRecord[];
  onSaveSettings: (next: LetterSettings) => Promise<void>;
  onRestoreBackup: (payload: LettersWorkspacePayload) => Promise<void>;
}

async function readTransparentPng(file: File, maxDim = 480): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar yang valid (disarankan PNG transparan).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 10 MB.');
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w0 = img.naturalWidth || img.width;
        const h0 = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / w0, maxDim / h0);
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pengolahan gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gambar tidak dapat dibaca.'));
    };
    img.src = objectUrl;
  });
}

function PlacementControls({
  label,
  placement,
  onChange,
}: {
  label: string;
  placement: OverlayPlacement;
  onChange: (next: OverlayPlacement) => void;
}) {
  return (
    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">{label}</span>
        <button
          type="button"
          onClick={() => onChange({ offsetX: 0, offsetY: 0, scale: 100 })}
          className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Reset Posisi</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
        <label className="space-y-1">
          <div className="flex justify-between text-slate-600">
            <span>Geser X</span>
            <span className="font-mono">{placement.offsetX} mm</span>
          </div>
          <input
            type="range"
            min={-50}
            max={50}
            step={1}
            value={placement.offsetX}
            onChange={(e) =>
              onChange({ ...placement, offsetX: Number(e.target.value) })
            }
            className="w-full accent-emerald-800"
          />
        </label>

        <label className="space-y-1">
          <div className="flex justify-between text-slate-600">
            <span>Geser Y</span>
            <span className="font-mono">{placement.offsetY} mm</span>
          </div>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={placement.offsetY}
            onChange={(e) =>
              onChange({ ...placement, offsetY: Number(e.target.value) })
            }
            className="w-full accent-emerald-800"
          />
        </label>

        <label className="space-y-1">
          <div className="flex justify-between text-slate-600">
            <span>Ukuran</span>
            <span className="font-mono">{placement.scale}%</span>
          </div>
          <input
            type="range"
            min={40}
            max={300}
            step={5}
            value={placement.scale}
            onChange={(e) =>
              onChange({ ...placement, scale: Number(e.target.value) })
            }
            className="w-full accent-emerald-800"
          />
        </label>
      </div>
    </div>
  );
}

export function LetterSettingsPanel({
  settings,
  letters,
  onSaveSettings,
  onRestoreBackup,
}: LetterSettingsPanelProps) {
  const [draft, setDraft] = useState<LetterSettings>(settings);
  useEffect(() => {
    setDraft(settings);
  }, [settings]);
  const [selectedYear, setSelectedYear] = useState<string>(
    String(new Date().getFullYear())
  );
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const highestSeqForYear = letters
    .filter((l) => String(l.year) === selectedYear)
    .reduce((max, l) => Math.max(max, l.seqNumber), 0);
  const currentStartForYear = draft.startNumberByYear[selectedYear] ?? 1;
  const nextAutoNumber = Math.max(highestSeqForYear + 1, currentStartForYear);

  const handleUploadAsset = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logoLeft' | 'logoRight' | 'ttdKetua' | 'ttdSekretaris' | 'stamp'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const dataUrl = await readTransparentPng(file, target.startsWith('logo') ? 360 : 440);
      setDraft((prev) => {
        if (target === 'logoLeft') {
          return { ...prev, kop: { ...prev.kop, logoLeftUrl: dataUrl } };
        }
        if (target === 'logoRight') {
          return { ...prev, kop: { ...prev.kop, logoRightUrl: dataUrl } };
        }
        if (target === 'ttdKetua') {
          return { ...prev, ketuaSignatureUrl: dataUrl };
        }
        if (target === 'ttdSekretaris') {
          return { ...prev, sekretarisSignatureUrl: dataUrl };
        }
        return { ...prev, stampImageUrl: dataUrl };
      });
      setFeedback({
        kind: 'ok',
        text: 'Gambar berhasil dimuat. Klik "Simpan Pengaturan" untuk menyimpan permanen.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file gambar.',
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings(draft);
      setFeedback({
        kind: 'ok',
        text: 'Pengaturan Kop Surat, Penomoran, serta TTD & Stempel tersimpan aman.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: draft,
      letters,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cadangan_Surat_RT01_RW05_${getTodayIsoDate()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LettersWorkspacePayload;
      if (!parsed || !Array.isArray(parsed.letters)) {
        throw new Error('Format file cadangan tidak sesuai.');
      }
      await onRestoreBackup(parsed);
      setDraft(parsed.settings || settings);
      setFeedback({
        kind: 'ok',
        text: `Berhasil memulihkan ${parsed.letters.length} arsip surat beserta pengaturan.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memulihkan file cadangan.',
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {feedback && (
        <div
          className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.kind === 'ok' && (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Penomoran Awal per Tahun */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            1. Nomor Urut Awal per Tahun (Buku Surat Manual)
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Satu urutan nomor untuk seluruh jenis surat dan otomatis kembali ke 1 setiap awal tahun. Atur nomor awal jika melanjutkan buku surat manual.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Tahun
            </label>
            <input
              type="number"
              min={2020}
              max={2100}
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Nomor Awal Tahun {selectedYear}
            </label>
            <input
              type="number"
              min={1}
              max={999999}
              value={currentStartForYear}
              onChange={(e) => {
                const n = Math.max(1, Number(e.target.value) || 1);
                setDraft((prev) => ({
                  ...prev,
                  startNumberByYear: {
                    ...prev.startNumberByYear,
                    [selectedYear]: n,
                  },
                }));
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
            />
          </div>
          <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-[11px]">
            <div className="text-slate-500">
              Tertinggi terbit ({selectedYear}):{' '}
              <strong className="text-slate-900">{highestSeqForYear}</strong>
            </div>
            <div className="text-emerald-800 font-semibold">
              Nomor berikutnya: {nextAutoNumber}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Kop Surat & Logo Kiri/Kanan */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            2. Kop Surat &amp; Motto
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Logo kiri dan kanan bersifat opsional. Klik <strong>Kosongkan</strong> jika ingin kop surat tanpa gambar logo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3">
            <div className="w-12 h-12 bg-white border border-slate-200 rounded flex items-center justify-center shrink-0 overflow-hidden">
              {draft.kop.logoLeftUrl ? (
                <img
                  src={draft.kop.logoLeftUrl}
                  alt="Logo Kiri"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-[10px] text-slate-400">Kosong</span>
              )}
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-medium text-slate-800">
                Logo Kiri (Opsional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer">
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  <span>Unggah</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleUploadAsset(e, 'logoLeft')}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      kop: { ...p.kop, logoLeftUrl: DEFAULT_KOTA_MALANG_LOGO },
                    }))
                  }
                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 border border-slate-200 rounded"
                >
                  Bawaan
                </button>
                {draft.kop.logoLeftUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        kop: { ...p.kop, logoLeftUrl: '' },
                      }))
                    }
                    className="px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 border border-red-200 rounded"
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3">
            <div className="w-12 h-12 bg-white border border-slate-200 rounded flex items-center justify-center shrink-0 overflow-hidden">
              {draft.kop.logoRightUrl ? (
                <img
                  src={draft.kop.logoRightUrl}
                  alt="Logo Kanan"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <span className="text-[10px] text-slate-400">Kosong</span>
              )}
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="text-xs font-medium text-slate-800">
                Logo Kanan (Opsional)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer">
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  <span>Unggah</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleUploadAsset(e, 'logoRight')}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      kop: { ...p.kop, logoRightUrl: DEFAULT_RT01_LOGO },
                    }))
                  }
                  className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 border border-slate-200 rounded"
                >
                  Bawaan
                </button>
                {draft.kop.logoRightUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        kop: { ...p.kop, logoRightUrl: '' },
                      }))
                    }
                    className="px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 border border-red-200 rounded"
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Baris Tengah 1
            </label>
            <input
              type="text"
              value={draft.kop.line1}
              onChange={(e) =>
                setDraft((p) => ({ ...p, kop: { ...p.kop, line1: e.target.value } }))
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Baris Tengah 2
            </label>
            <input
              type="text"
              value={draft.kop.line2}
              onChange={(e) =>
                setDraft((p) => ({ ...p, kop: { ...p.kop, line2: e.target.value } }))
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Baris Tengah 3
            </label>
            <input
              type="text"
              value={draft.kop.line3}
              onChange={(e) =>
                setDraft((p) => ({ ...p, kop: { ...p.kop, line3: e.target.value } }))
              }
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Teks Kotak Biru Muda (Motto)
          </label>
          <input
            type="text"
            value={draft.kop.motto}
            onChange={(e) =>
              setDraft((p) => ({ ...p, kop: { ...p.kop, motto: e.target.value } }))
            }
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="kop-bottom-gap-range"
              className="text-xs font-medium text-slate-800"
            >
              Jarak Motto ke Nomor / Judul Surat
            </label>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 rounded text-slate-800">
                {draft.kop.bottomMarginMm ?? 4} mm
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraft((p) => ({
                    ...p,
                    kop: { ...p.kop, bottomMarginMm: 4 },
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Default (4 mm)</span>
              </button>
            </div>
          </div>
          <input
            id="kop-bottom-gap-range"
            type="range"
            min={0}
            max={25}
            step={1}
            value={draft.kop.bottomMarginMm ?? 4}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                kop: { ...p.kop, bottomMarginMm: Number(e.target.value) },
              }))
            }
            className="w-full accent-emerald-800"
          />
          <p className="text-[11px] text-slate-500">
            Mengatur jarak vertikal antara baris motto (atau garis bawah kop) dengan bagian Nomor / Judul surat di pratinjau A4, cetak, dan PDF.
          </p>
        </div>
      </div>

      {/* 3. Pejabat, TTD PNG & Stempel + Pengaturan Posisi */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            3. Nama Pengurus, Tanda Tangan &amp; Stempel (Privat)
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            File tanda tangan dan stempel disimpan di penyimpanan privat pengurus. Mengubah nama di sini tidak mengubah surat lama yang sudah diarsipkan.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Nama Bawaan Ketua RT
            </label>
            <input
              type="text"
              value={draft.ketuaName}
              onChange={(e) => setDraft((p) => ({ ...p, ketuaName: e.target.value }))}
              placeholder="Contoh: Bpk. H. Ahmad Fauzi"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Nama Bawaan Sekretaris
            </label>
            <input
              type="text"
              value={draft.sekretarisName}
              onChange={(e) =>
                setDraft((p) => ({ ...p, sekretarisName: e.target.value }))
              }
              placeholder="Contoh: Ibu Dewi Lestari"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* TTD Ketua */}
          <div className="p-3 border border-slate-200 rounded-lg space-y-2">
            <div className="text-xs font-medium text-slate-800">TTD Ketua RT (PNG)</div>
            <div className="h-16 bg-slate-50 border border-dashed border-slate-300 rounded flex items-center justify-center overflow-hidden">
              {draft.ketuaSignatureUrl ? (
                <img
                  src={draft.ketuaSignatureUrl}
                  alt="TTD Ketua"
                  className="max-h-14 object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400">Belum diunggah</span>
              )}
            </div>
            <div className="flex gap-1.5">
              <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer">
                <Upload className="w-3 h-3" aria-hidden="true" />
                <span>Unggah</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadAsset(e, 'ttdKetua')}
                  className="sr-only"
                />
              </label>
              {draft.ketuaSignatureUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, ketuaSignatureUrl: '' }))}
                  className="px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 border border-red-200 rounded"
                >
                  Hapus
                </button>
              )}
            </div>
          </div>

          {/* TTD Sekretaris */}
          <div className="p-3 border border-slate-200 rounded-lg space-y-2">
            <div className="text-xs font-medium text-slate-800">
              TTD Sekretaris (PNG)
            </div>
            <div className="h-16 bg-slate-50 border border-dashed border-slate-300 rounded flex items-center justify-center overflow-hidden">
              {draft.sekretarisSignatureUrl ? (
                <img
                  src={draft.sekretarisSignatureUrl}
                  alt="TTD Sekretaris"
                  className="max-h-14 object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400">Belum diunggah</span>
              )}
            </div>
            <div className="flex gap-1.5">
              <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer">
                <Upload className="w-3 h-3" aria-hidden="true" />
                <span>Unggah</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadAsset(e, 'ttdSekretaris')}
                  className="sr-only"
                />
              </label>
              {draft.sekretarisSignatureUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({ ...p, sekretarisSignatureUrl: '' }))
                  }
                  className="px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 border border-red-200 rounded"
                >
                  Hapus
                </button>
              )}
            </div>
          </div>

          {/* Stempel */}
          <div className="p-3 border border-slate-200 rounded-lg space-y-2">
            <div className="text-xs font-medium text-slate-800">Stempel RT (PNG)</div>
            <div className="h-16 bg-slate-50 border border-dashed border-slate-300 rounded flex items-center justify-center overflow-hidden">
              {draft.stampImageUrl ? (
                <img
                  src={draft.stampImageUrl}
                  alt="Stempel RT"
                  className="max-h-14 object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400">Belum diunggah</span>
              )}
            </div>
            <div className="flex gap-1.5">
              <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer">
                <Upload className="w-3 h-3" aria-hidden="true" />
                <span>Unggah</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadAsset(e, 'stamp')}
                  className="sr-only"
                />
              </label>
              {draft.stampImageUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, stampImageUrl: '' }))}
                  className="px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 border border-red-200 rounded"
                >
                  Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Mini Preview of TTD & Stempel Position */}
        <div className="p-4 border border-slate-200 rounded-xl bg-white">
          <div className="text-[11px] font-semibold text-slate-500 mb-3 text-center">
            Pratinjau Posisi Tanda Tangan &amp; Stempel
          </div>
          <div className="max-w-md mx-auto grid grid-cols-2 gap-6 relative text-center text-xs text-slate-900 py-2">
            {draft.stampImageUrl && (
              <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center z-10">
                <img
                  src={draft.stampImageUrl}
                  alt="Preview Stempel"
                  style={{
                    transform: `translate(${draft.stampPlacement.offsetX}mm, ${draft.stampPlacement.offsetY}mm) scale(${draft.stampPlacement.scale / 100})`,
                  }}
                  className="w-20 h-20 object-contain opacity-90"
                />
              </div>
            )}
            <div className="flex flex-col items-center">
              <div className="font-bold">Ketua RT</div>
              <div className="h-16 flex items-center justify-center relative">
                {draft.ketuaSignatureUrl && (
                  <img
                    src={draft.ketuaSignatureUrl}
                    alt="Preview TTD Ketua"
                    style={{
                      transform: `translate(${draft.ketuaPlacement.offsetX}mm, ${draft.ketuaPlacement.offsetY}mm) scale(${draft.ketuaPlacement.scale / 100})`,
                    }}
                    className="max-h-14 max-w-[120px] object-contain relative z-20"
                  />
                )}
              </div>
              <div className="font-bold">
                ( {draft.ketuaName.trim() || '..................'} )
              </div>
            </div>
            <div className="flex flex-col items-center">
              <div className="font-bold">Sekretaris</div>
              <div className="h-16 flex items-center justify-center relative">
                {draft.sekretarisSignatureUrl && (
                  <img
                    src={draft.sekretarisSignatureUrl}
                    alt="Preview TTD Sekretaris"
                    style={{
                      transform: `translate(${draft.sekretarisPlacement.offsetX}mm, ${draft.sekretarisPlacement.offsetY}mm) scale(${draft.sekretarisPlacement.scale / 100})`,
                    }}
                    className="max-h-14 max-w-[120px] object-contain relative z-20"
                  />
                )}
              </div>
              <div className="font-bold">
                ( {draft.sekretarisName.trim() || '..................'} )
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <PlacementControls
            label="Posisi & Ukuran TTD Ketua RT"
            placement={draft.ketuaPlacement}
            onChange={(next) => setDraft((p) => ({ ...p, ketuaPlacement: next }))}
          />
          <PlacementControls
            label="Posisi & Ukuran TTD Sekretaris"
            placement={draft.sekretarisPlacement}
            onChange={(next) =>
              setDraft((p) => ({ ...p, sekretarisPlacement: next }))
            }
          />
          <PlacementControls
            label="Posisi & Ukuran Stempel RT"
            placement={draft.stampPlacement}
            onChange={(next) => setDraft((p) => ({ ...p, stampPlacement: next }))}
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </div>

      {/* 4. Cadangkan & Pulihkan Data */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            4. Cadangkan &amp; Pulihkan Data Surat
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Unduh salinan JSON seluruh arsip surat, pengaturan kop, TTD &amp; stempel, atau pulihkan dari file cadangan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cadangkan Data</span>
          </button>

          <button
            type="button"
            disabled={restoring}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{restoring ? 'Memulihkan...' : 'Pulihkan Backup'}</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleRestoreFile}
            className="sr-only"
          />
        </div>
      </div>
    </form>
  );
}
