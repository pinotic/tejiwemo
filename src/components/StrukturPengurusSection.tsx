import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Layers,
  Maximize2,
  Minimize2,
  Network,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PkkMember, RtOfficial } from '../types';
import { resolvePkkMemberSection } from './PengurusPkkPanel';

interface StrukturPengurusSectionProps {
  regionCode?: string;
  officials: RtOfficial[];
  pkkMembers: PkkMember[];
  onBackHome?: () => void;
}

type StrukturSubTab = 'bagan' | 'bagan_pkk' | 'pengurus_rt' | 'pkk';

const STRUKTUR_ASSET_URL = '/assets/aistudio/struktur-rt01-rw05_4e439f70.html';
const STRUKTUR_PKK_ASSET_URL = '/assets/aistudio/struktur-pkk-rt1-rw5_aa3136bd.html';

const RT_BIDANG_GROUPS: Array<{
  id: string;
  title: string;
  subtitle?: string;
  accentClass: string;
  members: Array<{ name: string; role?: string }>;
}> = [
  {
    id: 'inti-harian',
    title: 'Pengurus Inti & Pimpinan',
    subtitle: 'Struktur Harian RT.01 RW.05',
    accentClass: 'bg-slate-900 text-white',
    members: [
      { name: 'MOH. ALWI', role: 'Ketua RT' },
      { name: 'IMAM SYAFI’I', role: 'Wakil Ketua' },
      { name: 'YUSRIZAL HELMI', role: 'Sekretaris' },
      { name: 'MARTO HARI S.', role: 'Bendahara' },
      { name: 'NANIK WIJAYA', role: 'Ketua PKK' },
    ],
  },
  {
    id: 'bid-tik',
    title: 'Bid. Teknologi Informasi & Komunikasi',
    accentClass: 'bg-sky-800 text-white',
    members: [
      { name: 'MEGA SASONA', role: 'Koordinator Bidang' },
      { name: 'M. ALFIAN NUR', role: 'Anggota' },
      { name: 'SHOLEH AKBAR N.', role: 'Anggota' },
      { name: 'M. FAJAR S. AFANDI', role: 'Anggota' },
      { name: 'FUZZA DEWANGGA S.', role: 'Anggota' },
    ],
  },
  {
    id: 'bid-kamtibmas',
    title: 'Bid. Ketertiban & Ketentraman Masyarakat',
    accentClass: 'bg-sky-800 text-white',
    members: [
      { name: 'RIOH RULYA K.', role: 'Koordinator Bidang' },
      { name: 'YUDI ARIF H.', role: 'Anggota' },
      { name: 'MAIJED I. MURTADLO', role: 'Anggota' },
      { name: 'AHMAD MUJAHIDIN', role: 'Anggota' },
      { name: 'ALFIN NUR AFRIZAL', role: 'Anggota' },
    ],
  },
  {
    id: 'bid-pembangunan',
    title: 'Bid. Pembangunan & Kawasan Lingkungan',
    accentClass: 'bg-sky-800 text-white',
    members: [
      { name: 'BUDI DIDIK UTOMO', role: 'Koordinator Bidang' },
      { name: 'IWAN ARIF P.', role: 'Anggota' },
      { name: 'YUNIARDI MULYONO', role: 'Anggota' },
      { name: 'IGUSTI NGURAH K.', role: 'Anggota' },
      { name: 'H. SUTOYO', role: 'Anggota' },
    ],
  },
  {
    id: 'bid-pemuda',
    title: 'Bid. Kepemudaan & Seni Budaya',
    subtitle: 'Karang Taruna',
    accentClass: 'bg-sky-800 text-white',
    members: [
      { name: 'F. ALI AHMADA', role: 'Koordinator Bidang' },
      { name: 'MOH. KHOLIDIN', role: 'Anggota' },
      { name: 'AKHMAD SIDIQ', role: 'Anggota' },
      { name: 'DIAN NURDIANA', role: 'Anggota' },
      { name: 'BAGUS ANDI Y.', role: 'Anggota' },
      { name: 'TEGUH FIRMANSYAH', role: 'Anggota' },
    ],
  },
  {
    id: 'bid-sosial',
    title: 'Bid. Sosial Kemasyarakatan & Keagamaan',
    subtitle: 'Modin',
    accentClass: 'bg-sky-800 text-white',
    members: [
      { name: 'TEGUH KARJO M.', role: 'Koordinator Bidang' },
      { name: 'NUR A. FAUZI', role: 'Anggota' },
      { name: 'H. SUTOYO', role: 'Anggota' },
      { name: 'AGUS GATOT S.', role: 'Anggota' },
      { name: 'AHMAD', role: 'Anggota' },
      { name: 'JOKO PRASETYO', role: 'Anggota' },
    ],
  },
  {
    id: 'dewan-musyawarah',
    title: 'Dewan Musyawarah',
    subtitle: 'Konsultatif & Koordinatif',
    accentClass: 'bg-amber-400 text-slate-950',
    members: [
      { name: 'H. WAGE MUNAWAR' },
      { name: 'ABDURRACHMAN' },
      { name: 'H. IMAM MUKHOLIQ' },
      { name: 'SAIFUL BAKHRI' },
      { name: 'AGUS PURNOMO' },
      { name: 'ELLY DWI K.' },
      { name: 'H. EDY SUYANTO' },
      { name: 'FADDOL TUKUM' },
    ],
  },
];

