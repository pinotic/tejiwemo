import {
  Archive,
  ArrowDown,
  ArrowUp,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { authFetch } from '../lib/auth';
import { generateOfficialLetterPdf } from '../lib/letterPdf';
import {
  buildPengurusSkPreset,
  createDefaultLetterFormData,
  createDefaultLetterSettings,
  exportLettersToCsv,
  formatIndonesianDayDate,
  formatLetterDateId,
  formatLetterNumber,
  generateDefaultBodyBlocks,
  getDiktumLabel,
  getIndonesianDayName,
  getLetterTypeLabel,
  hasCommonApplicantBlock,
  LETTER_TYPE_DEFS,
  sanitizeDigits16,
  validateLetterForm,
} from '../lib/letterTemplates';
import type {
  AgendaItem,
  DivisionInfo,
  LetterCode,
  LetterFormData,
  LetterRecord,
  LetterSettings,
  LettersWorkspacePayload,
  LetterTextBlocks,
  RtOfficial,
} from '../types';
import { LetterA4Preview } from './LetterA4Preview';
import { LetterSettingsPanel } from './LetterSettingsPanel';

interface PengurusSuratOtomatisPanelProps {
  officials: RtOfficial[];
  divisions?: DivisionInfo[];
  agenda: AgendaItem[];
}

const DEFAULT_BIDANG_SIGNERS = [
  'Bid. Pembangunan & Kawasan Lingkungan',
  'Bid. Ketertiban & Ketentraman Masyarakat',
  'Bid. Sosial Kemasyarakatan & Keagamaan',
  'Bid. Teknologi Informasi & Komunikasi',
  'Bid. Kepemudaan & Seni Budaya',
];

type WorkspaceTab = 'buat' | 'arsip' | 'pengaturan';

function DigitBadge({ value }: { value: string }) {
  const len = value.replace(/\D/g, '').length;
  const ok = len === 16;
  return (
    <span
      className={`text-[10px] font-mono tabular-nums ${
        ok ? 'text-emerald-700 font-semibold' : 'text-amber-700'
      }`}
    >
      {len}/16 digit
    </span>
  );
}

export function PengurusSuratOtomatisPanel({
  officials,
  divisions = [],
  agenda,
}: PengurusSuratOtomatisPanelProps) {
  const [tab, setTab] = useState<WorkspaceTab>('buat');
  const [mobilePane, setMobilePane] = useState<'form' | 'preview'>('form');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<LetterSettings>(createDefaultLetterSettings);
  const [letters, setLetters] = useState<LetterRecord[]>([]);

  const [formData, setFormData] = useState<LetterFormData>(() =>
    createDefaultLetterFormData('SK-KTP', createDefaultLetterSettings(), officials)
  );
  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [lastSavedRecord, setLastSavedRecord] = useState<LetterRecord | null>(null);
  const [showTextEditor, setShowTextEditor] = useState(false);
  const [customRightSignerMode, setCustomRightSignerMode] = useState(false);

  const [saving, setSaving] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Archive filters & modals
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCode, setFilterCode] = useState<'all' | LetterCode>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'cancelled'>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [viewingRecord, setViewingRecord] = useState<LetterRecord | null>(null);
  const [cancellingTarget, setCancellingTarget] = useState<LetterRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingBusy, setCancellingBusy] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<LetterRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Print target (draft or specific archived record)
  const [printTarget, setPrintTarget] = useState<{
    data: LetterFormData;
    seqNumber: number | null;
    letterNumberOverride?: string;
    kopOverride?: LetterRecord['kopSnapshot'];
    regionTagOverride?: string;
    cityNameOverride?: string;
    status?: LetterRecord['status'];
  } | null>(null);

