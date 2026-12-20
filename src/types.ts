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

export type PkkGroup =
  | 'inti'
  | 'sie'
  | 'anggota'
  | 'pokja1'
  | 'pokja2'
  | 'pokja3'
  | 'pokja4';

export interface PkkMember {
  id: string;
  name: string;
  position: string;
  group: PkkGroup;
  sieName?: string;
  note?: string;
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
  divisionId?: DivisionId;
  summary: string;
  content: string;
  author: string;
  publishedAt: string;
  imageUrl?: string;
  images?: string[];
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
  pkkMembers?: PkkMember[];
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
  | 'edit_pengurus'
  | 'kelola_pkk';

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
  | { type: 'pkk:created'; payload: { member: PkkMember; pkkMembers: PkkMember[] } }
  | { type: 'pkk:updated'; payload: { member: PkkMember; pkkMembers: PkkMember[] } }
  | { type: 'pkk:deleted'; payload: { memberId: string } }
  | { type: 'pkk:reordered'; payload: { pkkMembers: PkkMember[] } }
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

// --- Generator Surat Otomatis RT.01 / RW.05 (Private Pengurus Store) ---

export type LetterCode =
  | 'SK-KTP'
  | 'SK-KK'
  | 'SK-DOM'
  | 'SK-USAHA'
  | 'SK-TM'
  | 'SK-AHLI'
  | 'SK-KEL'
  | 'SK-SKCK'
  | 'UND'
  | 'PMB'
  | 'SK-KEP';

export type LetterStatus = 'active' | 'cancelled';

export type SignatureMode = 'manual' | 'digital';

export interface OverlayPlacement {
  offsetX: number; // in mm relative to default anchor (-60..60)
  offsetY: number; // in mm relative to default anchor (-40..40)
  scale: number; // percentage (40..300)
}

export interface LetterKopSettings {
  logoLeftUrl: string;
  logoRightUrl: string;
  line1: string;
  line2: string;
  line3: string;
  motto: string;
  bottomMarginMm?: number;
}

export interface LetterSettings {
  kop: LetterKopSettings;
  regionTag: string; // e.g. 'RT.01/RW.05'
  cityName: string; // e.g. 'Malang'
  ketuaName: string;
  sekretarisName: string;
  ketuaSignatureUrl: string;
  sekretarisSignatureUrl: string;
  stampImageUrl: string;
  ketuaPlacement: OverlayPlacement;
  sekretarisPlacement: OverlayPlacement;
  stampPlacement: OverlayPlacement;
  startNumberByYear: Record<string, number>;
}

export interface ApplicantData {
  fullName: string;
  nik: string;
  noKk: string;
  birthPlaceDate: string;
  gender: 'Laki-laki' | 'Perempuan';
  religion: string;
  maritalStatus: string;
  occupation: string;
  nationality: string;
  address: string;
}

export interface FamilyMemberRow {
  id: string;
  name: string;
  nik: string;
  relation: string;
}

export interface HeirRow {
  id: string;
  name: string;
  nik: string;
  age: string;
  relation: string;
}

export interface SkDiktumItem {
  id: string;
  text: string;
}

export interface SkLampiranRow {
  id: string;
  jabatan: string;
  nama: string;
}

export interface LetterTextBlocks {
  openingText: string;
  bodyParagraphs: string[];
  closingText: string;
  extraNote?: string;
}

export interface LetterFormData {
  code: LetterCode;
  letterDate: string; // YYYY-MM-DD
  signatureMode: SignatureMode;
  ketuaName: string;
  sekretarisName: string;
  sekretarisTitle?: string;

  // Common applicant block (SK-KTP, SK-KK, SK-DOM, SK-USAHA, SK-TM, SK-SKCK)
  applicant: ApplicantData;

  // SK-KTP
  ktpRequestType: 'Baru' | 'Perpanjangan data' | 'Hilang' | 'Rusak' | 'Perubahan data';

  // SK-KK
  kkRequestType:
    | 'KK Baru'
    | 'Tambah Anggota'
    | 'Kurang Anggota'
    | 'Perubahan Data'
    | 'Hilang'
    | 'Rusak';
  kkNotes: string;
  kkMembers: FamilyMemberRow[];

  // SK-DOM
  domOriginAddress: string;
  domSince: string;

  // SK-USAHA
  businessName: string;
  businessType: string;
  businessAddress: string;
  businessYear: string;

  // SK-TM
  monthlyIncome: string;
  dependentsCount: string;
  beneficiaryName: string;
  beneficiaryRelation: string;

  // Shared purpose (DOM, USAHA, TM, AHLI, SKCK)
  purpose: string;

  // SK-AHLI
  ahliDeceasedName: string;
  ahliDeceasedNik: string;
  ahliDeceasedAddress: string;
  ahliDeathDate: string;
  ahliDeathPlace: string;
  heirs: HeirRow[];
  witness1Name: string;
  witness2Name: string;

  // SK-KEL
  kelSubType: 'kelahiran' | 'kematian';
  // Kelahiran
  childName: string;
  childGender: 'laki-laki' | 'perempuan';
  birthDay: string;
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  childOrder: string;
  fatherName: string;
  fatherNik: string;
  motherName: string;
  motherNik: string;
  birthAddress: string;
  birthReporterName: string;
  // Kematian
  deathDeceasedName: string;
  deathDeceasedNik: string;
  deathDeceasedAge: string;
  deathAddress: string;
  deathDay: string;
  deathDate: string;
  deathTime: string;
  deathPlace: string;
  deathCause: string;
  burialPlace: string;
  deathReporterName: string;
  deathReporterRelation: string;

  // UND
  undSubject: string;
  undRecipient: string;
  undDayDate: string;
  undTime: string;
  undHost: string;
  undPlace: string;
  undEvent: string;
  undIncludePaperlessNote: boolean;
  undPaperlessNote: string;

  // PMB
  pmbSubject: string;
  pmbRecipient: string;
  pmbBody: string;
  pmbEffectiveDate: string;

  // SK-KEP
  skTemplate: 'pengurus' | 'umum';
  skTentang: string;
  skMasaBakti: string;
  skPerda: string;
  skMenimbang: string[];
  skMengingat: string[];
  skTanggalMusyawarah: string;
  skTempatMusyawarah: string;
  skDiktum: SkDiktumItem[];
  skTanggalBerlaku: string;
  skLampiranMembers: SkLampiranRow[];

  // Editable custom text overrides (before saving / anytime before commit)
  isCustomText: boolean;
  customTextBlocks?: LetterTextBlocks;
}

export interface LetterRecord {
  id: string;
  seqNumber: number;
  year: number;
  monthRoman: string;
  code: LetterCode;
  letterNumber: string;
  status: LetterStatus;
  applicantSummary: string;
  primaryNik?: string;
  formData: LetterFormData;
  kopSnapshot: LetterKopSettings;
  regionTagSnapshot: string;
  cityNameSnapshot: string;
  renderedText: LetterTextBlocks;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelledReason?: string;
}

export interface LettersWorkspacePayload {
  settings: LetterSettings;
  letters: LetterRecord[];
}

