export type DivisionId = string;

export type ProposalStatus =
  | 'Diajukan'
  | 'Ditinjau'
  | 'Disetujui'
  | 'Dikerjakan'
  | 'Selesai'
  | 'Ditolak';

export type ProposalUrgency = 'Normal' | 'Prioritas' | 'Mendesak';

export type UserRole = 'warga' | 'pengurus';

export interface RtOfficial {
  id: string;
  name: string;
  position: string;
  roleGroup: 'inti' | 'koordinator';
  block: string;
  schedule: string;
  photoUrl?: string;
}

export interface DivisionInfo {
  id: DivisionId;
  name: string;
  shortName: string;
  coordinator: string;
  description: string;
  annualBudget: number;
  photoUrl?: string;
}

export interface ActivityItem {
  id: string;
  title: string;
  category: string;
  divisionId: DivisionId;
  date: string;
  time: string;
  location: string;
  summary: string;
  details: string;
  coordinator: string;
  imageUrl?: string;
  attendeesCount: number;
  status: 'Terjadwal' | 'Berlangsung' | 'Selesai';
}

export interface TreasuryTransaction {
  id: string;
  divisionId: DivisionId;
  date: string;
  description: string;
  type: 'pemasukan' | 'pengeluaran';
  amount: number;
  recordedBy: string;
  referenceCode: string;
  reportId?: string;
}

export interface CashEntryLine {
  id: string;
  amount: number;
  description: string;
}

export interface DivisionCashReport {
  id: string;
  divisionId: DivisionId;
  monthKey: string;
  date: string;
  openingBalance: number;
  openingBalanceOverride?: boolean;
  incomes: CashEntryLine[];
  expenses: CashEntryLine[];
  closingBalance: number;
  notes: string;
  recordedBy: string;
  referenceCode: string;
  updatedAt: string;
}

export interface ProposalHistoryEntry {
  id: string;
  status: ProposalStatus;
  timestamp: string;
  updatedBy: string;
  note: string;
}

export interface ProposalItem {
  id: string;
  code: string;
  title: string;
  divisionId: DivisionId;
  residentName: string;
  houseBlock: string;
  urgency: ProposalUrgency;
  estimatedBudget: number;
  description: string;
  status: ProposalStatus;
  createdAt: string;
  updatedAt: string;
  supportersCount: number;
  history: ProposalHistoryEntry[];
}

export interface AgendaAttendee {
  id: string;
  name: string;
  block: string;
  timestamp: string;
}

export interface AgendaItem {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  divisionId: DivisionId;
  category: string;
  description: string;
  rsvpCount: number;
  attendees?: AgendaAttendee[];
}

export interface NewsItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  author: string;
  publishedAt: string;
  imageUrl?: string;
}

export interface MeetingNoteItem {
  id: string;
  referenceCode: string;
  divisionId: DivisionId;
  host?: string;
  title: string;
  date: string;
  time: string;
  location: string;
  leader: string;
  noteTaker: string;
  attendeesCount: number;
  agendaTopics: string;
  decisions: string;
  createdAt: string;
}

export interface HeroConfig {
  eyebrow: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
}

export interface NotificationItem {
  id: string;
  type: 'proposal_status' | 'proposal_new' | 'treasury_new' | 'agenda_new';
  title: string;
  message: string;
  proposalId?: string;
  status?: ProposalStatus;
  timestamp: string;
  read: boolean;
}

export type UrgentAlertCategory =
  | 'kebakaran'
  | 'banjir'
  | 'gempa'
  | 'kejahatan'
  | 'bencana'
  | 'kematian';

export interface UrgentAlertItem {
  id: string;
  category: UrgentAlertCategory;
  title: string;
  deceasedName?: string;
  location?: string;
  message: string;
  createdBy: string;
  createdAt: string;
  active: boolean;
  resolvedAt?: string;
}

export interface SiteSettings {
  webTitle: string;
  regionCode: string;
  regionIdentity: string;
  locationName: string;
  hotlineNumber?: string;
  hotlineLabel?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  youtubeUrl?: string;
}

export type OfficialsSortMode = 'auto' | 'manual';