const LETTERS_STORE_SQL = `-- Jalankan di Dashboard Supabase -> SQL Editor -> New query
create table if not exists public.rt_letters_store (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.rt_letters_store enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.rt_letters_store to service_role;`;

  const [sqlCopied, setSqlCopied] = useState(false);

  const fetchWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await authFetch('/api/letters/workspace');
      const data = (await res.json()) as Partial<LettersWorkspacePayload> & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat ruang kerja surat pengurus.');
      }
      const nextSettings = data.settings || createDefaultLetterSettings();
      setSettings(nextSettings);
      setLetters(Array.isArray(data.letters) ? data.letters : []);
      setFormData((prev) => ({
        ...prev,
        ketuaName: prev.ketuaName || nextSettings.ketuaName,
        sekretarisName: prev.sekretarisName || nextSettings.sekretarisName,
      }));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat ruang kerja surat.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  // Print cleanup on afterprint
  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-letter');
      setPrintTarget(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-letter');
    };
  }, []);

  const triggerPrint = (target: NonNullable<typeof printTarget>) => {
    setPrintTarget(target);
    document.body.classList.add('printing-letter');
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const editingRecord = useMemo(
    () => (editingLetterId ? letters.find((l) => l.id === editingLetterId) || null : null),
    [editingLetterId, letters]
  );

  const activeLetterNumberOverride = useMemo(() => {
    if (editingRecord) {
      return formatLetterNumber(
        editingRecord.seqNumber,
        formData.code,
        formData.letterDate,
        editingRecord.regionTagSnapshot || settings.regionTag
      );
    }
    return lastSavedRecord?.letterNumber;
  }, [editingRecord, formData.code, formData.letterDate, settings.regionTag, lastSavedRecord]);

  // Predicted next number ONLY for informational display; not committed until Simpan!
  const predictedNextNumberText = useMemo(() => {
    if (editingRecord && activeLetterNumberOverride) return activeLetterNumberOverride;
    if (lastSavedRecord && !editingLetterId) {
      return lastSavedRecord.letterNumber;
    }
    const yearStr = (formData.letterDate || '').slice(0, 4) || String(new Date().getFullYear());
    const yearNum = Number(yearStr);
    const maxSeq = letters
      .filter((l) => l.year === yearNum)
      .reduce((m, l) => Math.max(m, l.seqNumber), 0);
    const startSeq = settings.startNumberByYear[yearStr] ?? 1;
    const est = Math.max(maxSeq + 1, startSeq);
    return `${formatLetterNumber(null, formData.code, formData.letterDate, settings.regionTag)} (perkiraan urut: ${est})`;
  }, [
    editingRecord,
    activeLetterNumberOverride,
    lastSavedRecord,
    editingLetterId,
    formData.code,
    formData.letterDate,
    letters,
    settings,
  ]);

  const handleSelectLetterType = (nextCode: LetterCode) => {
    if (nextCode === formData.code) return;
    if (!editingLetterId) {
      setLastSavedRecord(null);
    }
    setFeedback(null);
    setShowTextEditor(false);
    setFormData((prev) => {
      if (prev.code === nextCode) return prev;
      const base: LetterFormData = editingLetterId
        ? {
            ...prev,
            code: nextCode,
            isCustomText: false,
            customTextBlocks: undefined,
          }
        : {
            ...createDefaultLetterFormData(nextCode, settings, officials),
            letterDate: prev.letterDate,
            signatureMode: prev.signatureMode,
            ketuaName: prev.ketuaName || settings.ketuaName,
            sekretarisName: prev.sekretarisName || settings.sekretarisName,
            sekretarisTitle: prev.sekretarisTitle || 'Sekretaris',
            applicant: prev.applicant,
            purpose: prev.purpose,
          };

      // Bawa isian umum saat berganti kategori PMB <-> UND agar tidak perlu mengetik ulang
      if (prev.code === 'PMB' && nextCode === 'UND') {
        const undDefaults = createDefaultLetterFormData('UND', settings, officials);
        const subject = prev.pmbSubject.trim();
        const recipient = prev.pmbRecipient.trim();
        return {
          ...base,
          undSubject:
            subject && (!base.undSubject.trim() || base.undSubject === undDefaults.undSubject)
              ? subject
              : base.undSubject,
          undEvent:
            subject && (!base.undEvent.trim() || base.undEvent === undDefaults.undEvent)
              ? subject
              : base.undEvent,
          undRecipient: recipient || base.undRecipient,
          undDayDate: base.undDayDate || formatIndonesianDayDate(prev.letterDate),
        };
      }

      if (prev.code === 'UND' && nextCode === 'PMB') {
        const subject = prev.undSubject.trim();
        const recipient = prev.undRecipient.trim();
        const autoBody = [
          prev.undEvent ? `Acara : ${prev.undEvent}` : '',
          prev.undDayDate ? `Hari, Tanggal : ${prev.undDayDate}` : '',
          prev.undTime ? `Jam : ${prev.undTime} WIB` : '',
          prev.undPlace ? `Tempat : ${prev.undPlace}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        return {
          ...base,
          pmbSubject: base.pmbSubject.trim() ? base.pmbSubject : subject,
          pmbRecipient: recipient || base.pmbRecipient,
          pmbBody: base.pmbBody.trim() ? base.pmbBody : autoBody,
        };
      }

      return base;
    });
  };

  const handleResetToNewDraft = (code: LetterCode = formData.code) => {
    setEditingLetterId(null);
    setLastSavedRecord(null);
    setShowTextEditor(false);
    setCustomRightSignerMode(false);
    setFeedback(null);
    setFormData(createDefaultLetterFormData(code, settings, officials));
  };

  const handleImportAgenda = (agendaId: string) => {
    const item = agenda.find((a) => a.id === agendaId);
    if (!item) return;
    const timeStr =
      item.startTime && item.endTime
        ? `${item.startTime.replace(':', '.')} – ${item.endTime.replace(':', '.')}`
        : item.startTime
          ? item.startTime.replace(':', '.')
          : formData.undTime;
    setLastSavedRecord(null);
    setFormData((prev) => ({
      ...prev,
      undSubject: item.title,
      undDayDate: formatIndonesianDayDate(item.date),
      undTime: timeStr,
      undPlace: item.location || prev.undPlace,
      undEvent: item.title,
      isCustomText: false,
      customTextBlocks: undefined,
    }));
    setFeedback({
      kind: 'ok',
      text: `Detail undangan diisi dari agenda "${item.title}".`,
    });
  };

  const activeTextBlocks: LetterTextBlocks = useMemo(() => {
    if (formData.isCustomText && formData.customTextBlocks) {
      return formData.customTextBlocks;
    }
    return generateDefaultBodyBlocks(formData);
  }, [formData]);

  const handleEditCustomText = (patch: Partial<LetterTextBlocks>) => {
    setLastSavedRecord(null);
    setFormData((prev) => {
      const base =
        prev.isCustomText && prev.customTextBlocks
          ? prev.customTextBlocks
          : generateDefaultBodyBlocks(prev);
      return {
        ...prev,
        isCustomText: true,
        customTextBlocks: {
          ...base,
          ...patch,
        },
      };
    });
  };

  const handleRestoreOriginalText = () => {
    setLastSavedRecord(null);
    setFormData((prev) => ({
      ...prev,
      isCustomText: false,
      customTextBlocks: undefined,
    }));
    setFeedback({
      kind: 'ok',
      text: 'Isi teks surat dikembalikan ke templat asli.',
    });
  };

  const handleSaveLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const errors = validateLetterForm(formData);
    if (errors.length > 0) {
      setFeedback({ kind: 'err', text: errors[0] });
      return;
    }

    setSaving(true);
    try {
      const url = editingLetterId ? `/api/letters/${editingLetterId}` : '/api/letters';
      const method = editingLetterId ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formData }),
      });
      const data = (await res.json()) as { letter?: LetterRecord; error?: string };
      if (!res.ok || !data.letter) {
        throw new Error(data.error || 'Gagal menyimpan surat.');
      }

      const saved = data.letter;
      if (editingLetterId) {
        setLetters((prev) => prev.map((l) => (l.id === saved.id ? saved : l)));
        setLastSavedRecord(saved);
        setFeedback({
          kind: 'ok',
          text: `Perubahan surat berhasil disimpan dengan nomor "${saved.letterNumber}".`,
        });
      } else {
        setLetters((prev) => [saved, ...prev]);
        setLastSavedRecord(saved);
        setEditingLetterId(saved.id);
        setFeedback({
          kind: 'ok',
          text: `Surat tersimpan dengan nomor resmi: ${saved.letterNumber}`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan surat.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadDraftPdf = async () => {
    setDownloadingPdf(true);
    setFeedback(null);
    try {
      const targetSeq = editingRecord?.seqNumber ?? lastSavedRecord?.seqNumber ?? null;
      const targetNum = activeLetterNumberOverride;
      const fileName = await generateOfficialLetterPdf({
        data: formData,
        settings,
        kopSnapshot: editingRecord?.kopSnapshot || settings.kop,
        seqNumber: targetSeq,
        letterNumberOverride: targetNum,
        regionTag: editingRecord?.regionTagSnapshot || settings.regionTag,
        cityName: editingRecord?.cityNameSnapshot || settings.cityName,
      });
      setFeedback({
        kind: 'ok',
        text: `PDF "${fileName}" berhasil diunduh.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat file PDF.',
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveSettings = async (next: LetterSettings) => {
    const res = await authFetch('/api/letters/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: next }),
    });
    const data = (await res.json()) as { settings?: LetterSettings; error?: string };
    if (!res.ok || !data.settings) {
      throw new Error(data.error || 'Gagal menyimpan pengaturan surat.');
    }
    setSettings(data.settings);
    if (!editingLetterId && !lastSavedRecord) {
      setFormData((prev) => ({
        ...prev,
        ketuaName: data.settings!.ketuaName || prev.ketuaName,
        sekretarisName: data.settings!.sekretarisName || prev.sekretarisName,
      }));
    }
  };

  const handleRestoreBackup = async (payload: LettersWorkspacePayload) => {
    const res = await authFetch('/api/letters/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as Partial<LettersWorkspacePayload> & {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memulihkan data.');
    }
    if (data.settings) setSettings(data.settings);
    if (Array.isArray(data.letters)) setLetters(data.letters);
  };

  const rightSignerOptions = useMemo(() => {
    const map = new Map<string, string>(); // lower-key -> display title
    const addOption = (rawTitle: string) => {
      const cleaned = rawTitle.trim();
      if (!cleaned) return;
      if (/^ketua\s*rt$/i.test(cleaned) || /^ketua$/i.test(cleaned)) return;
      const key = cleaned.toLowerCase();
      if (!map.has(key)) map.set(key, cleaned);
    };

    addOption('Sekretaris');
    addOption('Wakil Ketua RT');
    addOption('Bendahara');

    if (divisions.length > 0) {
      divisions.forEach((d) => addOption(d.name));
    } else {
      DEFAULT_BIDANG_SIGNERS.forEach(addOption);
    }

    addOption('Ketua PKK');
    officials.forEach((o) => addOption(o.position));

    return Array.from(map.values());
  }, [divisions, officials]);

  const currentRightTitle = (formData.sekretarisTitle || 'Sekretaris').trim() || 'Sekretaris';
  const isRightTitleInPresets = rightSignerOptions.some(
    (opt) => opt.toLowerCase() === currentRightTitle.toLowerCase()
  );

  const resolveDefaultNameForRightTitle = (title: string): string | null => {
    const lower = title.trim().toLowerCase();
    if (lower === 'sekretaris') {
      return (
        settings.sekretarisName ||
        officials.find((o) => /sekretaris/i.test(o.position))?.name ||
        ''
      );
    }
    const divMatch = divisions.find(
      (d) =>
        d.name.trim().toLowerCase() === lower ||
        d.shortName.trim().toLowerCase() === lower
    );
    if (divMatch?.coordinator?.trim()) return divMatch.coordinator.trim();

    const officialMatch = officials.find(
      (o) => o.position.trim().toLowerCase() === lower
    );
    if (officialMatch?.name?.trim()) return officialMatch.name.trim();

    return null;
  };

  const handleLoadEditFromArchive = (record: LetterRecord) => {
    setEditingLetterId(record.id);
    setLastSavedRecord(record);
    const cloned = JSON.parse(JSON.stringify(record.formData)) as LetterFormData;
    setFormData(cloned);
    setShowTextEditor(Boolean(cloned.isCustomText));
    const loadedTitle = (cloned.sekretarisTitle || 'Sekretaris').trim() || 'Sekretaris';
    setCustomRightSignerMode(
      !rightSignerOptions.some((opt) => opt.toLowerCase() === loadedTitle.toLowerCase())
    );
    setTab('buat');
    setMobilePane('form');
    setFeedback({
      kind: 'ok',
      text: `Mengedit arsip surat nomor ${record.letterNumber}. Kategori dan isi surat dapat disesuaikan.`,
    });
  };

  const handleDuplicateFromArchive = (record: LetterRecord) => {
    setEditingLetterId(null);
    setLastSavedRecord(null);
    const cloned = JSON.parse(JSON.stringify(record.formData)) as LetterFormData;
    setFormData(cloned);
    setShowTextEditor(Boolean(cloned.isCustomText));
    const loadedTitle = (cloned.sekretarisTitle || 'Sekretaris').trim() || 'Sekretaris';
    setCustomRightSignerMode(
      !rightSignerOptions.some((opt) => opt.toLowerCase() === loadedTitle.toLowerCase())
    );
    setTab('buat');
    setMobilePane('form');
    setFeedback({
      kind: 'ok',
      text: `Surat "${record.letterNumber}" diduplikat sebagai konsep baru. Nomor baru akan terbit saat disimpan.`,
    });
  };

  const handleConfirmCancel = async () => {
    if (!cancellingTarget) return;
    setCancellingBusy(true);
    try {
      const res = await authFetch(`/api/letters/${cancellingTarget.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason }),
      });
      const data = (await res.json()) as { letter?: LetterRecord; error?: string };
      if (!res.ok || !data.letter) {
        throw new Error(data.error || 'Gagal membatalkan surat.');
      }
      setLetters((prev) =>
        prev.map((l) => (l.id === data.letter!.id ? data.letter! : l))
      );
      if (editingLetterId === data.letter.id) {
        setEditingLetterId(null);
        setLastSavedRecord(data.letter);
      }
      setCancellingTarget(null);
      setCancelReason('');
      setFeedback({
        kind: 'ok',
        text: `Surat nomor ${data.letter.letterNumber} ditandai Dibatalkan. Nomornya tetap dicatat dan tidak dipakai ulang.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membatalkan surat.',
      });
    } finally {
      setCancellingBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      const res = await authFetch(`/api/letters/${deletingTarget.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as {
        deletedId?: string;
        letterNumber?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus surat dari arsip.');
      }
      const deletedId = deletingTarget.id;
      const deletedNumber = data.letterNumber || deletingTarget.letterNumber;
      setLetters((prev) => prev.filter((l) => l.id !== deletedId));
      if (editingLetterId === deletedId) {
        setEditingLetterId(null);
        setLastSavedRecord(null);
      } else if (lastSavedRecord?.id === deletedId) {
        setLastSavedRecord(null);
      }
      if (viewingRecord?.id === deletedId) {
        setViewingRecord(null);
      }
      setDeletingTarget(null);
      setFeedback({
        kind: 'ok',
        text: `Surat nomor "${deletedNumber}" berhasil dihapus permanen dari arsip.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus surat dari arsip.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  const availableYears = useMemo(() => {
    const set = new Set<number>(letters.map((l) => l.year));
    return Array.from(set).sort((a, b) => b - a);
  }, [letters]);

  const filteredLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters.filter((l) => {
      if (filterCode !== 'all' && l.code !== filterCode) return false;
      if (filterStatus !== 'all' && l.status !== filterStatus) return false;
      if (filterYear !== 'all' && String(l.year) !== filterYear) return false;
      if (
        q &&
        !l.letterNumber.toLowerCase().includes(q) &&
        !l.applicantSummary.toLowerCase().includes(q) &&
        !(l.primaryNik || '').includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [letters, searchQuery, filterCode, filterStatus, filterYear]);

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Memuat Generator Surat Otomatis &amp; arsip pengurus...
      </div>
    );
  }

  if (loadError) {
    const isMissingTable = loadError.includes('rt_letters_store');
    return (
      <div className="p-5 sm:p-6 space-y-4">
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 space-y-1.5">
          <div className="font-semibold text-sm">
            {isMissingTable
              ? 'Setup Awal Tabel Surat di Supabase Diperlukan (1 Kali Saja)'
              : 'Gagal Memuat Generator Surat'}
          </div>
          <p>{loadError}</p>
        </div>

        {isMissingTable && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">
                Langkah cepat mengaktifkan Generator Surat:
              </p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>
                  Klik tombol <strong>Salin Skrip SQL</strong> di bawah ini.
                </li>
                <li>
                  Buka <strong>Dashboard Supabase &rarr; SQL Editor &rarr; New query</strong>, tempel skrip tersebut, lalu klik <strong>Run</strong>.
                </li>
                <li>
                  Kembali ke halaman ini dan klik <strong>Cek Ulang Koneksi</strong>.
                </li>
              </ol>
            </div>

            <div className="relative">
              <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
                {LETTERS_STORE_SQL}
              </pre>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(LETTERS_STORE_SQL);
                    setSqlCopied(true);
                    setTimeout(() => setSqlCopied(false), 2500);
                  } catch {
                    setSqlCopied(false);
                  }
                }}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
              >
                {sqlCopied ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Skrip SQL Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Salin Skrip SQL</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={fetchWorkspace}
          className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
        >
          {isMissingTable ? 'Cek Ulang Koneksi' : 'Coba Muat Ulang'}
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5">
      {/* Hidden dedicated print root for clean A4 printing */}
      {printTarget && (
        <LetterA4Preview
          forPrintRoot
          data={printTarget.data}
          settings={settings}
          kopOverride={printTarget.kopOverride}
          seqNumber={printTarget.seqNumber}
          letterNumberOverride={printTarget.letterNumberOverride}
          regionTagOverride={printTarget.regionTagOverride}
          cityNameOverride={printTarget.cityNameOverride}
          status={printTarget.status}
        />
      )}

      {/* Header & Top Navigation Tabs */}
      <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Generator Surat Otomatis · RT.01 / RW.05 Dinoyo
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Nomor surat otomatis per tahun, pratinjau A4 langsung, tanda tangan ganda &amp; stempel privat, serta arsip CSV/PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit">
          <button
            type="button"
            onClick={() => setTab('buat')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'buat'
                ? 'bg-white text-emerald-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{editingLetterId ? 'Edit Surat' : 'Buat Surat'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('arsip')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'arsip'
                ? 'bg-white text-emerald-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Arsip ({letters.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('pengaturan')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'pengaturan'
                ? 'bg-white text-emerald-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pengaturan Kop &amp; TTD</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`no-print p-3 text-xs rounded-lg border flex items-center justify-between gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.kind === 'ok' && (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5"
            aria-label="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: BUAT / EDIT SURAT */}
      {tab === 'buat' && (
        <div className="space-y-4">
          {/* Edit / Issued Banner */}
          {(editingRecord || lastSavedRecord) && (
            <div className="no-print p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-emerald-900">
                  {editingRecord
                    ? `Mode Edit Arsip · Nomor: ${activeLetterNumberOverride || editingRecord.letterNumber}${
                        activeLetterNumberOverride &&
                        activeLetterNumberOverride !== editingRecord.letterNumber
                          ? ` (sebelumnya: ${editingRecord.letterNumber})`
                          : ''
                      }`
                    : `Tersimpan · Nomor Resmi: ${lastSavedRecord?.letterNumber}`}
                </span>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  {editingRecord
                    ? 'Anda dapat mengganti kategori/kode surat, tanggal, atau isinya dengan nomor urut tetap.'
                    : 'Anda dapat mencetak, mengunduh PDF, atau membuat surat baru.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleResetToNewDraft(formData.code)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buat Surat Baru</span>
              </button>
            </div>
          )}

          {/* Mobile Form / Preview Toggle */}
          <div className="no-print xl:hidden grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setMobilePane('form')}
              className={`py-2 text-xs font-semibold rounded-md ${
                mobilePane === 'form'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              1. Isi Formulir
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              className={`py-2 text-xs font-semibold rounded-md ${
                mobilePane === 'preview'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              2. Pratinjau A4 &amp; Cetak
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT: FORMULIR */}
            <form
              onSubmit={handleSaveLetter}
              className={`no-print xl:col-span-6 space-y-5 ${
                mobilePane === 'preview' ? 'hidden xl:block' : ''
              }`}
            >
              {/* 1. Pilih Jenis Surat */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-900">
                    1. Pilih Jenis / Kategori Nomor Surat
                  </label>
                  <span className="text-[11px] font-mono text-slate-500">
                    {formData.code}
                  </span>
                </div>

                <select
                  value={formData.code}
                  onChange={(e) => handleSelectLetterType(e.target.value as LetterCode)}
                  className="w-full px-3 py-2.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-800"
                >
                  {LETTER_TYPE_DEFS.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.code} — {t.label}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {LETTER_TYPE_DEFS.map((t) => {
                    const active = formData.code === t.code;
                    return (
                      <button
                        key={t.code}
                        type="button"
                        onClick={() => handleSelectLetterType(t.code)}
                        className={`px-2.5 py-2 text-left rounded-lg border text-[11px] transition-colors ${
                          active
                            ? 'bg-emerald-800 text-white border-emerald-800 font-semibold'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="font-mono text-[10px] opacity-80">{t.code}</div>
                        <div className="truncate">{t.shortLabel}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Tanggal Surat (Menentukan Bulan &amp; Tahun Nomor)
                    </label>
                    <input
                      type="date"
                      required
                      value={formData.letterDate}
                      onChange={(e) => {
                        setLastSavedRecord(null);
                        setFormData((p) => ({ ...p, letterDate: e.target.value }));
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-700 mb-1">
                      Format Nomor Surat
                    </div>
                    <div className="px-3 py-2 text-[11px] font-mono bg-white border border-slate-200 rounded-lg text-slate-700 truncate">
                      {predictedNextNumberText}
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Data Pemohon Bersama (SK-KTP, SK-KK, SK-DOM, SK-USAHA, SK-TM, SK-SKCK) */}
              {hasCommonApplicantBlock(formData.code) && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-900">
                    2. Data Pemohon (Warga)
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Nama Lengkap *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.applicant.fullName}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          applicant: { ...p.applicant, fullName: e.target.value },
                        }))
                      }
                      placeholder="Sesuai KTP"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-slate-700">
                          NIK (16 Digit) *
                        </label>
                        <DigitBadge value={formData.applicant.nik} />
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={16}
                        required
                        value={formData.applicant.nik}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: {
                              ...p.applicant,
                              nik: sanitizeDigits16(e.target.value),
                            },
                          }))
                        }
                        placeholder="3573xxxxxxxxxxxx"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-slate-700">
                          No. KK (16 Digit) *
                        </label>
                        <DigitBadge value={formData.applicant.noKk} />
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={16}
                        required
                        value={formData.applicant.noKk}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: {
                              ...p.applicant,
                              noKk: sanitizeDigits16(e.target.value),
                            },
                          }))
                        }
                        placeholder="3573xxxxxxxxxxxx"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Tempat / Tanggal Lahir *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.applicant.birthPlaceDate}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: { ...p.applicant, birthPlaceDate: e.target.value },
                          }))
                        }
                        placeholder="Malang, 12 Mei 1988"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Jenis Kelamin
                      </label>
                      <select
                        value={formData.applicant.gender}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: {
                              ...p.applicant,
                              gender: e.target.value as 'Laki-laki' | 'Perempuan',
                            },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="Laki-laki">Laki-laki</option>
                        <option value="Perempuan">Perempuan</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Agama
                      </label>
                      <select
                        value={formData.applicant.religion}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: { ...p.applicant, religion: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu', 'Lainnya'].map(
                          (ag) => (
                            <option key={ag} value={ag}>
                              {ag}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Status Perkawinan
                      </label>
                      <select
                        value={formData.applicant.maritalStatus}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: { ...p.applicant, maritalStatus: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {['Belum Kawin', 'Kawin', 'Cerai Hidup', 'Cerai Mati'].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Pekerjaan *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.applicant.occupation}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: { ...p.applicant, occupation: e.target.value },
                          }))
                        }
                        placeholder="Wiraswasta / Karyawan Swasta"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Kewarganegaraan
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.applicant.nationality}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            applicant: { ...p.applicant, nationality: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Alamat Saat Ini / Domisili *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.applicant.address}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          applicant: { ...p.applicant, address: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* 3. Kolom Khusus Per Jenis Surat */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900">
                  {hasCommonApplicantBlock(formData.code)
                    ? `3. Keterangan Khusus ${formData.code}`
                    : `2. Rincian Isi ${formData.code}`}
                </div>

                {/* SK-KTP */}
                {formData.code === 'SK-KTP' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Jenis Permohonan KTP
                    </label>
                    <select
                      value={formData.ktpRequestType}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          ktpRequestType: e.target.value as LetterFormData['ktpRequestType'],
                        }))
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {['Baru', 'Perpanjangan data', 'Hilang', 'Rusak', 'Perubahan data'].map(
                        (opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                )}

                {/* SK-KK */}
                {formData.code === 'SK-KK' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Jenis Permohonan KK
                        </label>
                        <select
                          value={formData.kkRequestType}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              kkRequestType: e.target.value as LetterFormData['kkRequestType'],
                            }))
                          }
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                        >
                          {[
                            'KK Baru',
                            'Tambah Anggota',
                            'Kurang Anggota',
                            'Perubahan Data',
                            'Hilang',
                            'Rusak',
                          ].map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Keterangan
                        </label>
                        <input
                          type="text"
                          value={formData.kkNotes}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, kkNotes: e.target.value }))
                          }
                          placeholder="Penambahan anak baru lahir / pindah masuk"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Daftar Anggota Keluarga
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              kkMembers: [
                                ...p.kkMembers,
                                {
                                  id: `kk-${Date.now()}`,
                                  name: '',
                                  nik: '',
                                  relation: 'Anak',
                                },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Anggota</span>
                        </button>
                      </div>

                      {formData.kkMembers.map((m, idx) => (
                        <div
                          key={m.id}
                          className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Anggota #{idx + 1}</span>
                            {formData.kkMembers.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({
                                    ...p,
                                    kkMembers: p.kkMembers.filter((x) => x.id !== m.id),
                                  }))
                                }
                                className="text-red-700 hover:underline inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              placeholder="Nama lengkap"
                              value={m.name}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  kkMembers: p.kkMembers.map((x) =>
                                    x.id === m.id ? { ...x, name: e.target.value } : x
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                            <div>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={16}
                                placeholder="NIK (16 digit)"
                                value={m.nik}
                                onChange={(e) =>
                                  setFormData((p) => ({
                                    ...p,
                                    kkMembers: p.kkMembers.map((x) =>
                                      x.id === m.id
                                        ? { ...x, nik: sanitizeDigits16(e.target.value) }
                                        : x
                                    ),
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded"
                              />
                              <DigitBadge value={m.nik} />
                            </div>
                            <input
                              type="text"
                              placeholder="Hubungan (Istri/Anak)"
                              value={m.relation}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  kkMembers: p.kkMembers.map((x) =>
                                    x.id === m.id
                                      ? { ...x, relation: e.target.value }
                                      : x
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* SK-DOM */}
                {formData.code === 'SK-DOM' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Alamat Asal (Sesuai KTP) *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.domOriginAddress}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, domOriginAddress: e.target.value }))
                        }
                        placeholder="Contoh: Jl. Soekarno Hatta No. 10, Kab. Sidoarjo"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tinggal Sejak *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.domSince}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, domSince: e.target.value }))
                          }
                          placeholder="Bulan Januari 2024"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Keperluan *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.purpose}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, purpose: e.target.value }))
                          }
                          placeholder="Pendaftaran sekolah / administrasi bank"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SK-USAHA */}
                {formData.code === 'SK-USAHA' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nama Usaha *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.businessName}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, businessName: e.target.value }))
                          }
                          placeholder="Warung Sembako Berkah"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Jenis / Bidang Usaha *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.businessType}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, businessType: e.target.value }))
                          }
                          placeholder="Perdagangan / Kuliner / Jasa"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Alamat Usaha *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.businessAddress}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, businessAddress: e.target.value }))
                        }
                        placeholder="Jl. MT Haryono Gg. 1 No. 5, Dinoyo"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tahun Berdiri *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.businessYear}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, businessYear: e.target.value }))
                          }
                          placeholder="2022"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Keperluan *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.purpose}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, purpose: e.target.value }))
                          }
                          placeholder="Pengajuan KUR / NIB UMKM"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SK-TM */}
                {formData.code === 'SK-TM' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Penghasilan per Bulan (Rp) *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          value={formData.monthlyIncome}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              monthlyIncome: e.target.value.replace(/\D/g, ''),
                            }))
                          }
                          placeholder="1500000"
                          className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Jumlah Tanggungan (Orang) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={formData.dependentsCount}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, dependentsCount: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Keperluan *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.purpose}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, purpose: e.target.value }))
                        }
                        placeholder="Pengajuan KIP Kuliah / Keringanan Biaya RS"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nama Penerima Manfaat (Opsional)
                        </label>
                        <input
                          type="text"
                          value={formData.beneficiaryName}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, beneficiaryName: e.target.value }))
                          }
                          placeholder="Kosongkan jika untuk pemohon sendiri"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Hubungan (Opsional)
                        </label>
                        <input
                          type="text"
                          value={formData.beneficiaryRelation}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              beneficiaryRelation: e.target.value,
                            }))
                          }
                          placeholder="Anak Kandung"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SK-SKCK */}
                {formData.code === 'SK-SKCK' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Keperluan Pengurusan SKCK *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.purpose}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, purpose: e.target.value }))
                      }
                      placeholder="Melamar pekerjaan / Pendaftaran CPNS"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                )}

                {/* SK-AHLI */}
                {formData.code === 'SK-AHLI' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nama Almarhum / Almarhumah *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.ahliDeceasedName}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, ahliDeceasedName: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-medium text-slate-700">
                            NIK Almarhum (16 Digit) *
                          </label>
                          <DigitBadge value={formData.ahliDeceasedNik} />
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={16}
                          required
                          value={formData.ahliDeceasedNik}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              ahliDeceasedNik: sanitizeDigits16(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Alamat Semasa Hidup *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.ahliDeceasedAddress}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            ahliDeceasedAddress: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tanggal Meninggal *
                        </label>
                        <input
                          type="date"
                          required
                          value={formData.ahliDeathDate}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, ahliDeathDate: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tempat Meninggal *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.ahliDeathPlace}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, ahliDeathPlace: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    {/* Tabel Ahli Waris */}
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Daftar Ahli Waris
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              heirs: [
                                ...p.heirs,
                                {
                                  id: `heir-${Date.now()}`,
                                  name: '',
                                  nik: '',
                                  age: '',
                                  relation: 'Anak Kandung',
                                },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Ahli Waris</span>
                        </button>
                      </div>

                      {formData.heirs.map((h, idx) => (
                        <div
                          key={h.id}
                          className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Ahli Waris #{idx + 1}</span>
                            {formData.heirs.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({
                                    ...p,
                                    heirs: p.heirs.filter((x) => x.id !== h.id),
                                  }))
                                }
                                className="text-red-700 hover:underline inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Nama lengkap"
                              value={h.name}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  heirs: p.heirs.map((x) =>
                                    x.id === h.id ? { ...x, name: e.target.value } : x
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                            <div>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={16}
                                placeholder="NIK (16 digit)"
                                value={h.nik}
                                onChange={(e) =>
                                  setFormData((p) => ({
                                    ...p,
                                    heirs: p.heirs.map((x) =>
                                      x.id === h.id
                                        ? { ...x, nik: sanitizeDigits16(e.target.value) }
                                        : x
                                    ),
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded"
                              />
                              <DigitBadge value={h.nik} />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Umur (misal: 34)"
                              value={h.age}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  heirs: p.heirs.map((x) =>
                                    x.id === h.id ? { ...x, age: e.target.value } : x
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                            <input
                              type="text"
                              placeholder="Hubungan (Istri/Suami/Anak)"
                              value={h.relation}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  heirs: p.heirs.map((x) =>
                                    x.id === h.id ? { ...x, relation: e.target.value } : x
                                  ),
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Keperluan *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.purpose}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, purpose: e.target.value }))
                        }
                        placeholder="Pengurusan rekening bank / balik nama sertifikat"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nama Saksi I *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.witness1Name}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, witness1Name: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Nama Saksi II *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.witness2Name}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, witness2Name: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SK-KEL */}
                {formData.code === 'SK-KEL' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({ ...p, kelSubType: 'kelahiran' }))
                        }
                        className={`py-2 text-xs font-semibold rounded-md ${
                          formData.kelSubType === 'kelahiran'
                            ? 'bg-white text-emerald-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Keterangan Kelahiran
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({ ...p, kelSubType: 'kematian' }))
                        }
                        className={`py-2 text-xs font-semibold rounded-md ${
                          formData.kelSubType === 'kematian'
                            ? 'bg-white text-emerald-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Keterangan Kematian
                      </button>
                    </div>

                    {formData.kelSubType === 'kelahiran' ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Anak *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.childName}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, childName: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Jenis Kelamin
                            </label>
                            <select
                              value={formData.childGender}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  childGender: e.target.value as 'laki-laki' | 'perempuan',
                                }))
                              }
                              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                            >
                              <option value="laki-laki">Laki-laki</option>
                              <option value="perempuan">Perempuan</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Tanggal Lahir
                            </label>
                            <input
                              type="date"
                              value={formData.birthDate}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  birthDate: e.target.value,
                                  birthDay: getIndonesianDayName(e.target.value) || p.birthDay,
                                }))
                              }
                              className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Hari
                            </label>
                            <input
                              type="text"
                              value={formData.birthDay}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, birthDay: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Jam (WIB)
                            </label>
                            <input
                              type="text"
                              value={formData.birthTime}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, birthTime: e.target.value }))
                              }
                              placeholder="08.30"
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Anak ke-
                            </label>
                            <input
                              type="text"
                              value={formData.childOrder}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, childOrder: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Tempat Lahir
                          </label>
                          <input
                            type="text"
                            value={formData.birthPlace}
                            onChange={(e) =>
                              setFormData((p) => ({ ...p, birthPlace: e.target.value }))
                            }
                            placeholder="RS Universitas Brawijaya, Malang"
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Ayah *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.fatherName}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, fatherName: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-medium text-slate-700">
                                NIK Ayah (16 Digit) *
                              </label>
                              <DigitBadge value={formData.fatherNik} />
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={16}
                              required
                              value={formData.fatherNik}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  fatherNik: sanitizeDigits16(e.target.value),
                                }))
                              }
                              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Ibu *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.motherName}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, motherName: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-medium text-slate-700">
                                NIK Ibu (16 Digit) *
                              </label>
                              <DigitBadge value={formData.motherNik} />
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={16}
                              required
                              value={formData.motherNik}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  motherNik: sanitizeDigits16(e.target.value),
                                }))
                              }
                              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Alamat Orang Tua *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.birthAddress}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, birthAddress: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Pelapor *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.birthReporterName}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  birthReporterName: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Almarhum / Almarhumah *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathDeceasedName}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathDeceasedName: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Umur (Tahun) *
                            </label>
                            <input
                              type="number"
                              min={0}
                              required
                              value={formData.deathDeceasedAge}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathDeceasedAge: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-medium text-slate-700">
                                NIK (16 Digit) *
                              </label>
                              <DigitBadge value={formData.deathDeceasedNik} />
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={16}
                              required
                              value={formData.deathDeceasedNik}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathDeceasedNik: sanitizeDigits16(e.target.value),
                                }))
                              }
                              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Alamat *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathAddress}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, deathAddress: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Tgl Meninggal
                            </label>
                            <input
                              type="date"
                              value={formData.deathDate}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathDate: e.target.value,
                                  deathDay: getIndonesianDayName(e.target.value) || p.deathDay,
                                }))
                              }
                              className="w-full px-2 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Hari
                            </label>
                            <input
                              type="text"
                              value={formData.deathDay}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, deathDay: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Jam (WIB)
                            </label>
                            <input
                              type="text"
                              value={formData.deathTime}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, deathTime: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Tempat Meninggal *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathPlace}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, deathPlace: e.target.value }))
                              }
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Penyebab *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathCause}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, deathCause: e.target.value }))
                              }
                              placeholder="Sakit / Usia Lanjut"
                              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Tempat Pemakaman *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.burialPlace}
                              onChange={(e) =>
                                setFormData((p) => ({ ...p, burialPlace: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Nama Pelapor *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathReporterName}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathReporterName: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Hubungan Pelapor *
                            </label>
                            <input
                              type="text"
                              required
                              value={formData.deathReporterRelation}
                              onChange={(e) =>
                                setFormData((p) => ({
                                  ...p,
                                  deathReporterRelation: e.target.value,
                                }))
                              }
                              placeholder="Anak / Istri"
                              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* UND */}
                {formData.code === 'UND' && (
                  <div className="space-y-3">
                    {agenda.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Isi Cepat dari Agenda RT (Opsional)
                        </label>
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) handleImportAgenda(e.target.value);
                            e.target.value = '';
                          }}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          <option value="">-- Pilih agenda untuk mengisi rincian --</option>
                          {agenda.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.date} · {a.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Perihal *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.undSubject}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undSubject: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Penerima *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.undRecipient}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undRecipient: e.target.value }))
                          }
                          placeholder="Warga RT.01 RW.05"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-medium text-slate-700">
                            Hari / Tanggal *
                          </label>
                          <input
                            type="date"
                            aria-label="Pilih tanggal acara"
                            onChange={(e) => {
                              if (e.target.value) {
                                setFormData((p) => ({
                                  ...p,
                                  undDayDate: formatIndonesianDayDate(e.target.value),
                                }));
                              }
                            }}
                            className="text-[10px] text-emerald-800"
                          />
                        </div>
                        <input
                          type="text"
                          required
                          value={formData.undDayDate}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undDayDate: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Jam (tanpa tulisan WIB)
                        </label>
                        <input
                          type="text"
                          value={formData.undTime}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undTime: e.target.value }))
                          }
                          placeholder="19.30"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tuan Rumah
                        </label>
                        <input
                          type="text"
                          value={formData.undHost}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undHost: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tempat *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.undPlace}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, undPlace: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Acara *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.undEvent}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, undEvent: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.undIncludePaperlessNote}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              undIncludePaperlessNote: e.target.checked,
                            }))
                          }
                          className="accent-emerald-800"
                        />
                        <span>Sertakan catatan bawaan di bawah surat</span>
                      </label>
                      {formData.undIncludePaperlessNote && (
                        <input
                          type="text"
                          value={formData.undPaperlessNote}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              undPaperlessNote: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* PMB */}
                {formData.code === 'PMB' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Perihal Pengumuman *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.pmbSubject}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, pmbSubject: e.target.value }))
                          }
                          placeholder="Jadwal Kerja Bakti & Fogging Lingkungan"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Penerima *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.pmbRecipient}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, pmbRecipient: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <label className="block text-[11px] font-medium text-slate-700">
                          Isi Pengumuman *
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => {
                              const sample = [
                                'Bidang : BID. PEMBANGUNAN & KAWASAN LINGKUNGAN',
                                'Nama Kegiatan : Kerja Bakti Warga',
                                'Hari, Tanggal : Minggu, 20 Desember 2026',
                                'Jam : 07.00 - Selesai',
                              ].join('\n');
                              const cur = p.pmbBody.trimEnd();
                              return {
                                ...p,
                                pmbBody: cur ? `${cur}\n\n${sample}` : sample,
                              };
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Sisipkan Rincian Rata (:)</span>
                        </button>
                      </div>
                      <textarea
                        rows={5}
                        required
                        value={formData.pmbBody}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, pmbBody: e.target.value }))
                        }
                        placeholder={
                          'Tuliskan isi pemberitahuan secara lengkap...\nAtau tulis daftar berbaris seperti:\nBidang : ...\nNama Kegiatan : ...\nHari, Tanggal : ...'
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 leading-relaxed">
                        Tips: Jika menuliskan 2 baris atau lebih berformat{' '}
                        <span className="font-mono text-slate-700">Label : Isi</span>, posisi{' '}
                        <span className="font-semibold">tanda titik dua (:)</span> otomatis diratakan
                        lurus &amp; proporsional di pratinjau surat maupun PDF.
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Tanggal Berlaku (Opsional)
                      </label>
                      <input
                        type="date"
                        value={formData.pmbEffectiveDate}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, pmbEffectiveDate: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {/* SK-KEP */}
                {formData.code === 'SK-KEP' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          const preset = buildPengurusSkPreset(
                            formData.skMasaBakti,
                            formData.skPerda,
                            formData.skTanggalBerlaku
                          );
                          setFormData((p) => ({ ...p, ...preset }));
                        }}
                        className={`py-2 text-xs font-semibold rounded-md ${
                          formData.skTemplate === 'pengurus'
                            ? 'bg-white text-emerald-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Templat Pengurus RT
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((p) => ({
                            ...p,
                            skTemplate: 'umum',
                            skTentang: '',
                            skMenimbang: [''],
                            skMengingat: [''],
                            skDiktum: [{ id: `dik-${Date.now()}`, text: '' }],
                            skLampiranMembers: [
                              { id: `lamp-${Date.now()}`, jabatan: '', nama: '' },
                            ],
                          }))
                        }
                        className={`py-2 text-xs font-semibold rounded-md ${
                          formData.skTemplate === 'umum'
                            ? 'bg-white text-emerald-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Templat Umum (Kosong)
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Tentang *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.skTentang}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, skTentang: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Masa Bakti
                        </label>
                        <input
                          type="text"
                          value={formData.skMasaBakti}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, skMasaBakti: e.target.value }))
                          }
                          placeholder="2026 – 2029"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tanggal Berlaku
                        </label>
                        <input
                          type="date"
                          value={formData.skTanggalBerlaku}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, skTanggalBerlaku: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tanggal Musyawarah
                        </label>
                        <input
                          type="date"
                          value={formData.skTanggalMusyawarah}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              skTanggalMusyawarah: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tempat Musyawarah
                        </label>
                        <input
                          type="text"
                          value={formData.skTempatMusyawarah}
                          onChange={(e) =>
                            setFormData((p) => ({
                              ...p,
                              skTempatMusyawarah: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    {formData.skTemplate === 'pengurus' && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Peraturan Daerah tentang RT/RW (mengisi Mengingat poin 2)
                        </label>
                        <input
                          type="text"
                          value={formData.skPerda}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormData((p) => {
                              const nextMengingat = [...p.skMengingat];
                              if (nextMengingat.length >= 2) {
                                nextMengingat[1] = val;
                              }
                              return {
                                ...p,
                                skPerda: val,
                                skMengingat: nextMengingat,
                              };
                            });
                          }}
                          placeholder="Peraturan Wali Kota / Daerah Kota Malang tentang RT dan RW"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    )}

                    {/* Daftar Menimbang (a, b, c) */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800">
                          Menimbang (a, b, c...)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              skMenimbang: [...p.skMenimbang, ''],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah</span>
                        </button>
                      </div>
                      {formData.skMenimbang.map((item, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <span className="pt-2 text-xs font-mono text-slate-500 w-5">
                            {String.fromCharCode(97 + idx)}.
                          </span>
                          <textarea
                            rows={2}
                            value={item}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                skMenimbang: p.skMenimbang.map((v, i) =>
                                  i === idx ? e.target.value : v
                                ),
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skMenimbang];
                                  [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                  return { ...p, skMenimbang: arr };
                                })
                              }
                              aria-label="Naikkan poin"
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === formData.skMenimbang.length - 1}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skMenimbang];
                                  [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                                  return { ...p, skMenimbang: arr };
                                })
                              }
                              aria-label="Turunkan poin"
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            {formData.skMenimbang.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({
                                    ...p,
                                    skMenimbang: p.skMenimbang.filter((_, i) => i !== idx),
                                  }))
                                }
                                aria-label="Hapus poin"
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Daftar Mengingat (1, 2, 3) */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800">
                          Mengingat (1, 2, 3...)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              skMengingat: [...p.skMengingat, ''],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah</span>
                        </button>
                      </div>
                      {formData.skMengingat.map((item, idx) => (
                        <div key={idx} className="flex items-start gap-1.5">
                          <span className="pt-2 text-xs font-mono text-slate-500 w-5">
                            {idx + 1}.
                          </span>
                          <textarea
                            rows={2}
                            value={item}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                skMengingat: p.skMengingat.map((v, i) =>
                                  i === idx ? e.target.value : v
                                ),
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skMengingat];
                                  [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                  return { ...p, skMengingat: arr };
                                })
                              }
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === formData.skMengingat.length - 1}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skMengingat];
                                  [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                                  return { ...p, skMengingat: arr };
                                })
                              }
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            {formData.skMengingat.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({
                                    ...p,
                                    skMengingat: p.skMengingat.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Daftar Diktum */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-800">
                          Diktum Menetapkan (KESATU, KEDUA...)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((p) => ({
                              ...p,
                              skDiktum: [
                                ...p.skDiktum,
                                { id: `dik-${Date.now()}`, text: '' },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah</span>
                        </button>
                      </div>
                      {formData.skDiktum.map((d, idx) => (
                        <div key={d.id} className="flex items-start gap-1.5">
                          <span className="pt-2 text-[10px] font-bold text-slate-600 w-16 shrink-0">
                            {getDiktumLabel(idx)}
                          </span>
                          <textarea
                            rows={2}
                            value={d.text}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                skDiktum: p.skDiktum.map((x) =>
                                  x.id === d.id ? { ...x, text: e.target.value } : x
                                ),
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skDiktum];
                                  [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                  return { ...p, skDiktum: arr };
                                })
                              }
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === formData.skDiktum.length - 1}
                              onClick={() =>
                                setFormData((p) => {
                                  const arr = [...p.skDiktum];
                                  [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                                  return { ...p, skDiktum: arr };
                                })
                              }
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            {formData.skDiktum.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData((p) => ({
                                    ...p,
                                    skDiktum: p.skDiktum.filter((x) => x.id !== d.id),
                                  }))
                                }
                                className="p-1 text-red-600 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Lampiran Susunan Pengurus */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-800">
                          Lampiran Susunan (Halaman 2)
                        </span>
                        <div className="flex items-center gap-1.5">
                          {officials.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  skLampiranMembers: officials.map((o, i) => ({
                                    id: `lamp-off-${i}-${Date.now()}`,
                                    jabatan: o.position,
                                    nama: o.name,
                                  })),
                                }))
                              }
                              className="px-2 py-1 text-[10px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                            >
                              Isi dari Jajaran Web
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                skLampiranMembers: [
                                  ...p.skLampiranMembers,
                                  { id: `lamp-${Date.now()}`, jabatan: '', nama: '' },
                                ],
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Tambah Baris</span>
                          </button>
                        </div>
                      </div>

                      {formData.skLampiranMembers.map((row, idx) => (
                        <div key={row.id} className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono text-slate-400 w-5">
                            {idx + 1}.
                          </span>
                          <input
                            type="text"
                            placeholder="Jabatan"
                            value={row.jabatan}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                skLampiranMembers: p.skLampiranMembers.map((r) =>
                                  r.id === row.id ? { ...r, jabatan: e.target.value } : r
                                ),
                              }))
                            }
                            className="w-1/2 px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                          />
                          <input
                            type="text"
                            placeholder="Nama Pejabat"
                            value={row.nama}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                skLampiranMembers: p.skLampiranMembers.map((r) =>
                                  r.id === row.id ? { ...r, nama: e.target.value } : r
                                ),
                              }))
                            }
                            className="w-1/2 px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                          />
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setFormData((p) => {
                                const arr = [...p.skLampiranMembers];
                                [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                return { ...p, skLampiranMembers: arr };
                              })
                            }
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === formData.skLampiranMembers.length - 1}
                            onClick={() =>
                              setFormData((p) => {
                                const arr = [...p.skLampiranMembers];
                                [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                                return { ...p, skLampiranMembers: arr };
                              })
                            }
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          {formData.skLampiranMembers.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  skLampiranMembers: p.skLampiranMembers.filter(
                                    (r) => r.id !== row.id
                                  ),
                                }))
                              }
                              className="p-1 text-red-600 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Edit Teks Isi Surat Langsung */}
              {formData.code !== 'SK-KEP' && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTextEditor((v) => !v)}
                      className="text-xs font-semibold text-slate-900 hover:text-emerald-800 inline-flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {showTextEditor
                          ? 'Tutup Editor Teks Manual'
                          : 'Edit Teks Isi Surat Sebelum Disimpan (Opsional)'}
                      </span>
                    </button>

                    {formData.isCustomText && (
                      <button
                        type="button"
                        onClick={handleRestoreOriginalText}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Kembalikan ke teks asli</span>
                      </button>
                    )}
                  </div>

                  {showTextEditor && (
                    <div className="space-y-3 pt-1">
                      <p className="text-[11px] text-slate-500">
                        Gunakan <code>**teks**</code> untuk huruf tebal,{' '}
                        <code>*teks*</code> untuk huruf miring, dan format berbaris{' '}
                        <code>Label : Isi</code> (minimal 2 baris berurutan) agar tanda{' '}
                        <code>:</code> otomatis rata lurus.
                      </p>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Paragraf Pembuka
                        </label>
                        <textarea
                          rows={2}
                          value={activeTextBlocks.openingText}
                          onChange={(e) =>
                            handleEditCustomText({ openingText: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>

                      {activeTextBlocks.bodyParagraphs.length > 0 && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Paragraf Isi
                          </label>
                          <textarea
                            rows={4}
                            value={activeTextBlocks.bodyParagraphs.join('\n\n')}
                            onChange={(e) =>
                              handleEditCustomText({
                                bodyParagraphs: e.target.value
                                  .split(/\n{2,}/)
                                  .map((x) => x.trim()),
                              })
                            }
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Paragraf Penutup
                        </label>
                        <textarea
                          rows={2}
                          value={activeTextBlocks.closingText}
                          onChange={(e) =>
                            handleEditCustomText({ closingText: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. Penanda Tangan & Mode Tanda Tangan */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900">
                  Penanda Tangan &amp; Opsi Tanda Tangan / Stempel
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Kiri: Ketua RT (tetap) */}
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-800">
                        Penanda Tangan Kiri
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-900 rounded">
                        Ketua RT (Tetap)
                      </span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Nama Ketua RT (untuk surat ini)
                      </label>
                      <input
                        type="text"
                        value={formData.ketuaName}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, ketuaName: e.target.value }))
                        }
                        placeholder="Bisa diubah per surat"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Kanan: Sekretaris atau Bidang lainnya */}
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                        Jabatan / Bidang Penanda Tangan Kanan
                      </label>
                      <select
                        value={
                          customRightSignerMode || !isRightTitleInPresets
                            ? '__custom__'
                            : rightSignerOptions.find(
                                (o) => o.toLowerCase() === currentRightTitle.toLowerCase()
                              ) || 'Sekretaris'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__custom__') {
                            setCustomRightSignerMode(true);
                            setFormData((p) => ({
                              ...p,
                              sekretarisTitle:
                                p.sekretarisTitle && p.sekretarisTitle !== 'Sekretaris'
                                  ? p.sekretarisTitle
                                  : '',
                            }));
                            return;
                          }
                          setCustomRightSignerMode(false);
                          const suggestedName = resolveDefaultNameForRightTitle(val);
                          setFormData((p) => ({
                            ...p,
                            sekretarisTitle: val,
                            sekretarisName:
                              suggestedName !== null ? suggestedName : p.sekretarisName,
                          }));
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {rightSignerOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        <option value="__custom__">+ Tulis Jabatan / Bidang Sendiri...</option>
                      </select>
                    </div>

                    {(customRightSignerMode || !isRightTitleInPresets) && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Tulis Nama Jabatan / Bidang *
                        </label>
                        <input
                          type="text"
                          value={formData.sekretarisTitle ?? ''}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, sekretarisTitle: e.target.value }))
                          }
                          placeholder="Contoh: Bid. Pembangunan / Ketua Panitia"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Nama {currentRightTitle} (untuk surat ini)
                      </label>
                      <input
                        type="text"
                        value={formData.sekretarisName}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, sekretarisName: e.target.value }))
                        }
                        placeholder="Isi nama penanda tangan kanan"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {formData.signatureMode === 'digital' &&
                  currentRightTitle.toLowerCase() !== 'sekretaris' && (
                    <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                      Penanda tangan kanan dipilih sebagai{' '}
                      <span className="font-semibold">{currentRightTitle}</span> (bukan
                      Sekretaris), sehingga ruang TTD kanan otomatis dibiarkan kosong agar
                      ditandatangani langsung oleh bidang terkait.
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <label
                    className={`p-3 rounded-lg border text-xs cursor-pointer flex items-start gap-2 ${
                      formData.signatureMode === 'manual'
                        ? 'bg-emerald-50 border-emerald-700 text-emerald-950 font-medium'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sigMode"
                      checked={formData.signatureMode === 'manual'}
                      onChange={() =>
                        setFormData((p) => ({ ...p, signatureMode: 'manual' }))
                      }
                      className="mt-0.5 accent-emerald-800"
                    />
                    <div>
                      <div>(b) Kosongkan (Bawaan)</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        Ruang tanda tangan basah dan cap manual
                      </div>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-lg border text-xs cursor-pointer flex items-start gap-2 ${
                      formData.signatureMode === 'digital'
                        ? 'bg-emerald-50 border-emerald-700 text-emerald-950 font-medium'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sigMode"
                      checked={formData.signatureMode === 'digital'}
                      onChange={() =>
                        setFormData((p) => ({ ...p, signatureMode: 'digital' }))
                      }
                      className="mt-0.5 accent-emerald-800"
                    />
                    <div>
                      <div>(a) Tampilkan TTD &amp; Stempel</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        Tempel gambar TTD &amp; stempel PNG dari Pengaturan
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMobilePane('preview')}
                  className="xl:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Lihat Pratinjau</span>
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : editingLetterId
                        ? 'Simpan Perubahan'
                        : 'Simpan & Terbitkan Nomor'}
                  </span>
                </button>
              </div>
            </form>

            {/* RIGHT: LIVE A4 PREVIEW */}
            <div
              className={`no-print xl:col-span-6 xl:sticky xl:top-20 space-y-3 ${
                mobilePane === 'form' ? 'hidden xl:block' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">
                    Pratinjau Langsung (A4 · Margin 2 cm)
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {activeLetterNumberOverride ||
                      'Belum disimpan — nomor terbit saat disimpan'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerPrint({
                        data: formData,
                        seqNumber:
                          editingRecord?.seqNumber ?? lastSavedRecord?.seqNumber ?? null,
                        letterNumberOverride: activeLetterNumberOverride,
                        kopOverride: editingRecord?.kopSnapshot || settings.kop,
                        regionTagOverride:
                          editingRecord?.regionTagSnapshot || settings.regionTag,
                        cityNameOverride:
                          editingRecord?.cityNameSnapshot || settings.cityName,
                        status: editingRecord?.status || 'active',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cetak</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={handleDownloadDraftPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{downloadingPdf ? 'Menyiapkan...' : 'Unduh PDF'}</span>
                  </button>
                </div>
              </div>

              <div className="bg-slate-200/70 border border-slate-300 rounded-xl p-2 sm:p-4">
                <LetterA4Preview
                  data={formData}
                  settings={settings}
                  kopOverride={editingRecord?.kopSnapshot || settings.kop}
                  seqNumber={
                    editingRecord?.seqNumber ?? lastSavedRecord?.seqNumber ?? null
                  }
                  letterNumberOverride={activeLetterNumberOverride}
                  regionTagOverride={
                    editingRecord?.regionTagSnapshot || settings.regionTag
                  }
                  cityNameOverride={
                    editingRecord?.cityNameSnapshot || settings.cityName
                  }
                  status={editingRecord?.status || 'active'}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ARSIP SURAT */}
      {tab === 'arsip' && (
        <div className="no-print space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nomor surat, nama pemohon, perihal, atau NIK..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>

              <select
                value={filterCode}
                onChange={(e) => setFilterCode(e.target.value as 'all' | LetterCode)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Semua Jenis</option>
                {LETTER_TYPE_DEFS.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.code} · {t.shortLabel}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value as 'all' | 'active' | 'cancelled')
                }
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="cancelled">Dibatalkan</option>
              </select>

              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Semua Tahun</option>
                {availableYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={filteredLetters.length === 0}
              onClick={() => exportLettersToCsv(filteredLetters)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ekspor Excel / CSV</span>
            </button>
          </div>

          {filteredLetters.length === 0 ? (
            <div className="p-10 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              Belum ada arsip surat yang cocok dengan filter pencarian.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
              {filteredLetters.map((item) => {
                const isCancelled = item.status === 'cancelled';
                return (
                  <div
                    key={item.id}
                    className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      isCancelled ? 'bg-slate-50/80' : 'hover:bg-slate-50/50'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">
                          {item.letterNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                            isCancelled
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {isCancelled ? 'Dibatalkan' : 'Aktif'}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatLetterDateId(item.formData.letterDate)} ·{' '}
                          {getLetterTypeLabel(item.code)}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {item.applicantSummary}
                      </div>

                      {isCancelled && item.cancelledReason && (
                        <div className="text-[11px] text-red-700">
                          Alasan batal: {item.cancelledReason}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewingRecord(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Lihat</span>
                      </button>

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => handleLoadEditFromArchive(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDuplicateFromArchive(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Duplikat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerPrint({
                            data: item.formData,
                            seqNumber: item.seqNumber,
                            letterNumberOverride: item.letterNumber,
                            kopOverride: item.kopSnapshot,
                            regionTagOverride: item.regionTagSnapshot,
                            cityNameOverride: item.cityNameSnapshot,
                            status: item.status,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Cetak</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          generateOfficialLetterPdf({
                            data: item.formData,
                            settings,
                            kopSnapshot: item.kopSnapshot,
                            seqNumber: item.seqNumber,
                            letterNumberOverride: item.letterNumber,
                            regionTag: item.regionTagSnapshot,
                            cityName: item.cityNameSnapshot,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg"
                      >
                        <Download className="w-3 h-3" />
                        <span>PDF</span>
                      </button>

                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancellingTarget(item);
                            setCancelReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Batalkan</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDeletingTarget(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PENGATURAN */}
      {tab === 'pengaturan' && (
        <div className="no-print">
          <LetterSettingsPanel
            settings={settings}
            letters={letters}
            onSaveSettings={handleSaveSettings}
            onRestoreBackup={handleRestoreBackup}
          />
        </div>
      )}

      {/* MODAL LIHAT ARSIP */}
      {viewingRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
          onClick={() => setViewingRecord(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-mono font-bold text-slate-900">
                  {viewingRecord.letterNumber}
                </div>
                <div className="text-[11px] text-slate-500">
                  {getLetterTypeLabel(viewingRecord.code)} · {viewingRecord.applicantSummary}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerPrint({
                      data: viewingRecord.formData,
                      seqNumber: viewingRecord.seqNumber,
                      letterNumberOverride: viewingRecord.letterNumber,
                      kopOverride: viewingRecord.kopSnapshot,
                      regionTagOverride: viewingRecord.regionTagSnapshot,
                      cityNameOverride: viewingRecord.cityNameSnapshot,
                      status: viewingRecord.status,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    generateOfficialLetterPdf({
                      data: viewingRecord.formData,
                      settings,
                      kopSnapshot: viewingRecord.kopSnapshot,
                      seqNumber: viewingRecord.seqNumber,
                      letterNumberOverride: viewingRecord.letterNumber,
                      regionTag: viewingRecord.regionTagSnapshot,
                      cityName: viewingRecord.cityNameSnapshot,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingRecord(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto bg-slate-200/70">
              <LetterA4Preview
                data={viewingRecord.formData}
                settings={settings}
                kopOverride={viewingRecord.kopSnapshot}
                seqNumber={viewingRecord.seqNumber}
                letterNumberOverride={viewingRecord.letterNumber}
                regionTagOverride={viewingRecord.regionTagSnapshot}
                cityNameOverride={viewingRecord.cityNameSnapshot}
                status={viewingRecord.status}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI BATALKAN SURAT */}
      {cancellingTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setCancellingTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Batalkan Surat {cancellingTarget.letterNumber}?
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                Surat akan ditandai <strong>Dibatalkan</strong>. Nomor surat ini tetap tercatat di arsip dan <strong>tidak akan dipakai ulang</strong>.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Alasan Pembatalan (Opsional)
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Misal: Kesalahan data pemohon / permohonan dibatalkan warga"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancellingTarget(null)}
                className="px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={cancellingBusy}
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
              >
                {cancellingBusy ? 'Membatalkan...' : 'Ya, Batalkan Surat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS PERMANEN SURAT */}
      {deletingTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !deletingBusy && setDeletingTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Hapus Surat {deletingTarget.letterNumber}?
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                Surat <strong>{deletingTarget.applicantSummary}</strong> akan dihapus permanen
                dari daftar arsip dan tidak dapat dikembalikan.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingTarget(null)}
                className="px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
              >
                {deletingBusy ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
