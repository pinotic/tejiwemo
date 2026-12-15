import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileText,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Mail,
  Newspaper,
  Pencil,
  Plus,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { authFetch } from '../lib/auth';
import {
  formatDateId,
  formatMonthId,
  formatRelativeTime,
  formatRupiah,
  getDivisionShortLabel,
  getStatusMeta,
  getTodayDateKey,
  PROPOSAL_STEPS,
} from '../lib/format';
import { compressImageFile } from '../lib/imageUpload';
import { userHasPermission } from '../lib/permissions';
import type {
  AgendaItem,
  AuthUser,
  CashEntryLine,
  DivisionCashReport,
  DivisionId,
  DivisionInfo,
  HeroConfig,
  MeetingNoteItem,
  NewsItem,
  NotificationItem,
  OfficialsSortMode,
  PkkMember,
  ProposalItem,
  ProposalStatus,
  ProposalUrgency,
  RtOfficial,
  SiteSettings,
  TreasuryTransaction,
  UrgentAlertItem,
} from '../types';
import { PengurusAlertPanel } from './PengurusAlertPanel';
import { PengurusNotulenPanel } from './PengurusNotulenPanel';
import { PengurusPkkPanel } from './PengurusPkkPanel';
import { PengurusSuratOtomatisPanel } from './PengurusSuratOtomatisPanel';
import { InstagramIcon, TikTokIcon, YouTubeIcon } from './SocialLinksBar';
import { SuperadminSiteSettingsPanel } from './SuperadminSiteSettingsPanel';
import { SuperadminUsersPanel } from './SuperadminUsersPanel';

export type DashboardTool =
  | 'input_kas'
  | 'alert_prioritas'
  | 'kelola_divisi'
  | 'kelola_notulen'
  | 'tambah_agenda'
  | 'surat_undangan'
  | 'buat_berita'
  | 'kelola_usulan'
  | 'kelola_notifikasi'
  | 'edit_hero'
  | 'edit_pengurus'
  | 'kelola_pkk'
  | 'identitas_web'
  | 'akun_pengurus';

interface PengurusDashboardPanelProps {
  authUser: AuthUser;
  activeTool: DashboardTool;
  siteSettings: SiteSettings;
  hero: HeroConfig;
  officials: RtOfficial[];
  officialsSortMode: OfficialsSortMode;
  pkkMembers: PkkMember[];
  divisions: DivisionInfo[];
  treasury: TreasuryTransaction[];
  divisionReports: DivisionCashReport[];
  agenda: AgendaItem[];
  news: NewsItem[];
  notulen: MeetingNoteItem[];
  proposals: ProposalItem[];
  notifications: NotificationItem[];
  alerts: UrgentAlertItem[];
}

const HERO_PRESETS = [
  {
    label: 'Balai Warga Dinoyo',
    url: '/src/assets/images/hero_dinoyo_rt01_1794982207800.jpg',
  },
  {
    label: 'Kerja Bakti Warga',
    url: '/src/assets/images/kegiatan_kerja_bakti_1794973651734.jpg',
  },
  {
    label: 'Posyandu & Sosial',
    url: '/src/assets/images/kegiatan_posyandu_1794973652119.jpg',
  },
  {
    label: 'Ronda & Keamanan',
    url: '/src/assets/images/kegiatan_ronda_malam_1794973653012.jpg',
  },
];

const PORTRAIT_PRESETS = [
  { label: 'Ketua RT', url: '/src/assets/images/pengurus_ketua_rt_1794982800746.jpg' },
  { label: 'Sekretaris', url: '/src/assets/images/pengurus_sekretaris_rt_1794982801152.jpg' },
  { label: 'Bendahara', url: '/src/assets/images/pengurus_bendahara_rt_1794982800996.jpg' },
  { label: 'Koor. Kebersihan', url: '/src/assets/images/koordinator_kebersihan_1794982802849.jpg' },
  { label: 'Koor. Keamanan', url: '/src/assets/images/koordinator_keamanan_1794982803960.jpg' },
  { label: 'Koor. Sosial', url: '/src/assets/images/koordinator_sosial_1794982804581.jpg' },
  { label: 'Koor. Pemuda', url: '/src/assets/images/koordinator_pemuda_1794982803573.jpg' },
  { label: 'Koor. Infrastruktur', url: '/src/assets/images/koordinator_infrastruktur_1794982804740.jpg' },
];

type CashLineDraft = { id: string; amount: string; description: string };

const DEFAULT_NEWS_CATEGORIES = [
  'Pengumuman',
  'Lingkungan',
  'Keamanan',
  'Kesehatan',
  'Sosial',
];

const makeBlankCashLine = (prefix: string): CashLineDraft => ({
  id: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  amount: '',
  description: '',
});

