import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AUDIENCE_PRESETS,
  DEFAULT_KOP_LOGO,
  type InvitationAudience,
  type InvitationDraft,
  applyAudienceToDraft,
  formatIndonesianDayDate,
  generateInvitationPdf,
  getDefaultInvitationDraft,
} from '../lib/invitationPdf';
import type { AgendaItem, RtOfficial, SiteSettings } from '../types';

interface PengurusSuratUndanganPanelProps {
  siteSettings: SiteSettings;
  officials: RtOfficial[];
  agenda: AgendaItem[];
}

const KOP_STORAGE_KEY = 'portal_warga_kop_undangan_v1';

interface SavedKopDefaults {
  kopLine1?: string;
  kopLine2?: string;
  kopLine3?: string;
  kopAddress?: string;
  kopLogoUrl?: string;
  signerTitle?: string;
  signerName?: string;
  signatureImageUrl?: string;
}

function readSavedKopDefaults(): SavedKopDefaults {
  try {
    const raw = localStorage.getItem(KOP_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedKopDefaults;
  } catch {
    return {};
  }
}

function persistKopDefaults(draft: InvitationDraft): void {
  try {
    const payload: SavedKopDefaults = {
      kopLine1: draft.kopLine1,
      kopLine2: draft.kopLine2,
      kopLine3: draft.kopLine3,
      kopAddress: draft.kopAddress,
      kopLogoUrl: draft.kopLogoUrl,
      signerTitle: draft.signerTitle,
      signerName: draft.signerName,
      signatureImageUrl: draft.signatureImageUrl,
    };
    localStorage.setItem(KOP_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

async function readImageKeepingTransparency(
  file: File,
  maxDim = 420
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar yang valid (PNG, JPG, atau WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran gambar maksimal 10 MB.');
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / srcW, maxDim / srcH);
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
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

const LEGACY_DEFAULT_KOP_LOGO =
  '/assets/aistudio/500309821_1300971965363211_2221899409798109426_n__1__55125c15.png';

export function PengurusSuratUndanganPanel({
  siteSettings,
  officials,
  agenda,
}: PengurusSuratUndanganPanelProps) {
  const [draft, setDraft] = useState<InvitationDraft>(() => {
    const base = getDefaultInvitationDraft(siteSettings, officials, 'semua');
    const saved = readSavedKopDefaults();
    const resolvedLogo =
      saved.kopLogoUrl === LEGACY_DEFAULT_KOP_LOGO
        ? DEFAULT_KOP_LOGO
        : (saved.kopLogoUrl ?? base.kopLogoUrl);
    return {
      ...base,
      kopLine1: saved.kopLine1 ?? base.kopLine1,
      kopLine2: saved.kopLine2 ?? base.kopLine2,
      kopLine3: saved.kopLine3 ?? base.kopLine3,
      kopAddress: saved.kopAddress ?? base.kopAddress,
      kopLogoUrl: resolvedLogo,
      signerTitle: saved.signerTitle ?? base.signerTitle,
      signerName: saved.signerName ?? base.signerName,
      signatureImageUrl: saved.signatureImageUrl ?? base.signatureImageUrl,
    };
  });

  const [showKopEditor, setShowKopEditor] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    persistKopDefaults(draft);
  }, [
    draft.kopLine1,
    draft.kopLine2,
    draft.kopLine3,
    draft.kopAddress,
    draft.kopLogoUrl,
    draft.signerTitle,
    draft.signerName,
    draft.signatureImageUrl,
  ]);

  const updateField = <K extends keyof InvitationDraft>(
    key: K,
    value: InvitationDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setFeedback(null);
  };

  const handleSelectAudience = (audience: InvitationAudience) => {
    setDraft((prev) => applyAudienceToDraft(prev, audience, siteSettings));
    setFeedback(null);
  };

  const handleImportAgenda = (agendaId: string) => {
    if (!agendaId) return;
    const item = agenda.find((a) => a.id === agendaId);
    if (!item) return;

    const timeRange =
      item.startTime && item.endTime
        ? `${item.startTime.replace(':', '.')} – ${item.endTime.replace(':', '.')} WIB`
        : item.startTime
          ? `${item.startTime.replace(':', '.')} WIB`
          : draft.eventTime;

    setDraft((prev) => ({
      ...prev,
      subject: `Undangan ${item.title}`,
      eventDayDate: formatIndonesianDayDate(item.date),
      eventTime: timeRange,
      eventPlace: item.location || prev.eventPlace,
      eventTitle: item.title,
    }));
    setFeedback({
      kind: 'ok',
      text: `Data acara diisi dari agenda "${item.title}".`,
    });
  };

  const handleResetTemplate = () => {
    const fresh = getDefaultInvitationDraft(siteSettings, officials, draft.audience);
    setDraft((prev) => ({
      ...fresh,
      kopLine1: prev.kopLine1,
      kopLine2: prev.kopLine2,
      kopLine3: prev.kopLine3,
      kopAddress: prev.kopAddress,
      kopLogoUrl: prev.kopLogoUrl,
      signatureImageUrl: prev.signatureImageUrl,
    }));
    setFeedback({ kind: 'ok', text: 'Isi surat dikembalikan ke template standar.' });
  };

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'signature'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readImageKeepingTransparency(
        file,
        target === 'logo' ? 420 : 480
      );
      if (target === 'logo') {
        updateField('kopLogoUrl', dataUrl);
      } else {
        updateField('signatureImageUrl', dataUrl);
      }
      setFeedback({
        kind: 'ok',
        text:
          target === 'logo'
            ? 'Logo kop surat berhasil diperbarui.'
            : 'Gambar tanda tangan/stempel berhasil ditambahkan.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses gambar.',
      });
    }
  };

  const handleDownloadPdf = async () => {
    setGenerating(true);
    setFeedback(null);
    try {
      const fileName = await generateInvitationPdf(draft);
      setFeedback({
        kind: 'ok',
        text: `PDF "${fileName}" berhasil dibuat dan diunduh.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat file PDF.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const signerDisplay = draft.signerName.trim()
    ? `(${draft.signerName.trim()})`
    : '(…………………………………)';

  return (
    <div className="p-5 sm:p-6 space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Generator Surat Undangan Resmi RT (Format A4 PDF)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilih sasaran warga, isi rincian acara, periksa pratinjau di samping, lalu unduh langsung sebagai PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Isi</span>
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{generating ? 'Membuat PDF...' : 'Unduh PDF'}</span>
          </button>
        </div>
      </div>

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

      {/* 2-Column Split: Form Controls + Live A4 Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Form Inputs */}
        <div className="xl:col-span-6 space-y-5">
          {/* 1. Sasaran Undangan */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                1. Sasaran Penerima Undangan
              </label>
              <span className="text-[11px] text-slate-500">
                Otomatis menyesuaikan sapaan surat
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {AUDIENCE_PRESETS.map((preset) => {
                const active = draft.audience === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectAudience(preset.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                      active
                        ? 'bg-white text-emerald-900 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {agenda.length > 0 && (
              <div className="pt-1">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Ambil cepat detail dari Agenda RT (opsional)
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    handleImportAgenda(e.target.value);
                    e.target.value = '';
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                >
                  <option value="">-- Pilih agenda untuk mengisi waktu &amp; tempat --</option>
                  {agenda.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.date} · {item.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 2. Kop Surat (Collapsible) */}
          <div className="border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setShowKopEditor((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 hover:text-emerald-900"
            >
              <span>2. Kop Surat &amp; Logo (tersimpan otomatis)</span>
              {showKopEditor ? (
                <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
              )}
            </button>

            {showKopEditor && (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Baris 1 (Kota/Pemda)
                    </label>
                    <input
                      type="text"
                      value={draft.kopLine1}
                      onChange={(e) => updateField('kopLine1', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Baris 2 (Kecamatan &amp; Kelurahan)
                    </label>
                    <input
                      type="text"
                      value={draft.kopLine2}
                      onChange={(e) => updateField('kopLine2', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Baris 3 (Judul RT / RW)
                    </label>
                    <input
                      type="text"
                      value={draft.kopLine3}
                      onChange={(e) => updateField('kopLine3', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Alamat Sekretariat
                    </label>
                    <input
                      type="text"
                      value={draft.kopAddress}
                      onChange={(e) => updateField('kopAddress', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {draft.kopLogoUrl && (
                    <img
                      src={draft.kopLogoUrl}
                      alt="Logo kop surat"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-contain border border-slate-200 rounded bg-white p-0.5"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ganti Logo Kop</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUploadImage(e, 'logo')}
                      className="sr-only"
                    />
                  </label>
                  {draft.kopLogoUrl !== DEFAULT_KOP_LOGO && (
                    <button
                      type="button"
                      onClick={() => updateField('kopLogoUrl', DEFAULT_KOP_LOGO)}
                      className="px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-lg"
                    >
                      Logo Default
                    </button>
                  )}
                  {draft.kopLogoUrl && (
                    <button
                      type="button"
                      onClick={() => updateField('kopLogoUrl', '')}
                      className="px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50 border border-red-200 rounded-lg"
                    >
                      Tanpa Logo
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. Nomor, Perihal & Tujuan */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              3. Nomor Surat &amp; Tujuan
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nomor Surat
                </label>
                <input
                  type="text"
                  value={draft.letterNumber}
                  onChange={(e) => updateField('letterNumber', e.target.value)}
                  placeholder="014/RT.01/RW.05/XI/2026"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Lampiran
                </label>
                <input
                  type="text"
                  value={draft.attachment}
                  onChange={(e) => updateField('attachment', e.target.value)}
                  placeholder="-"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Perihal
              </label>
              <input
                type="text"
                value={draft.subject}
                onChange={(e) => updateField('subject', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kepada Yth. (Baris 1)
                </label>
                <input
                  type="text"
                  value={draft.recipientLine1}
                  onChange={(e) => updateField('recipientLine1', e.target.value)}
                  placeholder="Ibu-Ibu Warga RT 01 RW 05"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Wilayah Tujuan (Baris 2)
                </label>
                <input
                  type="text"
                  value={draft.recipientLine2}
                  onChange={(e) => updateField('recipientLine2', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>
          </div>

          {/* 4. Rincian Acara */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              4. Rincian Pelaksanaan Acara
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Hari / Tanggal
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:text-emerald-950 cursor-pointer">
                    <CalendarDays className="w-3 h-3" aria-hidden="true" />
                    <span>Pilih Tanggal</span>
                    <input
                      type="date"
                      onChange={(e) => {
                        if (e.target.value) {
                          updateField(
                            'eventDayDate',
                            formatIndonesianDayDate(e.target.value)
                          );
                        }
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={draft.eventDayDate}
                  onChange={(e) => updateField('eventDayDate', e.target.value)}
                  placeholder="Sabtu, 17 Oktober 2026"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Waktu
                </label>
                <input
                  type="text"
                  value={draft.eventTime}
                  onChange={(e) => updateField('eventTime', e.target.value)}
                  placeholder="19.30 WIB (Ba'da Isya')"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tempat
                </label>
                <input
                  type="text"
                  value={draft.eventPlace}
                  onChange={(e) => updateField('eventPlace', e.target.value)}
                  placeholder="Balai RT 01 / Rumah Bapak Yusrizal"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tuan Rumah (kosongkan jika tidak perlu)
                </label>
                <input
                  type="text"
                  value={draft.eventHost}
                  onChange={(e) => updateField('eventHost', e.target.value)}
                  placeholder="Opsional, misal: Bapak Yusrizal"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Acara
              </label>
              <input
                type="text"
                value={draft.eventTitle}
                onChange={(e) => updateField('eventTitle', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>
          </div>

          {/* 5. Isi & Penutup */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              5. Kalimat Pembuka &amp; Penutup
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Salam Pembuka
                </label>
                <input
                  type="text"
                  value={draft.greeting}
                  onChange={(e) => updateField('greeting', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Salam Penutup
                </label>
                <input
                  type="text"
                  value={draft.closingGreeting}
                  onChange={(e) => updateField('closingGreeting', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Paragraf Pembuka
              </label>
              <textarea
                rows={3}
                value={draft.openingParagraph}
                onChange={(e) => updateField('openingParagraph', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Paragraf Imbauan Kehadiran
              </label>
              <textarea
                rows={2}
                value={draft.closingParagraph1}
                onChange={(e) => updateField('closingParagraph1', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Paragraf Penutup
              </label>
              <textarea
                rows={2}
                value={draft.closingParagraph2}
                onChange={(e) => updateField('closingParagraph2', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
              />
            </div>
          </div>

          {/* 6. Pengesahan / Tanda Tangan */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              6. Tanggal Surat &amp; Penanda Tangan
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Kota &amp; Tanggal Surat
                </label>
                <input
                  type="text"
                  value={draft.letterCityDate}
                  onChange={(e) => updateField('letterCityDate', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jabatan Penanda Tangan
                </label>
                <input
                  type="text"
                  value={draft.signerTitle}
                  onChange={(e) => updateField('signerTitle', e.target.value)}
                  placeholder="Ketua RT 01 / RW 05"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nama (kosong = titik-titik)
                </label>
                <input
                  type="text"
                  value={draft.signerName}
                  onChange={(e) => updateField('signerName', e.target.value)}
                  placeholder="Misal: Bpk. Yusrizal"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {draft.signatureImageUrl
                    ? 'Ganti Tanda Tangan / Stempel'
                    : 'Upload Tanda Tangan / Stempel (Opsional)'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadImage(e, 'signature')}
                  className="sr-only"
                />
              </label>
              {draft.signatureImageUrl && (
                <button
                  type="button"
                  onClick={() => updateField('signatureImageUrl', '')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50 border border-red-200 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hapus TTD</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Live A4 Paper Preview */}
        <div className="xl:col-span-6 xl:sticky xl:top-20 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              Pratinjau Surat Undangan (A4)
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              Sasaran:{' '}
              {AUDIENCE_PRESETS.find((p) => p.id === draft.audience)?.label || 'Warga'}
            </span>
          </div>

          <div className="bg-slate-100 border border-slate-200 rounded-xl p-3 sm:p-5 overflow-x-auto">
            <div className="mx-auto w-full max-w-[595px] min-h-[780px] px-7 py-8 sm:px-10 sm:py-9 bg-white border border-slate-300 shadow-sm text-slate-950 font-serif text-[12.5px] leading-[1.45]">
              {/* Kop Surat */}
              <div className="flex items-center gap-3 pb-2.5 border-b-[3px] border-double border-slate-950">
                {draft.kopLogoUrl && (
                  <img
                    src={draft.kopLogoUrl}
                    alt="Logo Kop"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-contain shrink-0"
                  />
                )}
                <div className="flex-1 text-center leading-tight">
                  {draft.kopLine1.trim() && (
                    <div className="text-[13px] font-bold tracking-wide">
                      {draft.kopLine1}
                    </div>
                  )}
                  {draft.kopLine2.trim() && (
                    <div className="text-[12.5px] font-bold">
                      {draft.kopLine2}
                    </div>
                  )}
                  {draft.kopLine3.trim() && (
                    <div className="text-[16px] font-bold mt-0.5">
                      {draft.kopLine3}
                    </div>
                  )}
                  {draft.kopAddress.trim() && (
                    <div className="text-[10.5px] italic text-slate-700 mt-0.5">
                      {draft.kopAddress}
                    </div>
                  )}
                </div>
              </div>

              {/* Nomor / Lampiran / Perihal */}
              <div className="mt-5 space-y-0.5">
                <div className="grid grid-cols-[72px_10px_1fr]">
                  <span>Nomor</span>
                  <span>:</span>
                  <span>{draft.letterNumber || '-'}</span>
                </div>
                <div className="grid grid-cols-[72px_10px_1fr]">
                  <span>Lampiran</span>
                  <span>:</span>
                  <span>{draft.attachment || '-'}</span>
                </div>
                <div className="grid grid-cols-[72px_10px_1fr]">
                  <span>Perihal</span>
                  <span>:</span>
                  <span className="font-bold">{draft.subject || '-'}</span>
                </div>
              </div>

              {/* Kepada Yth. */}
              <div className="mt-4 leading-snug">
                <div>Kepada Yth.</div>
                {draft.recipientLine1.trim() && <div>{draft.recipientLine1}</div>}
                {draft.recipientLine2.trim() && <div>{draft.recipientLine2}</div>}
                <div>di –</div>
                <div className="pl-5 underline underline-offset-2">
                  {draft.recipientPlace || 'Tempat'}
                </div>
              </div>

              {/* Salam & Pembuka */}
              {draft.greeting.trim() && (
                <div className="mt-4 italic">{draft.greeting}</div>
              )}
              {draft.openingParagraph.trim() && (
                <p className="mt-2.5 text-justify">{draft.openingParagraph}</p>
              )}

              {/* Detail Acara */}
              <div className="mt-3 pl-6 space-y-0.5">
                <div className="grid grid-cols-[92px_10px_1fr]">
                  <span>Hari/Tanggal</span>
                  <span>:</span>
                  <span>{draft.eventDayDate}</span>
                </div>
                <div className="grid grid-cols-[92px_10px_1fr]">
                  <span>Waktu</span>
                  <span>:</span>
                  <span>{draft.eventTime}</span>
                </div>
                <div className="grid grid-cols-[92px_10px_1fr]">
                  <span>Tempat</span>
                  <span>:</span>
                  <span>{draft.eventPlace}</span>
                </div>
                {draft.eventHost.trim() && (
                  <div className="grid grid-cols-[92px_10px_1fr]">
                    <span>Tuan Rumah</span>
                    <span>:</span>
                    <span>{draft.eventHost}</span>
                  </div>
                )}
                <div className="grid grid-cols-[92px_10px_1fr]">
                  <span>Acara</span>
                  <span>:</span>
                  <span className="font-bold">{draft.eventTitle}</span>
                </div>
              </div>

              {/* Penutup */}
              {draft.closingParagraph1.trim() && (
                <p className="mt-3.5 text-justify">{draft.closingParagraph1}</p>
              )}
              {draft.closingParagraph2.trim() && (
                <p className="mt-2.5 text-justify">{draft.closingParagraph2}</p>
              )}
              {draft.closingGreeting.trim() && (
                <div className="mt-3 italic">{draft.closingGreeting}</div>
              )}

              {/* Tanda Tangan */}
              <div className="mt-8 flex justify-end">
                <div className="w-[210px] text-center">
                  <div>{draft.letterCityDate}</div>
                  <div>{draft.signerTitle}</div>
                  <div className="h-16 flex items-center justify-center my-1">
                    {draft.signatureImageUrl && (
                      <img
                        src={draft.signatureImageUrl}
                        alt="Tanda tangan"
                        referrerPolicy="no-referrer"
                        className="max-h-14 max-w-[140px] object-contain"
                      />
                    )}
                  </div>
                  <div className="font-bold">{signerDisplay}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