export interface RtSnapshotState {
  siteSettings: SiteSettings;
  hero: HeroConfig;
  officials: RtOfficial[];
  officialsSortMode?: OfficialsSortMode;
  divisions: DivisionInfo[];
  activities: ActivityItem[];
  treasury: TreasuryTransaction[];
  divisionReports?: DivisionCashReport[];
  proposals: ProposalItem[];
  agenda: AgendaItem[];
  news: NewsItem[];
  notulen: MeetingNoteItem[];
  notifications: NotificationItem[];
  alerts: UrgentAlertItem[];
}

export type AuthRole = 'pengurus' | 'superadmin';

export type PengurusPermission =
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
  | 'edit_pengurus';

export interface AuthUser {
  id: string;
  username: string;
  role: AuthRole;
  permissions?: PengurusPermission[];
  displayName: string;
  position: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type RtRealtimeEvent =
  | { type: 'state:sync'; payload: RtSnapshotState }
  | {
      type: 'site:updated';
      payload: { siteSettings: SiteSettings; hero?: HeroConfig };
    }
  | { type: 'hero:updated'; payload: { hero: HeroConfig } }
  | { type: 'official:created'; payload: { official: RtOfficial } }
  | { type: 'official:updated'; payload: { official: RtOfficial } }
  | { type: 'official:deleted'; payload: { officialId: string } }
  | {
      type: 'officials:reordered';
      payload: { officials: RtOfficial[]; sortMode: OfficialsSortMode };
    }
  | {
      type: 'proposal:created';
      payload: { proposal: ProposalItem; notification: NotificationItem };
    }
  | {
      type: 'proposal:updated';
      payload: { proposal: ProposalItem; notification?: NotificationItem };
    }
  | { type: 'proposal:deleted'; payload: { proposalId: string } }
  | {
      type: 'treasury:created';
      payload: { transaction: TreasuryTransaction; notification: NotificationItem };
    }
  | { type: 'treasury:updated'; payload: { transaction: TreasuryTransaction } }
  | { type: 'treasury:deleted'; payload: { transactionId: string } }
  | {
      type: 'kas-report:created';
      payload: {
        report: DivisionCashReport;
        reports: DivisionCashReport[];
        treasury: TreasuryTransaction[];
        notification: NotificationItem;
      };
    }
  | {
      type: 'kas-report:updated';
      payload: {
        report: DivisionCashReport;
        reports: DivisionCashReport[];
        treasury: TreasuryTransaction[];
      };
    }
  | {
      type: 'kas-report:deleted';
      payload: {
        reportId: string;
        reports: DivisionCashReport[];
        treasury: TreasuryTransaction[];
      };
    }
  | {
      type: 'division:created';
      payload: { division: DivisionInfo };
    }
  | { type: 'division:updated'; payload: { division: DivisionInfo } }
  | { type: 'division:deleted'; payload: { divisionId: string } }
  | { type: 'divisions:reordered'; payload: { divisions: DivisionInfo[] } }
  | {
      type: 'activity:created';
      payload: { activity: ActivityItem };
    }
  | {
      type: 'agenda:created';
      payload: { agenda: AgendaItem; notification: NotificationItem };
    }
  | { type: 'agenda:updated'; payload: { agenda: AgendaItem } }
  | { type: 'agenda:deleted'; payload: { agendaId: string } }
  | {
      type: 'news:created';
      payload: { news: NewsItem };
    }
  | { type: 'news:updated'; payload: { news: NewsItem } }
  | { type: 'news:deleted'; payload: { newsId: string } }
  | {
      type: 'notulen:created';
      payload: { notulen: MeetingNoteItem };
    }
  | { type: 'notulen:updated'; payload: { notulen: MeetingNoteItem } }
  | { type: 'notulen:deleted'; payload: { notulenId: string } }
  | { type: 'alert:created'; payload: { alert: UrgentAlertItem } }
  | { type: 'alert:updated'; payload: { alert: UrgentAlertItem } }
  | { type: 'alert:deleted'; payload: { alertId: string } }
  | { type: 'notifications:read'; payload: { id?: string; all?: boolean } }
  | { type: 'notification:deleted'; payload: { notificationId: string } }
  | { type: 'notifications:cleared'; payload: Record<string, never> };
