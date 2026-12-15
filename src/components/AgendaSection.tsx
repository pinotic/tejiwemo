import {
  CalendarCheck2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  ImageDown,
  MapPin,
  MessageCircle,
  Plus,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { authFetch } from '../lib/auth';
import {
  formatDateId,
  formatMonthId,
  formatRelativeTime,
  getCurrentMonthKey,
  getDivisionShortLabel,
  getLatestMonthKey,
  getTodayDateKey,
} from '../lib/format';
import {
  buildCleanShareUrl,
  createAgendaShareCardFile,
  getSharePreviewNotice,
  triggerDownloadFile,
} from '../lib/shareCard';
import type { AgendaItem, DivisionId, DivisionInfo, UserRole } from '../types';

interface AgendaSectionProps {
  agenda: AgendaItem[];
  divisions: DivisionInfo[];
  role: UserRole;
  regionCode?: string;
  selectedAgendaId?: string | null;
  onClearSelectedAgenda?: () => void;
}

function loadInitialRsvpMap(): Record<string, string> {
  try {
    const savedMap = localStorage.getItem('rt04_rsvp_map');
    const parsedMap = savedMap ? (JSON.parse(savedMap) as Record<string, string>) : {};
    const savedLegacy = localStorage.getItem('rt04_rsvp_ids');
    if (savedLegacy) {
      const legacyIds = JSON.parse(savedLegacy) as string[];
      for (const id of legacyIds) {
        if (!parsedMap[id]) {
          parsedMap[id] = 'legacy';
        }
      }
    }
    return parsedMap;
  } catch {
    return {};
  }
}

export function AgendaSection({
  agenda,
  divisions,
  role,
  regionCode = 'RT 01 / RW 05',
  selectedAgendaId = null,
  onClearSelectedAgenda,
}: AgendaSectionProps) {
  const [selectedDivision, setSelectedDivision] = useState<'all' | DivisionId>('all');
  const [copiedAgendaId, setCopiedAgendaId] = useState<string | null>(null);
  const [sharingAgendaId, setSharingAgendaId] = useState<string | null>(null);
  const [shareNoteMap, setShareNoteMap] = useState<Record<string, string>>({});
  const [rsvpMap, setRsvpMap] = useState<Record<string, string>>(loadInitialRsvpMap);
  const [expandedAttendeesId, setExpandedAttendeesId] = useState<string | null>(null);
  const [rsvpTargetAgenda, setRsvpTargetAgenda] = useState<AgendaItem | null>(null);
  const [rsvpName, setRsvpName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('rt04_resident_profile');
      return saved ? (JSON.parse(saved) as { name?: string }).name || '' : '';
    } catch {
      return '';
    }
  });
  const [rsvpBlock, setRsvpBlock] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('rt04_resident_profile');
      return saved ? (JSON.parse(saved) as { block?: string }).block || '' : '';
    } catch {
      return '';
    }
  });
  const [rsvpSubmitting, setRsvpSubmitting] = useState(false);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const todayKey = getTodayDateKey();
  const [showCreateModal, setShowCreateModal] = useState(false);

  const defaultCalendarMonth = useMemo(() => {
    const upcoming = agenda
      .filter((a) => a.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (upcoming.length > 0) return upcoming[0].date.slice(0, 7);
    return getLatestMonthKey(
      agenda.map((a) => a.date.slice(0, 7)),
      getCurrentMonthKey()
    );
  }, [agenda, todayKey]);

  const [calendarMonth, setCalendarMonth] = useState<string>(() => defaultCalendarMonth);
  const [userPickedCalMonth, setUserPickedCalMonth] = useState(false);

  useEffect(() => {
    if (!userPickedCalMonth) {
      setCalendarMonth(defaultCalendarMonth);
    }
  }, [defaultCalendarMonth, userPickedCalMonth]);

  useEffect(() => {
    if (!selectedAgendaId) return;
    const target = agenda.find((a) => a.id === selectedAgendaId);
    if (!target) return;
    setSelectedDivision('all');
    const timer = window.setTimeout(() => {
      const el = document.querySelector(`[data-agenda-id="${CSS.escape(selectedAgendaId)}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [selectedAgendaId, agenda]);

  const buildAgendaShareUrl = (item: AgendaItem) =>
    buildCleanShareUrl('agenda', item.id);

  const buildAgendaWhatsAppText = (item: AgendaItem) => {
    const shareUrl = buildAgendaShareUrl(item);
    const divLabel = getDivisionShortLabel(item.divisionId, divisions);
    return [
      `*Agenda ${regionCode}: ${item.title}*`,
      `Divisi: ${divLabel} · ${item.category}`,
      `Tanggal: ${formatDateId(item.date)}`,
      `Waktu: ${item.startTime} – ${item.endTime} WIB`,
      `Lokasi: ${item.location}`,
      item.description ? `\nKeterangan:\n${item.description}` : '',
      `\nDetail & konfirmasi kehadiran: ${shareUrl}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const buildAgendaWhatsAppHref = (item: AgendaItem) =>
    `https://wa.me/?text=${encodeURIComponent(buildAgendaWhatsAppText(item))}`;

  const handleCopyAgendaLink = async (item: AgendaItem) => {
    const shareUrl = buildAgendaShareUrl(item);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedAgendaId(item.id);
      setShareNoteMap((prev) => ({
        ...prev,
        [item.id]: getSharePreviewNotice('agenda'),
      }));
      window.setTimeout(() => {
        setCopiedAgendaId((prev) => (prev === item.id ? null : prev));
      }, 3000);
    } catch {
      setShareNoteMap((prev) => ({
        ...prev,
        [item.id]: `Salin tautan berikut: ${shareUrl}`,
      }));
    }
  };

  const handleDownloadAgendaCard = async (item: AgendaItem) => {
    setSharingAgendaId(item.id);
    try {
      const divLabel = getDivisionShortLabel(item.divisionId, divisions);
      const cardFile = await createAgendaShareCardFile(item, divLabel, regionCode);
      if (cardFile) {
        triggerDownloadFile(cardFile);
        setShareNoteMap((prev) => ({
          ...prev,
          [item.id]:
            'Kartu pratinjau agenda (JPG) diunduh. Lampirkan ke WhatsApp agar pratinjau langsung tampak.',
        }));
      }
    } finally {
      setSharingAgendaId(null);
    }
  };

  const handleNativeShareAgenda = async (item: AgendaItem) => {
    const shareUrl = buildAgendaShareUrl(item);
    const shareText = buildAgendaWhatsAppText(item);
    if (typeof navigator.share !== 'function') {
      await handleCopyAgendaLink(item);
      return;
    }
    setSharingAgendaId(item.id);
    try {
      const divLabel = getDivisionShortLabel(item.divisionId, divisions);
      const cardFile = await createAgendaShareCardFile(item, divLabel, regionCode);
      const filePayload: ShareData | null = cardFile
        ? {
            title: `Agenda ${regionCode}: ${item.title}`,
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
        title: `Agenda ${regionCode}: ${item.title}`,
        text: shareText,
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyAgendaLink(item);
    } finally {
      setSharingAgendaId(null);
    }
  };

  // Create agenda form states
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => getTodayDateKey());
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('10:30');
  const [location, setLocation] = useState('');
  const [divisionId, setDivisionId] = useState<DivisionId>(divisions[0]?.id || 'kebersihan');
  const [customDivisions, setCustomDivisions] = useState<string[]>([]);
  const [addingDivision, setAddingDivision] = useState(false);
  const [newDivisionInput, setNewDivisionInput] = useState('');
  const [category, setCategory] = useState('Kegiatan RT');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filterDivisionOptions = useMemo(() => {
    const map = new Map<string, string>();
    divisions.forEach((d) => map.set(d.id, d.shortName));
    agenda.forEach((a) => {
      const trimmed = (a.divisionId || '').trim();
      if (trimmed && !map.has(trimmed)) {
        map.set(trimmed, getDivisionShortLabel(trimmed, divisions));
      }
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [divisions, agenda]);

  const modalDivisionOptions = useMemo(() => {
    const map = new Map<string, string>();
    filterDivisionOptions.forEach((o) => map.set(o.id, o.label));
    const pushCustom = (raw: string | undefined) => {
      const trimmed = (raw || '').trim();
      if (trimmed && !map.has(trimmed)) {
        map.set(trimmed, getDivisionShortLabel(trimmed, divisions));
      }
    };
    customDivisions.forEach(pushCustom);
    pushCustom(divisionId);
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [filterDivisionOptions, customDivisions, divisionId, divisions]);

  const applyCustomDivision = (rawValue: string): string | null => {
    const cleaned = rawValue.trim().slice(0, 60);
    if (!cleaned) return null;
    setCustomDivisions((prev) =>
      prev.some((d) => d.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned]
    );
    setDivisionId(cleaned);
    setNewDivisionInput('');
    setAddingDivision(false);
    return cleaned;
  };

  const filteredAgenda = useMemo(() => {
    const list = agenda.filter(
      (item) => selectedDivision === 'all' || item.divisionId === selectedDivision
    );
    const upcoming = list
      .filter((a) => a.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const past = list
      .filter((a) => a.date < todayKey)
      .sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime));
    return [...upcoming, ...past];
  }, [agenda, selectedDivision, todayKey]);

  const persistRsvpMap = (nextMap: Record<string, string>) => {
    setRsvpMap(nextMap);
    try {
      localStorage.setItem('rt04_rsvp_map', JSON.stringify(nextMap));
      localStorage.setItem('rt04_rsvp_ids', JSON.stringify(Object.keys(nextMap)));
    } catch {
      // ignore storage failure
    }
  };

  const handleRsvpButtonClick = async (item: AgendaItem) => {
    const existingAttendeeId = rsvpMap[item.id];
    if (existingAttendeeId) {
      const nextMap = { ...rsvpMap };
      delete nextMap[item.id];
      persistRsvpMap(nextMap);

      await fetch(`/api/agenda/${item.id}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attending: false,
          attendeeId: existingAttendeeId === 'legacy' ? undefined : existingAttendeeId,
        }),
      });
      return;
    }

    setRsvpError(null);
    setRsvpTargetAgenda(item);
  };

  const handleSubmitRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rsvpTargetAgenda) return;

    const cleanName = rsvpName.trim();
    const cleanBlock = rsvpBlock.trim() || regionCode;
    if (!cleanName) {
      setRsvpError('Nama warga wajib diisi agar tercatat oleh pengurus.');
      return;
    }

    setRsvpSubmitting(true);
    setRsvpError(null);
    try {
      const res = await fetch(`/api/agenda/${rsvpTargetAgenda.id}/rsvp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attending: true,
          name: cleanName,
          block: cleanBlock,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        attendee?: { id: string };
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mencatat konfirmasi hadir.');
      }

      const attendeeId = data.attendee?.id || `att-${Date.now()}`;
      persistRsvpMap({
        ...rsvpMap,
        [rsvpTargetAgenda.id]: attendeeId,
      });

      try {
        localStorage.setItem(
          'rt04_resident_profile',
          JSON.stringify({ name: cleanName, block: rsvpBlock.trim() })
        );
      } catch {
        // ignore storage failure
      }

      setRsvpTargetAgenda(null);
    } catch (err) {
      setRsvpError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setRsvpSubmitting(false);
    }
  };

  const handleCreateAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const resolvedDivision =
        (addingDivision && applyCustomDivision(newDivisionInput)) ||
        divisionId.trim() ||
        divisions[0]?.id ||
        'Pengurus RT';
      const res = await authFetch('/api/agenda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          date,
          startTime,
          endTime,
          location,
          divisionId: resolvedDivision,
          category,
          description,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menambahkan agenda');
      }
      setShowCreateModal(false);
      setTitle('');
      setLocation('');
      setDescription('');
      setAddingDivision(false);
      setNewDivisionInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setSubmitting(false);
    }
  };

  // Dynamic Monthly Calendar Matrix
  const stepCalendarMonth = (delta: -1 | 1) => {
    const [yStr, mStr] = calendarMonth.split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = (Number(mStr) || 1) - 1;
    const nextDate = new Date(y, m + delta, 1);
    const nextKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
    setUserPickedCalMonth(true);
    setCalendarMonth(nextKey);
  };

  const calendarMatrix = useMemo(() => {
    const [yStr, mStr] = calendarMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const monthIndex = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
    const firstWeekday = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const leadingBlanks = Array.from({ length: firstWeekday }, (_, i) => `blank-${i}`);
    const days = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const events = agenda.filter((a) => a.date === dateKey);
      return { dayNum, dateKey, events };
    });
    return { leadingBlanks, days };
  }, [calendarMonth, agenda]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Agenda Kegiatan {regionCode}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Jadwal resmi kerja bakti, rapat warga, layanan posyandu, dan kegiatan kebersamaan warga.
          </p>
        </div>

        {role === 'pengurus' && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tambah Agenda</span>
          </button>
        )}
      </div>

      {/* Division Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit">
        <button
          type="button"
          onClick={() => setSelectedDivision('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            selectedDivision === 'all'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Semua Divisi
        </button>
        {filterDivisionOptions.map((div) => (
          <button
            key={div.id}
            type="button"
            onClick={() => setSelectedDivision(div.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedDivision === div.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {div.label}
          </button>
        ))}
      </div>

      {/* Two-Column Agenda Layout: Chronological List + Mini Month Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Chronological Schedule */}
        <div className="lg:col-span-8 space-y-4">
          {filteredAgenda.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                Belum ada agenda terjadwal untuk divisi ini.
              </p>
            </div>
          ) : (
            filteredAgenda.map((item) => {
              const parsed = new Date(`${item.date}T00:00:00`);
              const dayNum = Number.isNaN(parsed.getTime())
                ? '--'
                : parsed.getDate();
              const monthLabel = Number.isNaN(parsed.getTime())
                ? ''
                : new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(parsed);
              const isAttending = Boolean(rsvpMap[item.id]);
              const attendees = item.attendees ?? [];
              const isExpanded = expandedAttendeesId === item.id;

              const isHighlighted = selectedAgendaId === item.id;

              return (
                <article
                  key={item.id}
                  data-agenda-id={item.id}
                  onClick={() => {
                    if (isHighlighted) onClearSelectedAgenda?.();
                  }}
                  className={`bg-white border rounded-xl p-5 space-y-4 transition-colors ${
                    isHighlighted
                      ? 'border-emerald-700 ring-2 ring-emerald-700/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <div className="flex items-start gap-4 min-w-0">
                      {/* Date Block */}
                      <div className="w-14 h-14 rounded-lg bg-slate-50 border border-slate-200 flex flex-col items-center justify-center shrink-0">
                        <span className="text-[11px] font-semibold uppercase text-emerald-800">
                          {monthLabel}
                        </span>
                        <span className="font-mono text-xl font-bold text-slate-900 leading-none tabular-nums">
                          {dayNum}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span className="font-medium text-emerald-800">
                            {getDivisionShortLabel(item.divisionId, divisions)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateId(item.date)}</span>
                        </div>

                        <h2 className="font-display text-base font-semibold text-slate-900">
                          {item.title}
                        </h2>

                        <div className="pt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            {item.startTime} – {item.endTime} WIB
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            {item.location}
                          </span>
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Users className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            {item.rsvpCount} warga hadir
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {role === 'pengurus' && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAttendeesId(isExpanded ? null : item.id)
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Users className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span>Daftar Hadir ({item.rsvpCount})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRsvpButtonClick(item)}
                        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isAttending
                            ? 'bg-emerald-800 border-emerald-800 text-white'
                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <CalendarCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isAttending ? 'Terkonfirmasi Hadir' : 'Konfirmasi Hadir'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={sharingAgendaId === item.id}
                        onClick={() => handleNativeShareAgenda(item)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{sharingAgendaId === item.id ? 'Menyiapkan...' : 'Bagikan'}</span>
                      </button>

                      <a
                        href={buildAgendaWhatsAppHref(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>

                      <button
                        type="button"
                        disabled={sharingAgendaId === item.id}
                        onClick={() => handleDownloadAgendaCard(item)}
                        title="Unduh kartu pratinjau JPG untuk dikirim ke WhatsApp"
                        aria-label={`Unduh kartu agenda ${item.title}`}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Kartu</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyAgendaLink(item)}
                        title="Salin link agenda"
                        aria-label={`Salin link agenda ${item.title}`}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedAgendaId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedAgendaId === item.id ? 'Tersalin' : 'Salin'}</span>
                      </button>
                    </div>
                  </div>

                  {shareNoteMap[item.id] && (
                    <p className="text-[11px] text-emerald-800">{shareNoteMap[item.id]}</p>
                  )}

                  {role === 'pengurus' && isExpanded && (
                    <div className="pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h3 className="text-xs font-semibold text-slate-800">
                          Daftar Warga Terkonfirmasi Hadir
                        </h3>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          Total {item.rsvpCount} warga
                        </span>
                      </div>

                      {attendees.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                          Belum ada warga yang mengisi nama konfirmasi kehadiran.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg bg-slate-50/70">
                          {attendees.map((att) => (
                            <div
                              key={att.id}
                              className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="font-medium text-slate-900 truncate">
                                  {att.name}
                                </span>
                                <span className="text-slate-400" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-slate-600 font-mono text-[11px] shrink-0">
                                  {att.block}
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                                {formatRelativeTime(att.timestamp)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {attendees.length > 0 && item.rsvpCount > attendees.length && (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          Menampilkan {attendees.length} konfirmasi terbaru dari total{' '}
                          {item.rsvpCount} warga yang terdaftar hadir.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Mini Monthly Calendar Reference */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Kalender {formatMonthId(calendarMonth)}
              </h3>
              <span className="text-[11px] text-slate-500">{regionCode}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => stepCalendarMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => stepCalendarMonth(1)}
                aria-label="Bulan berikutnya"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400">
            <span>Min</span>
            <span>Sen</span>
            <span>Sel</span>
            <span>Rab</span>
            <span>Kam</span>
            <span>Jum</span>
            <span>Sab</span>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 text-center">
            {calendarMatrix.leadingBlanks.map((key) => (
              <div key={key} className="h-9" aria-hidden="true" />
            ))}
            {calendarMatrix.days.map((d) => {
              const hasEvent = d.events.length > 0;
              const isToday = d.dateKey === todayKey;
              return (
                <div
                  key={d.dateKey}
                  title={
                    hasEvent
                      ? d.events.map((e) => e.title).join(', ')
                      : undefined
                  }
                  className={`h-9 rounded-md flex flex-col items-center justify-center text-xs font-mono tabular-nums ${
                    hasEvent
                      ? 'bg-emerald-800 text-white font-semibold'
                      : isToday
                        ? 'bg-slate-100 text-slate-900 font-semibold border border-slate-300'
                        : 'text-slate-600'
                  }`}
                >
                  <span>{d.dayNum}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-emerald-800 inline-block" aria-hidden="true" />
              <span>Tanggal dengan agenda kegiatan RT</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-slate-100 border border-slate-300 inline-block" aria-hidden="true" />
              <span>Hari ini ({formatDateId(todayKey)})</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Create Agenda Modal (Pengurus RT) */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-agenda-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 id="create-agenda-title" className="font-display text-lg font-bold text-slate-900">
                Tambah Agenda Kegiatan
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Tutup form agenda"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAgenda} className="mt-4 space-y-4">
              {formError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Agenda
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Rapat Koordinasi Persiapan Akhir Tahun"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Divisi Penyelenggara
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingDivision((prev) => !prev);
                        setNewDivisionInput('');
                      }}
                      className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                    >
                      {addingDivision ? 'Batal' : '+ Tulis Sendiri'}
                    </button>
                  </div>
                  <select
                    value={addingDivision ? '__custom__' : divisionId}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setAddingDivision(true);
                      } else {
                        setAddingDivision(false);
                        setDivisionId(e.target.value as DivisionId);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    {modalDivisionOptions.map((div) => (
                      <option key={div.id} value={div.id}>
                        {div.label}
                      </option>
                    ))}
                    <option value="__custom__">+ Tulis Divisi Sendiri...</option>
                  </select>
                  {addingDivision && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={60}
                        value={newDivisionInput}
                        onChange={(e) => setNewDivisionInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            applyCustomDivision(newDivisionInput);
                          }
                        }}
                        placeholder="Contoh: PKK / Panitia 17an"
                        className="min-w-0 flex-1 px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => applyCustomDivision(newDivisionInput)}
                        disabled={!newDivisionInput.trim()}
                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                      >
                        Pakai
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori
                  </label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mulai
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Selesai
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lokasi
                </label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={`Balai Warga ${regionCode}`}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Keterangan
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Informasi singkat agenda..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Agenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Konfirmasi Kehadiran Modal (Warga) */}
      {rsvpTargetAgenda && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rsvp-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => setRsvpTargetAgenda(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 id="rsvp-modal-title" className="font-display text-lg font-bold text-slate-900">
                Konfirmasi Kehadiran
              </h3>
              <button
                type="button"
                onClick={() => setRsvpTargetAgenda(null)}
                aria-label="Tutup konfirmasi kehadiran"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="text-xs font-semibold text-slate-900">
                {rsvpTargetAgenda.title}
              </div>
              <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                {formatDateId(rsvpTargetAgenda.date)} · {rsvpTargetAgenda.startTime} WIB ·{' '}
                {rsvpTargetAgenda.location}
              </div>
            </div>

            <form onSubmit={handleSubmitRsvp} className="mt-4 space-y-4">
              {rsvpError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {rsvpError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Warga
                </label>
                <input
                  type="text"
                  required
                  value={rsvpName}
                  onChange={(e) => setRsvpName(e.target.value)}
                  placeholder="Contoh: Bpk. Budi Santoso"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Blok / Nomor Rumah
                </label>
                <input
                  type="text"
                  value={rsvpBlock}
                  onChange={(e) => setRsvpBlock(e.target.value)}
                  placeholder="Contoh: Blok A-05"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setRsvpTargetAgenda(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={rsvpSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                >
                  <CalendarCheck2 className="w-4 h-4" aria-hidden="true" />
                  <span>{rsvpSubmitting ? 'Mengirim...' : 'Konfirmasi Hadir'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
