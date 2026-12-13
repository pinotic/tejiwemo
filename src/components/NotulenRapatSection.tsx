import {
  Calendar,
  Check,
  Copy,
  FileText,
  Home,
  ImageDown,
  MapPin,
  MessageCircle,
  Search,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatDateId,
  formatMonthId,
  getCurrentMonthKey,
  getDivisionShortLabel,
  getMonthKey,
} from '../lib/format';
import {
  buildCleanShareUrl,
  createNotulenShareCardFile,
  getSharePreviewNotice,
  triggerDownloadFile,
} from '../lib/shareCard';
import type { DivisionInfo, MeetingNoteItem } from '../types';

interface NotulenRapatSectionProps {
  divisions: DivisionInfo[];
  notulen: MeetingNoteItem[];
  regionCode?: string;
  selectedNotulenId?: string | null;
  onSelectNotulenId?: (id: string | null) => void;
}

export function NotulenRapatSection({
  divisions,
  notulen,
  regionCode = 'RT 01 / RW 05',
  selectedNotulenId = null,
  onSelectNotulenId,
}: NotulenRapatSectionProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [internalSelectedNote, setInternalSelectedNote] = useState<MeetingNoteItem | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const selectedNote = useMemo(() => {
    if (selectedNotulenId) {
      return notulen.find((n) => n.id === selectedNotulenId) || internalSelectedNote;
    }
    return internalSelectedNote;
  }, [selectedNotulenId, notulen, internalSelectedNote]);

  useEffect(() => {
    setCopiedLink(false);
    setShareNote(null);
  }, [selectedNote?.id]);

  const handleSelectNote = (note: MeetingNoteItem | null) => {
    setInternalSelectedNote(note);
    onSelectNotulenId?.(note ? note.id : null);
  };

  const buildShareUrl = (note: MeetingNoteItem) => buildCleanShareUrl('notulen', note.id);

  const buildWhatsAppText = (note: MeetingNoteItem) => {
    const shareUrl = buildShareUrl(note);
    const groupLabel = getDivisionShortLabel(note.divisionId, divisions);
    const hostInfo = note.host?.trim()
      ? note.location?.trim() && note.location.trim() !== note.host.trim()
        ? `${note.host.trim()} (${note.location.trim()})`
        : note.host.trim()
      : note.location;
    const rawDecisions = (note.decisions || note.agendaTopics || '').replace(/\s+/g, ' ').trim();
    const decisionsSnippet =
      rawDecisions.length > 220 ? `${rawDecisions.slice(0, 217)}...` : rawDecisions;

    return [
      `*Notulen Rapat ${regionCode}: ${note.title}*`,
      `Kode: ${note.referenceCode} · ${groupLabel}`,
      `Tanggal: ${formatDateId(note.date)} (${note.time})`,
      `Tuan Rumah / Tempat: ${hostInfo}`,
      decisionsSnippet ? `\nHasil Keputusan:\n${decisionsSnippet}` : '',
      `\nBaca notulen lengkap: ${shareUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const buildWhatsAppHref = (note: MeetingNoteItem) =>
    `https://wa.me/?text=${encodeURIComponent(buildWhatsAppText(note))}`;

  const handleCopyShareLink = async (note: MeetingNoteItem) => {
    const shareUrl = buildShareUrl(note);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setShareNote(getSharePreviewNotice('notulen rapat'));
      window.setTimeout(() => setCopiedLink(false), 3000);
    } catch {
      setShareNote(`Salin tautan berikut: ${shareUrl}`);
    }
  };

  const handleDownloadShareCard = async (note: MeetingNoteItem) => {
    setSharingNative(true);
    try {
      const groupLabel = getDivisionShortLabel(note.divisionId, divisions);
      const cardFile = await createNotulenShareCardFile(note, groupLabel, regionCode);
      if (cardFile) {
        triggerDownloadFile(cardFile);
        setShareNote('Kartu pratinjau notulen (JPG) diunduh. Lampirkan ke WhatsApp agar pratinjau langsung tampak.');
      }
    } finally {
      setSharingNative(false);
    }
  };

  const handleNativeShare = async (note: MeetingNoteItem) => {
    const shareUrl = buildShareUrl(note);
    const shareText = buildWhatsAppText(note);
    setShareNote(null);
    if (typeof navigator.share !== 'function') {
      await handleCopyShareLink(note);
      return;
    }
    setSharingNative(true);
    try {
      const groupLabel = getDivisionShortLabel(note.divisionId, divisions);
      const cardFile = await createNotulenShareCardFile(note, groupLabel, regionCode);
      const filePayload: ShareData | null = cardFile
        ? {
            title: `Notulen Rapat: ${note.title}`,
            text: shareText,
            files: [cardFile],
          }
        : null;

      if (filePayload && navigator.canShare?.(filePayload)) {
        try {
          await navigator.share(filePayload);
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      await navigator.share({
        title: `Notulen Rapat: ${note.title}`,
        text: shareText,
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyShareLink(note);
    } finally {
      setSharingNative(false);
    }
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKey()]);
    if (selectedMonth !== 'all') set.add(selectedMonth);
    notulen.forEach((n) => {
      const m = getMonthKey(n.date);
      if (m) set.add(m);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [notulen, selectedMonth]);

  const periodNotes = useMemo(() => {
    const base =
      selectedMonth === 'all'
        ? notulen
        : notulen.filter((n) => getMonthKey(n.date) === selectedMonth);
    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [notulen, selectedMonth]);

  const availableGroups = useMemo(() => {
    const seen = new Map<string, string>();
    periodNotes.forEach((n) => {
      const key = n.divisionId || 'Rapat Warga RT';
      if (!seen.has(key)) {
        seen.set(key, getDivisionShortLabel(key, divisions));
      }
    });
    return Array.from(seen.entries()).map(([id, label]) => ({ id, label }));
  }, [periodNotes, divisions]);

  useEffect(() => {
    if (
      selectedGroup !== 'all' &&
      !availableGroups.some((g) => g.id === selectedGroup)
    ) {
      setSelectedGroup('all');
    }
  }, [availableGroups, selectedGroup]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodNotes.filter((item) => {
      const groupKey = item.divisionId || 'Rapat Warga RT';
      if (selectedGroup !== 'all' && groupKey !== selectedGroup) return false;
      if (q) {
        const hostText = (item.host || item.location || '').toLowerCase();
        const groupLabel = getDivisionShortLabel(groupKey, divisions).toLowerCase();
        const hit =
          item.title.toLowerCase().includes(q) ||
          hostText.includes(q) ||
          item.location.toLowerCase().includes(q) ||
          item.agendaTopics.toLowerCase().includes(q) ||
          item.decisions.toLowerCase().includes(q) ||
          item.leader.toLowerCase().includes(q) ||
          item.noteTaker.toLowerCase().includes(q) ||
          item.referenceCode.toLowerCase().includes(q) ||
          groupLabel.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [periodNotes, selectedGroup, searchQuery, divisions]);

  const totalAttendees = useMemo(
    () => filteredNotes.reduce((sum, n) => sum + (n.attendeesCount || 0), 0),
    [filteredNotes]
  );

  const latestNote = filteredNotes[0] || periodNotes[0] || null;
  const periodLabel =
    selectedMonth === 'all' ? 'Semua Periode' : formatMonthId(selectedMonth);

  return (
    <div className="space-y-8">
      {/* Header + Period Selector */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Notulen Rapat Warga
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Arsip catatan rapat, tuan rumah pertemuan, pokok bahasan, dan hasil keputusan warga ({periodLabel}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <label htmlFor="notulen-month-select" className="text-xs font-medium text-slate-600">
              Periode:
            </label>
            <select
              id="notulen-month-select"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Bulan</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthId(monthKey)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3-Column Meeting Summary Strip (Host-Centered, Decoupled from Kas RT) */}
      <section
        aria-label="Ringkasan Notulen Rapat"
        className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Total Notulen ({periodLabel})</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {filteredNotes.length} Catatan Rapat
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Total Partisipasi</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {totalAttendees} Warga Hadir
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Tuan Rumah Terakhir</div>
          <div className="mt-1 text-base sm:text-lg font-bold text-emerald-900 truncate">
            {latestNote ? latestNote.host || latestNote.location : '-'}
          </div>
          {latestNote && (
            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {formatDateId(latestNote.date)}
            </div>
          )}
        </div>
      </section>

      {/* Filter Bar & Meeting Minutes Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs font-medium text-slate-600 tabular-nums">
              Menampilkan{' '}
              <span className="font-semibold text-slate-900">{filteredNotes.length}</span> catatan rapat
            </div>

            {availableGroups.length > 1 && (
              <select
                aria-label="Filter kelompok rapat"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                <option value="all">Semua Kelompok Rapat</option>
                {availableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative w-full lg:w-80">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari tuan rumah, judul, atau keputusan..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4 whitespace-nowrap">Tuan Rumah &amp; Lokasi</th>
                <th className="py-3 px-4 whitespace-nowrap">Kelompok</th>
                <th className="py-3 px-4">Judul &amp; Pokok Bahasan</th>
                <th className="py-3 px-4 whitespace-nowrap">Notulis</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Hadir</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm text-slate-500">
                      Belum ada catatan notulen rapat pada {periodLabel} dengan filter ini.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredNotes.map((item) => {
                  const hostLabel = item.host?.trim() || item.location;
                  const showSubLocation =
                    item.host?.trim() &&
                    item.location?.trim() &&
                    item.location.trim() !== item.host.trim();

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                      onClick={() => handleSelectNote(item)}
                    >
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap font-mono tabular-nums align-top">
                        <div>{formatDateId(item.date)}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{item.time}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs align-top min-w-[180px]">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <Home className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                          <span>{hostLabel}</span>
                        </div>
                        {showSubLocation && (
                          <div className="text-[11px] text-slate-500 mt-0.5 pl-5">
                            {item.location}
                          </div>
                        )}
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5 pl-5">
                          {item.referenceCode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap align-top">
                        {getDivisionShortLabel(item.divisionId, divisions)}
                      </td>
                      <td className="py-3.5 px-4 min-w-[240px] align-top">
                        <div className="text-sm font-semibold text-slate-900 leading-snug">
                          {item.title}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {item.agendaTopics}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap align-top">
                        <div>{item.noteTaker}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Pimpinan: {item.leader}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono text-xs font-semibold text-slate-700 tabular-nums align-top">
                        {item.attendeesCount} org
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={buildWhatsAppHref(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Bagikan notulen ke WhatsApp"
                            aria-label={`Bagikan notulen ${item.title} ke WhatsApp`}
                            className="inline-flex items-center justify-center p-1.5 text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectNote(item);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Baca Notulen</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Notulen Modal */}
      {selectedNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="notulen-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => handleSelectNote(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-emerald-800">
                    {selectedNote.referenceCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700">
                    {getDivisionShortLabel(selectedNote.divisionId, divisions)}
                  </span>
                </div>
                <h2
                  id="notulen-detail-title"
                  className="mt-1.5 font-display text-xl font-bold text-slate-900 leading-snug"
                >
                  {selectedNote.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => handleSelectNote(null)}
                aria-label="Tutup detail notulen"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <div>
                <dt className="text-slate-500">Tuan Rumah (Lokasi Pertemuan)</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>{selectedNote.host || selectedNote.location}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Alamat / Tempat</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{selectedNote.location}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Tanggal &amp; Waktu</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 font-mono tabular-nums">
                  {formatDateId(selectedNote.date)} · {selectedNote.time}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Pimpinan &amp; Notulis</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 flex items-center gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedNote.leader} · Notulis {selectedNote.noteTaker} ({selectedNote.attendeesCount} hadir)
                  </span>
                </dd>
              </div>
            </dl>

            <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Pokok Bahasan
                </h3>
                <p className="whitespace-pre-line text-slate-800">
                  {selectedNote.agendaTopics}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-emerald-800 uppercase tracking-wider mb-1.5">
                  Hasil Keputusan &amp; Tindak Lanjut
                </h3>
                <div className="whitespace-pre-line text-slate-900 bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 leading-relaxed">
                  {selectedNote.decisions}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <span className="text-xs font-semibold text-slate-700">
                  Bagikan Notulen
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={sharingNative}
                    onClick={() => handleNativeShare(selectedNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{sharingNative ? 'Menyiapkan...' : 'Bagikan'}</span>
                  </button>

                  <a
                    href={buildWhatsAppHref(selectedNote)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    disabled={sharingNative}
                    onClick={() => handleDownloadShareCard(selectedNote)}
                    title="Unduh kartu pratinjau JPG untuk dikirim ke WhatsApp"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kartu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(selectedNote)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedLink ? 'Tersalin' : 'Salin Link'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectNote(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Tutup
                  </button>
                </div>
              </div>
              {shareNote && (
                <p className="text-[11px] text-emerald-800">{shareNote}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
