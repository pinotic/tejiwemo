import {
  Calendar,
  FileText,
  Home,
  MapPin,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  MessageCircle,
  Newspaper,
  PhoneCall,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPhoneLinks,
  formatDateId,
  formatMonthId,
  formatRelativeTime,
  getCurrentMonthKey,
  getDivisionShortLabel,
  getLatestMonthKey,
  getMonthKey,
  getProposalStepIndex,
  getStatusMeta,
  getTodayDateKey,
  PROPOSAL_STEPS,
} from '../lib/format';
import { getNewsImages } from '../lib/newsImages';
import type { RtSnapshotState, UserRole } from '../types';
import { CivicInfographics } from './CivicInfographics';
import type { NavTab } from './TopBar';

interface OverviewSectionProps {
  state: RtSnapshotState;
  role?: UserRole;
  watchedProposalIds: string[];
  onNavigate: (tab: NavTab) => void;
  onOpenBerita: () => void;
  onSelectNews: (newsId: string) => void;
  onSelectNotulen: (notulenId: string) => void;
  onSelectProposal: (proposalId: string) => void;
  onOpenProposalForm: () => void;
}

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(Bpk\.|Ibu|H\.|Hj\.|Sdr\.)\s*/gi, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function PortraitAvatar({
  photoUrl,
  name,
  sizeClass,
}: {
  photoUrl?: string;
  name: string;
  sizeClass: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(photoUrl) && failedUrl !== photoUrl;

  if (showImage && photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={`Foto ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(photoUrl)}
        className={`${sizeClass} rounded-xl object-cover border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-display font-bold text-sm flex items-center justify-center shrink-0`}
    >
      {getInitials(name)}
    </div>
  );
}

export function OverviewSection({
  state,
  watchedProposalIds,
  onNavigate,
  onOpenBerita,
  onSelectNews,
  onSelectNotulen,
  onSelectProposal,
  onOpenProposalForm,
}: OverviewSectionProps) {
  const [heroImgFailed, setHeroImgFailed] = useState<string | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  const hero = state.hero;
  const trimmedHeroImage = (hero.imageUrl || '').trim();
  const hasHeroImage = Boolean(trimmedHeroImage) && heroImgFailed !== trimmedHeroImage;
  const hotline = buildPhoneLinks(state.siteSettings.hotlineNumber);

  const pengurusSlides = useMemo(() => {
    const intiOnly = state.officials.filter((o) => o.roleGroup === 'inti');
    const source = intiOnly.length > 0 ? intiOnly : state.officials;
    return source.map((o) => ({
      key: `off-${o.id}`,
      role: o.position,
      name: o.name,
      sub: o.block,
      photoUrl: o.photoUrl,
    }));
  }, [state.officials]);

  useEffect(() => {
    if (activeSlide >= pengurusSlides.length && pengurusSlides.length > 0) {
      setActiveSlide(0);
    }
  }, [activeSlide, pengurusSlides.length]);

  const scrollToSlide = (targetIndex: number) => {
    const container = sliderRef.current;
    if (!container || pengurusSlides.length === 0) return;
    const clamped = Math.max(0, Math.min(targetIndex, pengurusSlides.length - 1));
    const card = container.children[clamped] as HTMLElement | undefined;
    if (card) {
      container.scrollTo({ left: card.offsetLeft, behavior: 'smooth' });
      setActiveSlide(clamped);
    }
  };

  const handleStepSlide = (direction: -1 | 1) => {
    const container = sliderRef.current;
    if (!container || pengurusSlides.length === 0) return;
    const stepSize = Math.max(260, container.clientWidth * 0.75);
    const nextLeft = container.scrollLeft + direction * stepSize;
    container.scrollTo({ left: nextLeft, behavior: 'smooth' });
  };

  const handleSliderScroll = () => {
    const container = sliderRef.current;
    if (!container || container.children.length === 0) return;
    const scrollLeft = container.scrollLeft;
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i] as HTMLElement;
      const diff = Math.abs(child.offsetLeft - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    setActiveSlide(closestIdx);
  };

  const todayKey = getTodayDateKey();
  const activeKasMonth = useMemo(
    () =>
      getLatestMonthKey(
        [
          ...(state.divisionReports || []).map((r) => r.monthKey),
          ...state.treasury.map((t) => getMonthKey(t.date)),
        ],
        getCurrentMonthKey()
      ),
    [state.divisionReports, state.treasury]
  );

  const featuredAgenda = useMemo(() => {
    if (!state.agenda || state.agenda.length === 0) return undefined;
    const upcoming = state.agenda
      .filter((a) => a.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    if (upcoming.length > 0) return upcoming[0];
    const past = [...state.agenda].sort(
      (a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime)
    );
    return past[0];
  }, [state.agenda, todayKey]);

  const activeProposals = state.proposals.filter(
    (p) => p.status !== 'Selesai' && p.status !== 'Ditolak'
  );
  const completedProposals = state.proposals.filter(
    (p) => p.status === 'Selesai'
  );
  const leadNews = state.news[0];
  const secondaryNews = state.news.slice(1, 3);

  const monthlyTransactions = state.treasury.filter(
    (t) => getMonthKey(t.date) === activeKasMonth
  );
  const monthlyReports = (state.divisionReports || []).filter(
    (r) => r.monthKey === activeKasMonth
  );
  const reportedCount = state.divisions.filter(
    (d) =>
      monthlyTransactions.some((t) => t.divisionId === d.id) ||
      monthlyReports.some((r) => r.divisionId === d.id)
  ).length;

  return (
    <div className="space-y-9">
      {/* Compact Civic Hero */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-200 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 min-h-[300px] lg:min-h-[340px] flex items-end">
        {hasHeroImage && (
          <>
            <img
              src={trimmedHeroImage}
              alt={hero.title}
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(trimmedHeroImage)}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/15"
            />
          </>
        )}

        <div className="relative z-10 w-full p-6 sm:p-9 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-emerald-300">
              {hero.eyebrow}
            </p>
            <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-[1.15] [text-wrap:balance]">
              {hero.title}
            </h1>
            <p className="mt-2 text-sm text-slate-200">
              {hero.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenProposalForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>{hero.primaryCtaLabel || 'Ajukan Usulan'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('kas')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/15 hover:bg-white/25 backdrop-blur-xs border border-white/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Wallet className="w-4 h-4" aria-hidden="true" />
              <span>{hero.secondaryCtaLabel || 'Kas Divisi'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Hotline / Satgas Bar */}
      {hotline && (
        <section
          aria-label={
            state.siteSettings.hotlineLabel?.trim() || 'Satgas Anti Bullying dan Kekerasan'
          }
          className="bg-red-50/70 border border-red-200 rounded-xl p-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="p-2.5 rounded-xl bg-red-700 text-white shrink-0">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-red-950">
                {state.siteSettings.hotlineLabel?.trim() || 'Satgas Anti Bullying dan Kekerasan'} ·{' '}
                {state.siteSettings.regionCode}
              </h2>
              <p className="text-xs text-red-900/80 mt-0.5">
                Layanan cepat pengaduan warga serta kondisi darurat lingkungan RT.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="font-mono text-base sm:text-lg font-bold text-red-800 tabular-nums mr-1">
              {hotline.display}
            </span>
            <a
              href={hotline.telHref}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Telepon</span>
            </a>
            <a
              href={hotline.waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-800 bg-white hover:bg-red-50 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>
          </div>
        </section>
      )}

      {/* Berita Terbaru (di awal halaman) */}
      <section aria-labelledby="berita-terbaru-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h2
              id="berita-terbaru-heading"
              className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900"
            >
              Berita Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Kabar lingkungan &amp; pengumuman resmi terkini {state.siteSettings.regionCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBerita}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
          >
            Semua Berita →
          </button>
        </div>

        {!leadNews ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
            Belum ada berita terbaru yang diterbitkan.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <button
              type="button"
              onClick={() => onSelectNews(leadNews.id)}
              className={`${
                secondaryNews.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700`}
            >
              <div>
                <div className="relative aspect-[16/9] bg-slate-100 overflow-hidden">
                  {(() => {
                    const leadImgs = getNewsImages(leadNews);
                    if (leadImgs.length === 0) {
                      return (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-slate-100 p-4 text-center">
                          <Newspaper className="w-7 h-7 text-emerald-700 mb-1" aria-hidden="true" />
                          <span className="text-xs font-medium text-slate-600">
                            {leadNews.category}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <>
                        <img
                          src={leadImgs[0]}
                          alt={leadNews.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {leadImgs.length > 1 && (
                          <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 text-[11px] font-semibold text-white bg-slate-900/75 rounded-md">
                            {leadImgs.length} Foto
                          </span>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="p-5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-emerald-800">
                      {leadNews.category}
                    </span>
                    {leadNews.divisionId && leadNews.divisionId !== 'umum' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">
                          {getDivisionShortLabel(leadNews.divisionId, state.divisions)}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatDateId(leadNews.publishedAt.slice(0, 10))}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-lg sm:text-xl font-bold text-slate-900 leading-snug line-clamp-2 [text-wrap:balance]">
                    {leadNews.title}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
                    {leadNews.summary}
                  </p>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 truncate">{leadNews.author}</span>
                <span className="font-semibold text-emerald-800 whitespace-nowrap shrink-0">
                  Baca Selengkapnya →
                </span>
              </div>
            </button>

            {secondaryNews.length > 0 && (
              <div className="lg:col-span-5 flex flex-col gap-4">
                {secondaryNews.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectNews(item.id)}
                    className="flex-1 bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 flex items-start gap-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                  >
                    <div className="relative w-24 sm:w-28 aspect-[4/3] rounded-lg bg-slate-100 overflow-hidden shrink-0 border border-slate-100">
                      {(() => {
                        const secImgs = getNewsImages(item);
                        if (secImgs.length === 0) {
                          return (
                            <div className="w-full h-full flex items-center justify-center bg-emerald-50 text-emerald-700">
                              <Newspaper className="w-5 h-5" aria-hidden="true" />
                            </div>
                          );
                        }
                        return (
                          <>
                            <img
                              src={secImgs[0]}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {secImgs.length > 1 && (
                              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-semibold text-white bg-slate-900/75 rounded">
                                {secImgs.length}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col justify-between h-full">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-semibold text-emerald-800 truncate">
                            {item.category}
                          </span>
                          {item.divisionId && item.divisionId !== 'umum' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-700 truncate">
                                {getDivisionShortLabel(item.divisionId, state.divisions)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">
                            {formatDateId(item.publishedAt.slice(0, 10))}
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                      <span className="mt-2 text-xs font-semibold text-emerald-800 whitespace-nowrap">
                        Baca →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Jajaran Pengurus RT 01 / RW 05 (Slide / Carousel) */}
      <section aria-labelledby="jajaran-pengurus-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h2
              id="jajaran-pengurus-heading"
              className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900"
            >
              Pengurus Inti {state.siteSettings.regionCode}
            </h2>
            <p className="text-xs text-slate-500">
              Ringkasan pengurus inti · Daftar lengkap bidang, Dewan Musyawarah &amp; PKK ada di halaman Struktur
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('struktur')}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap mr-1"
            >
              Semua Pengurus &amp; PKK →
            </button>
            <span className="hidden sm:inline text-xs font-mono text-slate-500 tabular-nums mr-1">
              {pengurusSlides.length > 0 ? activeSlide + 1 : 0}/{pengurusSlides.length}
            </span>
            <button
              type="button"
              onClick={() => handleStepSlide(-1)}
              aria-label="Geser pengurus ke kiri"
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleStepSlide(1)}
              aria-label="Geser pengurus ke kanan"
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={sliderRef}
          onScroll={handleSliderScroll}
          className="flex gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {pengurusSlides.map((person) => (
            <article
              key={person.key}
              className="w-[260px] sm:w-[calc(50%-8px)] lg:w-[calc(25%-12px)] shrink-0 snap-start bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-3.5"
            >
              <PortraitAvatar
                photoUrl={person.photoUrl}
                name={person.name}
                sizeClass="w-14 h-14"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-emerald-800 truncate">
                  {person.role}
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900 truncate mt-0.5">
                  {person.name}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">{person.sub}</p>
              </div>
            </article>
          ))}
        </div>

        {pengurusSlides.length > 1 && (
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {pengurusSlides.map((person, idx) => (
              <button
                key={person.key}
                type="button"
                onClick={() => scrollToSlide(idx)}
                aria-label={`Lihat ${person.name}`}
                className={`h-1.5 rounded-full transition-all ${
                  activeSlide === idx
                    ? 'w-5 bg-emerald-800'
                    : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4-Column Minimal KPI Strip */}
      <section
        aria-label="Ringkasan angka RT 01"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Kas {formatMonthId(activeKasMonth)}</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {reportedCount}/{state.divisions.length} Divisi
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Usulan Diproses</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {activeProposals.length} Aktif · {completedProposals.length} Selesai
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Agenda Terdekat</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {featuredAgenda ? formatDateId(featuredAgenda.date) : '-'}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Usulan Dipantau</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-bold text-emerald-800 tabular-nums">
            {watchedProposalIds.length} Usulan
          </div>
        </div>
      </section>

      {/* Visual Infografis Section */}
      <CivicInfographics
        divisions={state.divisions}
        treasury={state.treasury}
        divisionReports={state.divisionReports || []}
        proposals={state.proposals}
        agenda={state.agenda}
        monthKey={activeKasMonth}
      />

      {/* Compact Proposal Tracker + Next Activity Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <h2 className="font-display text-base font-bold text-slate-900">
              Progress Usulan Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('usulan')}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
            >
              Semua Usulan →
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {state.proposals.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm text-slate-500">
                  Belum ada usulan warga yang diajukan.
                </p>
                <button
                  type="button"
                  onClick={onOpenProposalForm}
                  className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                >
                  Ajukan Usulan Pertama →
                </button>
              </div>
            ) : (
              state.proposals.slice(0, 3).map((proposal) => {
                const meta = getStatusMeta(proposal.status);
                const stepIdx = getProposalStepIndex(proposal.status);
                const isWatched = watchedProposalIds.includes(proposal.id);

                return (
                  <button
                    key={proposal.id}
                    type="button"
                    onClick={() => onSelectProposal(proposal.id)}
                    className="w-full text-left py-3.5 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors block"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">
                            {proposal.code}
                          </span>
                          <span>·</span>
                          <span>{getDivisionShortLabel(proposal.divisionId, state.divisions)}</span>
                          {isWatched && (
                            <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                              · <Eye className="w-3 h-3" aria-hidden="true" /> Dipantau
                            </span>
                          )}
                        </div>
                        <h3 className="mt-0.5 text-sm font-semibold text-slate-900 truncate">
                          {proposal.title}
                        </h3>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${meta.textClass}`}
                      >
                        {proposal.status === 'Selesai' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {meta.label}
                      </span>
                    </div>

                    {proposal.status !== 'Ditolak' && (
                      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                        {PROPOSAL_STEPS.map((step, i) => (
                          <div
                            key={step}
                            title={step}
                            className={`h-1.5 rounded-sm ${
                              i <= stepIdx ? 'bg-emerald-700' : 'bg-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                    )}

                    <div className="mt-1.5 text-[11px] text-slate-400">
                      {formatRelativeTime(proposal.updatedAt)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Agenda Terdekat (Real Data from Agenda) */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <h2 className="font-display text-base font-bold text-slate-900">
                Agenda Terdekat
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('agenda')}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
              >
                Semua Agenda →
              </button>
            </div>

            {featuredAgenda ? (
              <div className="mt-4 space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-col items-center justify-center shrink-0">
                    <span className="text-[10px] font-semibold uppercase text-emerald-800">
                      {new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(
                        new Date(`${featuredAgenda.date}T00:00:00`)
                      )}
                    </span>
                    <span className="font-mono text-lg font-bold text-slate-900 leading-none tabular-nums">
                      {new Date(`${featuredAgenda.date}T00:00:00`).getDate()}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-emerald-800">
                        {getDivisionShortLabel(featuredAgenda.divisionId, state.divisions)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{featuredAgenda.category}</span>
                    </div>
                    <h3 className="mt-0.5 font-display text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                      {featuredAgenda.title}
                    </h3>
                  </div>
                </div>

                {featuredAgenda.description && (
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {featuredAgenda.description}
                  </p>
                )}

                <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>
                      {formatDateId(featuredAgenda.date)} · {featuredAgenda.startTime}–
                      {featuredAgenda.endTime} WIB
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">{featuredAgenda.location}</span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>{featuredAgenda.rsvpCount} warga terkonfirmasi hadir</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center space-y-2">
                <Calendar className="w-6 h-6 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="text-sm text-slate-500">Belum ada agenda kegiatan terjadwal.</p>
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 tabular-nums">
              {state.agenda.length} agenda tercatat
            </span>
            <button
              type="button"
              onClick={() => onNavigate('agenda')}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
            >
              Lihat Kalender Agenda →
            </button>
          </div>
        </div>
      </section>

      {/* Notulen Rapat Terbaru (Tampil di Beranda Warga) */}
      <section aria-labelledby="notulen-terbaru-heading" className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <h2
              id="notulen-terbaru-heading"
              className="font-display text-base sm:text-lg font-bold text-slate-900"
            >
              Notulen Rapat Terbaru
            </h2>
            <p className="text-xs text-slate-500">
              Ringkasan hasil musyawarah warga &amp; tuan rumah pertemuan
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('notulen')}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
          >
            Semua Notulen →
          </button>
        </div>

        {state.notulen.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500">
            Belum ada catatan notulen rapat yang diterbitkan.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[...state.notulen]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 3)
              .map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onSelectNotulen(note.id)}
                  className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/40 hover:bg-white transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                        {formatDateId(note.date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 truncate">
                        {getDivisionShortLabel(note.divisionId, state.divisions)}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                      {note.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-900">
                      <Home className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span className="truncate">{note.host || note.location}</span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed whitespace-pre-line">
                      {note.decisions}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate tabular-nums">{note.attendeesCount} peserta hadir</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 whitespace-nowrap shrink-0">
                      <FileText className="w-3 h-3" aria-hidden="true" />
                      Baca
                    </span>
                  </div>
                </button>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}