export function PengurusDashboardPanel({
  authUser,
  activeTool,
  siteSettings,
  hero,
  officials,
  officialsSortMode,
  pkkMembers,
  divisions,
  treasury,
  divisionReports,
  agenda,
  news,
  notulen,
  proposals,
  notifications,
  alerts,
}: PengurusDashboardPanelProps) {
  // Laporan Kas Divisi states
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [repDivision, setRepDivision] = useState<DivisionId>(divisions[0]?.id || 'kebersihan');
  const [repDate, setRepDate] = useState(() => getTodayDateKey());
  const [repOpeningOverride, setRepOpeningOverride] = useState(false);
  const [repOpeningInput, setRepOpeningInput] = useState('0');
  const [repIncomes, setRepIncomes] = useState<CashLineDraft[]>(() => [makeBlankCashLine('in')]);
  const [repExpenses, setRepExpenses] = useState<CashLineDraft[]>(() => [makeBlankCashLine('out')]);
  const [repNotes, setRepNotes] = useState('');
  const [repRecorder, setRepRecorder] = useState(authUser.displayName || 'Bendahara RT 01');
  const [txFilterDiv, setTxFilterDiv] = useState<'all' | DivisionId>('all');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txFeedback, setTxFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);
  const [confirmDeleteKasLineId, setConfirmDeleteKasLineId] = useState<string | null>(null);

  // Add / Edit / Reorder Division states
  const [editingDivId, setEditingDivId] = useState<string | null>(null);
  const [divName, setDivName] = useState('');
  const [divShortName, setDivShortName] = useState('');
  const [divCoordinator, setDivCoordinator] = useState('');
  const [divBudget, setDivBudget] = useState('12000000');
  const [divDesc, setDivDesc] = useState('');
  const [divSubmitting, setDivSubmitting] = useState(false);
  const [reorderingDivisions, setReorderingDivisions] = useState(false);
  const [divFeedback, setDivFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteDivId, setConfirmDeleteDivId] = useState<string | null>(null);

  // Kelola Notifikasi states
  const [notifBusyId, setNotifBusyId] = useState<string | null>(null);
  const [confirmClearNotifs, setConfirmClearNotifs] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Tambah / Edit Agenda states
  const [editingAgdId, setEditingAgdId] = useState<string | null>(null);
  const [agdTitle, setAgdTitle] = useState('');
  const [agdDate, setAgdDate] = useState(() => getTodayDateKey());
  const [agdStart, setAgdStart] = useState('08:00');
  const [agdEnd, setAgdEnd] = useState('10:00');
  const [agdLocation, setAgdLocation] = useState('');
  const [agdDivision, setAgdDivision] = useState<DivisionId>(divisions[0]?.id || 'kebersihan');
  const [customAgdDivisions, setCustomAgdDivisions] = useState<string[]>([]);
  const [addingAgdDivision, setAddingAgdDivision] = useState(false);
  const [newAgdDivisionInput, setNewAgdDivisionInput] = useState('');
  const [agdCategory, setAgdCategory] = useState('Kegiatan RT');
  const [agdDesc, setAgdDesc] = useState('');
  const [agdSubmitting, setAgdSubmitting] = useState(false);
  const [agdFeedback, setAgdFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteAgdId, setConfirmDeleteAgdId] = useState<string | null>(null);
  const [expandedAgendaId, setExpandedAgendaId] = useState<string | null>(null);

  // Buat / Edit Berita states
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState('Pengumuman');
  const [customNewsCategories, setCustomNewsCategories] = useState<string[]>([]);
  const [addingNewsCategory, setAddingNewsCategory] = useState(false);
  const [newNewsCategoryInput, setNewNewsCategoryInput] = useState('');
  const [newsDivision, setNewsDivision] = useState<DivisionId>('');
  const [customNewsDivisions, setCustomNewsDivisions] = useState<string[]>([]);
  const [addingNewsDivision, setAddingNewsDivision] = useState(false);
  const [newNewsDivisionInput, setNewNewsDivisionInput] = useState('');
  const [newsAuthor, setNewsAuthor] = useState(authUser.displayName || 'Pengurus RT 01 / RW 05');
  const [newsImageUrl, setNewsImageUrl] = useState('');
  const [newsImageSizeKb, setNewsImageSizeKb] = useState<number | null>(null);
  const [newsUploading, setNewsUploading] = useState(false);
  const [newsSummary, setNewsSummary] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsSubmitting, setNewsSubmitting] = useState(false);
  const [newsFeedback, setNewsFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteNewsId, setConfirmDeleteNewsId] = useState<string | null>(null);

  const availableNewsCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushCategory = (raw: string | undefined) => {
      const trimmed = (raw || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(trimmed);
      }
    };
    DEFAULT_NEWS_CATEGORIES.forEach(pushCategory);
    news.forEach((item) => pushCategory(item.category));
    customNewsCategories.forEach(pushCategory);
    pushCategory(newsCategory);
    return list;
  }, [news, customNewsCategories, newsCategory]);

  const availableAgdDivisions = useMemo(() => {
    const map = new Map<string, string>();
    divisions.forEach((d) => map.set(d.id, d.shortName));
    const pushCustom = (raw: string | undefined) => {
      const trimmed = (raw || '').trim();
      if (!trimmed || map.has(trimmed)) return;
      map.set(trimmed, getDivisionShortLabel(trimmed, divisions));
    };
    agenda.forEach((a) => pushCustom(a.divisionId));
    customAgdDivisions.forEach(pushCustom);
    pushCustom(agdDivision);
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [divisions, agenda, customAgdDivisions, agdDivision]);

  const availableNewsDivisions = useMemo(() => {
    const map = new Map<string, string>();
    divisions.forEach((d) => map.set(d.id, d.shortName));
    const pushCustom = (raw: string | undefined) => {
      const trimmed = (raw || '').trim();
      if (!trimmed || trimmed === 'umum' || map.has(trimmed)) return;
      map.set(trimmed, getDivisionShortLabel(trimmed, divisions));
    };
    news.forEach((n) => pushCustom(n.divisionId));
    customNewsDivisions.forEach(pushCustom);
    pushCustom(newsDivision);
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [divisions, news, customNewsDivisions, newsDivision]);

  // Kelola Usulan states (Add, Edit, Status Update, Delete)
  const [propFormMode, setPropFormMode] = useState<'create' | 'edit'>('create');
  const [editingPropId, setEditingPropId] = useState<string | null>(null);
  const [propTitle, setPropTitle] = useState('');
  const [propDivision, setPropDivision] = useState<DivisionId>(divisions[0]?.id || 'infrastruktur');
  const [propResident, setPropResident] = useState('');
  const [propBlock, setPropBlock] = useState('');
  const [propUrgency, setPropUrgency] = useState<ProposalUrgency>('Normal');
  const [propBudget, setPropBudget] = useState('0');
  const [propDesc, setPropDesc] = useState('');
  const [propSubmitting, setPropSubmitting] = useState(false);
  const [propFeedback, setPropFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [statusPropId, setStatusPropId] = useState<string | null>(null);
  const [nextPropStatus, setNextPropStatus] = useState<ProposalStatus>('Ditinjau');
  const [statusPropNote, setStatusPropNote] = useState('');
  const [confirmDeletePropId, setConfirmDeletePropId] = useState<string | null>(null);

  // Edit Hero states
  const [heroEyebrow, setHeroEyebrow] = useState(hero.eyebrow);
  const [heroTitle, setHeroTitle] = useState(hero.title);
  const [heroSubtitle, setHeroSubtitle] = useState(hero.subtitle);
  const [heroImageUrl, setHeroImageUrl] = useState(hero.imageUrl);
  const [heroPrimaryCta, setHeroPrimaryCta] = useState(hero.primaryCtaLabel);
  const [heroSecondaryCta, setHeroSecondaryCta] = useState(hero.secondaryCtaLabel);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroSubmitting, setHeroSubmitting] = useState(false);
  const [heroFeedback, setHeroFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setHeroEyebrow(hero.eyebrow);
    setHeroTitle(hero.title);
    setHeroSubtitle(hero.subtitle);
    setHeroImageUrl(hero.imageUrl);
    setHeroPrimaryCta(hero.primaryCtaLabel);
    setHeroSecondaryCta(hero.secondaryCtaLabel);
  }, [hero]);

  // Edit Social Links states (inside Edit Hero panel for pengurus & superadmin)
  const [socialIgUrl, setSocialIgUrl] = useState(siteSettings.instagramUrl ?? '');
  const [socialTtUrl, setSocialTtUrl] = useState(siteSettings.tiktokUrl ?? '');
  const [socialYtUrl, setSocialYtUrl] = useState(siteSettings.youtubeUrl ?? '');
  const [socialSaving, setSocialSaving] = useState(false);
  const [socialFeedback, setSocialFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    setSocialIgUrl(siteSettings.instagramUrl ?? '');
    setSocialTtUrl(siteSettings.tiktokUrl ?? '');
    setSocialYtUrl(siteSettings.youtubeUrl ?? '');
  }, [siteSettings.instagramUrl, siteSettings.tiktokUrl, siteSettings.youtubeUrl]);

  // Edit Jajaran Pengurus states
  const [editingOfficialId, setEditingOfficialId] = useState<string | null>(null);
  const [editOffName, setEditOffName] = useState('');
  const [editOffPosition, setEditOffPosition] = useState('');
  const [editOffRoleGroup, setEditOffRoleGroup] = useState<'inti' | 'koordinator'>('inti');
  const [editOffBlock, setEditOffBlock] = useState('');
  const [editOffPhoto, setEditOffPhoto] = useState('');
  const [newOffName, setNewOffName] = useState('');
  const [newOffPosition, setNewOffPosition] = useState('');
  const [newOffRoleGroup, setNewOffRoleGroup] = useState<'inti' | 'koordinator'>('inti');
  const [newOffBlock, setNewOffBlock] = useState('');
  const [newOffPhoto, setNewOffPhoto] = useState(PORTRAIT_PRESETS[0].url);
  const [confirmDeleteOffId, setConfirmDeleteOffId] = useState<string | null>(null);
  const [reorderingOfficials, setReorderingOfficials] = useState(false);

  const [photoUploadingTarget, setPhotoUploadingTarget] = useState<
    'edit_off' | 'new_off' | null
  >(null);
  const [pengurusSubmitting, setPengurusSubmitting] = useState(false);
  const [pengurusFeedback, setPengurusFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const effectiveRepDivision = divisions.some((d) => d.id === repDivision)
    ? repDivision
    : divisions[0]?.id || '';

  const effectiveAgdDivision = agdDivision.trim() || divisions[0]?.id || 'Pengurus RT';

  const effectivePropDivision = divisions.some((d) => d.id === propDivision)
    ? propDivision
    : divisions[0]?.id || '';

  const chronoReportsForDiv = divisionReports
    .filter((r) => r.divisionId === effectiveRepDivision && r.id !== editingReportId)
    .sort((a, b) => {
      const mCmp = a.monthKey.localeCompare(b.monthKey);
      if (mCmp !== 0) return mCmp;
      const dCmp = a.date.localeCompare(b.date);
      if (dCmp !== 0) return dCmp;
      return a.updatedAt.localeCompare(b.updatedAt);
    });
  const targetMonthKey = (repDate || getTodayDateKey()).slice(0, 7);
  const editingExistingReport = editingReportId
    ? divisionReports.find((r) => r.id === editingReportId)
    : undefined;
  const targetUpdatedBoundary = editingExistingReport
    ? editingExistingReport.updatedAt
    : '9999-12-31T23:59:59.999Z';
  const priorReports = chronoReportsForDiv.filter((r) => {
    if (r.monthKey !== targetMonthKey) return r.monthKey < targetMonthKey;
    if (r.date !== repDate) return r.date < repDate;
    return r.updatedAt <= targetUpdatedBoundary;
  });
  const previousReport = priorReports.length > 0 ? priorReports[priorReports.length - 1] : null;
  const autoOpeningBalance = previousReport ? previousReport.closingBalance : 0;

  const parseLineNum = (raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    return clean ? Number(clean) : 0;
  };

  const effectiveOpeningBalance = repOpeningOverride
    ? Number(repOpeningInput.replace(/[^0-9-]/g, '')) || 0
    : autoOpeningBalance;
  const totalDraftIncome = repIncomes.reduce((s, row) => s + parseLineNum(row.amount), 0);
  const totalDraftExpense = repExpenses.reduce((s, row) => s + parseLineNum(row.amount), 0);
  const computedClosingBalance =
    effectiveOpeningBalance + totalDraftIncome - totalDraftExpense;

  const filteredReports =
    txFilterDiv === 'all'
      ? divisionReports
      : divisionReports.filter((r) => r.divisionId === txFilterDiv);

  // --- Laporan Kas Divisi Handlers ---
  const resetKasForm = () => {
    setEditingReportId(null);
    setRepDate(getTodayDateKey());
    setRepOpeningOverride(false);
    setRepOpeningInput('0');
    setRepIncomes([makeBlankCashLine('in')]);
    setRepExpenses([makeBlankCashLine('out')]);
    setRepNotes('');
    setRepRecorder(authUser.displayName || 'Bendahara RT 01');
  };

  const startEditReport = (rep: DivisionCashReport) => {
    setEditingReportId(rep.id);
    setRepDivision(rep.divisionId);
    setRepDate(rep.date);
    setRepOpeningOverride(Boolean(rep.openingBalanceOverride));
    setRepOpeningInput(String(rep.openingBalance));
    setRepIncomes(
      rep.incomes.length > 0
        ? rep.incomes.map((l) => ({
            id: l.id,
            amount: String(l.amount),
            description: l.description,
          }))
        : [makeBlankCashLine('in')]
    );
    setRepExpenses(
      rep.expenses.length > 0
        ? rep.expenses.map((l) => ({
            id: l.id,
            amount: String(l.amount),
            description: l.description,
          }))
        : [makeBlankCashLine('out')]
    );
    setRepNotes(rep.notes || '');
    setRepRecorder(rep.recordedBy || authUser.displayName || 'Bendahara RT 01');
    setTxFeedback(null);
  };

  const handleSubmitKasReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxFeedback(null);

    const parsedIncomes: CashEntryLine[] = repIncomes
      .map((row) => ({
        id: row.id,
        amount: parseLineNum(row.amount),
        description: row.description.trim(),
      }))
      .filter((row) => row.amount > 0);

    const parsedExpenses: CashEntryLine[] = repExpenses
      .map((row) => ({
        id: row.id,
        amount: parseLineNum(row.amount),
        description: row.description.trim(),
      }))
      .filter((row) => row.amount > 0);

    const missingIncomeDesc = parsedIncomes.some((row) => !row.description);
    if (missingIncomeDesc) {
      setTxFeedback({
        kind: 'err',
        text: 'Setiap baris pemasukan yang memiliki nominal wajib dilengkapi keterangan pemasukan.',
      });
      return;
    }

    const missingExpenseDesc = parsedExpenses.some((row) => !row.description);
    if (missingExpenseDesc) {
      setTxFeedback({
        kind: 'err',
        text: 'Setiap baris pengeluaran yang memiliki nominal wajib dilengkapi keterangan pengeluaran.',
      });
      return;
    }

    if (
      parsedIncomes.length === 0 &&
      parsedExpenses.length === 0 &&
      !repOpeningOverride &&
      !repNotes.trim()
    ) {
      setTxFeedback({
        kind: 'err',
        text: 'Isi minimal satu pemasukan, pengeluaran, ubah saldo awal, atau catatan laporan.',
      });
      return;
    }

    setTxSubmitting(true);
    try {
      const isEdit = Boolean(editingReportId);
      const url = isEdit ? `/api/kas-reports/${editingReportId}` : '/api/kas-reports';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          divisionId: effectiveRepDivision,
          date: repDate,
          openingBalance: effectiveOpeningBalance,
          openingBalanceOverride: repOpeningOverride,
          incomes: parsedIncomes,
          expenses: parsedExpenses,
          notes: repNotes.trim(),
          recordedBy: repRecorder.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan laporan kas divisi.');

      resetKasForm();
      setTxFeedback({
        kind: 'ok',
        text: isEdit
          ? 'Laporan kas divisi berhasil diperbarui dan saldo bulan berikutnya ikut disesuaikan.'
          : 'Laporan kas divisi berhasil disimpan dan disiarkan real-time ke laman warga.',
      });
    } catch (err) {
      setTxFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan laporan.',
      });
    } finally {
      setTxSubmitting(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    try {
      const res = await authFetch(`/api/kas-reports/${reportId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Gagal menghapus laporan kas divisi');
      }
      if (editingReportId === reportId) resetKasForm();
      setConfirmDeleteReportId(null);
      setTxFeedback({
        kind: 'ok',
        text: 'Laporan kas divisi dihapus dan saldo bulan berikutnya dihitung ulang otomatis.',
      });
    } catch (err) {
      setTxFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus laporan kas',
      });
    }
  };

  const handleDeleteKasLine = async (txId: string) => {
    try {
      const res = await authFetch(`/api/treasury/${txId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Gagal menghapus rincian kas');
      }
      setConfirmDeleteKasLineId(null);
      setTxFeedback({
        kind: 'ok',
        text: 'Item rincian kas dihapus dan saldo akhir dihitung ulang otomatis.',
      });
    } catch (err) {
      setTxFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus rincian kas',
      });
    }
  };

  // --- Divisi Kas Handlers ---
  const resetDivForm = () => {
    setEditingDivId(null);
    setDivName('');
    setDivShortName('');
    setDivCoordinator('');
    setDivBudget('12000000');
    setDivDesc('');
  };

  const startEditDiv = (div: DivisionInfo) => {
    setEditingDivId(div.id);
    setDivName(div.name);
    setDivShortName(div.shortName);
    setDivCoordinator(div.coordinator);
    setDivBudget(String(div.annualBudget));
    setDivDesc(div.description);
    setDivFeedback(null);
  };

  const handleSubmitDivision = async (e: React.FormEvent) => {
    e.preventDefault();
    setDivFeedback(null);
    setDivSubmitting(true);
    const budgetNum = Number(divBudget.replace(/[^0-9]/g, '')) || 0;
    try {
      const isEdit = Boolean(editingDivId);
      const url = isEdit ? `/api/divisions/${editingDivId}` : '/api/divisions';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: divName,
          shortName: divShortName,
          coordinator: divCoordinator,
          annualBudget: budgetNum,
          description: divDesc,
        }),
      });
      const data = (await res.json()) as { error?: string; division?: DivisionInfo };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan divisi');

      if (!isEdit && data.division) {
        setRepDivision(data.division.id);
      }
      resetDivForm();
      setDivFeedback({
        kind: 'ok',
        text: isEdit ? 'Data divisi kas berhasil diperbarui.' : 'Divisi kas baru berhasil ditambahkan.',
      });
    } catch (err) {
      setDivFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setDivSubmitting(false);
    }
  };

  const handleDeleteDivision = async (divisionId: string) => {
    setDivFeedback(null);
    try {
      const res = await authFetch(`/api/divisions/${divisionId}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus divisi');
      if (editingDivId === divisionId) resetDivForm();
      setConfirmDeleteDivId(null);
      setDivFeedback({
        kind: 'ok',
        text: 'Divisi kas beserta mutasinya berhasil dihapus.',
      });
    } catch (err) {
      setDivFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    }
  };

  const handleMoveDivision = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= divisions.length) return;
    const nextList = [...divisions];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);

    setDivFeedback(null);
    setReorderingDivisions(true);
    try {
      const res = await authFetch('/api/divisions/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderedIds: nextList.map((d) => d.id),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal memindahkan urutan kas divisi');
    } catch (err) {
      setDivFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui urutan divisi.',
      });
    } finally {
      setReorderingDivisions(false);
    }
  };

  // --- Notification Admin Handlers ---
  const handleDeleteNotificationItem = async (id: string) => {
    setNotifFeedback(null);
    setNotifBusyId(id);
    try {
      const res = await authFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus notifikasi.');
      setNotifFeedback({ kind: 'ok', text: 'Notifikasi berhasil dihapus.' });
    } catch (err) {
      setNotifFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus notifikasi.',
      });
    } finally {
      setNotifBusyId(null);
    }
  };

  const handleClearAllNotifications = async () => {
    setNotifFeedback(null);
    setNotifBusyId('__all__');
    try {
      const res = await authFetch('/api/notifications', { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal mengosongkan notifikasi.');
      setConfirmClearNotifs(false);
      setNotifFeedback({ kind: 'ok', text: 'Seluruh notifikasi berhasil dihapus.' });
    } catch (err) {
      setNotifFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus notifikasi.',
      });
    } finally {
      setNotifBusyId(null);
    }
  };

  // --- Agenda Handlers ---
  const resetAgendaForm = () => {
    setEditingAgdId(null);
    setAgdTitle('');
    setAgdDate(getTodayDateKey());
    setAgdStart('08:00');
    setAgdEnd('10:00');
    setAgdLocation('');
    setAddingAgdDivision(false);
    setNewAgdDivisionInput('');
    setAgdCategory('Kegiatan RT');
    setAgdDesc('');
  };

  const applyCustomAgdDivision = (rawValue: string): string | null => {
    const cleaned = rawValue.trim().slice(0, 60);
    if (!cleaned) return null;
    setCustomAgdDivisions((prev) =>
      prev.some((d) => d.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned]
    );
    setAgdDivision(cleaned);
    setNewAgdDivisionInput('');
    setAddingAgdDivision(false);
    return cleaned;
  };

  const startEditAgenda = (item: AgendaItem) => {
    setEditingAgdId(item.id);
    setAgdTitle(item.title);
    setAgdDate(item.date);
    setAgdStart(item.startTime);
    setAgdEnd(item.endTime);
    setAgdLocation(item.location);
    setAgdDivision(item.divisionId);
    setAddingAgdDivision(false);
    setNewAgdDivisionInput('');
    setAgdCategory(item.category);
    setAgdDesc(item.description);
    setAgdFeedback(null);
  };

  const handleSubmitAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgdFeedback(null);
    setAgdSubmitting(true);
    try {
      const resolvedDivision =
        (addingAgdDivision && applyCustomAgdDivision(newAgdDivisionInput)) ||
        effectiveAgdDivision;
      const isEdit = Boolean(editingAgdId);
      const url = isEdit ? `/api/agenda/${editingAgdId}` : '/api/agenda';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: agdTitle,
          date: agdDate,
          startTime: agdStart,
          endTime: agdEnd,
          location: agdLocation,
          divisionId: resolvedDivision,
          category: agdCategory,
          description: agdDesc,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan agenda');

      resetAgendaForm();
      setAgdFeedback({
        kind: 'ok',
        text: isEdit
          ? 'Agenda kegiatan berhasil diperbarui.'
          : 'Agenda kegiatan berhasil ditambahkan dan tampil di Laman Warga.',
      });
    } catch (err) {
      setAgdFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setAgdSubmitting(false);
    }
  };

  const handleDeleteAgenda = async (agendaId: string) => {
    setAgdFeedback(null);
    try {
      const res = await authFetch(`/api/agenda/${agendaId}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus agenda');
      if (editingAgdId === agendaId) resetAgendaForm();
      setConfirmDeleteAgdId(null);
      setAgdFeedback({ kind: 'ok', text: 'Agenda berhasil dihapus.' });
    } catch (err) {
      setAgdFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus agenda',
      });
    }
  };

  const legacyAgendaCount = agenda.filter((item) =>
    ['agd-1', 'agd-2', 'agd-3', 'agd-4'].includes(item.id)
  ).length;

  const handleClearMockupAgendas = async () => {
    setAgdFeedback(null);
    setAgdSubmitting(true);
    try {
      const res = await authFetch('/api/agenda/mockups/all', { method: 'DELETE' });
      const data = (await res.json()) as { error?: string; removedCount?: number };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus agenda contoh');
      setAgdFeedback({
        kind: 'ok',
        text: `${data.removedCount ?? 0} agenda contoh bawaan berhasil dihapus.`,
      });
    } catch (err) {
      setAgdFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus agenda contoh',
      });
    } finally {
      setAgdSubmitting(false);
    }
  };

  // --- Berita Handlers ---
  const resetNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory('Pengumuman');
    setAddingNewsCategory(false);
    setNewNewsCategoryInput('');
    setNewsDivision('');
    setAddingNewsDivision(false);
    setNewNewsDivisionInput('');
    setNewsAuthor(authUser.displayName || 'Pengurus RT 01 / RW 05');
    setNewsImageUrl('');
    setNewsImageSizeKb(null);
    setNewsSummary('');
    setNewsContent('');
  };

  const startEditNews = (item: NewsItem) => {
    setEditingNewsId(item.id);
    setNewsTitle(item.title);
    setNewsCategory(item.category);
    setAddingNewsCategory(false);
    setNewNewsCategoryInput('');
    setNewsDivision(item.divisionId || '');
    setAddingNewsDivision(false);
    setNewNewsDivisionInput('');
    setNewsAuthor(item.author);
    setNewsImageUrl(item.imageUrl || '');
    setNewsImageSizeKb(null);
    setNewsSummary(item.summary);
    setNewsContent(item.content);
    setNewsFeedback(null);
  };

  const applyCustomNewsCategory = (rawValue: string): string | null => {
    const cleaned = rawValue.trim().slice(0, 40);
    if (!cleaned) return null;
    setCustomNewsCategories((prev) =>
      prev.some((c) => c.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned]
    );
    setNewsCategory(cleaned);
    setNewNewsCategoryInput('');
    setAddingNewsCategory(false);
    return cleaned;
  };

  const applyCustomNewsDivision = (rawValue: string): string | null => {
    const cleaned = rawValue.trim().slice(0, 60);
    if (!cleaned) return null;
    setCustomNewsDivisions((prev) =>
      prev.some((d) => d.toLowerCase() === cleaned.toLowerCase()) ? prev : [...prev, cleaned]
    );
    setNewsDivision(cleaned);
    setNewNewsDivisionInput('');
    setAddingNewsDivision(false);
    return cleaned;
  };

  const handleNewsFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNewsFeedback(null);
    setNewsUploading(true);
    try {
      const { dataUrl, sizeKb } = await compressImageFile(file, 'hero');
      setNewsImageUrl(dataUrl);
      setNewsImageSizeKb(sizeKb);
    } catch (err) {
      setNewsFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto berita.',
      });
    } finally {
      setNewsUploading(false);
    }
  };

  const handleSubmitNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsFeedback(null);
    setNewsSubmitting(true);
    try {
      const resolvedCategory =
        (addingNewsCategory && applyCustomNewsCategory(newNewsCategoryInput)) || newsCategory;
      const resolvedDivision =
        (addingNewsDivision && applyCustomNewsDivision(newNewsDivisionInput)) || newsDivision;
      const isEdit = Boolean(editingNewsId);
      const url = isEdit ? `/api/news/${editingNewsId}` : '/api/news';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newsTitle,
          category: resolvedCategory,
          divisionId: resolvedDivision,
          author: newsAuthor,
          imageUrl: newsImageUrl,
          summary: newsSummary,
          content: newsContent,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan berita');
      resetNewsForm();
      setNewsFeedback({
        kind: 'ok',
        text: isEdit
          ? 'Berita berhasil diperbarui dan disinkronkan.'
          : 'Berita baru berhasil diterbitkan dan disiarkan ke warga.',
      });
    } catch (err) {
      setNewsFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setNewsSubmitting(false);
    }
  };

  const handleDeleteNews = async (newsId: string) => {
    setNewsFeedback(null);
    try {
      const res = await authFetch(`/api/news/${newsId}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus berita');
      if (editingNewsId === newsId) resetNewsForm();
      setConfirmDeleteNewsId(null);
      setNewsFeedback({ kind: 'ok', text: 'Berita berhasil dihapus.' });
    } catch (err) {
      setNewsFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus berita',
      });
    }
  };

  // --- Usulan Warga Handlers ---
  const resetPropForm = () => {
    setPropFormMode('create');
    setEditingPropId(null);
    setPropTitle('');
    setPropResident('');
    setPropBlock('');
    setPropUrgency('Normal');
    setPropBudget('0');
    setPropDesc('');
  };

  const startEditProposal = (p: ProposalItem) => {
    setPropFormMode('edit');
    setEditingPropId(p.id);
    setPropTitle(p.title);
    setPropDivision(p.divisionId);
    setPropResident(p.residentName);
    setPropBlock(p.houseBlock);
    setPropUrgency(p.urgency);
    setPropBudget(String(p.estimatedBudget));
    setPropDesc(p.description);
    setPropFeedback(null);
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    setPropFeedback(null);
    setPropSubmitting(true);
    const budgetNum = Number(propBudget.replace(/[^0-9]/g, '')) || 0;
    try {
      const isEdit = propFormMode === 'edit' && Boolean(editingPropId);
      const url = isEdit ? `/api/proposals/${editingPropId}` : '/api/proposals';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: propTitle,
          divisionId: effectivePropDivision,
          residentName: propResident,
          houseBlock: propBlock,
          urgency: propUrgency,
          estimatedBudget: budgetNum,
          description: propDesc,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan usulan');
      resetPropForm();
      setPropFeedback({
        kind: 'ok',
        text: isEdit ? 'Detail usulan berhasil diperbarui.' : 'Usulan baru berhasil ditambahkan.',
      });
    } catch (err) {
      setPropFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setPropSubmitting(false);
    }
  };

  const handleUpdateProposalStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusPropId) return;
    setPropFeedback(null);
    setPropSubmitting(true);
    try {
      const res = await authFetch(`/api/proposals/${statusPropId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextPropStatus,
          note: statusPropNote,
          updatedBy: `${authUser.displayName} (${authUser.position})`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui status usulan');
      setStatusPropId(null);
      setStatusPropNote('');
      setPropFeedback({
        kind: 'ok',
        text: `Status usulan berhasil diubah menjadi ${nextPropStatus}.`,
      });
    } catch (err) {
      setPropFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setPropSubmitting(false);
    }
  };

  const handleDeleteProposal = async (id: string) => {
    setPropFeedback(null);
    try {
      const res = await authFetch(`/api/proposals/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus usulan');
      if (editingPropId === id) resetPropForm();
      if (statusPropId === id) setStatusPropId(null);
      setConfirmDeletePropId(null);
      setPropFeedback({ kind: 'ok', text: 'Usulan warga berhasil dihapus.' });
    } catch (err) {
      setPropFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus usulan',
      });
    }
  };

  // --- Hero Handlers ---
  const handleHeroFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setHeroFeedback(null);
    setHeroUploading(true);
    try {
      const { dataUrl, sizeKb } = await compressImageFile(file, 'hero');
      setHeroImageUrl(dataUrl);
      setHeroFeedback({
        kind: 'ok',
        text: `Foto hero siap diunggah (${sizeKb} KB). Klik "Simpan Perubahan Hero" untuk menerapkan.`,
      });
    } catch (err) {
      setHeroFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses gambar hero.',
      });
    } finally {
      setHeroUploading(false);
    }
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    setHeroFeedback(null);
    setHeroSubmitting(true);
    try {
      const res = await authFetch('/api/hero', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eyebrow: heroEyebrow,
          title: heroTitle,
          subtitle: heroSubtitle,
          imageUrl: heroImageUrl,
          primaryCtaLabel: heroPrimaryCta,
          secondaryCtaLabel: heroSecondaryCta,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan perubahan hero');
      setHeroFeedback({
        kind: 'ok',
        text: 'Tampilan Hero Laman Warga berhasil diperbarui secara real-time.',
      });
    } catch (err) {
      setHeroFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setHeroSubmitting(false);
    }
  };

  const handleSaveSocialLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    setSocialFeedback(null);
    setSocialSaving(true);
    try {
      const res = await authFetch('/api/site-settings/social', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instagramUrl: socialIgUrl,
          tiktokUrl: socialTtUrl,
          youtubeUrl: socialYtUrl,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan tautan media sosial.');
      setSocialFeedback({
        kind: 'ok',
        text: 'Link Instagram, TikTok, dan YouTube berhasil diperbarui ke portal.',
      });
    } catch (err) {
      setSocialFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan tautan.',
      });
    } finally {
      setSocialSaving(false);
    }
  };

  // --- Officials Handlers ---
  const handlePortraitUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'edit_off' | 'new_off'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPengurusFeedback(null);
    setPhotoUploadingTarget(target);
    try {
      const { dataUrl, sizeKb } = await compressImageFile(file, 'avatar');
      if (target === 'edit_off') setEditOffPhoto(dataUrl);
      if (target === 'new_off') setNewOffPhoto(dataUrl);
      setPengurusFeedback({
        kind: 'ok',
        text: `Foto profil siap (${sizeKb} KB). Klik Simpan / Tambah untuk menyimpan ke portal.`,
      });
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses foto profil.',
      });
    } finally {
      setPhotoUploadingTarget(null);
    }
  };

  const handleSetOfficialsSortMode = async (mode: OfficialsSortMode) => {
    setPengurusFeedback(null);
    setReorderingOfficials(true);
    try {
      const res = await authFetch('/api/officials/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sortMode: mode,
          orderedIds: mode === 'manual' ? officials.map((o) => o.id) : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal mengubah mode urutan pengurus');
      setPengurusFeedback({
        kind: 'ok',
        text:
          mode === 'auto'
            ? 'Urutan pengurus diatur otomatis (Ketua RT berada di posisi paling atas).'
            : 'Mode urutan manual aktif. Gunakan tombol ↑ / ↓ untuk mengatur posisi pengurus.',
      });
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui urutan pengurus.',
      });
    } finally {
      setReorderingOfficials(false);
    }
  };

  const handleMoveOfficial = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= officials.length) return;
    const nextList = [...officials];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);

    setPengurusFeedback(null);
    setReorderingOfficials(true);
    try {
      const res = await authFetch('/api/officials/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sortMode: 'manual',
          orderedIds: nextList.map((o) => o.id),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal memindahkan urutan pengurus');
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memindahkan urutan pengurus.',
      });
    } finally {
      setReorderingOfficials(false);
    }
  };

  const startEditOfficial = (off: RtOfficial) => {
    setEditingOfficialId(off.id);
    setEditOffName(off.name);
    setEditOffPosition(off.position);
    setEditOffRoleGroup(off.roleGroup === 'koordinator' ? 'koordinator' : 'inti');
    setEditOffBlock(off.block);
    setEditOffPhoto(off.photoUrl || '');
    setPengurusFeedback(null);
  };

  const handleSaveOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOfficialId) return;
    setPengurusSubmitting(true);
    setPengurusFeedback(null);
    try {
      const res = await authFetch(`/api/officials/${editingOfficialId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editOffName,
          position: editOffPosition,
          roleGroup: editOffRoleGroup,
          block: editOffBlock,
          photoUrl: editOffPhoto,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui pengurus');
      setEditingOfficialId(null);
      setPengurusFeedback({ kind: 'ok', text: 'Data jajaran pengurus berhasil diperbarui.' });
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setPengurusSubmitting(false);
    }
  };

  const handleAddOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    setPengurusSubmitting(true);
    setPengurusFeedback(null);
    try {
      const res = await authFetch('/api/officials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newOffName,
          position: newOffPosition,
          block: newOffBlock || `${siteSettings.regionCode} · Dinoyo`,
          photoUrl: newOffPhoto,
          roleGroup: newOffRoleGroup,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menambahkan pengurus');
      setNewOffName('');
      setNewOffPosition('');
      setNewOffBlock('');
      setPengurusFeedback({
        kind: 'ok',
        text:
          newOffRoleGroup === 'koordinator'
            ? 'Koordinator baru ditambahkan ke Jajaran Pengurus.'
            : 'Pengurus baru ditambahkan ke Jajaran Pengurus.',
      });
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    } finally {
      setPengurusSubmitting(false);
    }
  };

  const handleDeleteOfficial = async (id: string) => {
    setPengurusFeedback(null);
    try {
      const res = await authFetch(`/api/officials/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus pengurus');
      setConfirmDeleteOffId(null);
      if (editingOfficialId === id) setEditingOfficialId(null);
      setPengurusFeedback({ kind: 'ok', text: 'Anggota berhasil dihapus dari jajaran pengurus.' });
    } catch (err) {
      setPengurusFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Terjadi kesalahan',
      });
    }
  };

  return (
    <section
      aria-label="Panel Manajemen Portal Pengurus"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Tool 1: Laporan Kas Divisi */}
      {activeTool === 'input_kas' && userHasPermission(authUser, 'input_kas') && (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSubmitKasReport} className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {editingReportId ? 'Edit Laporan Kas Divisi' : 'Buat Laporan Kas Divisi'}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Saldo awal terisi otomatis dari saldo akhir bulan sebelumnya.
                </p>
              </div>
              {editingReportId && (
                <button
                  type="button"
                  onClick={resetKasForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            {txFeedback && (
              <div
                className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                  txFeedback.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {txFeedback.kind === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{txFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Divisi
                </label>
                <select
                  value={effectiveRepDivision}
                  onChange={(e) => setRepDivision(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {divisions.map((div) => (
                    <option key={div.id} value={div.id}>
                      {div.shortName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={repDate}
                  onChange={(e) => setRepDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            {/* Saldo Awal (Auto from previous closingBalance + Override option) */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">Saldo awal</div>
                  <div className="text-[11px] text-slate-500">
                    {repOpeningOverride
                      ? 'Menggunakan nominal saldo awal manual.'
                      : previousReport
                        ? `Otomatis dari saldo akhir ${formatMonthId(previousReport.monthKey)} (${formatRupiah(autoOpeningBalance)})`
                        : 'Belum ada laporan bulan sebelumnya (otomatis Rp 0)'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!repOpeningOverride) {
                      setRepOpeningInput(String(autoOpeningBalance));
                      setRepOpeningOverride(true);
                    } else {
                      setRepOpeningOverride(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  <span>{repOpeningOverride ? 'Pakai Saldo Otomatis' : 'Ubah Saldo Awal'}</span>
                </button>
              </div>

              {repOpeningOverride ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-500">Rp</span>
                  <input
                    type="number"
                    value={repOpeningInput}
                    onChange={(e) => setRepOpeningInput(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              ) : (
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {formatRupiah(autoOpeningBalance)}
                </div>
              )}
            </div>

            {/* Pemasukan List */}
            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-950">
                  Pemasukan &amp; Keterangan Pemasukan
                </span>
                <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                  +{formatRupiah(totalDraftIncome)}
                </span>
              </div>

              <div className="space-y-2">
                {repIncomes.map((row, idx) => (
                  <div key={row.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-4">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Nominal pemasukan ${idx + 1}`}
                        value={row.amount}
                        onChange={(e) =>
                          setRepIncomes((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, amount: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Pemasukan (Rp)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        aria-label={`Keterangan pemasukan ${idx + 1}`}
                        value={row.description}
                        onChange={(e) =>
                          setRepIncomes((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, description: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Keterangan Pemasukan"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setRepIncomes((prev) =>
                            prev.length > 1
                              ? prev.filter((item) => item.id !== row.id)
                              : [makeBlankCashLine('in')]
                          )
                        }
                        aria-label={`Hapus baris pemasukan ${idx + 1}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setRepIncomes((prev) => [...prev, makeBlankCashLine('in')])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah pemasukan</span>
              </button>
            </div>

            {/* Pengeluaran List */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Pengeluaran &amp; Keterangan Pengeluaran
                </span>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  -{formatRupiah(totalDraftExpense)}
                </span>
              </div>

              <div className="space-y-2">
                {repExpenses.map((row, idx) => (
                  <div key={row.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-4">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Nominal pengeluaran ${idx + 1}`}
                        value={row.amount}
                        onChange={(e) =>
                          setRepExpenses((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, amount: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Pengeluaran (Rp)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        aria-label={`Keterangan pengeluaran ${idx + 1}`}
                        value={row.description}
                        onChange={(e) =>
                          setRepExpenses((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, description: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Keterangan Pengeluaran"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setRepExpenses((prev) =>
                            prev.length > 1
                              ? prev.filter((item) => item.id !== row.id)
                              : [makeBlankCashLine('out')]
                          )
                        }
                        aria-label={`Hapus baris pengeluaran ${idx + 1}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setRepExpenses((prev) => [...prev, makeBlankCashLine('out')])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-950"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah pengeluaran</span>
              </button>
            </div>

            {/* Live Saldo Akhir Summary */}
            <div className="p-3.5 rounded-xl border border-emerald-800/20 bg-emerald-950 text-white flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-emerald-200">Saldo akhir</div>
                <div className="text-[11px] text-emerald-100/80 font-mono tabular-nums mt-0.5">
                  {formatRupiah(effectiveOpeningBalance)} + {formatRupiah(totalDraftIncome)} -{' '}
                  {formatRupiah(totalDraftExpense)}
                </div>
              </div>
              <div className="font-mono text-lg font-bold tabular-nums">
                {formatRupiah(computedClosingBalance)}
              </div>
            </div>

            {/* Catatan */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan
              </label>
              <textarea
                rows={2}
                value={repNotes}
                onChange={(e) => setRepNotes(e.target.value)}
                placeholder="Catatan tambahan laporan kas bulan ini (opsional)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-600 whitespace-nowrap">
                  Pencatat:
                </label>
                <input
                  type="text"
                  required
                  value={repRecorder}
                  onChange={(e) => setRepRecorder(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <button
                type="submit"
                disabled={txSubmitting || divisions.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {txSubmitting
                    ? 'Menyimpan...'
                    : editingReportId
                      ? 'Simpan Perubahan Laporan'
                      : 'Simpan Laporan Kas'}
                </span>
              </button>
            </div>
          </form>

          {/* Daftar Laporan Kas Divisi */}
          <div className="lg:col-span-6 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Daftar Laporan Kas Divisi ({filteredReports.length})
              </div>
              <select
                aria-label="Filter laporan berdasarkan divisi"
                value={txFilterDiv}
                onChange={(e) => setTxFilterDiv(e.target.value)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Semua Divisi</option>
                {divisions.map((div) => (
                  <option key={div.id} value={div.id}>
                    {div.shortName}
                  </option>
                ))}
              </select>
            </div>

            {filteredReports.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                Belum ada laporan kas divisi untuk filter ini.
              </div>
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {filteredReports.map((rep) => {
                  const confirming = confirmDeleteReportId === rep.id;
                  const isEditingThis = editingReportId === rep.id;
                  const sumIn = rep.incomes.reduce((s, l) => s + l.amount, 0);
                  const sumOut = rep.expenses.reduce((s, l) => s + l.amount, 0);

                  return (
                    <div
                      key={rep.id}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        isEditingThis
                          ? 'border-emerald-600 bg-emerald-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                            <span>{getDivisionShortLabel(rep.divisionId, divisions)}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-emerald-800">{formatMonthId(rep.monthKey)}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            Tanggal: {formatDateId(rep.date)} · {rep.referenceCode}
                          </div>
                        </div>

                        {confirming ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDeleteReport(rep.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReportId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditReport(rep)}
                              aria-label={`Edit laporan kas ${getDivisionShortLabel(rep.divisionId, divisions)} ${formatMonthId(rep.monthKey)}`}
                              className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReportId(rep.id)}
                              aria-label={`Hapus laporan kas ${getDivisionShortLabel(rep.divisionId, divisions)} ${formatMonthId(rep.monthKey)}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-[11px] font-mono tabular-nums">
                        <div>
                          <div className="font-sans text-slate-500">Saldo awal</div>
                          <div className="font-semibold text-slate-800">
                            {formatRupiah(rep.openingBalance)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-500">
                            Pemasukan ({rep.incomes.length})
                          </div>
                          <div className="font-semibold text-emerald-800">
                            +{formatRupiah(sumIn)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-500">
                            Pengeluaran ({rep.expenses.length})
                          </div>
                          <div className="font-semibold text-slate-700">
                            -{formatRupiah(sumOut)}
                          </div>
                        </div>
                        <div>
                          <div className="font-sans text-slate-500">Saldo akhir</div>
                          <div className="font-bold text-slate-900">
                            {formatRupiah(rep.closingBalance)}
                          </div>
                        </div>
                      </div>

                      {(rep.incomes.length > 0 || rep.expenses.length > 0) && (
                        <div className="text-[11px] text-slate-600 space-y-1 pt-1.5 border-t border-slate-100">
                          {rep.incomes.map((line, idx) => {
                            const txId = `${rep.id}-in-${line.id || idx + 1}`;
                            const confirmingLine = confirmDeleteKasLineId === txId;
                            return (
                              <div key={line.id || idx} className="flex items-center justify-between gap-2">
                                <span className="truncate">+ {line.description}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono text-emerald-800 tabular-nums">
                                    {formatRupiah(line.amount)}
                                  </span>
                                  {confirmingLine ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteKasLine(txId)}
                                        className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                                      >
                                        Hapus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKasLineId(null)}
                                        className="px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 rounded"
                                      >
                                        Batal
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKasLineId(txId)}
                                      aria-label={`Hapus pemasukan ${line.description}`}
                                      className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                    >
                                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {rep.expenses.map((line, idx) => {
                            const txId = `${rep.id}-out-${line.id || idx + 1}`;
                            const confirmingLine = confirmDeleteKasLineId === txId;
                            return (
                              <div key={line.id || idx} className="flex items-center justify-between gap-2">
                                <span className="truncate">- {line.description}</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono text-slate-700 tabular-nums">
                                    {formatRupiah(line.amount)}
                                  </span>
                                  {confirmingLine ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteKasLine(txId)}
                                        className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                                      >
                                        Hapus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKasLineId(null)}
                                        className="px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 rounded"
                                      >
                                        Batal
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKasLineId(txId)}
                                      aria-label={`Hapus pengeluaran ${line.description}`}
                                      className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                    >
                                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {rep.notes && (
                        <div className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                          <span className="font-semibold text-slate-700">Catatan:</span> {rep.notes}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {treasury.some(
              (t) => !t.reportId && (txFilterDiv === 'all' || t.divisionId === txFilterDiv)
            ) && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  Mutasi Kas Non-Laporan
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {treasury
                    .filter(
                      (t) => !t.reportId && (txFilterDiv === 'all' || t.divisionId === txFilterDiv)
                    )
                    .map((trx) => {
                      const confirmingTx = confirmDeleteKasLineId === trx.id;
                      return (
                        <div
                          key={trx.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">
                              {trx.description}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {getDivisionShortLabel(trx.divisionId, divisions)} · {formatDateId(trx.date)} ·{' '}
                              {trx.type === 'pemasukan' ? '+' : '-'}
                              {formatRupiah(trx.amount)}
                            </div>
                          </div>
                          {confirmingTx ? (
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteKasLine(trx.id)}
                                className="px-2 py-1 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKasLineId(null)}
                                className="px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-100 rounded"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKasLineId(trx.id)}
                              aria-label={`Hapus mutasi ${trx.description}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tool 2: Tambah / Edit / Hapus Divisi Kas */}
      {activeTool === 'kelola_divisi' && userHasPermission(authUser, 'kelola_divisi') && (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmitDivision} className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                {editingDivId ? 'Edit Kas Divisi' : 'Tambah Kas Divisi Baru'}
              </div>
              {editingDivId && (
                <button
                  type="button"
                  onClick={resetDivForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            {divFeedback && (
              <div
                className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                  divFeedback.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {divFeedback.kind === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{divFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap Divisi
                </label>
                <input
                  type="text"
                  required
                  value={divName}
                  onChange={(e) => setDivName(e.target.value)}
                  placeholder="Contoh: Divisi Pendidikan & Taman Baca"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Singkat
                </label>
                <input
                  type="text"
                  required
                  value={divShortName}
                  onChange={(e) => setDivShortName(e.target.value)}
                  placeholder="Contoh: Pendidikan"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Koordinator Divisi
                </label>
                <input
                  type="text"
                  required
                  value={divCoordinator}
                  onChange={(e) => setDivCoordinator(e.target.value)}
                  placeholder="Contoh: Ibu Lestari Ningrum"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Anggaran Tahunan (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={divBudget}
                  onChange={(e) => setDivBudget(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Deskripsi Bidang (Opsional)
              </label>
              <input
                type="text"
                value={divDesc}
                onChange={(e) => setDivDesc(e.target.value)}
                placeholder="Fokus kegiatan dan penggunaan kas divisi..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={divSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {divSubmitting
                    ? 'Menyimpan...'
                    : editingDivId
                      ? 'Simpan Perubahan Divisi'
                      : 'Tambahkan Kas Divisi'}
                </span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-6 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Daftar Kas Divisi Aktif ({divisions.length})
              </div>
              <span className="text-[11px] text-slate-500">
                Gunakan ↑ / ↓ untuk ubah urutan
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
              {divisions.map((div, index) => {
                const txCount = treasury.filter((t) => t.divisionId === div.id).length;
                const confirming = confirmDeleteDivId === div.id;
                const isEditingThis = editingDivId === div.id;
                return (
                  <div
                    key={div.id}
                    className={`py-3 px-2 rounded-lg flex items-center justify-between gap-3 ${
                      isEditingThis ? 'bg-emerald-50/70' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums mt-0.5 shrink-0">
                        #{index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {div.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {div.coordinator} · {formatRupiah(div.annualBudget)} · {txCount} mutasi
                        </div>
                      </div>
                    </div>

                    {confirming ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteDivision(div.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDivId(null)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={reorderingDivisions || index === 0}
                          onClick={() => handleMoveDivision(index, -1)}
                          aria-label={`Geser ${div.shortName} ke atas`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-35 transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={reorderingDivisions || index === divisions.length - 1}
                          onClick={() => handleMoveDivision(index, 1)}
                          aria-label={`Geser ${div.shortName} ke bawah`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-35 transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditDiv(div)}
                          aria-label={`Edit divisi ${div.shortName}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={divisions.length <= 1}
                          onClick={() => setConfirmDeleteDivId(div.id)}
                          aria-label={`Hapus divisi ${div.shortName}`}
                          className="p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-lg disabled:opacity-40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tool 3: Tambah, Edit & Kelola Agenda + Daftar Hadir */}
      {activeTool === 'tambah_agenda' && userHasPermission(authUser, 'tambah_agenda') && (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmitAgenda} className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                {editingAgdId ? 'Edit Agenda Kegiatan' : 'Tambah Agenda Kegiatan Warga'}
              </div>
              {editingAgdId && (
                <button
                  type="button"
                  onClick={resetAgendaForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            {agdFeedback && (
              <div
                className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                  agdFeedback.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {agdFeedback.kind === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{agdFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Judul Agenda
                </label>
                <input
                  type="text"
                  required
                  value={agdTitle}
                  onChange={(e) => setAgdTitle(e.target.value)}
                  placeholder="Contoh: Rapat Persiapan Lomba 17 Agustus"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Divisi Penyelenggara
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingAgdDivision((prev) => !prev);
                      setNewAgdDivisionInput('');
                    }}
                    className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                  >
                    {addingAgdDivision ? 'Batal' : '+ Tulis Sendiri'}
                  </button>
                </div>
                <select
                  value={addingAgdDivision ? '__custom__' : effectiveAgdDivision}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setAddingAgdDivision(true);
                    } else {
                      setAddingAgdDivision(false);
                      setAgdDivision(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {availableAgdDivisions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">+ Tulis Divisi Sendiri...</option>
                </select>
                {addingAgdDivision && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={60}
                      value={newAgdDivisionInput}
                      onChange={(e) => setNewAgdDivisionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          applyCustomAgdDivision(newAgdDivisionInput);
                        }
                      }}
                      placeholder="Contoh: PKK / Panitia 17an"
                      className="min-w-0 flex-1 px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => applyCustomAgdDivision(newAgdDivisionInput)}
                      disabled={!newAgdDivisionInput.trim()}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                    >
                      Pakai
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={agdDate}
                  onChange={(e) => setAgdDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jam Mulai
                </label>
                <input
                  type="time"
                  required
                  value={agdStart}
                  onChange={(e) => setAgdStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jam Selesai
                </label>
                <input
                  type="time"
                  required
                  value={agdEnd}
                  onChange={(e) => setAgdEnd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori
                </label>
                <input
                  type="text"
                  value={agdCategory}
                  onChange={(e) => setAgdCategory(e.target.value)}
                  placeholder="Rapat Warga"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lokasi
                </label>
                <input
                  type="text"
                  required
                  value={agdLocation}
                  onChange={(e) => setAgdLocation(e.target.value)}
                  placeholder="Balai Warga RT 01 Dinoyo"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Singkat
                </label>
                <input
                  type="text"
                  value={agdDesc}
                  onChange={(e) => setAgdDesc(e.target.value)}
                  placeholder="Agenda pembahasan atau perlengkapan warga"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={agdSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {agdSubmitting
                    ? 'Menyimpan...'
                    : editingAgdId
                      ? 'Simpan Perubahan Agenda'
                      : 'Tambahkan Agenda'}
                </span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-6 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Agenda Terjadwal &amp; Daftar Hadir ({agenda.length})
              </div>
              {legacyAgendaCount > 0 && (
                <button
                  type="button"
                  disabled={agdSubmitting}
                  onClick={handleClearMockupAgendas}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Hapus Agenda Contoh ({legacyAgendaCount})</span>
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
              {agenda.map((item) => {
                const confirming = confirmDeleteAgdId === item.id;
                const isExpanded = expandedAgendaId === item.id;
                const isEditingThis = editingAgdId === item.id;
                const attendees = item.attendees ?? [];
                return (
                  <div
                    key={item.id}
                    className={`py-2.5 px-2 rounded-lg space-y-2 ${
                      isEditingThis ? 'bg-emerald-50/70' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                          {formatDateId(item.date)} · {item.startTime} · {item.location} ·{' '}
                          <span className="text-emerald-800 font-semibold">
                            {item.rsvpCount} hadir
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAgendaId(isExpanded ? null : item.id)
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                        >
                          <Users className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                          <span>Hadir</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditAgenda(item)}
                          aria-label={`Edit agenda ${item.title}`}
                          className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>

                        {confirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAgenda(item.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAgdId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAgdId(item.id)}
                            aria-label={`Hapus agenda ${item.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                          <span>Warga Konfirmasi Hadir</span>
                          <span className="font-mono tabular-nums text-emerald-800">
                            {item.rsvpCount} total
                          </span>
                        </div>

                        {attendees.length === 0 ? (
                          <p className="text-[11px] text-slate-500">
                            Belum ada nama warga tercatat pada daftar konfirmasi.
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200/70">
                            {attendees.map((att) => (
                              <div
                                key={att.id}
                                className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-medium text-slate-900">
                                    {att.name}
                                  </span>{' '}
                                  <span className="text-slate-500 font-mono">
                                    ({att.block})
                                  </span>
                                </div>
                                <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                                  {formatRelativeTime(att.timestamp)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {attendees.length > 0 && item.rsvpCount > attendees.length && (
                          <p className="text-[10px] text-slate-500">
                            Menampilkan {attendees.length} konfirmasi terbaru dari{' '}
                            {item.rsvpCount} warga hadir.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tool 4: Buat, Edit & Hapus Berita */}
      {activeTool === 'buat_berita' && userHasPermission(authUser, 'buat_berita') && (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmitNews} className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                {editingNewsId ? 'Edit Berita Warga' : 'Terbitkan Berita / Pengumuman Warga'}
              </div>
              {editingNewsId && (
                <button
                  type="button"
                  onClick={resetNewsForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            {newsFeedback && (
              <div
                className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                  newsFeedback.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {newsFeedback.kind === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{newsFeedback.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Berita
              </label>
              <input
                type="text"
                required
                value={newsTitle}
                onChange={(e) => setNewsTitle(e.target.value)}
                placeholder="Contoh: Jadwal Fogging & Kerja Bakti Minggu Ini"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Kategori
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewsCategory((prev) => !prev);
                      setNewNewsCategoryInput('');
                    }}
                    className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                  >
                    {addingNewsCategory ? 'Batal' : '+ Tambah Kategori'}
                  </button>
                </div>
                <select
                  value={addingNewsCategory ? '__custom__' : newsCategory}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setAddingNewsCategory(true);
                    } else {
                      setAddingNewsCategory(false);
                      setNewsCategory(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {availableNewsCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value="__custom__">+ Tulis Kategori Baru...</option>
                </select>
                {addingNewsCategory && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={40}
                      value={newNewsCategoryInput}
                      onChange={(e) => setNewNewsCategoryInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          applyCustomNewsCategory(newNewsCategoryInput);
                        }
                      }}
                      placeholder="Contoh: Kegiatan PKK / Lomba"
                      className="min-w-0 flex-1 px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => applyCustomNewsCategory(newNewsCategoryInput)}
                      disabled={!newNewsCategoryInput.trim()}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                    >
                      Pakai
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Divisi Penyelenggara
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewsDivision((prev) => !prev);
                      setNewNewsDivisionInput('');
                    }}
                    className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
                  >
                    {addingNewsDivision ? 'Batal' : '+ Tulis Sendiri'}
                  </button>
                </div>
                <select
                  value={addingNewsDivision ? '__custom__' : newsDivision}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setAddingNewsDivision(true);
                    } else {
                      setAddingNewsDivision(false);
                      setNewsDivision(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  <option value="">Umum / Pengurus RT</option>
                  {availableNewsDivisions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">+ Tulis Divisi Sendiri...</option>
                </select>
                {addingNewsDivision && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={60}
                      value={newNewsDivisionInput}
                      onChange={(e) => setNewNewsDivisionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          applyCustomNewsDivision(newNewsDivisionInput);
                        }
                      }}
                      placeholder="Contoh: PKK / Karang Taruna / Panitia"
                      className="min-w-0 flex-1 px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => applyCustomNewsDivision(newNewsDivisionInput)}
                      disabled={!newNewsDivisionInput.trim()}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                    >
                      Pakai
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Penulis / Pengirim
              </label>
              <input
                type="text"
                value={newsAuthor}
                onChange={(e) => setNewsAuthor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Foto Berita (Opsional)
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {newsUploading
                        ? 'Memproses...'
                        : newsImageUrl
                          ? 'Ganti Foto'
                          : 'Upload Foto'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={newsUploading}
                      onChange={handleNewsFileUpload}
                      className="sr-only"
                    />
                  </label>
                  {newsImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewsImageUrl('');
                        setNewsImageSizeKb(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>
              </div>

              {newsImageUrl ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                  <img
                    src={newsImageUrl}
                    alt="Pratinjau foto berita"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded-md"
                  />
                  <div className="text-[11px] text-slate-600 px-0.5">
                    {newsImageSizeKb
                      ? `Foto siap diunggah (${newsImageSizeKb} KB)`
                      : 'Foto berita terpasang'}
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-1 py-4 px-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 text-center cursor-pointer transition-colors">
                  <ImageIcon className="w-5 h-5 text-slate-400" aria-hidden="true" />
                  <span className="text-xs font-medium text-slate-700">
                    Klik untuk upload foto berita dari perangkat
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Format JPG, PNG, atau WebP (otomatis dikompres)
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={newsUploading}
                    onChange={handleNewsFileUpload}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ringkasan Singkat (Opsional)
              </label>
              <input
                type="text"
                value={newsSummary}
                onChange={(e) => setNewsSummary(e.target.value)}
                placeholder="Ringkasan singkat yang tampil di kartu berita..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Isi Berita Lengkap
              </label>
              <textarea
                rows={4}
                required
                value={newsContent}
                onChange={(e) => setNewsContent(e.target.value)}
                placeholder="Tulis isi berita atau informasi resmi untuk warga..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={newsSubmitting || newsUploading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {newsSubmitting
                    ? 'Menyimpan...'
                    : editingNewsId
                      ? 'Simpan Perubahan Berita'
                      : 'Terbitkan Berita'}
                </span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-6 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Berita Terbit ({news.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
              {news.map((item) => {
                const confirming = confirmDeleteNewsId === item.id;
                const isEditingThis = editingNewsId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`py-2.5 px-2 rounded-lg flex items-center justify-between gap-3 ${
                      isEditingThis ? 'bg-emerald-50/70' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-12 h-9 object-cover rounded border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.category}
                          {item.divisionId && item.divisionId !== 'umum'
                            ? ` · ${getDivisionShortLabel(item.divisionId, divisions)}`
                            : ''}{' '}
                          · {formatDateId(item.publishedAt.slice(0, 10))} · {item.author}
                        </div>
                      </div>
                    </div>

                    {confirming ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteNews(item.id)}
                          className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNewsId(null)}
                          className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditNews(item)}
                          aria-label={`Edit berita ${item.title}`}
                          className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNewsId(item.id)}
                          aria-label={`Hapus berita ${item.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tool 5: Kelola Usulan Warga (Tambah, Edit, Update Status, Hapus) */}
      {activeTool === 'kelola_usulan' && userHasPermission(authUser, 'kelola_usulan') && (
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSubmitProposal} className="lg:col-span-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                {propFormMode === 'edit' ? 'Edit Detail Usulan' : 'Tambah Usulan Warga'}
              </div>
              {propFormMode === 'edit' && (
                <button
                  type="button"
                  onClick={resetPropForm}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batal Edit</span>
                </button>
              )}
            </div>

            {propFeedback && (
              <div
                className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                  propFeedback.kind === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {propFeedback.kind === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{propFeedback.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Judul Usulan
              </label>
              <input
                type="text"
                required
                value={propTitle}
                onChange={(e) => setPropTitle(e.target.value)}
                placeholder="Contoh: Perbaikan Pagar Taman Bermain"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Pengusul
                </label>
                <input
                  type="text"
                  required
                  value={propResident}
                  onChange={(e) => setPropResident(e.target.value)}
                  placeholder="Nama warga"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Blok Rumah
                </label>
                <input
                  type="text"
                  required
                  value={propBlock}
                  onChange={(e) => setPropBlock(e.target.value)}
                  placeholder="Blok A-04"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Divisi
                </label>
                <select
                  value={effectivePropDivision}
                  onChange={(e) => setPropDivision(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  {divisions.map((div) => (
                    <option key={div.id} value={div.id}>
                      {div.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Urgensi
                </label>
                <select
                  value={propUrgency}
                  onChange={(e) => setPropUrgency(e.target.value as ProposalUrgency)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  <option value="Normal">Normal</option>
                  <option value="Prioritas">Prioritas</option>
                  <option value="Mendesak">Mendesak</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Est. Biaya (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={propBudget}
                  onChange={(e) => setPropBudget(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Deskripsi Usulan
              </label>
              <textarea
                rows={3}
                required
                value={propDesc}
                onChange={(e) => setPropDesc(e.target.value)}
                placeholder="Rincian usulan warga..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <button
              type="submit"
              disabled={propSubmitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {propSubmitting
                  ? 'Menyimpan...'
                  : propFormMode === 'edit'
                    ? 'Simpan Perubahan Usulan'
                    : 'Tambah Usulan Warga'}
              </span>
            </button>
          </form>

          <div className="lg:col-span-7 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Daftar Usulan Warga ({proposals.length})
            </div>

            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
              {proposals.map((p) => {
                const statusMeta = getStatusMeta(p.status);
                const confirmingDel = confirmDeletePropId === p.id;
                const isStatusOpen = statusPropId === p.id;
                const isEditingThis = editingPropId === p.id;

                return (
                  <div
                    key={p.id}
                    className={`py-3 px-2 rounded-lg space-y-2.5 ${
                      isEditingThis ? 'bg-emerald-50/70' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">
                            {p.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getDivisionShortLabel(p.divisionId, divisions)}</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {p.title}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {p.residentName} ({p.houseBlock}) · {formatRupiah(p.estimatedBudget)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (isStatusOpen) {
                              setStatusPropId(null);
                            } else {
                              setStatusPropId(p.id);
                              setNextPropStatus(p.status);
                              setStatusPropNote('');
                            }
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                        >
                          Ubah Status
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditProposal(p)}
                          aria-label={`Edit usulan ${p.title}`}
                          className="p-1.5 text-slate-500 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {confirmingDel ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteProposal(p.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePropId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePropId(p.id)}
                            aria-label={`Hapus usulan ${p.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isStatusOpen && (
                      <form
                        onSubmit={handleUpdateProposalStatus}
                        className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Status Baru
                            </label>
                            <select
                              value={nextPropStatus}
                              onChange={(e) =>
                                setNextPropStatus(e.target.value as ProposalStatus)
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                            >
                              {[...PROPOSAL_STEPS, 'Ditolak' as ProposalStatus].map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Catatan Progress
                            </label>
                            <input
                              type="text"
                              value={statusPropNote}
                              onChange={(e) => setStatusPropNote(e.target.value)}
                              placeholder="Catatan tindak lanjut pengurus..."
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setStatusPropId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded"
                          >
                            Tutup
                          </button>
                          <button
                            type="submit"
                            disabled={propSubmitting}
                            className="px-3 py-1 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg"
                          >
                            Simpan Status
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tool 6: Edit Hero */}
      {activeTool === 'edit_hero' && userHasPermission(authUser, 'edit_hero') && (
        <form onSubmit={handleSaveHero} className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="text-sm font-semibold text-slate-900">
              Ubah Konten &amp; Foto Hero Portal Warga
            </div>
          </div>

          {heroFeedback && (
            <div
              className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                heroFeedback.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {heroFeedback.kind === 'ok' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{heroFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Label Wilayah (Eyebrow)
                  </label>
                  <input
                    type="text"
                    required
                    value={heroEyebrow}
                    onChange={(e) => setHeroEyebrow(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Judul Utama Hero
                  </label>
                  <input
                    type="text"
                    required
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subjudul / Deskripsi Singkat
                </label>
                <input
                  type="text"
                  required
                  value={heroSubtitle}
                  onChange={(e) => setHeroSubtitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Label Tombol Utama
                  </label>
                  <input
                    type="text"
                    value={heroPrimaryCta}
                    onChange={(e) => setHeroPrimaryCta(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Label Tombol Kedua
                  </label>
                  <input
                    type="text"
                    value={heroSecondaryCta}
                    onChange={(e) => setHeroSecondaryCta(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Foto Latar Hero
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{heroUploading ? 'Memproses...' : 'Upload Foto Manual'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={heroUploading}
                        onChange={handleHeroFileUpload}
                        className="sr-only"
                      />
                    </label>
                    {heroImageUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeroImageUrl('');
                          setHeroFeedback({
                            kind: 'ok',
                            text: 'Gambar hero dihapus. Klik "Simpan Perubahan Hero" untuk menerapkan tampilan tanpa gambar.',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Hapus Gambar</span>
                      </button>
                    )}
                  </div>
                </div>

                {!heroImageUrl.trim() ? (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <span className="text-slate-600">
                      Hero diset tanpa gambar latar (latar gradien gelap).
                    </span>
                    <button
                      type="button"
                      onClick={() => setHeroImageUrl(HERO_PRESETS[0].url)}
                      className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline shrink-0"
                    >
                      Pakai Foto Preset
                    </button>
                  </div>
                ) : heroImageUrl.startsWith('data:image/') ? (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <span className="text-slate-700 truncate">
                      Foto kustom terunggah dari perangkat
                    </span>
                    <button
                      type="button"
                      onClick={() => setHeroImageUrl(HERO_PRESETS[0].url)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline shrink-0"
                    >
                      Ganti ke URL / Preset
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={heroImageUrl}
                    onChange={(e) => setHeroImageUrl(e.target.value)}
                    placeholder="https://... atau unggah foto dari perangkat (kosongkan untuk tanpa gambar)"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Pratinjau Foto Hero Aktif
                </div>
                <div className="relative h-28 rounded-lg overflow-hidden border border-slate-200 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center">
                  {heroImageUrl.trim() ? (
                    <img
                      src={heroImageUrl}
                      alt="Pratinjau Hero"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs text-slate-300 px-3 text-center">
                      Tanpa gambar latar (latar gradien polos)
                    </span>
                  )}
                </div>
              </div>

              <div className="text-xs font-medium text-slate-700">
                Atau Pilih Preset Foto Lingkungan
              </div>
              <div className="grid grid-cols-2 gap-2">
                {HERO_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setHeroImageUrl(preset.url)}
                    className={`p-1.5 rounded-lg border text-left transition-colors ${
                      heroImageUrl === preset.url
                        ? 'border-emerald-700 bg-emerald-50/70'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-14 object-cover rounded"
                    />
                    <div className="mt-1 text-[11px] font-medium text-slate-800 truncate">
                      {preset.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={heroSubmitting || heroUploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{heroSubmitting ? 'Menyimpan...' : 'Simpan Perubahan Hero'}</span>
            </button>
          </div>
        </form>
      )}

      {activeTool === 'edit_hero' && userHasPermission(authUser, 'edit_hero') && (
        <form
          onSubmit={handleSaveSocialLinks}
          className="p-5 sm:p-6 border-t border-slate-200 bg-slate-50/60 space-y-4"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Link Media Sosial Portal (Instagram, TikTok &amp; YouTube)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Ikon ditampilkan di toolbar &amp; footer laman warga. Kosongkan kolom jika ingin
              menyembunyikan ikon tertentu.
            </p>
          </div>

          {socialFeedback && (
            <div
              className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                socialFeedback.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {socialFeedback.kind === 'ok' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{socialFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Instagram
              </label>
              <div className="relative">
                <InstagramIcon className="w-4 h-4 text-pink-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={300}
                  value={socialIgUrl}
                  onChange={(e) => setSocialIgUrl(e.target.value)}
                  placeholder="https://www.instagram.com/..."
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link TikTok
              </label>
              <div className="relative">
                <TikTokIcon className="w-4 h-4 text-slate-900 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={300}
                  value={socialTtUrl}
                  onChange={(e) => setSocialTtUrl(e.target.value)}
                  placeholder="https://www.tiktok.com/..."
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link YouTube
              </label>
              <div className="relative">
                <YouTubeIcon className="w-4 h-4 text-red-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={300}
                  value={socialYtUrl}
                  onChange={(e) => setSocialYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/..."
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={socialSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{socialSaving ? 'Menyimpan...' : 'Simpan Link Media Sosial'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tool 7: Edit Jajaran Pengurus */}
      {activeTool === 'edit_pengurus' && userHasPermission(authUser, 'edit_pengurus') && (
        <div className="p-5 sm:p-6 space-y-6">
          {pengurusFeedback && (
            <div
              className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                pengurusFeedback.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {pengurusFeedback.kind === 'ok' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{pengurusFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Pengurus Inti List & Inline Editor */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Jajaran Pengurus &amp; Koordinator {siteSettings.regionCode} ({officials.length})
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {officialsSortMode === 'auto'
                      ? 'Urutan otomatis aktif: Ketua RT di posisi paling atas (#1).'
                      : 'Urutan manual aktif: gunakan tombol ↑ / ↓ untuk mengatur posisi.'}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Mode urutan pengurus"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    disabled={reorderingOfficials}
                    onClick={() => handleSetOfficialsSortMode('auto')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      officialsSortMode === 'auto'
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Otomatis (Ketua Teratas)
                  </button>
                  <button
                    type="button"
                    disabled={reorderingOfficials}
                    onClick={() => handleSetOfficialsSortMode('manual')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      officialsSortMode === 'manual'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Urutkan Manual
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-4">
                {officials.map((off, idx) => {
                  const isEditing = editingOfficialId === off.id;
                  const isConfirmingDel = confirmDeleteOffId === off.id;

                  if (isEditing) {
                    const isCustomPhoto = Boolean(
                      editOffPhoto && !PORTRAIT_PRESETS.some((p) => p.url === editOffPhoto)
                    );
                    return (
                      <form
                        key={off.id}
                        onSubmit={handleSaveOfficial}
                        className="py-3.5 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <select
                            value={editOffRoleGroup}
                            onChange={(e) =>
                              setEditOffRoleGroup(
                                e.target.value === 'koordinator' ? 'koordinator' : 'inti'
                              )
                            }
                            aria-label="Kelompok pengurus"
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          >
                            <option value="inti">Pengurus Inti</option>
                            <option value="koordinator">Koordinator</option>
                          </select>
                          <input
                            type="text"
                            required
                            value={editOffPosition}
                            onChange={(e) => setEditOffPosition(e.target.value)}
                            placeholder="Jabatan"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <input
                            type="text"
                            required
                            value={editOffName}
                            onChange={(e) => setEditOffName(e.target.value)}
                            placeholder="Nama Lengkap"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                          <input
                            type="text"
                            value={editOffBlock}
                            onChange={(e) => setEditOffBlock(e.target.value)}
                            placeholder="Blok / Keterangan"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {editOffPhoto ? (
                            <img
                              src={editOffPhoto}
                              alt="Pratinjau foto"
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-semibold text-slate-500 shrink-0">
                              Inisial
                            </div>
                          )}

                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {photoUploadingTarget === 'edit_off'
                                ? 'Memproses...'
                                : 'Upload Foto'}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={photoUploadingTarget === 'edit_off'}
                              onChange={(e) => handlePortraitUpload(e, 'edit_off')}
                              className="sr-only"
                            />
                          </label>

                          <select
                            value={isCustomPhoto ? '__custom__' : editOffPhoto}
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                setEditOffPhoto(e.target.value);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                          >
                            {isCustomPhoto && (
                              <option value="__custom__">Foto Upload Kustom</option>
                            )}
                            <option value="">Tanpa Foto (Inisial)</option>
                            {PORTRAIT_PRESETS.map((p) => (
                              <option key={p.url} value={p.url}>
                                Preset: {p.label}
                              </option>
                            ))}
                          </select>

                          {editOffPhoto && (
                            <button
                              type="button"
                              onClick={() => setEditOffPhoto('')}
                              className="px-2 py-1.5 text-xs text-slate-600 hover:text-red-700"
                            >
                              Hapus Foto
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={pengurusSubmitting || photoUploadingTarget === 'edit_off'}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOfficialId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                          >
                            Batal
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={off.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-slate-400 w-5 shrink-0 tabular-nums">
                          #{idx + 1}
                        </span>
                        {off.photoUrl ? (
                          <img
                            src={off.photoUrl}
                            alt={off.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-display text-xs font-bold flex items-center justify-center shrink-0">
                            {off.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {off.name}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                                off.roleGroup === 'koordinator'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              }`}
                            >
                              {off.roleGroup === 'koordinator' ? 'Koordinator' : 'Pengurus Inti'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {off.position} · {off.block}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || reorderingOfficials}
                          onClick={() => handleMoveOfficial(idx, -1)}
                          aria-label={`Naikkan ${off.name}`}
                          title="Geser ke atas (ubah ke urutan manual)"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === officials.length - 1 || reorderingOfficials}
                          onClick={() => handleMoveOfficial(idx, 1)}
                          aria-label={`Turunkan ${off.name}`}
                          title="Geser ke bawah (ubah ke urutan manual)"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditOfficial(off)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-lg ml-0.5"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        {isConfirmingDel ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteOfficial(off.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                            >
                              Ya
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOffId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={officials.length <= 1}
                            onClick={() => setConfirmDeleteOffId(off.id)}
                            aria-label={`Hapus ${off.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Tambah Pengurus / Koordinator Baru */}
            <form
              onSubmit={handleAddOfficial}
              className="lg:col-span-5 lg:border-l lg:border-slate-100 lg:pl-6 space-y-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <UserPlus className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                <span>Tambah Pengurus / Koordinator</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kelompok Peran
                </label>
                <select
                  value={newOffRoleGroup}
                  onChange={(e) =>
                    setNewOffRoleGroup(e.target.value === 'koordinator' ? 'koordinator' : 'inti')
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                >
                  <option value="inti">Pengurus Inti</option>
                  <option value="koordinator">Koordinator</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={newOffName}
                  onChange={(e) => setNewOffName(e.target.value)}
                  placeholder={
                    newOffRoleGroup === 'koordinator'
                      ? 'Contoh: Bpk. Hendra Wijaya'
                      : 'Contoh: Bpk. Wahyu Hidayat'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jabatan
                </label>
                <input
                  type="text"
                  required
                  value={newOffPosition}
                  onChange={(e) => setNewOffPosition(e.target.value)}
                  placeholder={
                    newOffRoleGroup === 'koordinator'
                      ? 'Contoh: Koordinator Kebersihan'
                      : 'Contoh: Wakil Ketua RT'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Blok / Keterangan
                </label>
                <input
                  type="text"
                  value={newOffBlock}
                  onChange={(e) => setNewOffBlock(e.target.value)}
                  placeholder={
                    newOffRoleGroup === 'koordinator'
                      ? 'Divisi Kebersihan · Blok A-05'
                      : 'Blok B-09 · Dinoyo'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Foto Profil Pengurus
                </label>

                <div className="flex items-center gap-3">
                  {newOffPhoto ? (
                    <img
                      src={newOffPhoto}
                      alt="Pratinjau foto baru"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[11px] font-semibold text-slate-500 shrink-0">
                      Inisial
                    </div>
                  )}

                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {photoUploadingTarget === 'new_off'
                            ? 'Memproses...'
                            : 'Upload Foto Manual'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={photoUploadingTarget === 'new_off'}
                          onChange={(e) => handlePortraitUpload(e, 'new_off')}
                          className="sr-only"
                        />
                      </label>
                      {newOffPhoto && (
                        <button
                          type="button"
                          onClick={() => setNewOffPhoto('')}
                          className="text-xs text-slate-500 hover:text-red-700"
                        >
                          Pakai Inisial
                        </button>
                      )}
                    </div>

                    <select
                      value={
                        newOffPhoto && !PORTRAIT_PRESETS.some((p) => p.url === newOffPhoto)
                          ? '__custom__'
                          : newOffPhoto
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          setNewOffPhoto(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    >
                      {newOffPhoto && !PORTRAIT_PRESETS.some((p) => p.url === newOffPhoto) && (
                        <option value="__custom__">Foto Upload Kustom (Terpilih)</option>
                      )}
                      <option value="">Tanpa Foto (Inisial)</option>
                      {PORTRAIT_PRESETS.map((p) => (
                        <option key={p.url} value={p.url}>
                          Preset: {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={pengurusSubmitting || photoUploadingTarget === 'new_off'}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{pengurusSubmitting ? 'Menyimpan...' : 'Tambah ke Jajaran Pengurus'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tool 8: Superadmin Web Title & Identity */}
      {activeTool === 'identitas_web' && authUser.role === 'superadmin' && (
        <SuperadminSiteSettingsPanel siteSettings={siteSettings} />
      )}

      {/* Tool 9: Superadmin Account Management */}
      {activeTool === 'akun_pengurus' && authUser.role === 'superadmin' && (
        <SuperadminUsersPanel currentUser={authUser} />
      )}

      {/* Tool 10: Notulen Rapat Per Divisi */}
      {activeTool === 'kelola_notulen' && userHasPermission(authUser, 'kelola_notulen') && (
        <PengurusNotulenPanel
          authUser={authUser}
          siteSettings={siteSettings}
          divisions={divisions}
          notulen={notulen}
        />
      )}

      {/* Tool 11: Alert Prioritas Darurat (Bencana, Kebakaran, Kematian) */}
      {activeTool === 'alert_prioritas' && userHasPermission(authUser, 'alert_prioritas') && (
        <PengurusAlertPanel
          authUser={authUser}
          siteSettings={siteSettings}
          alerts={alerts}
        />
      )}

      {/* Tool 13: Generator Surat Otomatis RT.01 / RW.05 */}
      {activeTool === 'surat_undangan' && userHasPermission(authUser, 'surat_undangan') && (
        <PengurusSuratOtomatisPanel
          officials={officials}
          divisions={divisions}
          agenda={agenda}
        />
      )}

      {/* Tool 12: Kelola & Hapus Notifikasi Warga */}
      {activeTool === 'kelola_notifikasi' && userHasPermission(authUser, 'kelola_notifikasi') && (
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Riwayat Notifikasi Portal Warga ({notifications.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hapus notifikasi tertentu atau bersihkan seluruh riwayat notifikasi secara real-time.
              </p>
            </div>

            {notifications.length > 0 && (
              <div>
                {confirmClearNotifs ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={notifBusyId === '__all__'}
                      onClick={handleClearAllNotifications}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
                    >
                      {notifBusyId === '__all__' ? 'Menghapus...' : 'Ya, Hapus Semua'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearNotifs(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearNotifs(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus Semua Notifikasi</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {notifFeedback && (
            <div
              className={`p-3 text-xs rounded-lg border flex items-center gap-2 ${
                notifFeedback.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {notifFeedback.kind === 'ok' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{notifFeedback.text}</span>
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="py-10 px-4 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              Belum ada notifikasi tersimpan di portal warga.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white max-h-[520px] overflow-y-auto">
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/80"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-emerald-800">
                        {item.type === 'agenda_new'
                          ? 'Agenda'
                          : item.type === 'treasury_new'
                            ? 'Kas Divisi'
                            : 'Usulan Warga'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                      {!item.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700">Belum dibaca</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{item.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.message}</p>
                  </div>

                  <button
                    type="button"
                    disabled={notifBusyId === item.id}
                    onClick={() => handleDeleteNotificationItem(item.id)}
                    aria-label={`Hapus notifikasi ${item.title}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors disabled:opacity-50 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Tool 13b: Kelola Pengurus PKK */}
      {activeTool === 'kelola_pkk' && userHasPermission(authUser, 'kelola_pkk') && (
        <PengurusPkkPanel
          regionCode={siteSettings.regionCode}
          pkkMembers={pkkMembers}
        />
      )}
    </section>
  );
}

export const PENGURUS_TOOL_ITEMS: Array<{
  id: DashboardTool;
  label: string;
  description: string;
  icon: typeof Wallet;
  superadminOnly?: boolean;
}> = [
  {
    id: 'input_kas',
    label: 'Laporan Kas Divisi',
    description: 'Catat tanggal, saldo awal otomatis, pemasukan, pengeluaran & saldo akhir',
    icon: Wallet,
  },
  {
    id: 'alert_prioritas',
    label: 'Alert & Satgas',
    description: 'Siarkan alert darurat & atur nomor Satgas Anti Bullying dan Kekerasan',
    icon: AlertTriangle,
  },
  {
    id: 'kelola_divisi',
    label: 'Divisi Kas',
    description: 'Kelola divisi, anggaran & urutan kas divisi',
    icon: FolderPlus,
  },
  {
    id: 'kelola_notulen',
    label: 'Notulen Rapat',
    description: 'Catat, edit & arsipkan notulen rapat warga & tuan rumah',
    icon: FileText,
  },
  {
    id: 'tambah_agenda',
    label: 'Agenda & Hadir',
    description: 'Kelola jadwal & daftar hadir warga',
    icon: CalendarPlus,
  },
  {
    id: 'surat_undangan',
    label: 'Generator Surat',
    description: 'Buat surat keterangan, undangan, pengumuman, SK, cetak A4 & arsip nomor otomatis',
    icon: Mail,
  },
  {
    id: 'buat_berita',
    label: 'Berita RT',
    description: 'Terbitkan, edit & hapus berita',
    icon: Newspaper,
  },
  {
    id: 'kelola_usulan',
    label: 'Usulan Warga',
    description: 'Tindak lanjut, edit & hapus usulan',
    icon: ClipboardList,
  },
  {
    id: 'kelola_notifikasi',
    label: 'Notifikasi',
    description: 'Lihat & hapus riwayat notifikasi portal warga',
    icon: Bell,
  },
  {
    id: 'edit_hero',
    label: 'Edit Hero',
    description: 'Ubah judul, hapus atau ganti gambar utama portal',
    icon: ImageIcon,
  },
  {
    id: 'edit_pengurus',
    label: 'Jajaran Pengurus',
    description: 'Kelola profil pengurus & koordinator',
    icon: Users,
  },
  {
    id: 'kelola_pkk',
    label: 'Pengurus PKK',
    description: 'Kelola susunan pengurus inti, Sie. (seksi) & anggota PKK',
    icon: Users,
  },
  {
    id: 'identitas_web',
    label: 'Judul & Identitas Web',
    description: 'Ubah judul web, nomor Satgas & identitas wilayah RT/RW',
    icon: Globe,
    superadminOnly: true,
  },
  {
    id: 'akun_pengurus',
    label: 'Akun Pengurus',
    description: 'Buat username & password pengurus',
    icon: KeyRound,
    superadminOnly: true,
  },
];