const PKK_BAGAN_GROUPS: Array<{
  id: string;
  title: string;
  members: Array<{ name: string; role: string }>;
}> = [
  {
    id: 'pkk-penasihat',
    title: 'Penasihat PKK',
    members: [
      { name: 'Bu Sih Wage', role: 'Penasihat PKK' },
      { name: 'Bu Firdausiah', role: 'Penasihat PKK' },
      { name: 'Bu Ita Syukur', role: 'Penasihat PKK' },
      { name: 'Bu Nur Edy', role: 'Penasihat PKK' },
      { name: 'Bu Sukriyah Elly', role: 'Penasihat PKK' },
      { name: 'Bu Sri Anwar', role: 'Penasihat PKK' },
    ],
  },
  {
    id: 'pkk-inti-bagan',
    title: 'Pengurus Inti PKK (Bagan 2027 – 2031)',
    members: [
      { name: 'Bu Nanik Alwi', role: 'Ketua PKK' },
      { name: 'Bu Azizah Mega', role: 'Wakil Ketua PKK' },
      { name: 'Bu Sumiati Sidiq', role: 'Sekretaris PKK' },
      { name: 'Bu Aliyana Rizal', role: 'Bendahara PKK' },
    ],
  },
  {
    id: 'pkk-seksi-bagan',
    title: 'Seksi-seksi PKK',
    members: [
      { name: 'Bu Astunik Abdurrahman', role: 'Sie Arisan Wajib' },
      { name: 'Bu Srikah Teguh', role: 'Sie Arisan Beras' },
      { name: 'Bu Asriyah Joko', role: 'Sie Arisan Gula' },
      { name: 'Bu Evi Yuyun', role: 'Sie Sosial' },
      { name: 'Wahyu Wijayanti', role: 'Sie Tumpeng Pungkur' },
      { name: 'Bu Keni Udin', role: 'Sie Agustusan Karnaval' },
    ],
  },
  {
    id: 'pkk-dawis-bagan',
    title: 'Ketua Dawis',
    members: [
      { name: 'Bu Sih Wage', role: 'Ketua Dawis' },
      { name: 'Bu Puji Efriyati', role: 'Ketua Dawis' },
      { name: 'Bu Diyah Arofah', role: 'Ketua Dawis' },
      { name: 'Bu Suwatin Agus', role: 'Ketua Dawis' },
    ],
  },
  {
    id: 'pkk-agama-bagan',
    title: 'Sosial Keagamaan PKK',
    members: [
      { name: 'Bu Firdausiah', role: 'Sosial Keagamaan' },
      { name: 'Bu Sih Wage', role: 'Sosial Keagamaan' },
      { name: 'Bu Ines Fadhol', role: 'Sosial Keagamaan' },
      { name: 'Bu Supiani', role: 'Sosial Keagamaan' },
      { name: 'Bu Diyah Arofah', role: 'Sosial Keagamaan' },
      { name: 'Bu Ita Syukur', role: 'Sosial Keagamaan' },
      { name: 'Bu Nur Edy', role: 'Sosial Keagamaan' },
    ],
  },
  {
    id: 'pkk-masyarakat-bagan',
    title: 'Sosial Kemasyarakatan PKK',
    members: [
      { name: 'Bu Asriyah Joko', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Keni Udin', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Wahyu', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Lia Rio', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Wuri Ari', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Janah Bagio', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Puji Efriyati', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Ida Iwan', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Solihah', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Atta Imam', role: 'Sosial Kemasyarakatan' },
      { name: 'Bu Aisyah', role: 'Sosial Kemasyarakatan' },
    ],
  },
];

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(Bpk\.|Ibu|H\.|Hj\.|Sdr\.)\s*/gi, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function StrukturPengurusSection({
  regionCode = 'RT 01 / RW 05',
  officials,
  pkkMembers,
  onBackHome,
}: StrukturPengurusSectionProps) {
  const [subTab, setSubTab] = useState<StrukturSubTab>('bagan');
  const [searchQuery, setSearchQuery] = useState('');

  // Bagan iframe state
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [iframeHeight, setIframeHeight] = useState<number>(980);
  const [loaded, setLoaded] = useState(false);
  const [mobileZoomed, setMobileZoomed] = useState(false);

  // Accordion states for dense mobile lists (default first 2 open on RT, all open on PKK)
  const [openRtGroups, setOpenRtGroups] = useState<Record<string, boolean>>(() => ({
    'inti-harian': true,
    'bid-tik': true,
    'bid-kamtibmas': true,
    'bid-pembangunan': false,
    'bid-pemuda': false,
    'bid-sosial': false,
    'dewan-musyawarah': false,
  }));

  const [openPkkGroups, setOpenPkkGroups] = useState<Record<string, boolean>>({});

  const measureTimersRef = useRef<number[]>([]);

  const isBaganTab = subTab === 'bagan' || subTab === 'bagan_pkk';
  const activeBaganUrl =
    subTab === 'bagan_pkk' ? STRUKTUR_PKK_ASSET_URL : STRUKTUR_ASSET_URL;

  const measureIframeHeight = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const rootEl = doc.querySelector('.struktur, .wrap') || doc.body;
      if (!rootEl) return;
      const measured = Math.ceil(rootEl.getBoundingClientRect().height) + 28;
      if (measured > 200) {
        setIframeHeight((prev) => (Math.abs(prev - measured) >= 4 ? measured : prev));
      }
    } catch {
      // Ignore cross-origin edge cases safely
    }
  }, []);

  const clearMeasureTimers = useCallback(() => {
    if (measureTimersRef.current.length > 0) {
      measureTimersRef.current.forEach((id) => window.clearTimeout(id));
      measureTimersRef.current = [];
    }
  }, []);

  const scheduleMeasureIframeHeight = useCallback(
    (delays: number[] = [60]) => {
      clearMeasureTimers();
      measureTimersRef.current = delays.map((ms) =>
        window.setTimeout(() => {
          measureIframeHeight();
        }, ms)
      );
    },
    [clearMeasureTimers, measureIframeHeight]
  );

  useEffect(() => {
    const handleResize = () => scheduleMeasureIframeHeight([100, 320]);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearMeasureTimers();
    };
  }, [scheduleMeasureIframeHeight, clearMeasureTimers]);

  useEffect(() => {
    if (isBaganTab) {
      scheduleMeasureIframeHeight([60, 280]);
    } else {
      clearMeasureTimers();
    }
  }, [isBaganTab, subTab, mobileZoomed, scheduleMeasureIframeHeight, clearMeasureTimers]);

  const handleSelectSubTab = (nextTab: StrukturSubTab) => {
    if (nextTab === subTab) return;
    if (nextTab === 'bagan' || nextTab === 'bagan_pkk') {
      setLoaded(false);
      setIframeHeight(nextTab === 'bagan_pkk' ? 1050 : 980);
    }
    setSubTab(nextTab);
  };

  const handleIframeLoad = () => {
    setLoaded(true);
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (doc) {
        if (doc.body) {
          doc.body.style.padding = '8px';
          if (subTab === 'bagan') {
            doc.body.style.background = '#ffffff';
          }
        }
        scheduleMeasureIframeHeight([20, 180, 500]);
        if (doc.fonts?.ready) {
          doc.fonts.ready
            .then(() => {
              measureIframeHeight();
            })
            .catch(() => {});
        }
      }
    } catch {
      // Fallback height already set
    }
  };

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    } else {
      window.print();
    }
  };

  // Unified live search across RT Officials, RT Bidang Directory, and PKK Members
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const results: Array<{
      key: string;
      name: string;
      position: string;
      groupLabel: string;
      source: 'RT' | 'PKK';
      photoUrl?: string;
    }> = [];
    const seenKeys = new Set<string>();

    for (const off of officials) {
      if (
        off.name.toLowerCase().includes(q) ||
        off.position.toLowerCase().includes(q) ||
        off.block.toLowerCase().includes(q)
      ) {
        const dedupeKey = `rt-${off.name.toLowerCase()}-${off.position.toLowerCase()}`;
        seenKeys.add(dedupeKey);
        results.push({
          key: `off-${off.id}`,
          name: off.name,
          position: off.position,
          groupLabel: off.roleGroup === 'inti' ? 'Pengurus Inti RT' : 'Koordinator RT',
          source: 'RT',
          photoUrl: off.photoUrl,
        });
      }
    }

    for (const grp of RT_BIDANG_GROUPS) {
      const groupMatched =
        grp.title.toLowerCase().includes(q) ||
        (grp.subtitle || '').toLowerCase().includes(q);
      for (const m of grp.members) {
        if (
          groupMatched ||
          m.name.toLowerCase().includes(q) ||
          (m.role || '').toLowerCase().includes(q)
        ) {
          const dedupeKey = `rt-${m.name.toLowerCase()}-${(m.role || '').toLowerCase()}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            results.push({
              key: `bid-${grp.id}-${m.name}`,
              name: m.name,
              position: m.role || 'Anggota',
              groupLabel: grp.subtitle ? `${grp.title} (${grp.subtitle})` : grp.title,
              source: 'RT',
            });
          }
        }
      }
    }

    for (const p of pkkMembers) {
      const resolved = resolvePkkMemberSection(p);
      if (
        p.name.toLowerCase().includes(q) ||
        p.position.toLowerCase().includes(q) ||
        (p.note || '').toLowerCase().includes(q) ||
        resolved.groupTitle.toLowerCase().includes(q)
      ) {
        const dedupeKey = `pkk-${p.name.toLowerCase()}-${p.position.toLowerCase()}`;
        seenKeys.add(dedupeKey);
        results.push({
          key: `pkk-${p.id}`,
          name: p.name,
          position: p.position,
          groupLabel: resolved.groupTitle,
          source: 'PKK',
          photoUrl: p.photoUrl,
        });
      }
    }

    for (const grp of PKK_BAGAN_GROUPS) {
      const groupMatched = grp.title.toLowerCase().includes(q);
      for (const m of grp.members) {
        if (
          groupMatched ||
          m.name.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q)
        ) {
          const dedupeKey = `pkk-${m.name.toLowerCase()}-${m.role.toLowerCase()}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            results.push({
              key: `pkk-bagan-${grp.id}-${m.name}-${m.role}`,
              name: m.name,
              position: m.role,
              groupLabel: grp.title,
              source: 'PKK',
            });
          }
        }
      }
    }

    return results;
  }, [searchQuery, officials, pkkMembers]);

  const pkkGrouped = useMemo(() => {
    const intiMembers: PkkMember[] = [];
    const sieBuckets = new Map<string, { title: string; members: PkkMember[] }>();
    const anggotaMembers: PkkMember[] = [];

    for (const m of pkkMembers) {
      const resolved = resolvePkkMemberSection(m);
      if (resolved.category === 'inti') {
        intiMembers.push(m);
      } else if (resolved.category === 'sie') {
        const sieTitle = resolved.sieName || 'Sie. Umum';
        const sieKey = `sie:${sieTitle.toLowerCase()}`;
        const bucket = sieBuckets.get(sieKey);
        if (bucket) {
          bucket.members.push(m);
        } else {
          sieBuckets.set(sieKey, { title: sieTitle, members: [m] });
        }
      } else {
        anggotaMembers.push(m);
      }
    }

    const groups: Array<{
      id: string;
      shortLabel: string;
      label: string;
      description: string;
      badgeClass: string;
      members: PkkMember[];
    }> = [];

    if (intiMembers.length > 0) {
      groups.push({
        id: 'inti',
        shortLabel: 'Inti PKK',
        label: 'Pengurus Inti PKK',
        description: 'Ketua, Wakil Ketua, Sekretaris & Bendahara TP PKK',
        badgeClass: 'bg-teal-50 text-teal-900 border-teal-200',
        members: intiMembers,
      });
    }

    for (const [sieKey, bucket] of sieBuckets.entries()) {
      groups.push({
        id: sieKey,
        shortLabel: 'Sie.',
        label: bucket.title,
        description: `Pengurus & anggota ${bucket.title}`,
        badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
        members: bucket.members,
      });
    }

    if (anggotaMembers.length > 0) {
      groups.push({
        id: 'anggota',
        shortLabel: 'Anggota',
        label: 'Anggota & Kader PKK Lainnya',
        description: 'Kader Dasawisma dan anggota aktif PKK',
        badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
        members: anggotaMembers,
      });
    }

    return groups;
  }, [pkkMembers]);

  const allRtExpanded = RT_BIDANG_GROUPS.every((g) => openRtGroups[g.id]);
  const allPkkExpanded = pkkGrouped.every((g) => openPkkGroups[g.id] ?? true);

  return (
    <section aria-labelledby="struktur-page-heading" className="space-y-5">
      {/* Header + Unified Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kembali ke Home</span>
              </button>
            )}
            <h1
              id="struktur-page-heading"
              className="font-display text-lg sm:text-2xl font-bold text-slate-900 tracking-tight"
            >
              Struktur Pengurus &amp; PKK {regionCode}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Periode 2027 – 2031 · Kelurahan Dinoyo, Kecamatan Lowokwaru, Kota Malang.
            </p>
          </div>

          <div className="w-full lg:w-80">
            <label htmlFor="struktur-search-input" className="sr-only">
              Cari nama pengurus RT atau PKK
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="struktur-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, bidang, atau Sie. PKK..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div
            role="tablist"
            aria-label="Kategori struktur organisasi"
            className="flex flex-wrap gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'bagan'}
              onClick={() => handleSelectSubTab('bagan')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                subTab === 'bagan'
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Network className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Bagan Struktur RT</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'bagan_pkk'}
              onClick={() => handleSelectSubTab('bagan_pkk')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                subTab === 'bagan_pkk'
                  ? 'bg-teal-800 text-white border-teal-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Network className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Bagan Struktur PKK</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'pengurus_rt'}
              onClick={() => handleSelectSubTab('pengurus_rt')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                subTab === 'pengurus_rt'
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pengurus RT &amp; Bidang</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'pkk'}
              onClick={() => handleSelectSubTab('pkk')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                subTab === 'pkk'
                  ? 'bg-teal-800 text-white border-teal-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <HeartHandshake className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pengurus PKK ({pkkMembers.length})</span>
            </button>
          </div>

          {isBaganTab && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="sm:hidden inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMobileZoomed(false)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    !mobileZoomed
                      ? 'bg-white text-emerald-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pas Layar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileZoomed(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    mobileZoomed
                      ? 'bg-white text-emerald-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Perbesar</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cetak Bagan</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Unified Quick Search Results */}
      {searchResults !== null && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Hasil Pencarian “{searchQuery.trim()}” ({searchResults.length})
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
            >
              Reset Pencarian
            </button>
          </div>

          {searchResults.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Tidak ditemukan nama pengurus RT maupun anggota PKK yang cocok.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {searchResults.map((item) => (
                <div
                  key={item.key}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center gap-3"
                >
                  {item.photoUrl ? (
                    <img
                      src={item.photoUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-lg font-display text-xs font-bold flex items-center justify-center shrink-0 border ${
                        item.source === 'PKK'
                          ? 'bg-teal-50 text-teal-900 border-teal-200'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      }`}
                    >
                      {getInitials(item.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                          item.source === 'PKK'
                            ? 'bg-teal-100 text-teal-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {item.source}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600 truncate">
                        {item.position}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.groupLabel}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 1 & 2: Bagan Struktur RT / Bagan Struktur PKK */}
      {isBaganTab && (
        <div className="space-y-2">
          {mobileZoomed && (
            <p className="sm:hidden text-[11px] text-slate-500 px-1">
              Mode diperbesar aktif — geser ke kiri/kanan untuk membaca detail tiap bagian dengan tulisan lebih besar.
            </p>
          )}
          <div className="relative bg-white border border-slate-200 rounded-2xl p-2 sm:p-5 overflow-x-auto shadow-xs">
            {!loaded && (
              <div className="py-12 text-center text-xs text-slate-500">
                {subTab === 'bagan_pkk'
                  ? 'Memuat bagan struktur PKK...'
                  : 'Memuat bagan struktur pengurus...'}
              </div>
            )}
            <div
              className={
                mobileZoomed
                  ? 'min-w-[760px] sm:min-w-0 sm:w-full mx-auto'
                  : 'w-full mx-auto'
              }
            >
              <iframe
                key={activeBaganUrl}
                ref={iframeRef}
                src={activeBaganUrl}
                title={
                  subTab === 'bagan_pkk'
                    ? 'Struktur Pengurus PKK RT 1 / RW 5 Periode 2027 – 2031'
                    : 'Struktur Pengurus RT.01 RW.05 Periode 2027 – 2031'
                }
                onLoad={handleIframeLoad}
                scrolling="no"
                style={{ height: loaded ? `${iframeHeight}px` : '0px' }}
                className={`w-full border-0 block transition-opacity duration-200 ${
                  loaded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Pengurus RT & Bidang (Ringkas, Accordion HP, Pencarian) */}
      {subTab === 'pengurus_rt' && (
        <div className="space-y-6">
          {/* Profil Pengurus & Koordinator Portal (Editable via Admin) */}
          {officials.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Kontak &amp; Profil Pengurus Portal ({officials.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pengurus inti dan koordinator aktif yang dikelola langsung oleh admin RT.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {officials.map((off) => (
                  <div
                    key={off.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center gap-3"
                  >
                    {off.photoUrl ? (
                      <img
                        src={off.photoUrl}
                        alt={off.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {getInitials(off.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-emerald-800 truncate">
                        {off.position}
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {off.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {off.block}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direktori Bidang Kerja & Lembaga RT (2027 - 2031) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Daftar Pengurus per Bidang &amp; Lembaga (2027 – 2031)
                </h2>
                <p className="text-xs text-slate-500">
                  Ketuk tiap bidang di HP untuk membuka atau melipat daftar nama anggota.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !allRtExpanded;
                  const map: Record<string, boolean> = {};
                  for (const g of RT_BIDANG_GROUPS) map[g.id] = next;
                  setOpenRtGroups(map);
                }}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
              >
                {allRtExpanded ? 'Lipat Semua' : 'Buka Semua'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
              {RT_BIDANG_GROUPS.map((grp) => {
                const isOpen = Boolean(openRtGroups[grp.id]);
                return (
                  <article
                    key={grp.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenRtGroups((prev) => ({
                          ...prev,
                          [grp.id]: !prev[grp.id],
                        }))
                      }
                      aria-expanded={isOpen}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 ${grp.accentClass}`}
                    >
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold leading-snug">
                          {grp.title}
                        </h3>
                        {grp.subtitle && (
                          <div className="text-[11px] opacity-85 mt-0.5">
                            {grp.subtitle}
                          </div>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono opacity-90 shrink-0">
                        <span>{grp.members.length}</span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <ul className="divide-y divide-slate-100 px-4 py-1.5">
                        {grp.members.map((m, idx) => (
                          <li
                            key={`${grp.id}-${m.name}-${idx}`}
                            className="py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <span
                              className={
                                idx === 0 || grp.id === 'inti-harian'
                                  ? 'font-bold text-slate-900'
                                  : 'font-medium text-slate-700'
                              }
                            >
                              {m.name}
                            </span>
                            {m.role && (
                              <span className="text-[11px] text-slate-500 shrink-0">
                                {m.role}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Pengurus PKK (Dikelola dari Dashboard Admin) */}
      {subTab === 'pkk' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-teal-900 to-emerald-900 text-white rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-200">
                Tim Penggerak PKK · {regionCode}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold mt-0.5">
                Susunan Pengurus &amp; Kader PKK Dinoyo
              </h2>
              <p className="text-xs text-teal-100/90 mt-1">
                Pengurus inti dan seksi-seksi (Sie.) PKK yang diperbarui langsung oleh pengurus melalui dashboard admin.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectSubTab('bagan_pkk')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-950 bg-white hover:bg-teal-50 rounded-xl transition-colors"
              >
                <Network className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lihat Bagan PKK</span>
              </button>
              <div className="flex items-center gap-3 bg-white/10 border border-white/15 rounded-xl px-4 py-2.5">
                <Users className="w-5 h-5 text-teal-200" aria-hidden="true" />
                <div>
                  <div className="font-mono text-lg font-bold leading-none tabular-nums">
                    {pkkMembers.length}
                  </div>
                  <div className="text-[11px] text-teal-100 mt-0.5">Personel PKK</div>
                </div>
              </div>
            </div>
          </div>

          {pkkGrouped.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <HeartHandshake
                className="w-7 h-7 text-teal-700 mx-auto"
                aria-hidden="true"
              />
              <div className="text-sm font-semibold text-slate-900">
                Data Pengurus PKK Belum Ditambahkan
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Admin atau Pengurus RT dapat mengisi susunan Pengurus Inti PKK dan seksi-seksi (Sie.) melalui menu <strong>Pengurus PKK</strong> di dashboard admin.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-xs text-slate-500">
                  Menampilkan {pkkGrouped.length} kelompok aktif ({pkkMembers.length} nama).
                </p>
                {pkkGrouped.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !allPkkExpanded;
                      const nextMap: Record<string, boolean> = {};
                      for (const g of pkkGrouped) {
                        nextMap[g.id] = next;
                      }
                      setOpenPkkGroups(nextMap);
                    }}
                    className="text-xs font-semibold text-teal-800 hover:text-teal-950 whitespace-nowrap"
                  >
                    {allPkkExpanded ? 'Lipat Semua' : 'Buka Semua'}
                  </button>
                )}
              </div>

              <div className="space-y-4">
                {pkkGrouped.map((grp) => {
                  const isOpen = openPkkGroups[grp.id] ?? true;
                  return (
                    <section
                      key={grp.id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setOpenPkkGroups((prev) => ({
                            ...prev,
                            [grp.id]: !(prev[grp.id] ?? true),
                          }))
                        }
                        aria-expanded={isOpen}
                        className="w-full px-4 sm:px-5 py-3.5 bg-slate-50/80 hover:bg-slate-100/70 border-b border-slate-100 flex items-center justify-between gap-3 text-left transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${grp.badgeClass}`}
                            >
                              {grp.shortLabel}
                            </span>
                            <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                              {grp.label}
                            </h3>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {grp.description}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 shrink-0">
                          <span>{grp.members.length} orang</span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                      </button>

                      {isOpen && (
                        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {grp.members.map((member) => (
                            <div
                              key={member.id}
                              className="p-3 rounded-xl border border-slate-200 bg-white flex items-center gap-3"
                            >
                              {member.photoUrl ? (
                                <img
                                  src={member.photoUrl}
                                  alt={member.name}
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 font-display font-bold text-xs flex items-center justify-center shrink-0">
                                  {getInitials(member.name)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold text-teal-800 truncate">
                                  {member.position}
                                </div>
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  {member.name}
                                </div>
                                {member.note && (
                                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                    {member.note}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
